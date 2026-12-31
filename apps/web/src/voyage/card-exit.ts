import { USDC_MINT, type BuildOutput, type CardPayment, type VoyageView } from '@lastout/core';
import { tokenAddress } from '@lastout/core/program';
import { PublicKey, SystemProgram, TransactionInstruction, TransactionMessage, VersionedTransaction } from '@solana/web3.js';
import { api } from '../shared/api';
import { usd } from '../shared/format';
import { confirmed, sendSigned } from './captain';
import { readHoldings, rpc, type Mint } from './chain';
import { TOKEN_PROGRAM } from './launch';
import { buildTrade, sendTrade, toBase64, type Order, type Sign } from './trade';

const ASSOCIATED_TOKEN_PROGRAM = new PublicKey('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL');
const USDC_DECIMALS = 6;
const TRANSFER_CHECKED = 12;
const CREATE_IDEMPOTENT = 1;

/** A transfer to a card: what the server asked for and the last signature of the wallet for it. */
export interface CardTransfer {
  payment: CardPayment;
  signed: VersionedTransaction;
}

export class PaymentExpired extends Error {
  constructor(message = 'This card payment has expired, so nothing was sent to the card. Your USDC stays in your wallet.') {
    super(message);
  }
}

function fresh({ expiresAt }: CardPayment, message?: string) {
  if (Date.now() >= Date.parse(expiresAt)) throw new PaymentExpired(message);
}

/** Exactly `payAmount` of USDC to `payAddress`, opening the token account of the receiver if there is none. */
async function transferTo(wallet: PublicKey, { payAddress, payAmount }: CardPayment): Promise<VersionedTransaction> {
  const mint = new PublicKey(USDC_MINT);
  const receiver = new PublicKey(payAddress);
  const source = tokenAddress(wallet, mint, TOKEN_PROGRAM);
  const destination = tokenAddress(receiver, mint, TOKEN_PROGRAM);
  const account = (pubkey: PublicKey, isWritable = false, isSigner = false) => ({ pubkey, isWritable, isSigner });
  const open = new TransactionInstruction({
    programId: ASSOCIATED_TOKEN_PROGRAM,
    keys: [account(wallet, true, true), account(destination, true), account(receiver), account(mint), account(SystemProgram.programId), account(TOKEN_PROGRAM)],
    data: Buffer.from([CREATE_IDEMPOTENT]),
  });
  const data = new Uint8Array(10);
  data[0] = TRANSFER_CHECKED;
  new DataView(data.buffer).setBigUint64(1, BigInt(payAmount), true);
  data[9] = USDC_DECIMALS;
  const transfer = new TransactionInstruction({
    programId: TOKEN_PROGRAM,
    keys: [account(source, true), account(mint), account(destination, true), account(wallet, false, true)],
    data: Buffer.from(data),
  });
  const { value } = await rpc<{ value: { blockhash: string } }>('getLatestBlockhash', [{ commitment: 'confirmed' }]);
  const message = new TransactionMessage({ payerKey: wallet, recentBlockhash: value.blockhash, instructions: [open, transfer] });
  return new VersionedTransaction(message.compileToV0Message());
}

export interface CardSale {
  voyage: VoyageView;
  mint: Mint;
  wallet: string;
  cardId: string;
  /** The key of the payment for a sale of at least `maxPay`: a repeat of the same request gets the same one. */
  keyFor: (maxPay: string) => string;
  signAll: (transactions: VersionedTransaction[]) => Promise<VersionedTransaction[]>;
  onSign: (payment: CardPayment) => void;
}

/**
 * Sells everything the wallet holds, with one prompt for the sale and the transfer to the card. The transfer is returned,
 * not sent, and only once the chain has confirmed the sale: a failure here means that nothing goes to the card.
 */
export async function sellForCard({ voyage, mint, wallet, cardId, keyFor, signAll, onSign }: CardSale): Promise<CardTransfer> {
  const { own: amount = '0' } = await readHoldings(mint, voyage.pda, voyage.captain, wallet);
  if (amount === '0') throw new Error('You hold none of this token.');
  const order: Order = { side: 'sell', wallet, mint: voyage.mint, amount };
  const built: BuildOutput = await buildTrade(order, voyage.pda);
  const maxPay = built.quote.minAmountOut;
  if (maxPay === '0') throw new Error('The market did not say how much you will get at least. Try again, or use Evacuate.');
  const payment = await api<CardPayment>('/api/cards/payment', 'POST', { cardId, maxPay }, undefined, { 'idempotency-key': keyFor(maxPay) });
  fresh(payment, 'This card payment expired before the sale, so nothing was sold.');
  const transfer = await transferTo(new PublicKey(wallet), payment);
  onSign(payment);
  let signed = transfer;
  const signBoth: Sign = async (sale) => {
    const [first, second] = await signAll([sale, transfer]);
    signed = second!;
    return first!;
  };
  await confirmed(await sendTrade(built, order, signBoth));
  return { payment, signed };
}

