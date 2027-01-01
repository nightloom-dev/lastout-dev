/**
 * Words as wide as the space they are given.
 *
 * Nothing is scaled and nothing is spaced out: the typeface has a width axis
 * from 50 to 150, so every line gets the letters it needs to end exactly at the
 * edge. This is the same rule as on the clock: less room, narrower letters.
 */

/** Cap height of Anybody, in em. */
export const CAP = 0.675
export const NARROW = 50
const WIDE = 150

/** Width of a line in em when set in letters of a given width. */
export type Ruler = (text: string, stretch: number) => number

export interface Block {
  lines: string[]
  /** Font size, px. The same for every line. */
  size: number
  /** Letter width of each line, percent. */
  stretch: number[]
}

export interface Box {
  width: number
  height: number
  /** Between two lines, px. */
  gap: number
}

/**
 * Breaks a phrase and sets it.
 *
 * cover     the break that fills most of the height: a wall
 * letters   the break with the tallest letters whose lines all reach the edge
 */
export function fitBlock(ruler: Ruler, splits: readonly (readonly string[])[], box: Box, choose: 'cover' | 'letters'): Block {
  let best: { lines: readonly string[]; size: number; score: number } | null = null
  for (const lines of splits) {
    const n = lines.length
    const tall = (box.height - box.gap * (n - 1)) / n / CAP
    const size = Math.max(1, Math.min(tall, box.width / Math.max(...lines.map((l) => ruler(l, NARROW)))))
    const reach = Math.min(1, ...lines.map((l) => (ruler(l, WIDE) * size) / box.width))
    const score = choose === 'cover' ? size * n : size * reach
    if (!best || score > best.score * 1.004) best = { lines, size, score }
  }
  const { lines, size } = best!
  return { lines: [...lines], size, stretch: lines.map((l) => widthFor(ruler, l, box.width / size)) }
}

/** The widest letters with which a line still fits, percent. */
function widthFor(ruler: Ruler, line: string, room: number): number {
  let lo = NARROW
  let hi = WIDE
  if (ruler(line, hi) <= room) return hi
  for (let n = 0; n < 11; n++) {
    const mid = (lo + hi) / 2
    if (ruler(line, mid) > room) hi = mid
    else lo = mid
  }
  return lo
}

/** A ruler that asks the browser. The host has to be in the document. */
export function rulerIn(host: HTMLElement): { ruler: Ruler; done: () => void } {
  // Shut in a box without a size: letters this big must not stretch the page, even for a moment.
  const box = document.createElement('span')
  box.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;contain:strict;visibility:hidden'
  const probe = document.createElement('span')
  probe.className = 'fit-line'
  probe.style.fontSize = '100px'
  box.append(probe)
  host.append(box)
  return {
    ruler: (text, stretch) => {
      probe.textContent = text
      probe.style.fontStretch = `${stretch}%`
      return probe.getBoundingClientRect().width / 100
    },
    done: () => box.remove(),
  }
}
