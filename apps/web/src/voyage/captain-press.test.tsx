import type { VoyageView } from '@lastout/core';
import type { ReactNode } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { CaptainPanel } from './captain-panel';
import { react, shownBy } from './press.fixture';

vi.mock('react', async (original) => (await import('./press.fixture')).inSlots(await original()));
// The wallet extension and the chain are outside the app.
const wallet = vi.hoisted(() => ({ signTransaction: undefined as unknown }));
vi.mock('@solana/wallet-adapter-react', () => ({ useWallet: () => wallet }));
const sent = vi.hoisted(() => [] as { what: string; finish: () => void }[]);
vi.mock('@lastout/core/program', async (original) => ({
  ...(await original<typeof import('@lastout/core/program')>()), addStake: () => 'top up', soundHorn: () => 'horn',
}));
vi.mock('./captain', async (original) => ({
  ...(await original<typeof import('./captain')>()),
  voyageRef: () => ({}),
  sendCaptain: (what: string) => new Promise<void>((finish) => { sent.push({ what, finish }); }),
}));

interface Props { children?: ReactNode; disabled?: boolean; hidden?: boolean; yes?: string; onClick?: () => void; onYes?: () => void; onChange?: (e: object) => void }

const shown = () => shownBy<Props>(() => CaptainPanel({
  voyage: {} as VoyageView, phase: 'active', holdings: { vault: '1', captain: '5000000' }, changed: () => {},
  mint: { address: 'Mint', program: 'Program', decimals: 6, multiplier: 1 },
}));
const button = (name: string) => shown().find((p) => p.onClick && p.children === name)!;
const question = () => shown().find((p) => p.yes === 'Sound the horn');

beforeEach(() => {
  react.slots.length = 0;
  sent.length = 0;
  wallet.signTransaction = async () => {};
  shown().find((p) => p.onChange)!.onChange!({ target: { value: '1' } });
});

it('sounds the horn only after the second word', async () => {
  button('Sound horn').onClick!();
  await Promise.resolve();
  expect(sent).toEqual([]);
  question()!.onYes!();
  await vi.waitFor(() => expect(sent.map((s) => s.what)).toEqual(['horn']));
  expect(question()).toBeUndefined();
  expect(button('Top up').disabled).toBe(true);
});

it('takes the question about the horn away while a top-up is on its way, and does not ask again by itself', async () => {
  button('Sound horn').onClick!();
  expect(question()).toBeDefined();
  button('Top up').onClick!();
  expect(question()).toBeUndefined();
  expect(button('Sound horn')).toMatchObject({ hidden: false, disabled: true });

  await vi.waitFor(() => expect(sent).toHaveLength(1));
  sent[0]!.finish();
  await vi.waitFor(() => expect(button('Sound horn').disabled).toBe(false));
  expect(question()).toBeUndefined();
  expect(sent.map((s) => s.what)).toEqual(['top up']);
});

it('takes the question away when the wallet is disconnected', () => {
  button('Sound horn').onClick!();
  wallet.signTransaction = undefined;
  expect(question()).toBeUndefined();
  wallet.signTransaction = async () => {};
  expect(question()).toBeUndefined();
});
