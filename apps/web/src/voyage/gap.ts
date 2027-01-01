import type { ISeriesPrimitive, SeriesAttachedParameter, Time } from 'lightweight-charts';

const WIDTH = 20;
const STRIPE = 9;

/** The distance between what the captain paid and the price now, hatched at the edge of the chart. */
export function priceGap(prices: () => { now?: number; paid?: number; ink: string; paper: string }): ISeriesPrimitive<Time> {
  let host: SeriesAttachedParameter<Time> | undefined;
  const y = (price: number | undefined) => (price === undefined ? null : host?.series.priceToCoordinate(price) ?? null);
  const renderer: ReturnType<NonNullable<ReturnType<NonNullable<ISeriesPrimitive<Time>['paneViews']>>[number]>['renderer']> = {
    draw: (target) => target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const { now, paid, ink, paper } = prices();
      const [a, b] = [y(now), y(paid)];
      if (a === null || b === null) return;
      const [top, height, left] = [Math.min(a, b), Math.abs(a - b), mediaSize.width - WIDTH];
      ctx.save();
      ctx.beginPath();
      ctx.rect(left, top, WIDTH, height);
      ctx.clip();
      ctx.fillStyle = paper;
      ctx.fillRect(left, top, WIDTH, height);
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4;
      for (let at = top - WIDTH; at < top + height + WIDTH; at += STRIPE) {
        ctx.beginPath();
        ctx.moveTo(left - 2, at + WIDTH / 2);
        ctx.lineTo(left + WIDTH + 2, at - WIDTH / 2);
        ctx.stroke();
      }
      ctx.restore();
    }),
  };
  const view = { renderer: () => renderer };
  return { attached: (to) => { host = to; }, detached: () => { host = undefined; }, paneViews: () => [view] };
}
