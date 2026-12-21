import { useEffect, useMemo, useRef, useState } from 'react'
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { AlertTriangle, ArrowDownRight, ArrowRight, ArrowUpRight, CalendarRange, Download, Info, Minus, PackageX, TrendingDown, Truck, Wallet } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { apiRequest } from '../lib/api'
import { PRESETS, change, count, daysBetween, downloadReport, formatDay, formatMonth, matchPreset, percent, periodLabel, presetRange, rs, rsShort, shopToday, type AttentionItem, type Point, type ReportOverview } from '../lib/reports'

const MAX_DAYS = 1100

export function ReportsPage() {
  const [params, setParams] = useSearchParams()
  const today = shopToday()
  const fallback = presetRange('30d', today)!
  const from = params.get('from') ?? fallback.from
  const to = params.get('to') ?? fallback.to
  const preset = matchPreset(from, to)
  const [customOpen, setCustomOpen] = useState(false)
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to) && from <= to && daysBetween(from, to) <= MAX_DAYS
  const report = useQuery({
    queryKey: ['admin-report', from, to],
    queryFn: async () => (await apiRequest<{ data: ReportOverview }>(`/api/v1/admin/reports?from=${from}&to=${to}`)).data,
    enabled: valid,
    placeholderData: keepPreviousData,
  })
  const download = useMutation({ mutationFn: () => downloadReport(from, to), onSuccess: () => toast.success('Excel report downloaded'), onError: (error) => toast.error(error instanceof Error ? error.message : 'Could not make the Excel file') })
  const setRange = (range: { from: string; to: string }) => { setParams({ from: range.from, to: range.to }, { replace: true }); setCustomOpen(false) }
  const chips = useRef<HTMLDivElement>(null)
  useEffect(() => { const node = chips.current; const on = node?.querySelector<HTMLElement>('.on'); if (node && on) node.scrollLeft = on.offsetLeft - node.offsetLeft - (node.clientWidth - on.offsetWidth) / 2 }, [preset, customOpen])
  const data = report.data
  const stale = report.isFetching && report.isPlaceholderData

  return <main className="admin-page reports-page">
    <header className="admin-page-head"><div><p>BUSINESS REPORTS</p><h1>REPORTS</h1><span>Sales, profit, stock and buying for any period. Download everything as one Excel file.</span></div>
      <div className="admin-head-actions"><button type="button" className="admin-primary" disabled={!valid || download.isPending} onClick={() => download.mutate()}><Download />{download.isPending ? 'Making the file…' : 'Download Excel'}</button></div>
    </header>

    <section className="report-periods" aria-label="Period">
      <div className="report-chips" role="group" aria-label="Quick periods" ref={chips}>
        {PRESETS.map((item) => <button type="button" key={item.id} className={preset === item.id && !customOpen ? 'on' : undefined} aria-pressed={preset === item.id && !customOpen} onClick={() => setRange(presetRange(item.id, today)!)}>{item.label}</button>)}
        <button type="button" className={!preset || customOpen ? 'on' : undefined} aria-pressed={!preset || customOpen} aria-expanded={customOpen} onClick={() => setCustomOpen((open) => !open)}><CalendarRange />Custom</button>
      </div>
      {(customOpen || !preset) && <CustomRange from={from} to={to} today={today} onApply={setRange} />}
      <p className="report-period-line">{valid ? <><b>{periodLabel(from, to)}</b><span>{daysBetween(from, to)} day{daysBetween(from, to) === 1 ? '' : 's'}{data ? <> · compared with {periodLabel(data.previousPeriod.from, data.previousPeriod.to)}</> : null}</span></> : <b className="report-error">Pick a start date on or before the end date, up to {MAX_DAYS} days.</b>}</p>
    </section>

    {!valid ? null : report.isPending ? <div className="admin-loading">Working out the numbers…</div> : report.isError || !data ? <div className="admin-empty"><AlertTriangle /><h2>COULD NOT LOAD</h2><p>{report.error instanceof Error ? report.error.message : 'Try again.'}</p><button type="button" className="admin-secondary" onClick={() => report.refetch()}>Try again</button></div> : <div className={`report-body${stale ? ' stale' : ''}`} aria-busy={stale}>
      {data.summary.transactions === 0 && <div className="report-empty-note"><Info /><p><strong>No sales in this period.</strong> Stock, buying and the lists below still show. Try a longer period.</p></div>}
      <CostNote data={data} />
      <Kpis data={data} />
      <section className="report-grid two">
        <article className="report-card wide"><header><h2>Sales over time</h2><span>{data.series.unit === 'day' ? 'Per day' : 'Per month'} · net sales</span></header><SalesChart points={data.series.points} unit={data.series.unit} /></article>
      </section>
      <section className="report-grid three">
        <article className="report-card"><header><h2>Website or shop</h2><span>Share of net sales</span></header><ChannelSplit data={data} /></article>
        <article className="report-card"><header><h2>How customers paid</h2><span>Money in</span></header><BarList rows={data.payments.filter((row) => row.amount > 0).map((row) => ({ label: row.label, value: row.amount, text: rs(row.amount) }))} empty="No payments in this period." /></article>
        <article className="report-card"><header><h2>Busiest days</h2><span>Net sales by weekday</span></header><BarList rows={data.weekdays.map((row) => ({ label: row.day, value: row.netSales, text: row.netSales ? rsShort(row.netSales) : '–', sub: row.transactions ? `${row.transactions} sale${row.transactions === 1 ? '' : 's'}` : undefined }))} empty="" keepZero /></article>
      </section>
      <Attention data={data} />
      <section className="report-card"><header><h2>Best-selling products</h2><span>{data.products.length ? `By net sales · top ${data.products.length}` : 'By net sales'}</span></header><ProductsTable rows={data.products} /></section>
      <section className="report-grid two">
        <article className="report-card"><header><h2>Categories</h2><span>Sales and stock</span></header><CategoriesTable rows={data.categories} /></article>
        <article className="report-card"><header><h2>Buying and stock</h2><span>From the factory, and on the shelf now</span></header><BuyingStock data={data} /></article>
      </section>
      <section className="report-grid two">
        <article className="report-card"><header><h2>Cashiers</h2><span>POS sales by staff</span></header><StaffTable data={data} /></article>
        <article className="report-card"><header><h2>Top customers</h2><span>Named customers and grouped walk-ins</span></header><CustomersTable data={data} /></article>
      </section>
      <section className="report-card report-more"><Info /><p>The Excel file also has every sale line, every website order and POS ticket, factory deliveries, supplier payments, PR giveaways, the stock log, cancellations and refunds, sales by hour, and stock with reorder advice for every colour and size.</p><button type="button" className="admin-secondary" disabled={download.isPending} onClick={() => download.mutate()}><Download />Download Excel</button></section>
    </div>}
  </main>
}

