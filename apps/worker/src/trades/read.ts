import { USDC_MINT } from '@lastout/core';
import type { TokenBalance, VersionedTransactionResponse } from '@solana/web3.js';

export interface TradeFacts {
  /** Base units of the token, micro-USDC; both without a sign. */
  tokenAmount: bigint;
  usdcAmount: bigint;
  partnerFee: bigint;
  decimals: number;
}

/**
 * What a transaction really did, from its balances. Null when it is not this trade: the wallet did not sign it, or the token
 * and USDC did not move in opposite directions as `side` says.
 */
export function readTrade(
  tx: VersionedTransactionResponse, trade: { wallet: string; mint: string; side: 'buy' | 'sell' }, feeWallet: string,
): TradeFacts | null {
  const { message } = tx.transaction;
  const signers = message.staticAccountKeys.slice(0, message.header.numRequiredSignatures);
  if (!signers.some((k) => k.toBase58() === trade.wallet)) return null;

  const change = (owner: string, mint: string) => {
    const sum = (balances?: TokenBalance[] | null) =>
      (balances ?? []).reduce((n, b) => (b.owner === owner && b.mint === mint ? n + BigInt(b.uiTokenAmount.amount) : n), 0n);
    return sum(tx.meta?.postTokenBalances) - sum(tx.meta?.preTokenBalances);
  };
  const sign = trade.side === 'buy' ? 1n : -1n;
  const tokenAmount = change(trade.wallet, trade.mint) * sign;
  const usdcAmount = change(trade.wallet, USDC_MINT) * -sign;
  if (tokenAmount <= 0n || usdcAmount <= 0n) return null;
  const partnerFee = change(feeWallet, USDC_MINT);
  const known = [...(tx.meta?.postTokenBalances ?? []), ...(tx.meta?.preTokenBalances ?? [])].find((b) => b.mint === trade.mint);
  return { tokenAmount, usdcAmount, partnerFee: partnerFee > 0n ? partnerFee : 0n, decimals: known!.uiTokenAmount.decimals };
}
