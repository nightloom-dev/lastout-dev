import type { RPC_METHODS } from '@lastout/core';
import { tokenAddress } from '@lastout/core/program';
import { PublicKey } from '@solana/web3.js';
import { api } from '../shared/api';

/** One call to the node through our proxy. A refusal of the node is thrown with its own words. */
export async function rpc<T>(method: (typeof RPC_METHODS)[number], params: unknown[]): Promise<T> {
  const answer = await api<{ result?: T; error?: { message: string } }>('/api/rpc', 'POST', { jsonrpc: '2.0', id: 1, method, params });
  if (answer.result === undefined) throw new Error(answer.error?.message ?? 'The Solana node does not answer. Try again.');
  return answer.result;
}

const PARSED = { encoding: 'jsonParsed', commitment: 'confirmed' };

export interface Mint {
  address: string;
  program: string;
  decimals: number;
  /** Stocks show base units times this number; everything else has 1. */
  multiplier: number;
}

interface ScaledUi { multiplier: string; newMultiplier: string; newMultiplierEffectiveTimestamp: number }
interface MintAccount {
  owner: string;
  data: { parsed: { info: { decimals: number; extensions?: { extension: string; state: ScaledUi }[] } } };
}

export async function readMint(address: string): Promise<Mint> {
  const { value: account } = await rpc<{ value: MintAccount | null }>('getAccountInfo', [address, PARSED]);
  if (!account) throw new Error('The token does not exist on the chain.');
  const { decimals, extensions } = account.data.parsed.info;
  const scaled = extensions?.find((e) => e.extension === 'scaledUiAmountConfig')?.state;
  const inForce = scaled && scaled.newMultiplierEffectiveTimestamp * 1000 <= Date.now() ? scaled.newMultiplier : scaled?.multiplier;
  return { address, program: account.owner, decimals, multiplier: Number(inForce ?? 1) };
}

interface TokenAccount { lamports: number; data: { parsed: { info: { tokenAmount: { amount: string } } } } }

export interface Holdings {
  /** Base units in the lock. */
  vault: string;
  /** What the captain holds outside of the lock and can sell at any time. */
  captain: string;
  /** Undefined without a wallet. */
  own?: string;
  /** Lamports the first purchase puts aside for the token account; undefined when the account already exists. */
  rent?: number;
}

export async function readHoldings(mint: Mint, pda: string, captain: string, wallet: string | undefined): Promise<Holdings> {
  const account = (owner: string) =>
    tokenAddress(new PublicKey(owner), new PublicKey(mint.address), new PublicKey(mint.program)).toBase58();
  const owners = [pda, captain, ...(wallet ? [wallet] : [])];
  const { value } = await rpc<{ value: (TokenAccount | null)[] }>('getMultipleAccounts', [owners.map(account), PARSED]);
  const [vault, lead, own] = value;
  const amount = (a: TokenAccount | null | undefined) => a?.data.parsed.info.tokenAmount.amount ?? '0';
  return {
    vault: amount(vault),
    captain: amount(lead),
    own: wallet ? amount(own) : undefined,
    // A token account of the same mint has the same size, so it costs the same rent.
    rent: wallet && !own ? vault?.lamports : undefined,
  };
}

/** Base units as the number on the screen. Exact unless the token is scaled. */
export function tokens(units: string, { decimals, multiplier }: Pick<Mint, 'decimals' | 'multiplier'>): string {
  if (multiplier !== 1) {
    return ((Number(units) / 10 ** decimals) * multiplier).toLocaleString('en-US', { maximumFractionDigits: decimals });
  }
  const padded = units.padStart(decimals + 1, '0');
  const whole = BigInt(padded.slice(0, padded.length - decimals)).toLocaleString('en-US');
  const fraction = padded.slice(padded.length - decimals).replace(/0+$/, '');
  return decimals && fraction ? `${whole}.${fraction}` : whole;
}
