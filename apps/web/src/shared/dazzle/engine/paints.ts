/**
 * The paint locker. Every colour the engine can put on a ship.
 * These are numbers for the shaders and canvases, which cannot read CSS variables.
 * An interface token of the same name must hold the same value.
 */
export const PAINT = {
  ink: '#14181C',
  white: '#F7F9F8',
  blue: '#1F4E8C',
  pink: '#B98AA6',
  blush: '#E3C3CF',
  fog: '#B9C7C9',
  red: '#C93A24',
  night: '#10252E',
  hullNight: '#0A181E',
  lamp: '#FFC864',
  /** A lamp about to go out. */
  lampDim: '#D99A3C',
  /** An empty window at night. */
  glass: '#15303A',
  /** The visitor's own windows. */
  yours: '#FF9EC4',
} as const

export type PaintName = keyof typeof PAINT

/** Paints a pattern may use on a hull. Red is missing on purpose: it only ever means danger. */
export const HULL_PAINTS = ['ink', 'white', 'blue', 'pink', 'blush'] as const

/** Index order shared with the shader's uPaint array. */
export const PAINT_ORDER: PaintName[] = ['ink', 'white', 'blue', 'pink', 'blush', 'fog', 'red', 'lamp']

export function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

/** WCAG contrast between two paints, 1 to 21. */
export function contrast(a: string, b: string): number {
  const light = (hex: string) => {
    const linear = (v: number) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))
    const [r, g, bl] = rgb(hex)
    return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(bl)
  }
  const [la, lb] = [light(a), light(b)]
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}
