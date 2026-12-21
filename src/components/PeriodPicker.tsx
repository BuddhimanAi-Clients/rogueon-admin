import { useEffect, useRef, useState } from 'react'
import { CalendarRange } from 'lucide-react'
import { MAX_PERIOD_DAYS, PRESETS, daysBetween, matchPreset, periodLabel, presetRange } from '../lib/reports'

type Range = { from: string; to: string }

/** Quick periods and custom dates, shared by Reports and Ad visits. */
export function PeriodPicker({ from, to, today, valid, note, onChange }: Range & { today: string; valid: boolean; note?: string; onChange: (range: Range) => void }) {
  const preset = matchPreset(from, to)
  const [customOpen, setCustomOpen] = useState(false)
  const chips = useRef<HTMLDivElement>(null)
  useEffect(() => { const node = chips.current; const on = node?.querySelector<HTMLElement>('.on'); if (node && on) node.scrollLeft = on.offsetLeft - node.offsetLeft - (node.clientWidth - on.offsetWidth) / 2 }, [preset, customOpen])
  const setRange = (range: Range) => { onChange(range); setCustomOpen(false) }
  const days = valid ? daysBetween(from, to) : 0

  return <section className="report-periods" aria-label="Period">
    <div className="report-chips" role="group" aria-label="Quick periods" ref={chips}>
      {PRESETS.map((item) => <button type="button" key={item.id} className={preset === item.id && !customOpen ? 'on' : undefined} aria-pressed={preset === item.id && !customOpen} onClick={() => setRange(presetRange(item.id, today)!)}>{item.label}</button>)}
      <button type="button" className={!preset || customOpen ? 'on' : undefined} aria-pressed={!preset || customOpen} aria-expanded={customOpen} onClick={() => setCustomOpen((open) => !open)}><CalendarRange />Custom</button>
    </div>
    {(customOpen || !preset) && <CustomRange from={from} to={to} today={today} onApply={setRange} />}
    <p className="report-period-line">{valid ? <><b>{periodLabel(from, to)}</b><span>{days} day{days === 1 ? '' : 's'}{note ? ` · ${note}` : ''}</span></> : <b className="report-error">Pick a start date on or before the end date, up to {MAX_PERIOD_DAYS} days.</b>}</p>
  </section>
}

function CustomRange({ from, to, today, onApply }: { from: string; to: string; today: string; onApply: (range: { from: string; to: string }) => void }) {
  const [start, setStart] = useState(from)
  const [end, setEnd] = useState(to)
  const problem = !start || !end ? 'Choose both dates.' : start > end ? 'The start date is after the end date.' : daysBetween(start, end) > MAX_PERIOD_DAYS ? `Choose at most ${MAX_PERIOD_DAYS} days.` : null
  return <form className="report-custom" onSubmit={(event) => { event.preventDefault(); if (!problem) onApply({ from: start, to: end }) }}>
    <label><span>From</span><input type="date" value={start} max={today} onChange={(event) => setStart(event.target.value)} required /></label>
    <label><span>To</span><input type="date" value={end} min={start || undefined} max={today} onChange={(event) => setEnd(event.target.value)} required /></label>
    <button type="submit" className="admin-primary" disabled={Boolean(problem)}>Show</button>
    {problem && <small role="alert">{problem}</small>}
  </form>
}
