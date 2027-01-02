import type { StreamEvent, TradeView, VoyageView } from '@lastout/core';
import events from '@lastout/core/fixtures/stream-events.json';
import type { ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Block } from '../shared/block';
import { Counter, ProtocolFigures } from '../shared/counters';
import { marketVolume, parseTokens } from '../shared/market';
import { readAged, type Load } from '../shared/use-load';
import { HowScreen, ShipsNow, TERMS } from './how-screen';
import { FeaturedVoyage, ShipList, Ships } from './ships';
import { TradePanel } from './trade-panel';
import { addEvent } from './use-feed';
import { activeShips, change, countdown, duration, eventText, gainOf, phaseOf, timeLeft, tokenName, tradeState, trending } from './view';

// The wallet extension is outside the app: a connected one that can sign.
vi.mock('@solana/wallet-adapter-react', () => ({
  useWallet: () => ({ publicKey: { toBase58: () => 'PassengerWa11et' }, signTransaction: async () => {} }),
}));

const now = Date.parse('2027-01-02T12:00:00.000Z');
const at = (secs: number) => new Date(now + secs * 1000).toISOString();
const voyage = (over: Partial<VoyageView> = {}): VoyageView => ({
  pda: 'PdaOne', voyageId: '1', captain: 'Capta1nWa11et', captainHandle: null, isGenesis: false, mint: 'MintAaaaBbbb',
  mode: 'blitz', initialAmount: '1', totalStaked: '1', headstartSecs: 60, createdAt: at(-600), maxExpiryAt: at(3660),
  hornAt: null, autoHornAt: at(3600), closedAt: null, entryPrice: null, impactBps: null, boardingOpen: true, ...over,
});

describe('voyage phases on the page of the ships', () => {
  it('counts down to the next step of each phase', () => {
    expect(countdown(voyage(), now)).toBe('Horn by itself in 1h 00m');
    expect(countdown(voyage({ hornAt: at(-10) }), now)).toBe('Captain unlocks in 0m 50s');
    expect(countdown(voyage({ hornAt: at(-60) }), now)).toBe('The captain can leave');
    expect(countdown(voyage({ closedAt: at(-1) }), now)).toBe('The captain has left');
    expect(phaseOf(voyage({ autoHornAt: at(0) }), now)).toBe('horn');
  });

  it('says boarding is closed after the horn, whatever the stored flag says', () => {
    const shown = (over: Partial<VoyageView>) => renderToStaticMarkup(<FeaturedVoyage voyage={voyage(over)} now={now} />);
    expect(shown({})).toContain('Boarding is open');
    expect(shown({ boardingOpen: false })).toContain('Boarding is closed');
    for (const over of [{ hornAt: at(-10) }, { autoHornAt: at(-10) }, { hornAt: at(-600) }]) {
      expect(shown({ ...over, boardingOpen: true })).toContain('Boarding is closed');
    }
  });

  it.each([
    ['The horn is about to sound', { autoHornAt: at(138) }],
    ['The lifeboats are full', { impactBps: 900 }],
  ])('does not call boarding open under "%s", even while the server still takes passengers', (title, over) => {
    const shown = (more: Partial<VoyageView>) => renderToStaticMarkup(
      <FeaturedVoyage voyage={voyage({ entryPrice: '1', impactBps: 120, ...more })} now={now} tokens={[{ mint: 'MintAaaaBbbb', symbol: 'Steady', price: 1.1 }]} />,
    );
    const html = shown(over);
    expect(html).toContain(title);
    expect(html).not.toMatch(/Boarding is (open|closed)/);
    expect(html).not.toContain('class="gauges"');
    // The same ship with time and room to leave has both.
    expect(shown({})).toContain('✓ Boarding is open');
    expect(shown({})).toContain('class="gauges"');
  });

  it('formats long waits in days', () => {
    expect(duration(90_061_000)).toBe('1d 1h');
    expect(duration(-5)).toBe('0m 00s');
  });

  it('lists open voyages, locked ones first and the newest before older ones', () => {
    const list = [
      voyage({ pda: 'closed', closedAt: at(-1) }),
      voyage({ pda: 'horn', hornAt: at(-1) }),
      voyage({ pda: 'old', createdAt: at(-900) }),
      voyage({ pda: 'new' }),
    ];
    expect(activeShips(list, now).map((v) => v.pda)).toEqual(['new', 'old', 'horn']);
  });

  it('links each voyage by its token name and says the status in words', () => {
    const html = renderToStaticMarkup(
      <ShipList ships={[voyage({ isGenesis: true })]} now={now} tokens={[{ mint: 'MintAaaaBbbb', symbol: 'Steady' }]} />,
    );
    expect(html).toContain('href="/v/PdaOne">Steady</a>');
    expect(html).toContain('● Locked');
    expect(html).toContain('Genesis Captain');
  });
});

