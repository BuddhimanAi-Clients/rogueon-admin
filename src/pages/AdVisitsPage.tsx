import { useEffect, useRef, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { AlertTriangle, Info } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { BarList } from '../components/BarList'
import { PeriodPicker } from '../components/PeriodPicker'
import { apiRequest } from '../lib/api'
import { barPath, niceScale } from '../lib/chart'
import { MAX_PERIOD_DAYS, count, daysBetween, formatDay, percent, presetRange, rs, shopToday } from '../lib/reports'
import { AUDIENCES, SOURCE_LABELS, campaignName, type Audience, type AudienceText, type VisitDay, type VisitReport } from '../lib/visits'

const moment = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kathmandu' })

export const AdVisitsPage = () => <VisitsPage key="ads" audience="ads" />
export const DmVisitsPage = () => <VisitsPage key="dm" audience="dm" />

/** One page for both: people from our ads, or from the links in our Instagram messages. */
function VisitsPage({ audience }: { audience: Audience }) {
  const [params, setParams] = useSearchParams()
  const campaign = params.get('campaign') ?? ''
  const all = AUDIENCES[audience]
  const text: AudienceText = campaign ? { ...all, from: campaignName(campaign), inSentence: `from ${campaignName(campaign)}`, empty: `No visits from ${campaignName(campaign)} in this period.` } : all
  const pick = (tag: string) => setParams((current) => { const next = new URLSearchParams(current); if (tag) next.set('campaign', tag); else next.delete('campaign'); return next }, { replace: true })
  const today = shopToday()
  const fallback = presetRange('7d', today)
  const from = params.get('from') ?? fallback.from
  const to = params.get('to') ?? fallback.to
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to) && from <= to && daysBetween(from, to) <= MAX_PERIOD_DAYS
  const report = useQuery({
    queryKey: ['admin-visits', audience, from, to, campaign],
    queryFn: async () => (await apiRequest<{ data: VisitReport }>(`/api/v1/admin/visits?from=${from}&to=${to}${audience === 'dm' ? '&audience=dm' : ''}${campaign ? `&campaign=${encodeURIComponent(campaign)}` : ''}`)).data,
    enabled: valid,
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  })
  const data = report.data

  return <main className="admin-page reports-page">
    <header className="admin-page-head"><div><p>WEBSITE VISITORS</p><h1>{text.title}</h1><span>{text.intro}</span></div></header>
    <PeriodPicker from={from} to={to} today={today} valid={valid} onChange={(range) => setParams(campaign ? { ...range, campaign } : range, { replace: true })} />
    {!valid ? null : report.isPending ? <div className="admin-loading">Counting visits…</div> : !data ? <div className="admin-empty"><AlertTriangle /><h2>COULD NOT LOAD</h2><p>{report.error instanceof Error ? report.error.message : 'Try again.'}</p><button type="button" className="admin-secondary" onClick={() => report.refetch()}>Try again</button></div> : <div className={`report-body${report.isPlaceholderData ? ' stale' : ''}`} aria-busy={report.isPlaceholderData}>
      {(data.campaigns.some((row) => row.campaign !== null) || campaign) && <CampaignPicker data={data} chosen={campaign} audience={audience} onPick={pick} />}
      {!data.visits.ad && <div className="report-empty-note"><Info /><p><strong>{text.empty}</strong> {audience === 'dm' ? 'When someone opens rogueon.store/sale or rogueon.store/new from a message, it shows here within a minute.' : data.firstVisit ? `Counting started on ${moment.format(new Date(data.firstVisit))}.` : 'Counting starts with the first visit to the website.'}</p></div>}
      {(audience === 'ads' || data.visits.ad > 0) && <>
        <Figures data={data} text={text} />
        {!campaign && data.campaigns.length > 0 && <section className="report-card"><header><h2>{audience === 'dm' ? 'By link' : 'By ad'}</h2><span>Tap one to see only its visitors</span></header><Campaigns rows={data.campaigns} onPick={pick} /></section>}
        {audience === 'ads' ? <>
          <section className="report-card"><header><h2>Visits per day</h2><span>All website visits</span></header><VisitsChart days={data.series} text={text} /></section>
          <section className="report-grid two">
            <Steps data={data} text={text} />
            <article className="report-card"><header><h2>Where visits came from</h2><span>All website visits</span></header><BarList empty="No visits in this period." rows={data.sources.map((row) => ({ label: SOURCE_LABELS[row.source] ?? row.source, value: row.visits, text: count(row.visits) }))} /></article>
          </section>
        </> : <section className="report-grid two">
          {/* A few messages a day would be invisible next to all other visitors, so only they are drawn. */}
          <article className="report-card"><header><h2>Visits per day</h2><span>From DMs only</span></header><VisitsChart days={data.series.map((day) => ({ ...day, other: 0 }))} text={text} only /></article>
          <Steps data={data} text={text} />
        </section>}
        <section className="report-card"><header><h2>Products {text.visitors} looked at</h2><span>{data.products.length ? 'Most viewed first' : ''}</span></header><Products rows={data.products} text={text} /></section>
        <section className="report-card"><header><h2>Orders {text.inSentence}</h2><span>{data.orders.length ? 'Newest first' : ''}</span></header><Orders rows={data.orders} text={text} /></section>
      </>}
      <section className="report-card report-more"><Info /><p>{text.note}</p></section>
    </div>}
  </main>
}

