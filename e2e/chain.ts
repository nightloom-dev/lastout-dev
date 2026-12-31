import { type PublicKey, TransactionMessage, type TransactionInstruction } from '@solana/web3.js';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { voyageBytes, type Fields } from './voyage-bytes';

/** A Solana node with one voyage: it knows the transactions that were `send` and the current state of the account. */
export async function fakeChain(programId: PublicKey, pda: PublicKey) {
  const sent: { signature: string; result: object }[] = [];
  let account = '';

  /** The block time as the network keeps it, and a plain token that nobody holds. */
  const clock = () => {
    const data = Buffer.alloc(40);
    data.writeBigInt64LE(BigInt(Math.floor(Date.now() / 1000)), 32);
    return { data: [data.toString('base64'), 'base64'] };
  };
  const mint = { owner: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', data: { parsed: { info: { decimals: 6 } } } };

  const answers: Record<string, (params: unknown[]) => unknown> = {
    getAccountInfo: ([key]) => ({ context: { slot: 1 }, value: String(key).startsWith('SysvarC1ock') ? clock() : mint }),
    getSignaturesForAddress: ([, options]) => {
      const until = sent.findIndex((t) => t.signature === (options as { until?: string }).until);
      return sent.slice(until + 1).reverse().map(({ signature }) => ({ signature, slot: 1, err: null, memo: null }));
    },
    getTransaction: ([signature]) => sent.find((t) => t.signature === signature)?.result ?? null,
    getMultipleAccounts: ([keys]) => ({
      context: { slot: 1 },
      value: (keys as string[]).map((key) => (key === pda.toBase58()
        ? { data: [account, 'base64'], executable: false, lamports: 1, owner: programId.toBase58(), rentEpoch: 0 } : null)),
    }),
  };
  const server = createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const { id, method, params } = JSON.parse(raw);
    res.setHeader('content-type', 'application/json').end(JSON.stringify({ jsonrpc: '2.0', id, result: answers[method]?.(params) ?? null }));
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));

  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    /** Confirms a transaction and leaves the account as it is after it. */
    send(signature: string, instruction: TransactionInstruction, after: Fields) {
      const payerKey = instruction.keys[0]!.pubkey;
      const message = new TransactionMessage({ payerKey, recentBlockhash: pda.toBase58(), instructions: [instruction] }).compileToLegacyMessage();
      account = voyageBytes(after).toString('base64');
      sent.push({ signature, result: {
        slot: 1, blockTime: Math.floor(Date.now() / 1000), version: 'legacy',
        meta: { err: null, fee: 5000, preBalances: [], postBalances: [], innerInstructions: [] },
        transaction: { signatures: [signature], message: {
          accountKeys: message.accountKeys.map((k) => k.toBase58()), header: message.header, instructions: message.instructions, recentBlockhash: message.recentBlockhash,
        } },
      } });
    },
    /** Confirms a trade: `wallet` signed it, and these balances of tokens changed. */
    trade(signature: string, wallet: PublicKey, moves: { owner: string; mint: string; before: string; after: string; decimals: number }[]) {
      const side = (key: 'before' | 'after') => moves.map((m, accountIndex) => (
        { accountIndex, owner: m.owner, mint: m.mint, uiTokenAmount: { amount: m[key], decimals: m.decimals, uiAmount: null } }));
      sent.push({ signature, result: {
        slot: 1, blockTime: Math.floor(Date.now() / 1000), version: 'legacy',
        meta: { err: null, fee: 5000, preBalances: [], postBalances: [], innerInstructions: [], preTokenBalances: side('before'), postTokenBalances: side('after') },
        transaction: { signatures: [signature], message: {
          accountKeys: [wallet.toBase58()], header: { numRequiredSignatures: 1, numReadonlySignedAccounts: 0, numReadonlyUnsignedAccounts: 0 },
          instructions: [], recentBlockhash: pda.toBase58(),
        } },
      } });
    },
    close: () => new Promise((done) => { server.close(done); server.closeAllConnections(); }),
  };
}
