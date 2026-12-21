/** Round axis steps (1, 2 or 5 × 10ⁿ) with four or five gridlines. */
export function niceScale(value: number) {
  if (value <= 0) return { top: 0, ticks: [0] }
  const rough = value / 4
  const power = 10 ** Math.floor(Math.log10(rough))
  const step = ([1, 2, 5, 10].find((candidate) => candidate * power >= rough) ?? 10) * power
  const top = Math.ceil(value / step) * step
  return { top, ticks: Array.from({ length: Math.round(top / step) + 1 }, (_, index) => index * step) }
}

/** A bar with its top corners rounded. */
export function barPath(x: number, top: number, width: number, height: number, radius: number) {
  if (height <= 0) return ''
  const r = Math.min(radius, height)
  return `M${x},${top + height}V${top + r}Q${x},${top} ${x + r},${top}H${x + width - r}Q${x + width},${top} ${x + width},${top + r}V${top + height}Z`
}