function CampaignPicker({ data, chosen, audience, onPick }: { data: VisitReport; chosen: string; audience: Audience; onPick: (tag: string) => void }) {
  const tags = data.campaigns.flatMap((row) => row.campaign === null ? [] : [row.campaign])
  if (chosen && !tags.includes(chosen)) tags.push(chosen)
  return <section className="report-periods" aria-label={audience === 'dm' ? 'Link' : 'Ad'}>
    <div className="report-chips" role="group" aria-label={audience === 'dm' ? 'Show one link' : 'Show one ad'}>
      <button type="button" className={chosen ? undefined : 'on'} aria-pressed={!chosen} onClick={() => onPick('')}>{audience === 'dm' ? 'All links' : 'All ads'}</button>
      {tags.map((tag) => <button type="button" key={tag} className={chosen === tag ? 'on' : undefined} aria-pressed={chosen === tag} onClick={() => onPick(tag)}>{campaignName(tag)}</button>)}
    </div>
  </section>
}

function Campaigns({ rows, onPick }: { rows: VisitReport['campaigns']; onPick: (tag: string) => void }) {
  return <div className="report-table-wrap"><table className="report-table visit-table">
    <thead><tr><th>Campaign</th><th className="num">Visits</th><th className="num">Viewed a product</th><th className="num">Added to bag</th><th className="num">Checkout</th><th className="num">Orders</th><th className="num">Order value</th></tr></thead>
    <tbody>{rows.map((row) => <tr key={row.campaign ?? ''}>
      <td>{row.campaign === null ? <>{campaignName(null)}<small>Came back from an ad, before ads were told apart</small></> : <><button type="button" className="link-button" onClick={() => onPick(row.campaign!)}>{campaignName(row.campaign)}</button><small>{row.campaign}</small></>}</td>
      <td className="num">{count(row.visits)}</td><td className="num">{count(row.productViews)}</td><td className="num">{count(row.addToBag)}</td><td className="num">{count(row.checkout)}</td><td className="num">{count(row.orders)}</td><td className="num">{rs(row.orderValue)}</td>
    </tr>)}</tbody>
  </table></div>
}

const share = (part: number, whole: number) => (whole ? `${percent(part / whole)} of these visits` : 'No visits yet')

function steps({ visits, ad }: VisitReport) {
  return [['Visited', visits.ad], ['Viewed a product', ad.productViews], ['Added to bag', ad.addToBag], ['Went to checkout', ad.checkout], ['Ordered', ad.orders]]
    .map(([label, value]) => ({ label: String(label), value: Number(value), text: visits.ad ? `${count(Number(value))} · ${percent(Number(value) / visits.ad)}` : count(Number(value)) }))
}

function Steps({ data, text }: { data: VisitReport; text: AudienceText }) {
  return <article className="report-card visit-steps"><header><h2>How far {text.visitors} got</h2><span>Visits that reached each step</span></header><BarList keepZero empty="" rows={steps(data)} /></article>
}

function Figures({ data: { visits, ad }, text }: { data: VisitReport; text: AudienceText }) {
  return <section className="report-kpis visit-kpis" aria-label="Key numbers">
    <article className="kpi primary"><span>Visits {text.inSentence}</span><strong>{count(visits.ad)}</strong><small className="kpi-sub">of {count(visits.total)} website visit{visits.total === 1 ? '' : 's'}</small></article>
    <article className="kpi"><span>Added to bag</span><strong>{count(ad.addToBag)}</strong><small className="kpi-sub">{share(ad.addToBag, visits.ad)}</small></article>
    <article className="kpi"><span>Orders</span><strong>{count(ad.orders)}</strong><small className="kpi-sub">{ad.orders ? `${count(ad.paidOrders)} with payment confirmed` : share(0, visits.ad)}</small></article>
    <article className="kpi"><span>Order value</span><strong>{rs(ad.orderValue)}</strong><small className="kpi-sub">{rs(ad.paidValue)} with payment confirmed · without delivery</small></article>
  </section>
}

