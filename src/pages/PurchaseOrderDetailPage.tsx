import { useState } from 'react'
import type { FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, ArrowLeft, Ban, Banknote, Boxes, CheckCheck, Lock, PackageCheck, Pencil, RotateCcw, Send, Trash2, Undo2 } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Img } from '../components/Img'
import { apiRequest } from '../lib/api'
import { ApiError } from '../lib/api'
import { API, KEYS, METHOD_LABEL, REASON_LABEL, RESOLUTION_LABEL, RESOLUTION_STYLE, STATUS_LABEL, STATUS_STYLE, bySize, day, getOrder, npr, orderValue, todayIso } from '../lib/purchasing'
import type { OrderDetail, OrderLine, OrderReturn, ReturnReason, ReturnSource } from '../lib/purchasing'
import { Modal, PaymentDialog, Progress, ResolutionDialog } from './PurchasingPage'
import '../purchasing.css'
import { Select } from '../components/Select'

type Dialog = null | 'receive' | 'return' | 'payment' | 'close' | { void: string } | { outcome: OrderReturn }

export function PurchaseOrderDetailPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const client = useQueryClient()
  const order = useQuery({ queryKey: KEYS.order(id), queryFn: () => getOrder(id) })
  const [dialog, setDialog] = useState<Dialog>(null)
  const [confirming, setConfirming] = useState('')
  const refresh = () => { client.invalidateQueries({ queryKey: ['purchasing'] }); client.invalidateQueries({ queryKey: ['admin-inventory'] }); client.invalidateQueries({ queryKey: ['admin-stock-logs'] }) }
  const act = useMutation({
    mutationFn: (action: 'place' | 'reopen' | 'cancel' | 'delete') => apiRequest(`${API}/orders/${id}${action === 'delete' ? '' : `/${action}`}`, { method: action === 'delete' ? 'DELETE' : 'POST' }),
    onSuccess: (_result, action) => {
      refresh()
      toast.success({ place: 'Order placed with the factory', reopen: 'Order reopened', cancel: 'Order cancelled', delete: 'Draft deleted' }[action])
      if (action === 'delete') navigate('/purchasing?tab=orders')
    },
    onError: (error) => toast.error(error.message),
    onSettled: () => setConfirming(''),
  })
  const twoStep = (action: 'cancel' | 'delete') => (confirming === action ? act.mutate(action) : setConfirming(action))

  if (order.isPending) return <main className="admin-page"><div className="admin-loading">Loading order…</div></main>
  if (order.isError) return <main className="admin-page"><div className="admin-empty"><AlertTriangle /><h2>Order not found</h2><p>{order.error.message}</p><Link className="admin-secondary" to="/purchasing?tab=orders">Back to orders</Link></div></main>
  const data = order.data
  const open = ['ordered', 'partially_received', 'received'].includes(data.status)
  const { totals } = data
  const lines = [...data.items].sort((a, b) => a.variant.product.name.localeCompare(b.variant.product.name) || a.variant.color.localeCompare(b.variant.color) || bySize(a.variant.size, b.variant.size))
  const delivered = totals.acceptedQty + totals.rejectedQty > 0

  // With goods in and no cost entered, only a part of what is owed is known.
  const balanceUnknown = Boolean(data.costMissing) && Number(data.balance) <= 0

  return <main className="admin-page po-detail">
    <Link className="admin-back" to="/purchasing?tab=orders"><ArrowLeft />Purchase orders</Link>
    <header className="admin-page-head">
      <div>
        <p>PURCHASE ORDER · {data.supplier.name.toUpperCase()}</p>
        <h1>{data.poNumber}</h1>
        <span className="po-head-meta">
          <em className={`admin-status ${STATUS_STYLE[data.status]}`}>{STATUS_LABEL[data.status]}</em>
          {data.overdue && <em className="admin-status cancelled">Late</em>}
          Ordered {day(data.orderDate)}{data.expectedDate && ` · expected ${day(data.expectedDate)}`}{data.supplierReference && ` · factory ref ${data.supplierReference}`}
        </span>
      </div>
      <div className="admin-head-actions">
        {data.status === 'draft' && <>
          <button className="admin-danger" disabled={act.isPending} onBlur={() => setConfirming('')} onClick={() => twoStep('delete')}><Trash2 />{confirming === 'delete' ? 'Click to delete' : 'Delete'}</button>
          <Link className="admin-secondary" to={`/purchasing/orders/${id}/edit`}><Pencil />Edit</Link>
          <button className="admin-primary" disabled={act.isPending} onClick={() => act.mutate('place')}><Send />Place order</button>
        </>}
        {open && <>
          <Link className="admin-secondary" to={`/purchasing/orders/${id}/edit`}><Pencil />Edit</Link>
          {delivered && <button className="admin-secondary" onClick={() => setDialog('return')}><Undo2 />Return to factory</button>}
          <button className="admin-primary" onClick={() => setDialog('receive')}><PackageCheck />Receive delivery</button>
        </>}
        {data.status === 'closed' && <button className="admin-secondary" disabled={act.isPending} onClick={() => act.mutate('reopen')}><RotateCcw />Reopen</button>}
        {data.status === 'closed' && totals.heldRejectedQty > 0 && <button className="admin-secondary" onClick={() => setDialog('return')}><Undo2 />Return to factory</button>}
      </div>
    </header>

    {data.status === 'closed' && <div className="po-banner"><Lock /><span><strong>Closed {day(data.closedAt)}.</strong> {data.closeReason}</span></div>}
    {data.status === 'cancelled' && <div className="po-banner bad"><Ban /><span><strong>Cancelled {day(data.cancelledAt)}.</strong>{Number(data.paid) > 0 && ` ${npr(data.paid)} was paid on this order; record the refund under payments when it comes back.`}</span></div>}
    {data.status === 'draft' && <div className="po-banner"><Send /><span><strong>Draft.</strong> Place the order when it is confirmed with the factory. Deliveries can be received after that.</span></div>}
    {totals.heldRejectedQty > 0 && <div className="po-banner warn"><AlertTriangle /><span><strong>{totals.heldRejectedQty} rejected unit{totals.heldRejectedQty === 1 ? ' is' : 's are'} in the warehouse</strong>, not in stock. Send them back with “Return to factory”.</span></div>}

    <div className="metric-grid po-metrics">
      <article className="metric-primary"><div>Received</div><strong>{totals.acceptedQty}<small> / {totals.orderedQty}</small></strong><Progress order={data} /></article>
      <article><div>Still to come</div><strong>{totals.outstandingQty}</strong><small>{totals.overQty > 0 ? `${totals.overQty} extra delivered` : open ? 'units owed by the factory' : 'units'}</small></article>
      <article><div>Faulty</div><strong>{totals.rejectedQty + totals.returnedFromStockQty}</strong><small>{totals.rejectedQty} rejected at delivery · {totals.returnedFromStockQty} returned from stock</small></article>
      <article><div>Balance</div><strong className={balanceUnknown ? '' : Number(data.balance) > 0 ? 'po-owe' : Number(data.balance) < 0 ? 'po-credit' : ''}>{balanceUnknown ? '—' : npr(Math.abs(Number(data.balance)))}</strong><small>{data.costMissing ? 'unit cost not added' : Number(data.balance) < 0 ? 'credit with supplier' : 'owed'} · billed {npr(totals.billed)} · paid {npr(data.paid)}</small></article>
    </div>

    <section className="admin-panel">
      <header><div><p>{data.items.length} LINES</p><h2>Items</h2></div><span>{totals.unpricedQty ? <b>{orderValue(totals)}</b> : <>Goods {npr(totals.goodsValue)}{Number(totals.extraCosts) > 0 && ` + extra ${npr(totals.extraCosts)}`} = <b>{npr(totals.orderValue)}</b></>}</span></header>
      <div className="po-items">
        <div className="po-items-head"><span>Item</span><span>Unit cost</span><span>Ordered</span><span>Accepted</span><span>Rejected</span><span>To come</span></div>
        {lines.map((line) => <LineRow key={line.id} line={line} />)}
      </div>
    </section>

    <div className="po-columns">
      <section className="admin-panel">
        <header><div><p>GOODS RECEIVED</p><h2>Deliveries</h2></div>{open && <button className="admin-secondary" onClick={() => setDialog('receive')}><PackageCheck />Receive</button>}</header>
        {data.receipts.length === 0 ? <p className="po-quiet">Nothing has arrived yet.</p> : <div className="po-timeline">{data.receipts.map((receipt) => <article key={receipt.id} className={receipt.voidedAt ? 'voided' : ''}>
          <header><strong>{receipt.receiptNumber}</strong><span>{day(receipt.receivedAt)}{receipt.deliveryReference && ` · challan ${receipt.deliveryReference}`}{receipt.receivedBy && ` · ${receipt.receivedBy.name}`}</span>
            {receipt.voidedAt ? <em className="admin-status neutral">Voided</em> : <button className="po-link" onClick={() => setDialog({ void: receipt.id })}>Entered by mistake?</button>}</header>
          <ul>{receipt.items.map((item) => <li key={item.id}>{item.line ? `${item.line.productName} · ${item.line.color} ${item.line.size}` : 'Item'}<span><b>+{item.acceptedQty}</b>{item.rejectedQty > 0 && <i> {item.rejectedQty} rejected{item.rejectReason && ` (${item.rejectReason})`}</i>}</span></li>)}</ul>
          {(receipt.notes || receipt.voidReason) && <small>{receipt.voidReason ? `Voided: ${receipt.voidReason}` : receipt.notes}</small>}
        </article>)}</div>}
      </section>
      <div className="po-side">
        <section className="admin-panel">
          <header><div><p>MONEY</p><h2>Payments</h2></div>{data.status !== 'draft' && <button className="admin-secondary" onClick={() => setDialog('payment')}><Banknote />Record</button>}</header>
          {data.payments.length === 0 ? <p className="po-quiet">No payments on this order.</p> : <div className="po-mini-list">{data.payments.map((payment) => <div key={payment.id}><strong className={payment.kind === 'refund' ? 'po-credit' : ''}>{payment.kind === 'refund' ? '+ ' : ''}{npr(payment.amount)}</strong><span>{day(payment.paidAt)} · {METHOD_LABEL[payment.method]}</span><small>{[payment.kind === 'refund' ? 'Refund from supplier' : null, payment.reference, payment.notes].filter(Boolean).join(' · ')}</small></div>)}</div>}
        </section>
        <section className="admin-panel">
          <header><div><p>SENT BACK</p><h2>Returns</h2></div></header>
          {data.returns.length === 0 ? <p className="po-quiet">Nothing returned.</p> : <div className="po-mini-list">{data.returns.map((entry) => <button key={entry.id} className={entry.cancelledAt ? 'voided' : ''} disabled={Boolean(entry.cancelledAt)} onClick={() => setDialog({ outcome: entry })}>
            <strong>{entry.returnNumber} · {entry.items.reduce((sum, item) => sum + item.qty, 0)} units</strong>
            <span>{day(entry.returnedAt)} · {REASON_LABEL[entry.reason]} · {entry.source === 'stock' ? 'from stock' : 'rejected units'}</span>
            {entry.cancelledAt ? <em className="admin-status neutral">Cancelled</em> : <em className={`admin-status ${RESOLUTION_STYLE[entry.resolution]}`}>{RESOLUTION_LABEL[entry.resolution]}</em>}
          </button>)}</div>}
        </section>
        <section className="admin-panel">
          <header><div><p>DETAILS</p><h2>Order</h2></div></header>
          <dl className="po-facts">
            <div><dt>Supplier</dt><dd>{data.supplier.name}{data.supplier.phone && <small>{data.supplier.phone}</small>}</dd></div>
            {Number(data.freightCost) > 0 && <div><dt>Freight</dt><dd>{npr(data.freightCost)}</dd></div>}
            {Number(data.dutyCost) > 0 && <div><dt>Customs / duty</dt><dd>{npr(data.dutyCost)}</dd></div>}
            {Number(data.otherCost) > 0 && <div><dt>Other costs</dt><dd>{npr(data.otherCost)}</dd></div>}
            {data.createdBy && <div><dt>Raised by</dt><dd>{data.createdBy.name}</dd></div>}
            {data.notes && <div><dt>Notes</dt><dd>{data.notes}</dd></div>}
          </dl>
          {open && <footer className="po-panel-foot">
            {!delivered && <button className="admin-danger" disabled={act.isPending} onBlur={() => setConfirming('')} onClick={() => twoStep('cancel')}><Ban />{confirming === 'cancel' ? 'Click to cancel order' : 'Cancel order'}</button>}
            {delivered && totals.outstandingQty > 0 && <button className="admin-secondary" onClick={() => setDialog('close')}><CheckCheck />Close short</button>}
          </footer>}
        </section>
      </div>
    </div>

    {dialog === 'receive' && <ReceiveDialog order={data} onClose={() => setDialog(null)} onDone={refresh} />}
    {dialog === 'return' && <OrderReturnDialog order={data} onClose={() => setDialog(null)} onDone={refresh} />}
    {dialog === 'payment' && <PaymentDialog order={data} supplierId={data.supplier.id} onClose={() => setDialog(null)} />}
    {dialog === 'close' && <ReasonDialog title="Close short" eyebrow={data.poNumber} help={`${totals.outstandingQty} unit(s) will no longer be expected. You can reopen the order if they turn up.`} placeholder="e.g. Factory ran out of fabric, agreed to cancel the rest" action="Close order" path={`${API}/orders/${id}/close`} done="Order closed" onClose={() => setDialog(null)} onDone={refresh} />}
    {dialog && typeof dialog === 'object' && 'void' in dialog && <ReasonDialog title="Void delivery" eyebrow={data.receipts.find((receipt) => receipt.id === dialog.void)?.receiptNumber ?? ''} help="Its accepted units are taken back out of stock. Use this only for a delivery entered twice or with wrong numbers, then enter it again correctly." placeholder="e.g. Entered twice" action="Void delivery" path={`${API}/receipts/${dialog.void}/void`} done="Delivery voided and stock corrected" onClose={() => setDialog(null)} onDone={refresh} danger />}
    {dialog && typeof dialog === 'object' && 'outcome' in dialog && <ResolutionDialog entry={dialog.outcome} onClose={() => setDialog(null)} />}
  </main>
}

