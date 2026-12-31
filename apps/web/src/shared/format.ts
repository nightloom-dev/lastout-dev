/** Micro-USDC as dollars, rounded down to cents: `5209999` is `$5.20`. No floating point on the way. */
export function usd(micro: string | bigint): string {
  const n = BigInt(micro);
  const cents = (n < 0n ? -n : n) / 10_000n;
  return `${n < 0n ? '-' : ''}$${(cents / 100n).toLocaleString('en-US')}.${String(cents % 100n).padStart(2, '0')}`;
}

export const shorten = (address: string) => `${address.slice(0, 4)}…${address.slice(-4)}`;
