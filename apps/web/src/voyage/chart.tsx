'use client';

import {
  CandlestickSeries, createChart, createSeriesMarkers, LineStyle,
  type AutoscaleInfo, type IPriceLine, type PriceLineOptions, type UTCTimestamp,
} from 'lightweight-charts';
import { useEffect, useRef } from 'react';
import { z } from 'zod';
import { price } from '../shared/dazzle/words';
import { priceGap } from './gap';

const candleList = z.object({
  candles: z.array(z.object({ t: z.number(), o: z.number(), h: z.number(), l: z.number(), c: z.number() })),
});
export type Candle = z.infer<typeof candleList>['candles'][number];
const CANDLE_SECS = 300;

export function parseCandles(json: unknown): Candle[] {
  const parsed = candleList.safeParse(json);
  if (!parsed.success) throw new Error('The market sent data we cannot read.');
  return parsed.data.candles;
}

export interface Mark { at: string; text: string }

/** Marks on the candles they fall into, in the order of time; those older than the chart are left out. */
export function placeMarks(marks: Mark[], candles: Candle[]): { time: number; text: string }[] {
  const first = candles[0]?.t ?? Infinity;
  return marks
    .map((m) => ({ time: Math.floor(Date.parse(m.at) / 1000 / CANDLE_SECS) * CANDLE_SECS, text: m.text }))
    .filter((m) => m.time >= first)
    .sort((a, b) => a.time - b.time);
}

/** Keeps the price of the captain in sight, however far the candles have gone from it. */
export function withPaid<T extends { priceRange: { minValue: number; maxValue: number } | null }>(seen: T | null, paid: number | undefined): T | null {
  if (!seen?.priceRange || paid === undefined) return seen;
  const { minValue, maxValue } = seen.priceRange;
  return { ...seen, priceRange: { minValue: Math.min(minValue, paid), maxValue: Math.max(maxValue, paid) } };
}

/** `paid` is what the captain paid for a token. At `night` the page under the chart is dark. */
export function Chart({ candles, marks, paid, night = false }: { candles: Candle[]; marks: Mark[]; paid?: number; night?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const drawn = useRef<(candles: Candle[], marks: Mark[], paid: number | undefined) => void>(undefined);
  // One chart for the life of the block: making it anew would throw away the zoom and the scroll of the reader.
  useEffect(() => {
    const chart = createChart(box.current!, {
      autoSize: true,
      grid: { vertLines: { visible: false }, horzLines: { visible: false } },
      rightPriceScale: { borderVisible: false, entireTextOnly: true, scaleMargins: { top: 0.16, bottom: 0.08 } },
      timeScale: { timeVisible: true, rightOffset: 4 },
    });
    let gap = { ink: '', paper: '', now: undefined as number | undefined, paid: undefined as number | undefined };
    const series = chart.addSeries(CandlestickSeries, {
      lastValueVisible: false, priceLineVisible: false,
      autoscaleInfoProvider: (own: () => AutoscaleInfo | null) => withPaid(own(), gap.paid),
      // Token prices are often far below a cent.
      priceFormat: { type: 'custom', minMove: 0.00000001, formatter: price },
    });
    series.attachPrimitive(priceGap(() => gap));
    const markers = createSeriesMarkers(series);
    const lines = { paid: undefined as IPriceLine | undefined, now: undefined as IPriceLine | undefined };
    let fitted = false;
    drawn.current = (data, at, captain) => {
      // Read each time: day and night have different paints.
      const style = getComputedStyle(box.current!);
      const paint = (name: string) => style.getPropertyValue(`--chart-${name}`).trim();
      const [ink, page, paper, up, on] = ['ink', 'page', 'paper', 'up', 'on'].map(paint) as [string, string, string, string, string];
      gap = { ink, paper, now: data.at(-1)?.c, paid: captain };
      chart.applyOptions({
        layout: { background: { color: 'transparent' }, textColor: ink, fontSize: 13, fontFamily: style.fontFamily },
        timeScale: { borderColor: ink },
        crosshair: { vertLine: { color: ink, labelBackgroundColor: page }, horzLine: { color: ink, labelBackgroundColor: page } },
      });
      // A rising candle is solid, a falling one is hollow: the color alone never tells them apart.
      series.applyOptions({
        upColor: up, wickUpColor: up, borderUpColor: up, downColor: page, wickDownColor: ink, borderDownColor: ink,
      });
      series.setData(data.map((c) => ({ time: c.t as UTCTimestamp, open: c.o, high: c.h, low: c.l, close: c.c })));
      markers.setMarkers(placeMarks(at, data).map((m) => ({
        time: m.time as UTCTimestamp, text: m.text, position: 'aboveBar' as const, shape: 'arrowDown' as const, color: ink,
      })));
      const line = (name: 'paid' | 'now', value: number | undefined, look: Partial<PriceLineOptions>) => {
        if (lines[name]) series.removePriceLine(lines[name]);
        lines[name] = value === undefined ? undefined : series.createPriceLine({ price: value, color: ink, lineStyle: LineStyle.Solid, ...look });
      };
      line('paid', captain, { title: 'captain paid', lineWidth: 2, axisLabelColor: paper, axisLabelTextColor: on });
      line('now', gap.now, { title: 'now', lineVisible: false, axisLabelColor: ink, axisLabelTextColor: page });
      if (!fitted && data.length) {
        chart.timeScale().fitContent();
        fitted = true;
      }
    };
    return () => chart.remove();
  }, []);
  useEffect(() => drawn.current!(candles, marks, paid), [candles, marks, paid, night]);
  return (
    <>
      {/* A group, not an image: the chart library puts its logo link inside, and an image hides what it holds. */}
      <div ref={box} className="candles" role="group" aria-label="Price chart, 5 minute candles" />
      <ul aria-label="Marks on the chart" className="marks small">
        {marks.map((m) => <li key={`${m.at}${m.text}`}>{m.text} · {new Date(m.at).toLocaleTimeString('en-US')}</li>)}
      </ul>
    </>
  );
}
