'use client';

import { CandlestickSeries, createChart, createSeriesMarkers, type UTCTimestamp } from 'lightweight-charts';
import { useEffect, useRef } from 'react';
import { z } from 'zod';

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

export function Chart({ candles, marks }: { candles: Candle[]; marks: Mark[] }) {
  const box = useRef<HTMLDivElement>(null);
  const drawn = useRef<(candles: Candle[], marks: Mark[]) => void>(undefined);
  // One chart for the life of the block: making it anew would throw away the zoom and the scroll of the reader.
  useEffect(() => {
    const style = getComputedStyle(document.documentElement);
    const color = (name: string) => style.getPropertyValue(`--color-${name}`).trim();
    const line = { color: color('line') };
    const chart = createChart(box.current!, {
      autoSize: true,
      layout: { background: { color: 'transparent' }, textColor: color('muted') },
      grid: { vertLines: line, horzLines: line },
      timeScale: { timeVisible: true },
    });
    const series = chart.addSeries(CandlestickSeries, {
      upColor: color('ok'), wickUpColor: color('ok'), downColor: color('danger'), wickDownColor: color('danger'), borderVisible: false,
      // Token prices are often far below a cent.
      priceFormat: { type: 'price', precision: 8, minMove: 0.00000001 },
    });
    const markers = createSeriesMarkers(series);
    let fitted = false;
    drawn.current = (data, at) => {
      series.setData(data.map((c) => ({ time: c.t as UTCTimestamp, open: c.o, high: c.h, low: c.l, close: c.c })));
      markers.setMarkers(placeMarks(at, data).map((m) => ({
        time: m.time as UTCTimestamp, text: m.text, position: 'aboveBar' as const, shape: 'arrowDown' as const, color: color('accent'),
      })));
      if (!fitted && data.length) {
        chart.timeScale().fitContent();
        fitted = true;
      }
    };
    return () => chart.remove();
  }, []);
  useEffect(() => drawn.current!(candles, marks), [candles, marks]);
  return (
    <>
      {/* A group, not an image: the chart library puts its logo link inside, and an image hides what it holds. */}
      <div ref={box} className="h-72 w-full" role="group" aria-label="Price chart, 5 minute candles" />
      <ul aria-label="Marks on the chart" className="mt-2 text-sm text-muted">
        {marks.map((m) => <li key={`${m.at}${m.text}`}>{m.text} · {new Date(m.at).toLocaleTimeString('en-US')}</li>)}
      </ul>
    </>
  );
}
