/** A canvas context that only writes down what it was asked to say. */
export function listening(): { ctx: CanvasRenderingContext2D; said: string[]; spans: [left: number, right: number][] } {
  const said: string[] = []
  /** Where each of the words lies across the canvas, in the order they were said. */
  const spans: [left: number, right: number][] = []
  const ctx = new Proxy(
    {},
    {
      get: (_, key) => {
        if (key === 'fillText') return (text: string, x: number) => {
          said.push(text)
          spans.push([x, x + text.length * 7])
        }
        if (key === 'measureText') return (text: string) => ({ width: text.length * 7 })
        return () => undefined
      },
      set: () => true,
    },
  ) as CanvasRenderingContext2D
  return { ctx, said, spans }
}