function VisitsChart({ days, text: { from, inSentence }, only = false }: { days: VisitDay[]; text: AudienceText; only?: boolean }) {
  const [tip, setTip] = useState<{ x: number; day: VisitDay } | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(1000)
  useEffect(() => { const node = box.current; if (!node) return; const observer = new ResizeObserver(([entry]) => { if (entry) setWidth(Math.max(280, Math.round(entry.contentRect.width))) }); observer.observe(node); return () => observer.disconnect() }, [])
  const max = Math.max(...days.map((day) => day.ad + day.other), 0)
  // Visits are whole numbers, so the smallest scale is 0 to 4.
  const { top, ticks } = niceScale(max ? Math.max(max, 4) : 0)
  const height = width < 600 ? 200 : 240
  const pad = { left: 40, right: 4, top: 12, bottom: 28 }
  const plotH = height - pad.top - pad.bottom
  const slot = (width - pad.left - pad.right) / days.length
  const barW = Math.max(1, Math.min(36, slot - Math.max(1, slot * 0.28)))
  const y = (value: number) => pad.top + plotH - (top ? (value / top) * plotH : 0)
  const labelEvery = Math.ceil(days.length / Math.max(3, Math.floor((width - pad.left) / 70)))
  return <div className="sales-chart" ref={box} onMouseLeave={() => setTip(null)}>
    {!only && <div className="chart-legend" aria-hidden="true"><span><i className="pos" />{from}</span><span><i className="web" />Everyone else</span></div>}
    {max === 0 && <p className="chart-empty">No visits in this period.</p>}
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Website visits per day ${inSentence}${only ? '' : ' and from everyone else'}`} width={width} height={height}>
      {ticks.map((tick) => <g key={tick}><line x1={pad.left} x2={width - pad.right} y1={y(tick)} y2={y(tick)} className="grid" /><text x={pad.left - 8} y={y(tick) + 4} className="axis" textAnchor="end">{count(tick)}</text></g>)}
      {days.map((day, index) => {
        const x = pad.left + slot * index
        const barX = x + (slot - barW) / 2
        const adTop = y(day.ad)
        const allTop = y(day.ad + day.other)
        const round = Math.min(4, barW / 2)
        const show = () => setTip({ x: ((x + slot / 2) / width) * 100, day })
        return <g key={day.key} className={tip?.day.key === day.key ? 'active' : undefined}>
          {day.ad > 0 && <path className="bar pos" d={barPath(barX, adTop, barW, y(0) - adTop, day.other ? 0 : round)} />}
          {day.other > 0 && <path className="bar web" d={barPath(barX, allTop, barW, Math.max(0, adTop - allTop - (day.ad ? 2 : 0)), round)} />}
          {index % labelEvery === 0 && <text x={x + slot / 2} y={height - 8} className="axis" textAnchor="middle">{formatDay(day.key, false)}</text>}
          <rect className="hit" x={x} y={pad.top} width={slot} height={plotH} onMouseEnter={show} onFocus={show} tabIndex={0} aria-label={`${formatDay(day.key)}: ${day.ad} ${inSentence}${only ? '' : `, ${day.other} other`}`} />
        </g>
      })}
      <line x1={pad.left} x2={width - pad.right} y1={y(0)} y2={y(0)} className="baseline" />
    </svg>
    {tip && <div className="chart-tip" style={{ left: `clamp(90px, ${tip.x}%, calc(100% - 90px))` }} role="status">
      <b>{formatDay(tip.day.key)}</b>
      <span><i className="pos" />{from}<em>{count(tip.day.ad)}</em></span>
      {!only && <><span><i className="web" />Everyone else<em>{count(tip.day.other)}</em></span>
      <span className="total">Total<em>{count(tip.day.ad + tip.day.other)}</em></span></>}
    </div>}
  </div>
}

function Products({ rows, text }: { rows: VisitReport['products']; text: AudienceText }) {
  if (!rows.length) return <p className="report-muted">No product views {text.inSentence} in this period.</p>
  return <div className="report-table-wrap"><table className="report-table visit-table">
    <thead><tr><th>Product</th><th className="num">Views</th><th className="num">Added to bag</th><th className="num">Pieces ordered</th></tr></thead>
    <tbody>{rows.map((row) => <tr key={row.productId}><td><Link to={`/products/${row.productId}`}>{row.name}</Link><small><span className="cat-chip">{row.category}</span></small></td><td className="num">{count(row.views)}</td><td className="num">{count(row.bags)}</td><td className="num">{count(row.sold)}</td></tr>)}</tbody>
  </table></div>
}

function Orders({ rows, text }: { rows: VisitReport['orders']; text: AudienceText }) {
  if (!rows.length) return <p className="report-muted">No orders {text.inSentence} in this period.</p>
  return <div className="report-table-wrap"><table className="report-table visit-table">
    <thead><tr><th>Order</th><th>Items</th><th>Payment</th><th className="num">Value</th></tr></thead>
    <tbody>{rows.map((row) => <tr key={row.id}><td><Link className="order-no" to={`/orders/${row.id}`}>{row.orderNumber}</Link><small>{moment.format(new Date(row.createdAt))}</small></td><td>{row.items.map((item, index) => <div key={index}>{item}</div>)}</td><td>{row.paid ? 'Confirmed' : <span className="warn">Not confirmed yet</span>}</td><td className="num">{rs(row.value)}</td></tr>)}</tbody>
  </table></div>
}