describe('what the list says about a ship', () => {
  const token = (price: number | null) => parseTokens({ tokens: [{ mint: 'MintAaaaBbbb', symbol: 'BONK', name: 'Bonk', price, change24h: null, volume24h: null }] });
  const row = (over: Partial<VoyageView>, price: number | null = 1.1) => renderToStaticMarkup(<ShipList ships={[voyage(over)]} now={now} tokens={token(price)} />);

  it('counts the time to the horn, then to the unlock, and never below zero', () => {
    expect(timeLeft(voyage(), now)).toBe(3_600_000);
    expect(timeLeft(voyage({ hornAt: at(-10) }), now)).toBe(50_000);
    expect(timeLeft(voyage({ hornAt: at(-90) }), now)).toBe(0);
  });

  it('compares prices only when both are known', () => {
    expect(gainOf(voyage({ entryPrice: '2' }), token(3))).toBeCloseTo(0.5);
    expect(gainOf(voyage({ entryPrice: null }), token(3))).toBeNull();
    expect(gainOf(voyage({ entryPrice: '2' }), token(null))).toBeNull();
    expect(gainOf(voyage({ entryPrice: '2' }))).toBeNull();
  });

  it('shows the figures it has and names those it has not', () => {
    const known = row({ entryPrice: '1', impactBps: 120 });
    expect(known).toContain('<b>+10.0%</b>');
    expect(known).toContain('<b>1.2%</b>');
    const unknown = row({});
    expect(unknown).toContain('no price');
    expect(unknown).toContain('not measured');
    expect(unknown).not.toMatch(/\d%</);
  });

  it('marks a closed way out, and after the horn says only that boarding is over', () => {
    expect(row({ impactBps: 900, boardingOpen: false })).toContain('data-shut');
    const horn = row({ impactBps: 900, hornAt: at(-10) });
    expect(horn).not.toContain('data-shut');
    expect(horn).toContain('boarding is over');
  });

  it('keeps ended voyages out of the first list', () => {
    const load = { data: { voyages: [voyage({ closedAt: at(-1) })] }, loadedAt: now, stale: false, error: '', retry: () => {} };
    const html = renderToStaticMarkup(<Ships load={load} now={now} />);
    expect(html).toContain('No voyage is locked right now');
    expect(html).not.toContain('/v/PdaOne');
  });
});

describe('buttons of a passenger', () => {
  const panel = (over: Partial<VoyageView>) => renderToStaticMarkup(
    <TradePanel
      voyage={voyage(over)} {...tradeState(voyage(over), now)} unlock="" trades={[]} changed={() => {}}
      mint={{ address: 'MintAaaaBbbb', program: 'Token', decimals: 6, multiplier: 1 }}
      holdings={{ vault: '1', captain: '0', own: '500' }}
    />,
  );
  const disabled = (html: string, name: string) => new RegExp(`<button[^>]*\\sdisabled=""[^>]*>${name}</button>`).test(html);

  it.each([
    ['active', {}, false],
    ['horn', { hornAt: at(-10) }, true],
    ['unlocked', { hornAt: at(-60) }, true],
    ['closed', { hornAt: at(-90), closedAt: at(-1) }, true],
  ] as const)('can always leave in the %s phase, and boards only before the horn', (phase, over, shut) => {
    expect(phaseOf(voyage(over), now)).toBe(phase);
    const html = panel(over);
    expect(html).toContain('>Board</button>');
    expect(html).toContain('>Evacuate</button>');
    expect(disabled(html, 'Board')).toBe(shut);
    expect(disabled(html, 'Evacuate')).toBe(false);
  });

  const pier = (own: string, over: Partial<ComponentProps<typeof TradePanel>> = {}) => renderToStaticMarkup(
    <TradePanel
      voyage={voyage()} open leaving={false} unlock="" trades={[]} changed={() => {}}
      mint={{ address: 'MintAaaaBbbb', program: 'Token', decimals: 6, multiplier: 1 }}
      holdings={{ vault: '1', captain: '0', own }} {...over}
    />,
  );
  const exitFirst = (html: string) => html.indexOf('>Evacuate<') < html.indexOf('>Board<');

  it('puts the exit first for whoever is aboard and the way in first for everyone else', () => {
    expect(exitFirst(pier('500'))).toBe(true);
    expect(exitFirst(pier('0'))).toBe(false);
    expect(exitFirst(pier('0', { leaving: true, open: false }))).toBe(true);
    expect(exitFirst(pier('500', { voyage: voyage({ captain: 'PassengerWa11et' }) }))).toBe(false);
  });

  it('offers amounts at a press and marks the one that is typed', () => {
    const marks = [...pier('0').matchAll(/aria-pressed="(\w+)">\$(\d+)</g)].map((m) => [m[2], m[1]]);
    expect(marks).toEqual([['1', 'true'], ['5', 'false'], ['25', 'false'], ['100', 'false']]);
  });

  it('says that the passenger has left only when nothing is held and the last trade is their sale', () => {
    const trade = (side: 'buy' | 'sell', secs: number, wallet = 'PassengerWa11et'): TradeView => ({
      signature: `${side}${secs}`, wallet, role: 'passenger', side, tokenAmount: '500', usdcAmount: '4880000', at: at(secs),
    });
    const sold = [trade('buy', -60), trade('sell', -30)];
    expect(pier('0', { trades: sold })).toContain('You are off this ship. Your last sale brought $4.88.');
    expect(pier('500', { trades: sold })).not.toContain('off this ship');
    expect(pier('0', { trades: [...sold, trade('buy', -10)] })).not.toContain('off this ship');
    expect(pier('0', { trades: [trade('sell', -30, 'An0therWa11et')] })).not.toContain('off this ship');
  });

  it('says next to the button what speaks against boarding, and only while it is open', () => {
    const doubt = ', but the horn is close';
    expect(pier('0', { doubt })).toContain('✓ Boarding is open, but the horn is close');
    expect(pier('0', { doubt, open: false })).toContain('✕ Boarding is closed<');
  });
});