function CustomRange({ from, to, today, onApply }: { from: string; to: string; today: string; onApply: (range: { from: string; to: string }) => void }) {
  const [start, setStart] = useState(from)
  const [end, setEnd] = useState(to)
  const problem = !start || !end ? 'Choose both dates.' : start > end ? 'The start date is after the end date.' : daysBetween(start, end) > MAX_DAYS ? `Choose at most ${MAX_DAYS} days.` : null
  return <form className="report-custom" onSubmit={(event) => { event.preventDefault(); if (!problem) onApply({ from: start, to: end }) }}>
    <label><span>From</span><input type="date" value={start} max={today} onChange={(event) => setStart(event.target.value)} required /></label>
    <label><span>To</span><input type="date" value={end} min={start || undefined} max={today} onChange={(event) => setEnd(event.target.value)} required /></label>
    <button type="submit" className="admin-primary" disabled={Boolean(problem)}>Show</button>
    {problem && <small role="alert">{problem}</small>}
  </form>
}

function CostNote({ data }: { data: ReportOverview }) {
  const { costCoverage, salesWithoutCost } = data.summary
  const missing = data.attention.costMissing.count
  if (!missing && (costCoverage === null || costCoverage >= 1)) return null
  const first = data.attention.costMissing.items[0]
  return <div className="report-cost-note"><AlertTriangle aria-hidden="true" />
    <p><strong>{costCoverage === null ? 'Profit needs a cost for each item.' : `Profit covers ${percent(costCoverage)} of sales.`}</strong> {salesWithoutCost > 0 ? `${rs(salesWithoutCost)} of sales had no cost, so it is left out of profit rather than guessed. ` : ''}{missing} colour{missing === 1 ? '' : 's'}/size{missing === 1 ? '' : 's'} with sales or stock have no cost yet. Record factory deliveries in Purchasing, or type a <b>Cost</b> next to each variant on the product page.</p>
    {first && <Link className="admin-secondary" to={`/products/${first.productId}`}>Add costs<ArrowRight /></Link>}
  </div>
}

