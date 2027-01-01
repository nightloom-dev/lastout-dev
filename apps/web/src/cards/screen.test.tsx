import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { CardMore, cardName, CardSum, nextAct } from './card-panel';
import { IssueButton, IssueForm, type Order } from './issue-form';
import type { HeldCard } from './use-card';
import type { CardRow, CardState } from './view';

const row: CardRow = { id: 'c1', mode: 'sandbox', type: 'online', status: 'active', last4: null, activationPending: false };
const state: CardState = { ...row, last4: '4242', frozen: false, balance: '10000000', walletMethod: 'none' };
const held = (now: Partial<CardState> = {}, rest: Partial<HeldCard> = {}) =>
  ({ id: 'c1', state: { ...state, ...now }, history: [], error: '', stale: '', busy: false, acts: {}, hide: vi.fn(), ...rest }) as unknown as HeldCard;
const buttons = (html: string) => [...html.matchAll(/<button[^>]*>([^<]*)/g)].map((m) => m[1]);

describe('the next thing to do with a card', () => {
  it.each<[string, Partial<CardRow>, Partial<CardState>, string]>([
    ['an empty play card takes money', {}, { balance: '0' }, 'topup'],
    ['a coffee that the fee of the bank makes too dear is not offered', {}, { balance: '3790000' }, 'topup'],
    ['a play card with money pays', {}, {}, 'coffee'],
    ['a card that waits is switched on', {}, { activationPending: true }, 'activate'],
    ['a frozen card thaws', {}, { frozen: true }, 'unfreeze'],
    ['a live card never pays from here', { mode: 'live' }, { balance: '0' }, 'details'],
  ])('%s', (_, card, now, act) => expect(nextAct({ ...row, ...card }, held(now))).toBe(act));
});

describe('a card on the screen', () => {
  it('is named and marked as a sandbox one, with each button once', () => {
    const html = renderToStaticMarkup(<><CardSum card={row} held={held()} /><CardMore card={row} held={held()} /></>);
    expect(cardName(row, held())).toBe('Sandbox online virtual card •••• 4242');
    expect(html).toContain('>Sandbox</span>');
    expect(html).toContain('>$10.00</h2>');
    expect(buttons(html)).toEqual(['Buy a coffee for $3.50', 'Add $10', 'Try a declined payment', 'Show details', 'Payment codes', 'Freeze']);
  });

  it('has no play money when it is live', () => {
    const live = { ...row, mode: 'live' as const };
    const html = renderToStaticMarkup(<><CardSum card={live} held={held()} /><CardMore card={live} held={held()} /></>);
    expect(html).not.toContain('Sandbox');
    expect(buttons(html)).toEqual(['Show details', 'Payment codes', 'Freeze']);
  });

  it('says so when what it shows may be old', () => {
    const html = renderToStaticMarkup(<CardSum card={row} held={held({}, { stale: 'No connection.' })} />);
    expect(html).toContain('No connection. What you see may be old.');
  });
});

it('keeps the button of an order tied to its choice when they stand apart', () => {
  const order = { id: 'o1', mode: 'sandbox', type: 'standard', phone: '12', badPhone: true, busy: false, error: '' } as unknown as Order;
  expect(renderToStaticMarkup(<IssueButton order={order} />)).toMatch(/type="submit" form="o1"[^>]*>Issue a sandbox virtual card/);
  const html = renderToStaticMarkup(<IssueForm order={order} />);
  expect(html).toContain('<form id="o1"');
  expect(html).toMatch(/aria-invalid="true" aria-describedby="o1-phone"/);
});
