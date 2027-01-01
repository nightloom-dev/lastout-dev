/** A canvas context that only writes down what it was asked to say. */
export function listening(): { ctx: CanvasRenderingContext2D; said: string[] } {
  const said: string[] = []
  const ctx = new Proxy(
    {},
    {
      get: (_, key) => {
        if (key === 'fillText') return (text: string) => said.push(text)
        if (key === 'measureText') return (text: string) => ({ width: text.length * 7 })
        return () => undefined
      },
      set: () => true,
    },
  ) as CanvasRenderingContext2D
  return { ctx, said }
}