function Delta({ now, before, label, invert = false }: { now: number | null; before: number | null; label: string; invert?: boolean }) {
  const value = change(now, before)
  if (value === null) return <small className="kpi-delta flat"><Minus aria-hidden="true" />nothing {label} to compare</small>
  const good = invert ? value < 0 : value > 0
  const direction = Math.abs(value) < 0.005 ? 'flat' : good ? 'up' : 'down'
  const Icon = Math.abs(value) < 0.005 ? Minus : value > 0 ? ArrowUpRight : ArrowDownRight
  return <small className={`kpi-delta ${direction}`}><Icon aria-hidden="true" />{Math.abs(value) < 0.005 ? 'same as' : `${value > 0 ? '+' : '−'}${Math.abs(value * 100) >= 100 ? Math.round(Math.abs(value * 100)) : Math.abs(value * 100).toFixed(1)}% vs`} {label}</small>
}

function Kpis({ data }: { data: ReportOverview }) {
  const s = data.summary
  const p = data.previousPeriod.summary
  const label = 'before'
  return <section className="report-kpis" aria-label="Key numbers">
    <article className="kpi primary"><span>Net sales</span><strong>{rs(s.netSales)}</strong><Delta now={s.netSales} before={p.netSales} label={label} /><small className="kpi-sub">{rs(s.averagePerDay)} a day · web {rs(s.webSales)} · shop {rs(s.posSales)}</small></article>
    <article className="kpi"><span>Gross profit</span><strong>{s.costCoverage === null ? '–' : rs(s.grossProfit)}</strong>{s.costCoverage === null ? <small className="kpi-sub">Needs item costs</small> : <Delta now={s.grossProfit} before={p.grossProfit} label={label} />}<small className="kpi-sub">{s.margin === null ? 'No margin yet' : `${percent(s.margin, 1)} margin`}{s.costCoverage !== null && s.costCoverage < 1 ? ` · on ${percent(s.costCoverage)} of sales` : ''}</small></article>
    <article className="kpi"><span>Pieces sold</span><strong>{count(s.units)}</strong><Delta now={s.units} before={p.units} label={label} /><small className="kpi-sub">{count(s.webUnits)} online · {count(s.posUnits)} in shop</small></article>
    <article className="kpi"><span>Orders &amp; tickets</span><strong>{count(s.transactions)}</strong><Delta now={s.transactions} before={p.transactions} label={label} /><small className="kpi-sub">{s.webOrders} website · {s.posTickets} POS</small></article>
    <article className="kpi"><span>Average order</span><strong>{s.transactions ? rs(s.averageOrder) : '–'}</strong><Delta now={s.transactions ? s.averageOrder : null} before={p.transactions ? p.averageOrder : null} label={label} /><small className="kpi-sub">{s.transactions ? `${s.unitsPerTransaction.toFixed(1)} pieces per order` : 'No orders yet'}</small></article>
    <article className="kpi"><span>Discounts given</span><strong>{rs(s.discounts.total)}</strong><small className="kpi-sub">Offers {rsShort(s.discounts.offers)} · member {rsShort(s.discounts.member)} · till {rsShort(s.discounts.manual)}</small><small className="kpi-sub">{s.giveaways.units ? `+ ${s.giveaways.units} PR piece${s.giveaways.units === 1 ? '' : 's'} (${rs(s.giveaways.retailValue)})${s.giveaways.deliveryFee ? ` · courier ${rs(s.giveaways.deliveryFee)}` : ''}` : 'No PR giveaways'}</small></article>
  </section>
}