function LineRow({ line }: { line: OrderLine }) {
  return <article className="po-item">
    <div className="po-item-main">
      <span className="inv-photo">{line.variant.imageUrl ? <Img size="thumb" src={line.variant.imageUrl} alt="" loading="lazy" /> : <Boxes />}</span>
      <div><strong>{line.variant.product.name}</strong><small>{line.variant.color} · {line.variant.size} · {line.variant.sku}{line.variant.archivedAt && ' · removed from catalogue'}</small><small>{line.variant.stockQty} in stock now</small></div>
    </div>
    <span data-label="Unit cost">{line.unitCost === null ? <small>Not added</small> : npr(line.unitCost)}{line.landedUnitCost !== null && line.landedUnitCost !== line.unitCost && <small>landed {npr(line.landedUnitCost)}</small>}</span>
    <span data-label="Ordered">{line.orderedQty}</span>
    <span data-label="Accepted"><b>{line.acceptedQty}</b>{line.overQty > 0 && <small className="po-bad">+{line.overQty} extra</small>}</span>
    <span data-label="Rejected">{line.rejectedQty + line.returnedFromStockQty || '—'}{line.heldRejectedQty > 0 && <small className="po-bad">{line.heldRejectedQty} to send back</small>}</span>
    <span data-label="To come">{line.outstandingQty > 0 ? <b className="po-owe">{line.outstandingQty}</b> : <CheckCheck className="po-done" aria-label="Complete" />}</span>
  </article>
}

