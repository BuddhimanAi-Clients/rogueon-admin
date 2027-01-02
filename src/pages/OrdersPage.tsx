/* oxlint-disable no-unused-expressions -- Compact query-string setters use conditional expressions. */
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, ClipboardList, Plus, Search, ShieldCheck } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { apiRequest } from '../lib/api'
import { LIVE } from '../lib/live'
import { replacementUnpaid, rupees } from '../lib/returns'
import { SOCIAL_SOURCES, SOURCE_LABELS } from '../lib/order-source'
import type { AdminOrder, Paginated } from '../types/admin'
import { Select } from '../components/Select'

function paymentMode(order: AdminOrder) {
  if (order.posSale) return 'Receiver pays nothing'
  if (order.shippingDeliveryType === 'SelfPickup') return 'Full payment · Self pickup'
  return order.paymentMethod === 'cod'
    ? `COD · QR advance Rs. ${Number(order.advancePaymentAmount).toLocaleString()}`
    : 'Full payment · QR'
}

export function OrdersPage() {
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState(params.get('search') ?? '')
  const pending = params.get('pending') === 'true'
  const query = new URLSearchParams({ page: '1', limit: '30', ...Object.fromEntries([...params].filter(([key]) => key !== 'pending')) })
  const orders = useQuery({ queryKey: ['admin-orders', params.toString()], queryFn: () => apiRequest<Paginated<AdminOrder>>(`/api/v1/admin/orders${pending ? '/pending-payments' : ''}?${query}`), ...LIVE })

  function submit(event: React.FormEvent) {
    event.preventDefault()
    const next = new URLSearchParams(params)
    search.trim() ? next.set('search', search.trim()) : next.delete('search')
    setParams(next)
  }

  function filter(key: string, value: string) {
    const next = new URLSearchParams(params)
    value ? next.set(key, value) : next.delete(key)
    setParams(next)
  }

  // One menu for two filters: a type of order, or one place it came from.
  function filterType(value: string) {
    const next = new URLSearchParams(params)
    next.delete('kind')
    next.delete('source')
    if (value) next.set(...(value.split(':') as [string, string]))
    setParams(next)
  }
  const type = params.has('source') ? `source:${params.get('source')}` : params.has('kind') ? `kind:${params.get('kind')}` : ''

  return <main className="admin-page">
    <header className="admin-page-head">
      <div><p>FULFILMENT CONTROL</p><h1>{pending ? 'PAYMENT QUEUE' : 'ONLINE ORDERS'}</h1><span>{pending ? 'Review uploaded QR payment evidence before confirming stock.' : 'Website, social media and PR orders, from packing to delivery.'}</span></div>
      <div className="admin-head-actions"><button className="admin-secondary" onClick={() => filter('pending', pending ? '' : 'true')}><ShieldCheck/>{pending ? 'View all orders' : 'Pending payments'}</button><Link className="admin-primary" to="/orders/new"><Plus/>New social order</Link></div>
    </header>
    <section className="admin-toolbar wrap">
      <form onSubmit={submit}><Search/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Order number, name, phone or email"/><button>Search</button></form>
      {!pending && <><Select value={type} onChange={(event) => filterType(event.target.value)} aria-label="Where it came from"><option value="">All orders</option><option value="kind:web">Website</option><option value="kind:social">All social orders</option>{SOCIAL_SOURCES.map((source) => <option value={`source:${source}`} key={source}>{SOURCE_LABELS[source]}</option>)}<option value="kind:pr">PR parcels</option></Select><Select value={params.get('status') ?? ''} onChange={(event) => filter('status', event.target.value)}><option value="">All order statuses</option>{['pending','confirmed','packed','shipped','delivered','cancelled'].map((status) => <option value={status} key={status}>{status}</option>)}</Select><Select value={params.get('paymentStatus') ?? ''} onChange={(event) => filter('paymentStatus', event.target.value)}><option value="">All payment statuses</option><option value="unpaid">Unpaid</option><option value="paid">Paid</option><option value="failed">Failed</option></Select></>}
    </section>
    {orders.isPending ? <div className="admin-loading">Loading orders…</div> : orders.data?.data.length ? <div className="admin-data-table orders-table">
      <div className="admin-table-head"><span>Order</span><span>Customer</span><span>Placed</span><span>Payment</span><span>Status</span><span>Total</span><span/></div>
      {orders.data.data.map((order) => <Link to={`/orders/${order.id}`} key={order.id}>
        <div><strong>{order.orderNumber}</strong><small>{order._count?.items ?? 0} {(order._count?.items ?? 0) === 1 ? 'item' : 'items'}</small>{order.source && order.source !== 'website' && <small className="pos-kind">{SOURCE_LABELS[order.source]}{order.sourceHandle ? ` · ${order.sourceHandle}` : ''}</small>}{order.posSale && <small className="pos-kind pr">PR · {order.posSale.prRecipient}</small>}{order.replacementFor && <small className="pos-kind unknown">Replacement</small>}{Boolean(order._count?.returns) && <small className="pos-kind unknown">Items returned</small>}</div>
        <div><strong>{order.user?.name ?? order.guestName}</strong><small>{order.user?.email ?? order.guestPhone}</small></div>
        <span>{new Date(order.createdAt).toLocaleDateString()}</span>
        <div className="payment-mode-cell">{order.posSale ? <em className="admin-status pr">PR gift</em> : replacementUnpaid(order.replacementFor) && order.status !== 'cancelled' ? <em className="admin-status unpaid">to be paid</em> : <em className={`admin-status ${order.paymentStatus}`}>{order.paymentStatus}</em>}<small>{order.replacementFor ? Number(order.codCollectionAmount) > 0 ? `Courier collects ${rupees(order.codCollectionAmount)}` : Number(order.replacementFor.balance) > 0 ? `${rupees(order.replacementFor.balance!)} by QR or cash` : 'Nothing to collect' : paymentMode(order)}</small></div>
        <em className={`admin-status ${order.status}`}>{order.status}</em>
        <strong>{order.posSale ? 'Free' : `Rs. ${Number(order.total).toLocaleString()}`}</strong><ArrowRight/>
      </Link>)}
    </div> : <div className="admin-empty"><ClipboardList/><h2>{pending ? 'PAYMENT QUEUE CLEAR' : 'NO ORDERS FOUND'}</h2><p>{pending ? 'There are no payment proofs awaiting review.' : 'Try clearing the active filters.'}</p></div>}
  </main>
}