type Tip = { x: number; point: Point }
function SalesChart({ points, unit }: { points: Point[]; unit: 'day' | 'month' }) {
  const [tip, setTip] = useState<Tip | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(1000)
  useEffect(() => { const node = box.current; if (!node) return; const observer = new ResizeObserver(([entry]) => { if (entry) setWidth(Math.max(280, Math.round(entry.contentRect.width))) }); observer.observe(node); return () => observer.disconnect() }, [])
  const max = Math.max(...points.map((point) => point.total), 0)
  const { top: nice, ticks } = useMemo(() => niceScale(max), [max])
  if (!points.length) return null
  const height = width < 600 ? 200 : 260
  const pad = { left: 48, right: 4, top: 12, bottom: 28 }
  const plotW = width - pad.left - pad.right
  const plotH = height - pad.top - pad.bottom
  const slot = plotW / points.length
  const barW = Math.max(2, Math.min(36, slot - Math.max(2, slot * 0.28)))
  const y = (value: number) => pad.top + plotH - (nice ? (value / nice) * plotH : 0)
  const labelEvery = Math.ceil(points.length / Math.max(3, Math.floor(plotW / (unit === 'day' ? 70 : 76))))
  const name = (point: Point) => (unit === 'day' ? formatDay(point.key) : formatMonth(point.key))
  const short = (point: Point) => (unit === 'day' ? formatDay(point.key, false) : formatMonth(point.key))
  return <div className="sales-chart" ref={box} onMouseLeave={() => setTip(null)}>
    <div className="chart-legend" aria-hidden="true"><span><i className="web" />Website</span><span><i className="pos" />Shop (POS)</span></div>
    {max === 0 ? <p className="chart-empty">No sales in this period.</p> : null}
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Net sales ${unit === 'day' ? 'per day' : 'per month'}, website and shop`} width={width} height={height}>
      {ticks.map((tick) => <g key={tick}><line x1={pad.left} x2={width - pad.right} y1={y(tick)} y2={y(tick)} className="grid" /><text x={pad.left - 8} y={y(tick) + 4} className="axis" textAnchor="end">{axisLabel(tick, nice)}</text></g>)}
      {points.map((point, index) => {
        const x = pad.left + slot * index + (slot - barW) / 2
        const posTop = y(point.pos)
        const webTop = y(point.pos + point.web)
        const gap = point.pos > 0 && point.web > 0 ? 2 : 0
        const active = tip?.point.key === point.key
        return <g key={point.key} className={active ? 'active' : undefined}>
          {point.pos > 0 && <path className="bar pos" d={barPath(x, posTop, barW, y(0) - posTop, point.web > 0 ? 0 : Math.min(4, barW / 2))} />}
          {point.web > 0 && <path className="bar web" d={barPath(x, webTop, barW, Math.max(0, posTop - webTop - gap), Math.min(4, barW / 2))} />}
          {(index % labelEvery === 0) && <text x={x + barW / 2} y={height - 8} className="axis" textAnchor="middle">{short(point)}</text>}
          <rect className="hit" x={pad.left + slot * index} y={pad.top} width={slot} height={plotH} onMouseEnter={() => setTip({ x: ((pad.left + slot * index + slot / 2) / width) * 100, point })} onFocus={() => setTip({ x: ((pad.left + slot * index + slot / 2) / width) * 100, point })} tabIndex={0} aria-label={`${name(point)}: ${rs(point.total)}`} />
        </g>
      })}
      <line x1={pad.left} x2={width - pad.right} y1={y(0)} y2={y(0)} className="baseline" />
    </svg>
    {tip && <div className="chart-tip" style={{ left: `clamp(90px, ${tip.x}%, calc(100% - 90px))` }} role="status">
      <b>{name(tip.point)}</b>
      <span><i className="web" />Website<em>{rs(tip.point.web)}</em></span>
      <span><i className="pos" />Shop<em>{rs(tip.point.pos)}</em></span>
      <span className="total">Total<em>{rs(tip.point.total)}</em></span>
      <small>{tip.point.transactions} order{tip.point.transactions === 1 ? '' : 's'} · {tip.point.units} piece{tip.point.units === 1 ? '' : 's'}{tip.point.profit ? ` · profit ${rs(tip.point.profit)}` : ''}</small>
    </div>}
    <details className="chart-table"><summary>Show as a table</summary><div className="report-table-wrap"><table><thead><tr><th>{unit === 'day' ? 'Day' : 'Month'}</th><th>Website</th><th>Shop</th><th>Total</th><th>Orders</th><th>Pieces</th></tr></thead><tbody>{points.filter((point) => point.total > 0 || point.transactions > 0).map((point) => <tr key={point.key}><td>{name(point)}</td><td>{rs(point.web)}</td><td>{rs(point.pos)}</td><td><b>{rs(point.total)}</b></td><td>{point.transactions}</td><td>{point.units}</td></tr>)}</tbody></table></div></details>
  </div>
}

function axisLabel(value: number, top: number) {
  if (value === 0) return '0'
  if (top >= 100_000) return `${+(value / 100_000).toFixed(2)}L`
  if (top >= 1_000) return `${+(value / 1_000).toFixed(1)}K`
  return String(Math.round(value))
}

/** Round axis steps (1, 2 or 5 × 10ⁿ) with four or five gridlines. */
function niceScale(value: number) {
  if (value <= 0) return { top: 0, ticks: [0] }
  const rough = value / 4
  const power = 10 ** Math.floor(Math.log10(rough))
  const step = ([1, 2, 5, 10].find((candidate) => candidate * power >= rough) ?? 10) * power
  const top = Math.ceil(value / step) * step
  return { top, ticks: Array.from({ length: Math.round(top / step) + 1 }, (_, index) => index * step) }
}
function barPath(x: number, top: number, width: number, height: number, radius: number) {
  if (height <= 0) return ''
  const r = Math.min(radius, height)
  return `M${x},${top + height}V${top + r}Q${x},${top} ${x + r},${top}H${x + width - r}Q${x + width},${top} ${x + width},${top + r}V${top + height}Z`
}

function ChannelSplit({ data }: { data: ReportOverview }) {
  const { webSales, posSales, netSales, webOrders, posTickets } = data.summary
  if (netSales <= 0) return <p className="report-muted">No sales in this period.</p>
  const webShare = webSales / netSales
  return <div className="channel-split">
    <div className="split-track" role="img" aria-label={`Website ${percent(webShare)}, shop ${percent(1 - webShare)}`}>{webSales > 0 && <span className="web" style={{ flexGrow: webSales }} />}{posSales > 0 && <span className="pos" style={{ flexGrow: posSales }} />}</div>
    <dl>
      <div><dt><i className="web" />Website</dt><dd><b>{percent(webShare)}</b>{rs(webSales)} · {webOrders} order{webOrders === 1 ? '' : 's'}</dd></div>
      <div><dt><i className="pos" />Shop (POS)</dt><dd><b>{percent(1 - webShare)}</b>{rs(posSales)} · {posTickets} ticket{posTickets === 1 ? '' : 's'}</dd></div>
      {data.summary.shippingCharged > 0 && <div><dt><Truck aria-hidden="true" />Delivery charged</dt><dd>{rs(data.summary.shippingCharged)} (not in sales)</dd></div>}
    </dl>
  </div>
}

function BarList({ rows, empty, keepZero = false }: { rows: Array<{ label: string; value: number; text: string; sub?: string }>; empty: string; keepZero?: boolean }) {
  const shown = keepZero ? rows : rows.filter((row) => row.value > 0)
  const max = Math.max(...shown.map((row) => row.value), 0)
  if (!shown.length || (!keepZero && max === 0)) return <p className="report-muted">{empty}</p>
  return <ul className="bar-list">{shown.map((row) => <li key={row.label}><span className="bar-label">{row.label}{row.sub ? <small>{row.sub}</small> : null}</span><span className="bar-track"><span style={{ width: max ? `${Math.max(row.value > 0 ? 2 : 0, (row.value / max) * 100)}%` : '0%' }} /></span><b>{row.text}</b></li>)}</ul>
}

const coverText = (days: number | null) => (days === null ? '–' : days < 1 ? 'under a day' : days > 365 ? 'over a year' : `${Math.floor(days)} day${Math.floor(days) === 1 ? '' : 's'}`)

function ProductsTable({ rows }: { rows: ReportOverview['products'] }) {
  if (!rows.length) return <p className="report-muted">Nothing sold in this period.</p>
  return <div className="report-table-wrap"><table className="report-table">
    <thead><tr><th>Product</th><th className="num">Pieces</th><th className="num">Net sales</th><th className="num">Profit</th><th className="num">Margin</th><th className="num">Stock now</th><th className="num">Stock lasts</th></tr></thead>
    <tbody>{rows.map((row) => <tr key={row.productId ?? row.name}>
      <td>{row.productId ? <Link to={`/products/${row.productId}`}>{row.name}</Link> : row.name}<small><span className="cat-chip">{row.category}</span>{row.soldWeb ? ` ${row.soldWeb} online` : ''}{row.soldWeb && row.soldPos ? ' ·' : ''}{row.soldPos ? ` ${row.soldPos} in shop` : ''}</small></td>
      <td className="num">{row.units}</td>
      <td className="num"><b>{rs(row.netSales)}</b><span className="share-bar"><span style={{ width: `${Math.max(2, (row.share ?? 0) * 100)}%` }} /></span></td>
      <td className="num">{row.margin === null ? <span className="report-muted" title="No cost for these items">no cost</span> : rs(row.grossProfit)}</td>
      <td className="num">{percent(row.margin)}</td>
      <td className={`num${row.stockNow <= 0 ? ' danger' : ''}`}>{row.stockNow <= 0 ? 'Sold out' : row.stockNow}</td>
      <td className={`num${row.coverDays !== null && row.coverDays <= 14 ? ' warn' : ''}`}>{coverText(row.coverDays)}</td>
    </tr>)}</tbody>
  </table></div>
}

function CategoriesTable({ rows }: { rows: ReportOverview['categories'] }) {
  if (!rows.length) return <p className="report-muted">No categories with sales or stock.</p>
  return <div className="report-table-wrap"><table className="report-table">
    <thead><tr><th>Category</th><th className="num">Pieces</th><th className="num">Net sales</th><th className="num">Margin</th><th className="num">Sell-through</th><th className="num">Stock now</th></tr></thead>
    <tbody>{rows.map((row) => <tr key={row.name}><td>{row.name}</td><td className="num">{row.units}</td><td className="num"><b>{rs(row.netSales)}</b><span className="share-bar"><span style={{ width: `${Math.max(row.netSales > 0 ? 2 : 0, (row.share ?? 0) * 100)}%` }} /></span></td><td className="num">{percent(row.margin)}</td><td className="num" title="Pieces sold out of pieces available">{percent(row.sellThrough)}</td><td className="num">{row.stockNow}</td></tr>)}</tbody>
  </table></div>
}

function BuyingStock({ data }: { data: ReportOverview }) {
  const { purchases, stock } = data.summary
  return <dl className="report-facts">
    <div><dt><Truck aria-hidden="true" />Received from factory</dt><dd><b>{count(purchases.units)} pieces</b>{(purchases.value > 0 || purchases.rejected > 0) && <small className="plain">{[purchases.value ? `${rs(purchases.value)} landed cost` : '', purchases.rejected ? `${purchases.rejected} rejected` : ''].filter(Boolean).join(' · ')}</small>}</dd></div>
    <div><dt><Wallet aria-hidden="true" />Paid to suppliers</dt><dd><b>{rs(purchases.paidToSuppliers)}</b></dd></div>
    <div><dt>Pieces in stock now</dt><dd><b>{count(stock.units)}</b></dd></div>
    <div><dt>Stock value at selling price</dt><dd><b>{rs(stock.retailValue)}</b></dd></div>
    <div><dt>Stock value at cost</dt><dd><b>{stock.unitsWithoutCost >= stock.units && stock.units > 0 ? '–' : rs(stock.costValue)}</b>{stock.unitsWithoutCost ? <small>{stock.unitsWithoutCost >= stock.units ? 'No item has a cost yet' : `${count(stock.unitsWithoutCost)} pieces have no cost yet`}</small> : null}</dd></div>
    <div><dt>Cancelled website orders</dt><dd><b>{data.summary.cancelled.count}</b>{data.summary.cancelled.count ? ` · ${rs(data.summary.cancelled.value)}` : ''}</dd></div>
    <div><dt>Refunds paid back</dt><dd><b>{rs(data.summary.refunds.amount)}</b>{data.summary.refunds.count ? ` · ${data.summary.refunds.count}` : ''}</dd></div>
    {purchases.units === 0 && <p className="report-muted">No factory deliveries were recorded in this period. Record them in Purchasing to track buying and cost.</p>}
  </dl>
}

function StaffTable({ data }: { data: ReportOverview }) {
  if (!data.staff.length) return <p className="report-muted">No POS sales in this period.</p>
  return <div className="report-table-wrap"><table className="report-table"><thead><tr><th>Cashier</th><th className="num">Tickets</th><th className="num">Net sales</th><th className="num">Avg ticket</th><th className="num">Discounts</th><th className="num">PR</th></tr></thead>
    <tbody>{data.staff.map((row) => <tr key={row.name}><td>{row.name}</td><td className="num">{row.tickets}</td><td className="num"><b>{rs(row.netSales)}</b></td><td className="num">{rs(row.averageTicket)}</td><td className="num">{rs(row.discounts)}</td><td className="num">{row.prTickets ? `${row.prUnits} pc` : '–'}</td></tr>)}</tbody></table></div>
}

function CustomersTable({ data }: { data: ReportOverview }) {
  if (!data.customers.length) return <p className="report-muted">No customers in this period.</p>
  return <div className="report-table-wrap"><table className="report-table"><thead><tr><th>Customer</th><th className="num">Orders</th><th className="num">Pieces</th><th className="num">Spent</th></tr></thead>
    <tbody>{data.customers.map((row) => <tr key={`${row.name}|${row.phone}`}><td>{row.name}<small>{[row.phone, row.channels].filter(Boolean).join(' · ')}</small></td><td className="num">{row.orders}</td><td className="num">{row.units}</td><td className="num"><b>{rs(row.netSales)}</b></td></tr>)}</tbody></table></div>
}

function Attention({ data }: { data: ReportOverview }) {
  const { runningOut, soldOut, notSelling } = data.attention
  const days = data.settings.runningOutDays
  const item = (row: AttentionItem, detail: string) => <li key={row.variantId}><Link to={`/products/${row.productId}`}><span>{row.product}<small>{row.color} · {row.size}</small></span><em>{detail}</em></Link></li>
  return <section className="report-grid three attention">
    <article className="report-card attention-card"><header><h2><TrendingDown aria-hidden="true" />Running out</h2><b>{runningOut.count}</b></header><p>Less than {days} days of stock at this pace.</p>{runningOut.items.length ? <ul>{runningOut.items.map((row) => item(row, `${row.stockNow} left · ~${coverText(row.coverDays)}${row.reorder ? ` · order ${row.reorder}` : ''}`))}</ul> : <p className="report-muted">Nothing is running out.</p>}</article>
    <article className="report-card attention-card"><header><h2><PackageX aria-hidden="true" />Sold out, still wanted</h2><b>{soldOut.count}</b></header><p>Sold in this period and now at zero.</p>{soldOut.items.length ? <ul>{soldOut.items.map((row) => item(row, `${row.sold} sold${row.reorder ? ` · order ${row.reorder}` : ''}`))}</ul> : <p className="report-muted">No live item is sold out.</p>}</article>
    <article className="report-card attention-card"><header><h2><AlertTriangle aria-hidden="true" />Not selling</h2><b>{notSelling.count}</b></header><p>In stock, live, and not one sold in this period.</p>{notSelling.items.length ? <ul>{notSelling.items.map((row) => item(row, `${row.stockNow} in stock · ${rsShort(row.stockRetailValue)}`))}</ul> : <p className="report-muted">Everything in stock sold at least once.</p>}</article>
  </section>
}