export async function sendTransfer({ payment, signed }: CardTransfer): Promise<void> {
  fresh(payment);
  await sendSigned(signed);
}

const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

export function base58(bytes: Uint8Array): string {
  let number = bytes.reduce((n, byte) => (n << 8n) | BigInt(byte), 0n);
  let text = '';
  for (; number > 0n; number /= 58n) text = BASE58[Number(number % 58n)] + text;
  const zeros = bytes.findIndex((byte) => byte !== 0);
  return '1'.repeat(zeros < 0 ? bytes.length : zeros) + text;
}

/**
 * What became of a transfer that was not seen confirmed: `true` if it arrived, `false` if it never can. While it still
 * may, this throws: a second transfer then could pay twice.
 */
async function arrived(signed: VersionedTransaction): Promise<boolean> {
  // Asked before the status: after this answer the transaction cannot get into a block any more.
  const { value: simulation } = await rpc<{ value: { err: unknown } }>('simulateTransaction', [
    toBase64(signed.serialize()), { sigVerify: false, replaceRecentBlockhash: false, encoding: 'base64', commitment: 'confirmed' },
  ]);
  const { value: [status] } = await rpc<{ value: ({ err: unknown; confirmationStatus?: string } | null)[] }>(
    'getSignatureStatuses', [[base58(signed.signatures[0]!)], { searchTransactionHistory: true }],
  );
  if (status?.err) return false;
  if (status && status.confirmationStatus !== 'processed') return true;
  if (!status && simulation.err === 'BlockhashNotFound') return false;
  throw new Error('The first transfer can still arrive. Wait a minute, then try again.');
}

/**
 * The transfer again, to the same payment and with a new signature, unless the first one has arrived after all. The new
 * signature is kept on `transfer` before it is sent, so that the next repeat asks about this one.
 */
export async function repeatTransfer(transfer: CardTransfer, wallet: string, sign: Sign): Promise<void> {
  if (await arrived(transfer.signed)) return;
  fresh(transfer.payment);
  transfer.signed = await sign(await transferTo(new PublicKey(wallet), transfer.payment));
  await sendTransfer(transfer);
}

export interface ExitScreen {
  busy: boolean;
  status: string;
  error: string;
  /** A sale is done and its transfer is not: only the transfer may be repeated. */
  unsent?: CardTransfer;
}

export const IDLE: ExitScreen = { busy: false, status: '', error: '' };

export type ExitSale = Pick<CardSale, 'voyage' | 'mint' | 'wallet' | 'cardId'> & { signAll?: CardSale['signAll'] };

/** The two actions of the exit. It keeps the key of the payment until the sale that the payment belongs to is done. */
export function cardExit(show: (change: Partial<ExitScreen>) => void) {
  let key = { of: '', value: '' };

  const run = async (step: () => Promise<CardPayment>, changed: () => void) => {
    show({ busy: true, error: '' });
    try {
      const { cardAmount } = await step();
      show({ unsent: undefined, status: `✓ Sent to your card: ${usd(cardAmount)} will be on it once the card service sees the payment.` });
    } catch (e) {
      show({ status: '', error: (e as Error).message || 'The wallet did not sign.' });
      if (e instanceof PaymentExpired) show({ unsent: undefined });
    }
    show({ busy: false });
    changed();
  };

  return {
    start: ({ signAll, ...sale }: ExitSale, changed: () => void) => run(async () => {
      if (!signAll) throw new Error('This wallet cannot sign two transactions at once. Use Evacuate.');
      show({ status: 'Preparing the sale and the card payment…' });
      const transfer = await sellForCard({
        ...sale, signAll,
        keyFor: (maxPay) => {
          const of = `${sale.cardId}:${maxPay}`;
          if (key.of !== of) key = { of, value: crypto.randomUUID() };
          return key.value;
        },
        onSign: (p) => show({ status: `Sign both in your wallet: the sale and ${usd(p.payAmount)} for the card. The card gets ${usd(p.cardAmount)}.` }),
      }).catch((e: Error) => {
        throw new Error(`${e.message} Nothing was sent to the card.`, { cause: e });
      });
      key = { of: '', value: '' };
      show({ unsent: transfer, status: 'Sold. Sending the USDC to your card…' });
      await sendTransfer(transfer);
      return transfer.payment;
    }, changed),

    repeat: (transfer: CardTransfer, wallet: string, sign: Sign, changed: () => void) => run(async () => {
      show({ status: 'Checking the first transfer…' });
      await repeatTransfer(transfer, wallet, sign);
      return transfer.payment;
    }, changed),
  };
}
