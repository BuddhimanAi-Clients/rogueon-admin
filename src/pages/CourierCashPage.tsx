import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Check, HandCoins, Undo2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { apiRequest } from '../lib/api'
import { LIVE } from '../lib/live'
import type { CourierCash } from '../types/admin'
import '../courier-cash.css'

const rs = (value: number) => `Rs. ${value.toLocaleString('en-IN')}`
const orders = (count: number) => `${count} ${count === 1 ? 'order' : 'orders'}`
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

/** Cash customers paid the courier on delivery, until the store has it. */
export function CourierCashPage() {
  const client = useQueryClient()
  const [view, setView] = useState<'due' | 'received'>('due')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const cash = useQuery({ queryKey: ['courier-cash', view], queryFn: () => apiRequest<CourierCash>(`/api/v1/admin/courier-cash?view=${view}`), ...LIVE })
  const mark = useMutation({
    mutationFn: (input: { orderIds: string[]; received: boolean; amount: number }) => apiRequest('/api/v1/admin/courier-cash', { method: 'PATCH', body: JSON.stringify({ orderIds: input.orderIds, received: input.received }) }),
    onSuccess: (_, input) => {
      setPicked(new Set())
      if (input.received) toast.success(`${rs(input.amount)} marked as received`, { action: { label: 'Undo', onClick: () => mark.mutate({ ...input, received: false }) } })
      else toast.success(`${rs(input.amount)} moved back to waiting`)
    },
    onError: (error: Error) => toast.error(error.message),
    onSettled: () => { void client.invalidateQueries({ queryKey: ['courier-cash'] }); void client.invalidateQueries({ queryKey: ['admin-order'] }) },
  })
  const rows = cash.data?.data ?? []
  const summary = cash.data?.summary
  // Rows can leave the list while they are ticked, for example on another device.
  const chosen = rows.filter((row) => picked.has(row.id))
  const total = chosen.reduce((sum, row) => sum + row.amount, 0)
  const toggle = (id: string) => setPicked((current) => { const next = new Set(current); if (!next.delete(id)) next.add(id); return next })

  return <main className="admin-page courier-cash">
    <header className="admin-page-head"><div><p>CASH ON DELIVERY</p><h1>COURIER CASH</h1><span>Customers paid this to Nepal Can Move. Tick it off when it reaches your bank.</span></div>
      <div className="range-switch"><button className={view === 'due' ? 'active' : ''} aria-pressed={view === 'due'} onClick={() => setView('due')}>Waiting</button><button className={view === 'received' ? 'active' : ''} aria-pressed={view === 'received'} onClick={() => setView('received')}>Received</button></div>
    </header>
    <section className="cash-totals">
      <article><span>With the courier now</span><strong>{summary ? rs(summary.due.amount) : '—'}</strong><small>{summary ? `${orders(summary.due.orders)} delivered` : ''}</small></article>
      <article><span>Not delivered yet</span><strong>{summary ? rs(summary.onTheWay.amount) : '—'}</strong><small>{summary ? `${orders(summary.onTheWay.orders)}, collected on delivery` : ''}</small></article>
    </section>
    {cash.isPending ? <div className="admin-loading">Loading…</div>
      : cash.isError ? <div className="admin-empty"><HandCoins /><h2>COULD NOT LOAD</h2><p>{cash.error.message}</p></div>
      : rows.length === 0 ? <div className="admin-empty"><HandCoins /><h2>{view === 'due' ? 'NOTHING WAITING' : 'NOTHING RECEIVED YET'}</h2><p>{view === 'due' ? 'Orders show up here by themselves once Nepal Can Move delivers them.' : 'Cash you tick off is kept here.'}</p></div>
      : <section className="admin-panel cash-list">
        {view === 'due' && <label className="cash-all"><input type="checkbox" checked={chosen.length === rows.length} ref={(box) => { if (box) box.indeterminate = chosen.length > 0 && chosen.length < rows.length }} onChange={() => setPicked(chosen.length === rows.length ? new Set() : new Set(rows.map((row) => row.id)))} />Select all</label>}
        {rows.map((row) => <article key={row.id}>
          {view === 'due' && <input type="checkbox" id={`cash-${row.id}`} checked={picked.has(row.id)} onChange={() => toggle(row.id)} />}
          <label htmlFor={view === 'due' ? `cash-${row.id}` : undefined}><strong>{row.customer ?? 'Customer'}</strong><small>{row.trackingId ? `NCM ${row.trackingId}` : 'Sent without NCM'} · {row.deliveredAt ? `delivered ${day(row.deliveredAt)}` : `ordered ${day(row.createdAt)}`}</small>{row.codReceivedAt && <small className="cash-in">Received {day(row.codReceivedAt)}{row.receivedBy ? ` by ${row.receivedBy}` : ''}</small>}</label>
          <div><strong>{rs(row.amount)}</strong><small>of {rs(row.total)}</small></div>
          {view === 'received' && <button type="button" className="cash-link" disabled={mark.isPending} onClick={() => mark.mutate({ orderIds: [row.id], received: false, amount: row.amount })} aria-label={`Move ${row.orderNumber} back to waiting`} title="Move back to waiting"><Undo2 /></button>}
          <Link className="cash-link" to={`/orders/${row.id}`} aria-label={`Open ${row.orderNumber}`} title="Open order"><ArrowRight /></Link>
        </article>)}
        {rows.length >= 200 && <p className="cash-note">Showing 200 orders. Tick these off to see the rest.</p>}
      </section>}
    {view === 'due' && chosen.length > 0 && <div className="cash-bar"><span><strong>{rs(total)}</strong><small>{orders(chosen.length)}. The bank amount can be lower if NCM takes its delivery charge out first.</small></span><button className="admin-primary" disabled={mark.isPending} onClick={() => mark.mutate({ orderIds: chosen.map((row) => row.id), received: true, amount: total })}><Check />{mark.isPending ? 'Saving…' : 'Mark as received'}</button></div>}
  </main>
}
