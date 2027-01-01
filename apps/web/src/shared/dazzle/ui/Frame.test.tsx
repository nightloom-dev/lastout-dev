import type { ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Frame } from './Frame';

const render = (props: Partial<ComponentProps<typeof Frame>> = {}) => renderToStaticMarkup(
  <Frame className="ships" links={[{ to: '/me', name: 'Earnings', current: true }]} pier={<button type="button">Board</button>}
    wallet={(short) => <button type="button">{short ? 'Connect' : 'Connect wallet'}</button>} wallets={(what) => <p>Choose a wallet {what}</p>} {...props}>
    <h1>Your ships</h1>
  </Frame>,
);
const count = (html: string, part: string) => html.split(part).length - 1;

describe('the frame', () => {
  it('holds the picture in the only main of the page and what you can do beside it', () => {
    const html = render();
    expect(count(html, '<main')).toBe(1);
    expect(html).toContain('<main><h1>Your ships</h1></main>');
    expect(html).toMatch(/<aside class="pier" aria-label="What you can do"[^>]*><button type="button">Board<\/button><\/aside>/);
    expect(html).not.toContain('Choose a wallet');
  });

  it('lets whoever goes by keys past the picture first, by the name of the pier', () => {
    const html = render({ pierLabel: 'Your way out' });
    expect(html).toMatch(/^<div class="frame ships"><button type="button" class="slab skip">Skip to: Your way out<\/button>/);
    expect(html).toContain('aria-label="Your way out"');
  });

  it('has one wallet button', () => {
    expect(count(render(), '>Connect')).toBe(1);
  });

  it('says where the data come from only when the page tells it', () => {
    expect(render()).not.toContain('plate-label');
    expect(render({ plate: 'Sandbox' })).toContain('>Sandbox</p>');
    expect(render({ plate: 'Sandbox', bare: true })).not.toContain('Sandbox');
  });

  it('puts the alarm above everything and the notes under the picture', () => {
    const html = render({ alarm: <p>Horn</p>, notes: <p>Volume</p> });
    expect(html.indexOf('Horn')).toBeLessThan(html.indexOf('<header'));
    expect(html).toContain('</main><footer class="sea-notes"><p>Volume</p></footer>');
  });

  it('marks the night and the tone of the pier', () => {
    const html = render({ night: true, tone: 'yours' });
    expect(html).toContain('<div class="frame ships" data-night="true">');
    expect(html).toContain('data-tone="yours"');
  });
});