function ReceiveDialog({ order, onClose, onDone }: { order: OrderDetail; onClose: () => void; onDone: () => void }) {
  const lines = [...order.items].sort((a, b) => a.variant.product.name.localeCompare(b.variant.product.name) || a.variant.color.localeCompare(b.variant.color) || bySize(a.variant.size, b.variant.size))
  const [counts, setCounts] = useState<Record<string, { accepted: string; rejected: string; reason: string }>>({})
  const [receivedOn, setReceivedOn] = useState(todayIso())
  const [deliveryReference, setDeliveryReference] = useState('')
  const [notes, setNotes] = useState('')
  const [confirmOver, setConfirmOver] = useState(false)
  const get = (id: string) => counts[id] ?? { accepted: '', rejected: '', reason: '' }
  const set = (id: string, changes: Partial<{ accepted: string; rejected: string; reason: string }>) => setCounts((current) => ({ ...current, [id]: { ...get(id), ...changes } }))
  const value = (text: string) => Math.max(0, Math.floor(Number(text) || 0))
  const accepted = lines.reduce((sum, line) => sum + value(get(line.id).accepted), 0)
  const rejected = lines.reduce((sum, line) => sum + value(get(line.id).rejected), 0)
  const over = lines.filter((line) => value(get(line.id).accepted) > line.outstandingQty)
  const invalid = lines.some((line) => [get(line.id).accepted, get(line.id).rejected].some((text) => text !== '' && (!Number.isInteger(Number(text)) || Number(text) < 0)))
  const save = useMutation({
    mutationFn: () => {
      const now = new Date()
      // A delivery entered today keeps the time; an earlier day is recorded at midday Nepal time.
      const receivedAt = receivedOn === todayIso() ? now.toISOString() : `${receivedOn}T12:00:00+05:45`
      return apiRequest(`${API}/orders/${order.id}/receipts`, { method: 'POST', body: JSON.stringify({
        receivedAt, deliveryReference, notes, allowOverReceipt: confirmOver,
        lines: lines.filter((line) => value(get(line.id).accepted) + value(get(line.id).rejected) > 0).map((line) => ({ purchaseOrderItemId: line.id, acceptedQty: value(get(line.id).accepted), rejectedQty: value(get(line.id).rejected), rejectReason: get(line.id).reason })),
      }) })
    },
    onSuccess: () => { onDone(); toast.success(`${accepted} unit${accepted === 1 ? '' : 's'} added to stock${rejected ? `, ${rejected} held as rejected` : ''}`); onClose() },
    onError: (error) => { if (error instanceof ApiError && error.code === 'OVER_RECEIPT') setConfirmOver(false); toast.error(error.message) },
  })
  return <Modal title="Receive delivery" eyebrow={`${order.poNumber} · ${order.supplier.name}`} onClose={onClose}>
    <form className="admin-form single po-receive" onSubmit={(event: FormEvent) => { event.preventDefault(); if (!save.isPending && accepted + rejected > 0 && !invalid && (over.length === 0 || confirmOver)) save.mutate() }}>
      <p className="po-hint">Count what came in the boxes. <b>Good</b> units go straight into stock for the website and the shop. <b>Faulty</b> units are kept aside to send back, and the factory still owes them.</p>
      <div className="po-receive-tools"><button type="button" className="admin-secondary" onClick={() => setCounts(Object.fromEntries(lines.filter((line) => line.outstandingQty > 0).map((line) => [line.id, { accepted: String(line.outstandingQty), rejected: '', reason: '' }])))}><CheckCheck />Everything owed arrived, all good</button><button type="button" className="po-link" onClick={() => setCounts({})}>Clear</button></div>
      <div className="po-receive-table">
        <div className="po-receive-head"><span>Item</span><span>Owed</span><span>Good</span><span>Faulty</span><span>What is wrong</span></div>
        {lines.map((line) => <div key={line.id} className={value(get(line.id).accepted) > line.outstandingQty ? 'over' : ''}>
          <strong>{line.variant.product.name}<small>{line.variant.color} · {line.variant.size}</small></strong>
          <span className="po-rc"><i>Owed</i>{line.outstandingQty}</span>
          <label className="po-rc"><i>Good</i><input aria-label={`Good units of ${line.variant.sku}`} type="number" min="0" inputMode="numeric" value={get(line.id).accepted} onChange={(event) => set(line.id, { accepted: event.target.value })} placeholder="0" /></label>
          <label className="po-rc"><i>Faulty</i><input aria-label={`Faulty units of ${line.variant.sku}`} type="number" min="0" inputMode="numeric" value={get(line.id).rejected} onChange={(event) => set(line.id, { rejected: event.target.value })} placeholder="0" /></label>
          <label className="po-rc po-rc-reason"><i>What is wrong</i><input aria-label={`Fault on ${line.variant.sku}`} maxLength={300} disabled={!value(get(line.id).rejected)} value={get(line.id).reason} onChange={(event) => set(line.id, { reason: event.target.value })} placeholder={value(get(line.id).rejected) ? 'stains, stitching…' : ''} /></label>
        </div>)}
      </div>
      {over.length > 0 && <label className="admin-toggle po-warn"><input type="checkbox" checked={confirmOver} onChange={(event) => setConfirmOver(event.target.checked)} /><span><strong>More than owed</strong><small>{over.map((line) => `${line.variant.sku}: ${value(get(line.id).accepted)} good but ${line.outstandingQty} owed`).join(' · ')}. Tick to confirm the factory really sent extra.</small></span></label>}
      <div className="po-receive-meta">
        <label><span>Received on</span><input type="date" required value={receivedOn} max={todayIso()} onChange={(event) => setReceivedOn(event.target.value)} /></label>
        <label><span>Challan / invoice no. <em className="po-optional">optional</em></span><input maxLength={120} value={deliveryReference} onChange={(event) => setDeliveryReference(event.target.value)} /></label>
        <label><span>Notes <em className="po-optional">optional</em></span><input maxLength={2000} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Boxes, courier…" /></label>
      </div>
      <footer><span className="po-sum">{accepted} good · {rejected} faulty</span><button type="button" className="admin-secondary" onClick={onClose}>Cancel</button><button className="admin-primary" disabled={save.isPending || accepted + rejected === 0 || invalid || (over.length > 0 && !confirmOver)}><PackageCheck />{save.isPending ? 'Saving…' : 'Save delivery'}</button></footer>
    </form>
  </Modal>
}