describe('market data', () => {
  const tokens = parseTokens({ tokens: [
    { mint: 'b', symbol: 'B', volume24h: 5, trendingRank: 2 },
    { mint: 'a', symbol: 'A', volume24h: 7, trendingRank: 1, stock: true },
    { mint: 'c', symbol: 'C' },
  ] });

  it('orders by trend and adds up only reported volume', () => {
    expect(trending(tokens).map((t) => t.symbol)).toEqual(['A', 'B', 'C']);
    expect(marketVolume(tokens)).toBe(12);
    expect(marketVolume([{ mint: 'c', symbol: 'C' }])).toBeNull();
    expect(tokenName('zzzzyyyyxxxx', tokens)).toBe('zzzz…xxxx');
  });

  it('refuses an answer in another shape', () => {
    expect(() => parseTokens({ data: [] })).toThrow('cannot read');
  });

  it('marks the direction of a price change without color', () => {
    expect([change(4.24), change(-1), change(0)]).toEqual(['▲ +4.2%', '▼ -1.0%', '0.0%']);
  });
});

describe('event feed', () => {
  it('takes every recorded event, newest first', () => {
    const feed = events.reduce<StreamEvent[]>((list, e) => addEvent(list, JSON.stringify(e)), []);
    expect(feed).toHaveLength(events.length);
    expect(eventText(feed[0]!, '')).toBe('9hGk…Nx3K: $5.20 paid out to a card');
    expect(eventText(feed[1]!, 'Horn')).toBe('Horn: automatic horn');
  });

  it('drops what is not an event and keeps the list short', () => {
    const line = JSON.stringify(events[0]);
    expect(addEvent([], 'not json')).toEqual([]);
    expect(addEvent([], '{"type":"other"}')).toEqual([]);
    expect(addEvent(addEvent([], line, 1), line, 1)).toHaveLength(1);
  });
});

describe('states of a block', () => {
  const render = (load: Partial<Load<string[]>>) => renderToStaticMarkup(
    <Block title="Live Radar" load={{ error: '', loadedAt: now, retry: () => {}, ...load }} isEmpty={(d) => !d.length} empty="Nothing yet">
      {(d) => <p>{d.join()}</p>}
    </Block>,
  );

  it('shows loading, empty and failure', () => {
    expect(render({})).toContain('Loading…');
    expect(render({ data: [] })).toContain('Nothing yet');
    const failed = render({ error: 'No connection.' });
    expect(failed).toContain('role="alert"');
    expect(failed).not.toContain('Loading…');
  });

  it('keeps the last data after a failed refresh and says how old it is', () => {
    const html = render({ data: ['BONK'], error: 'Too many requests.' });
    expect(html).toContain('BONK');
    expect(html).toContain('Showing data from');
  });
});

