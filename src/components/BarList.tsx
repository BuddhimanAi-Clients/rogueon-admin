/** Labelled horizontal bars, longest first as given. */
export function BarList({ rows, empty, keepZero = false }: { rows: Array<{ label: string; value: number; text: string; sub?: string }>; empty: string; keepZero?: boolean }) {
  const shown = keepZero ? rows : rows.filter((row) => row.value > 0)
  const max = Math.max(...shown.map((row) => row.value), 0)
  if (!shown.length || (!keepZero && max === 0)) return <p className="report-muted">{empty}</p>
  return <ul className="bar-list">{shown.map((row) => <li key={row.label}><span className="bar-label">{row.label}{row.sub ? <small>{row.sub}</small> : null}</span><span className="bar-track"><span style={{ width: max ? `${Math.max(row.value > 0 ? 2 : 0, (row.value / max) * 100)}%` : '0%' }} /></span><b>{row.text}</b></li>)}</ul>
}
