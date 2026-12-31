import { openVoyage, voyageAddress } from '@lastout/core/program';
import { Keypair } from '@solana/web3.js';
import { afterEach, expect, it, vi } from 'vitest';

const names = ['writeBigUInt64LE', 'writeBigInt64LE'] as const;
const proto = Buffer.prototype as unknown as Record<(typeof names)[number], unknown>;
const native = names.map((name) => proto[name]);
afterEach(() => names.forEach((name, i) => { proto[name] = native[i]; }));

it('builds the same address and instruction with a Buffer that lacks the 64-bit writers', async () => {
  const key = () => Keypair.generate().publicKey;
  const [programId, captain, mint, tokenProgram] = [key(), key(), key(), key()];
  const ref = { programId, captain, mint, tokenProgram, voyageId: 1_798_723_000_000n };
  const build = () => ({
    pda: voyageAddress(programId, captain, mint, ref.voyageId).toBase58(),
    data: [...openVoyage(ref, { amount: 2n ** 63n + 5n, headstartSecs: 60, maxDurationSecs: 1800 }).data],
  });
  const expected = build();

  names.forEach((name) => { delete proto[name]; });
  expect(build).toThrow();
  vi.resetModules();
  await import('./buffer-int64');
  expect(build()).toEqual(expected);
});
