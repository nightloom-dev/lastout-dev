import type { CSSProperties } from 'react'

/**
 * Outlines of the seven letters of the wordmark: Anybody, width 150, weight 900
 * (SIL Open Font License), cap height scaled to 100.
 */
export const LETTERS = [
  { char: 'L', width: 107.7, path: 'M0 100H107.7V73.2H41.9V0H0Z' },
  { char: 'A', width: 162.7, path: 'M0 100H43.7L53.5 80.4H109.3L119 100H162.7L108.7 -0.1H54.1ZM64.4 55.1 81.4 20.6H81.6L98.6 55.1Z' },
  { char: 'S', width: 145.5, path: 'M74.1 100.4Q106.1 100.4 125.8 92.4Q145.5 84.4 145.5 65.2Q145.5 51.6 132.8 45.7Q120.2 39.9 86.2 37.6Q68.2 36.6 53.9 35.5Q39.7 34.4 39.7 31.7Q39.7 29.2 49.3 27.4Q58.8 25.6 72 25.6Q83.4 25.6 93.5 28.1Q103.6 30.7 103.6 35.1H145.5Q145.5 16.6 125 7.8Q104.4 -1 72.6 -1Q40.7 -1 20.4 7Q0.1 15.1 0.1 33.5Q0.1 47.9 13.5 54.1Q26.8 60.4 57.9 62.2Q77.3 63.4 91.2 64.3Q105 65.2 105 68.4Q105 71.1 95.5 72.4Q85.9 73.8 73.6 73.8Q61.2 73.8 51.5 71.2Q41.8 68.6 41.8 64.2H0Q0 83.1 20.1 91.8Q40.1 100.4 74.1 100.4Z' },
  { char: 'T', width: 139.6, path: 'M48.9 100H90.8V26.8H139.6V0H0V26.8H48.9Z' },
  { char: 'O', width: 155.1, path: 'M77.5 101.2Q111.8 101.2 133.5 88.2Q155.1 75.1 155.1 50.1Q155.1 24.9 133.5 11.9Q111.8 -1 77.5 -1Q43.1 -1 21.6 11.8Q0 24.7 0 50.1Q0 75.1 21.6 88.2Q43.3 101.2 77.5 101.2ZM77.5 74.4Q61.6 74.4 51.8 68.2Q41.9 62.1 41.9 50.1Q41.9 37.9 51.8 31.9Q61.6 25.8 77.5 25.8Q93.5 25.8 103.3 31.9Q113.2 37.9 113.2 50.1Q113.2 62.1 103.3 68.2Q93.5 74.4 77.5 74.4Z' },
  { char: 'U', width: 147.0, path: 'M73.5 100.4Q109.9 100.4 128.4 88.8Q147 77.2 147 49.5V0H105V46.1Q105 60.9 97.8 67.3Q90.7 73.6 73.5 73.6Q56.3 73.6 49.1 67.2Q41.9 60.7 41.9 46.1V0H0V49.5Q0 77.2 18.5 88.8Q37 100.4 73.5 100.4Z' },
  { char: 'T', width: 139.6, path: 'M48.9 100H90.8V26.8H139.6V0H0V26.8H48.9Z' },
] as const

/** A ship's name in a list. Long ones get smaller letters, because their width already says something: the time. */
export const nameStyle = (symbol: string, width: number) => ({ fontStretch: `${width.toFixed(0)}%`, '--fit': Math.min(1, 4.75 / symbol.length).toFixed(3) }) as CSSProperties