function OrderReturnDialog({ order, onClose, onDone }: { order: OrderDetail; onClose: () => void; onDone: () => void }) {
  const [source, setSource] = useState<ReturnSource>(order.totals.heldRejectedQty > 0 ? 'rejected' : 'stock')
  const [reason, setReason] = useState<ReturnReason>('defective')
  const [notes, setNotes] = useState('')
  const [qty, setQty] = useState<Record<string, string>>(() => Object.fromEntries(order.items.filter((line) => line.heldRejectedQty > 0).map((line) => [line.id, String(line.heldRejectedQty)])))
  const limit = (line: OrderLine) => (source === 'rejected' ? line.heldRejectedQty : line.variant.stockQty)
  const lines = order.items.filter((line) => (source === 'rejected' ? line.heldRejectedQty > 0 : line.acceptedQty > 0))
  const chosen = lines.filter((line) => Number(qty[line.id] || 0) > 0)
  const invalid = chosen.some((line) => !Number.isInteger(Number(qty[line.id])) || Number(qty[line.id]) > limit(line))
  const units = chosen.reduce((sum, line) => sum + Number(qty[line.id]), 0)
  const save = useMutation({
    mutationFn: () => apiRequest(`${API}/returns`, { method: 'POST', body: JSON.stringify({ supplierId: order.supplier.id, purchaseOrderId: order.id, source, reason, notes, lines: chosen.map((line) => ({ purchaseOrderItemId: line.id, qty: Number(qty[line.id]) })) }) }),
    onSuccess: () => { onDone(); toast.success(source === 'stock' ? `${units} unit(s) taken out of stock and returned` : `${units} rejected unit(s) returned`); onClose() },
    onError: (error) => toast.error(error.message),
  })
  return <Modal title="Return to factory" eyebrow={`${order.poNumber} · ${order.supplier.name}`} onClose={onClose}>
    <form className="admin-form single" onSubmit={(event: FormEvent) => { event.preventDefault(); if (!save.isPending && units > 0 && !invalid) save.mutate() }}>
      <div className="inv-mode">
        <button type="button" aria-pressed={source === 'rejected'} disabled={order.totals.heldRejectedQty === 0} onClick={() => { setSource('rejected'); setQty({}) }}><Undo2 />Rejected at delivery ({order.totals.heldRejectedQty})</button>
        <button type="button" aria-pressed={source === 'stock'} onClick={() => { setSource('stock'); setQty({}) }}><Boxes />Found faulty later (from stock)</button>
      </div>
      <p className="po-hint">{source === 'rejected' ? 'These units were never added to stock, so stock does not change.' : 'These units are taken out of sellable stock now.'}</p>
      <label><span>Reason</span><Select value={reason} onChange={(event) => setReason(event.target.value as ReturnReason)}>{Object.entries(REASON_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></label>
      <div className="po-return-lines">{lines.length === 0 ? <p className="po-quiet">Nothing to return from here.</p> : lines.map((line) => <div key={line.id}>
        <strong>{line.variant.product.name} · {line.variant.color} {line.variant.size}<small>{source === 'rejected' ? `${line.heldRejectedQty} rejected waiting` : `${line.variant.stockQty} in stock`}</small></strong>
        <label><span>Qty</span><input type="number" min="0" max={limit(line)} value={qty[line.id] ?? ''} placeholder="0" onChange={(event) => setQty({ ...qty, [line.id]: event.target.value })} /></label>
      </div>)}</div>
      <label><span>Notes <em className="po-optional">optional</em></span><input maxLength={2000} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Courier, who received them…" /></label>
      {invalid && <small className="po-problem">A quantity is more than is available.</small>}
      <footer><button type="button" className="admin-secondary" onClick={onClose}>Cancel</button><button className="admin-primary" disabled={save.isPending || units === 0 || invalid}><Undo2 />{save.isPending ? 'Saving…' : `Return ${units || ''} units`}</button></footer>
    </form>
  </Modal>
}

function ReasonDialog({ title, eyebrow, help, placeholder, action, path, done, onClose, onDone, danger }: { title: string; eyebrow: string; help: string; placeholder: string; action: string; path: string; done: string; onClose: () => void; onDone: () => void; danger?: boolean }) {
  const [reason, setReason] = useState('')
  const save = useMutation({
    mutationFn: () => apiRequest(path, { method: 'POST', body: JSON.stringify({ reason }) }),
    onSuccess: () => { onDone(); toast.success(done); onClose() },
    onError: (error) => toast.error(error.message),
  })
  return <Modal title={title} eyebrow={eyebrow} onClose={onClose} small>
    <form className="admin-form single" onSubmit={(event: FormEvent) => { event.preventDefault(); if (reason.trim() && !save.isPending) save.mutate() }}>
      <p className="po-hint">{help}</p>
      <label><span>Reason</span><input autoFocus required maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} placeholder={placeholder} /></label>
      <footer><button type="button" className="admin-secondary" onClick={onClose}>Cancel</button><button className={danger ? 'admin-danger' : 'admin-primary'} disabled={!reason.trim() || save.isPending}>{save.isPending ? 'Saving…' : action}</button></footer>
    </form>
  </Modal>
}