describe('old data served as a successful answer', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  const answerWithAge = (age: string) => {
    vi.useFakeTimers({ now });
    vi.stubGlobal('fetch', async () => Response.json({ tokens: [] }, { headers: { age } }));
    return readAged('/api/market/tokens');
  };

  it('dates the data by its age and marks it once it is older than usual', async () => {
    expect(await answerWithAge('50')).toEqual({ json: { tokens: [] }, loadedAt: now - 50_000, stale: true });
    expect(await answerWithAge('9')).toMatchObject({ loadedAt: now - 9_000, stale: false });
  });

  it('shows the time of the data in a block and in a counter without any failure', async () => {
    const { loadedAt, stale } = await answerWithAge('50');
    const load: Load<string> = { data: 'BONK', error: '', loadedAt, stale, retry: () => {} };
    const time = new Date(loadedAt).toLocaleTimeString('en-US');
    const block = renderToStaticMarkup(<Block title="Live Radar" load={load}>{(d) => <p>{d}</p>}</Block>);
    expect(block).toContain(`Showing data from ${time}`);
    expect(block).not.toContain('role="alert"');
    const counter = renderToStaticMarkup(<Counter name="Market volume" load={load}>{(d) => d}</Counter>);
    expect(counter).toContain(time);
    expect(renderToStaticMarkup(<Counter name="Market volume" load={{ ...load, stale: false }}>{(d) => d}</Counter>)).not.toContain(time);
  });
});

describe('protocol figures', () => {
  const figures = { voyages: 3, passengers: 2, volumeUsdc: '1500000' };

  it('opens the transactions of the program when its address is known', () => {
    expect(renderToStaticMarkup(<ProtocolFigures {...figures} program="Prog" />)).toContain('href="https://solscan.io/account/Prog"');
    expect(renderToStaticMarkup(<ProtocolFigures {...figures} />)).toBe('$1.50 traded · voyages: 3 · passengers: 2');
  });
});

describe('/how', () => {
  it('states every limit of the lock', () => {
    const html = renderToStaticMarkup(<HowScreen />);
    for (const part of ['second wallet', 'did not lock', 'freeze or pause', 'replace the program', 'until January 6']) {
      expect(html).toContain(part);
    }
  });

  it('writes the terms in whole dollars, as the story does', () => {
    expect(TERMS.slice(0, 2)).toEqual([['A captain locks', '$10 to $500'], ['A seat', 'from $1']]);
  });

  it('tells one voyage and says that its numbers are made up', () => {
    const html = renderToStaticMarkup(<HowScreen />);
    expect(html).toContain('An example, not a real voyage: the numbers are made up.');
    for (const stop of ['Open sea', 'Lock', 'Board', 'Horn', 'Crew', 'Captain']) expect(html).toContain(`>${stop}</button>`);
    expect(html).toContain('aria-valuetext="');
    expect(html).not.toContain('Demo data');
  });

  const load = { data: undefined, error: '', loadedAt: now, stale: false, retry: () => {} };
  const counted = (over: object) => renderToStaticMarkup(<ShipsNow load={{ ...load, ...over }} now={now} />);
  const fleet = {
    skew: 0,
    voyages: [voyage(), voyage({ pda: 'b' }), voyage({ pda: 'c', hornAt: at(-5) }), voyage({ pda: 'd', closedAt: at(-1) })],
  };

  it('counts the locked ships apart from those after the horn and leaves out the closed', () => {
    const html = counted({ data: fleet });
    expect(html).toContain('<p class="how-sum">2</p>');
    expect(html).toContain('the crew goes first</dt><dd>1</dd>');
    expect(html).toContain('the captain can leave</dt><dd>0</dd>');
    expect(html).not.toContain('Showing data from');
  });

  it('never shows a number it has not read', () => {
    expect(counted({})).toContain('Loading…');
    const failed = counted({ error: 'The list is off.' });
    expect(failed).toContain('The list is off.');
    expect(failed).toContain('Retry');
    for (const html of [counted({}), failed]) expect(html).not.toContain('how-sum');
    expect(counted({ data: { skew: 0, voyages: [] } })).toContain('No voyage is locked right now');
  });

  it('says how old the numbers are once the list stops answering', () => {
    for (const over of [{ stale: true }, { error: 'The list is off.' }]) {
      const html = counted({ data: fleet, ...over });
      expect(html).toContain('Showing data from');
      expect(html).toContain('<p class="how-sum">2</p>');
    }
  });
});
