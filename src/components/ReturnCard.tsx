import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Check, PackageX, Undo2 } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { apiRequest } from '../lib/api'
import { PLACES, reasonLabel, rupees } from '../lib/returns'
import { dateTime } from '../lib/time'
import type { OrderReturn } from '../types/returns'
import '../returns.css'

const things = (item: { productName: string; variantSize: string; variantColor: string; qty: number }) => `${item.qty} × ${item.productName} · ${item.variantSize} / ${item.variantColor}`

/** One refund or replacement: the money, the old items and the new ones, each with what can be done now. */
export function ReturnCard({ data, showSource = false }: { data: OrderReturn; showSource?: boolean }) {
  const client = useQueryClient()
  const navigate = useNavigate()
  const [paying, setPaying] = useState(false)
  const [note, setNote] = useState('')
  const [cancelling, setCancelling] = useState(false)
  const { state, replacementOrder: sent } = data
  const source = data.order ? { to: `/orders/${data.order.id}`, number: data.order.orderNumber, again: `orderId=${data.order.id}` } : { to: `/pos-sales/${data.posSale!.id}`, number: data.posSale!.saleNumber, again: `posSaleId=${data.posSale!.id}` }
  const customer = data.order ? [data.order.guestName, data.order.guestPhone] : [data.posSale!.customerProfile?.fullName ?? data.posSale!.walkInName, data.posSale!.customerProfile?.normalizedPhone ?? data.posSale!.walkInPhone]
  const balance = Number(data.balance)
  const act = useMutation({
    mutationFn: ({ path, body }: { path: string; body?: unknown; done: string; again?: boolean }) => apiRequest(`/api/v1/admin/returns/${data.id}/${path}`, { method: 'POST', body: JSON.stringify(body ?? {}) }),
    onSuccess: (_, input) => { toast.success(input.done); setPaying(false); setNote(''); if (input.again) navigate(`/returns/new?${source.again}`) },
    onError: (error: Error) => toast.error(error.message, { duration: 8_000 }),
    onSettled: () => { setCancelling(false); void client.invalidateQueries() },
  })
  const settle = (method: 'cash' | 'qr') => act.mutate({ path: 'settle', body: { method, ...(note.trim() ? { note: note.trim() } : {}) }, done: balance > 0 ? 'Payment marked as received' : 'Marked as paid back' })
  const title = state.money === 'none' ? 'Nothing to pay'
    : state.money === 'done' ? balance > 0 ? `Customer paid ${rupees(balance)}` : `You returned ${rupees(balance)}`
    : balance > 0 ? `Customer pays ${rupees(balance)}` : `You return ${rupees(balance)}`
  const waiting = state.money === 'customer_pays' || state.money === 'store_pays'

  return <article className={`return-card${state.cancelled ? ' cancelled' : ''}`}>
    <header><div><strong>{sent ? 'Replacement' : 'Refund'} · {reasonLabel(data.reason)}</strong><small>{data.returnNumber} · {dateTime(data.createdAt)} · {data.createdByName}</small></div><em className={`admin-status ${state.cancelled ? 'cancelled' : state.open ? 'warning' : 'active'}`}>{state.cancelled ? 'cancelled' : state.open ? 'open' : 'done'}</em></header>
    {showSource && <p className="return-who"><span>{customer.filter(Boolean).join(' · ') || 'Unknown customer'}</span><Link to={source.to}>{source.number}<ArrowRight /></Link></p>}
    {state.cancelled ? <p className="return-note">Cancelled by {data.cancelledByName} on {dateTime(data.cancelledAt!)}. Stock and money are as if it never happened.</p> : <>
      {state.cameBack && <div className="past-notice bad" role="alert"><PackageX /><div><strong>The customer did not take the replacement.</strong><span>It is back in stock. {state.canUnsettle ? `First undo the ${rupees(balance)} below${balance > 0 ? ' after giving it back' : ''}, then c` : 'C'}hoose again: another item, or a refund.</span>{state.canCancel && <button type="button" disabled={act.isPending} onClick={() => act.mutate({ path: 'cancel', done: 'Choose what the customer gets now', again: true })}>Choose again</button>}</div></div>}

      {(!state.cameBack || state.canUnsettle) && <div className={`return-money${waiting ? ' waiting' : ''}`}>
        <div><strong>{title}</strong><small>{state.money === 'done' && data.settledAt ? `${data.settledMethod === 'cash' ? 'Cash' : 'QR'}, marked by ${data.settledByName} on ${dateTime(data.settledAt)}${data.settledNote ? ` · ${data.settledNote}` : ''}`
          : data.collectByCourier ? state.money === 'done' ? 'Collected by Nepal Can Move with the parcel' : 'Nepal Can Move collects it with the parcel'
          : state.money === 'customer_pays' ? sent ? 'Send them your QR. The new item can leave once this is marked.' : ''
          : state.money === 'store_pays' ? 'Pay the customer, then mark it here.' : 'The old and the new items are worth the same.'}</small></div>
        {state.canSettle && !paying && <button type="button" className={waiting ? 'admin-primary' : 'admin-secondary'} onClick={() => setPaying(true)}>{balance > 0 ? waiting ? 'Mark received' : 'They paid by QR instead' : 'Mark paid back'}</button>}
        {state.canUnsettle && <button type="button" className="admin-secondary" disabled={act.isPending} onClick={() => act.mutate({ path: 'unsettle', done: 'Moved back to waiting' })}><Undo2 />Undo</button>}
      </div>}
      {paying && state.canSettle && <div className="return-pay"><label><span>Note (optional)</span><input value={note} maxLength={300} placeholder="e.g. eSewa, last digits 4821" onChange={(event) => setNote(event.target.value)} /></label><div><button type="button" className="admin-primary" disabled={act.isPending} onClick={() => settle('qr')}><Check />By QR</button><button type="button" className="admin-primary" disabled={act.isPending} onClick={() => settle('cash')}><Check />In cash</button><button type="button" className="admin-secondary" onClick={() => setPaying(false)}>Back</button></div></div>}

      <dl className="return-sum">
        <div><dt>Old items were worth</dt><dd>{rupees(data.creditAmount)}</dd></div>
        {sent && <div><dt>New items</dt><dd>{rupees(data.goodsAmount)}</dd></div>}
        {Number(data.deliveryCost) > 0 && <div><dt>Delivery, {Number(data.deliveryCharge) > 0 ? 'customer pays' : 'store pays'}</dt><dd>{rupees(data.deliveryCost)}</dd></div>}
        {Number(data.courierRefund) > 0 && <div><dt>Given back for sending it</dt><dd>{rupees(data.courierRefund)}</dd></div>}
      </dl>

      <h3>Coming back</h3>
      {data.items.map((item) => <div className="return-item" key={item.id}>
        <div><strong>{things(item)}</strong><small>{[item.awaitingQty && `${item.awaitingQty} not here yet`, item.goodQty && `${item.goodQty} back in stock`, item.damagedQty && `${item.damagedQty} damaged`, item.missingQty && `${item.missingQty} will not come back`].filter(Boolean).join(' · ')}</small></div>
        <div className="return-places">{item.awaitingQty > 0
          ? PLACES.filter((place) => place.id !== 'awaiting').map((place) => <button type="button" key={place.id} disabled={act.isPending} aria-label={`${item.productName}: ${place.label}`} onClick={() => act.mutate({ path: `items/${item.id}/place`, body: { place: place.id, qty: 1 }, done: place.id === 'good' ? 'Put back in stock' : 'Saved. Not added to stock' })}>{place.id === 'good' ? 'Arrived, good' : place.id === 'damaged' ? 'Arrived, damaged' : 'Will not come'}</button>)
          : null}{item.awaitingQty < item.qty && <button type="button" className="quiet" disabled={act.isPending} aria-label={`Undo for ${item.productName}`} onClick={() => act.mutate({ path: `items/${item.id}/place`, body: { place: 'awaiting' }, done: 'Waiting for it again' })}><Undo2 />Undo</button>}</div>
      </div>)}

      {sent && <><h3>Given instead</h3><Link className="return-sent" to={`/orders/${sent.id}`}><div>{sent.items.map((item) => <strong key={item.id}>{things(item)}</strong>)}<small>{sent.orderNumber} · {sent.status === 'delivered' ? 'customer has it' : sent.status === 'cancelled' ? 'came back' : sent.status === 'shipped' ? 'on the way' : 'to pack and send'}</small></div><ArrowRight /></Link></>}
      {data.note && <p className="return-note">Note: {data.note}</p>}
      {!state.cameBack && state.canCancel && <button type="button" className="return-cancel" disabled={act.isPending} onBlur={() => setCancelling(false)} onClick={() => cancelling ? act.mutate({ path: 'cancel', done: 'Cancelled. Everything is as before.' }) : setCancelling(true)}>{cancelling ? 'Click again to cancel it' : `Cancel this ${sent ? 'replacement' : 'refund'}`}</button>}
    </>}
  </article>
}

/** The returns of one order or shop sale, with the button to start another. */
export function ReturnsPanel({ returns, to }: { returns: OrderReturn[]; to: string | null }) {
  if (!returns.length && !to) return null
  return <section className="admin-panel returns-panel"><header><h2>Returns and replacements</h2><Undo2 /></header><div>
    {returns.map((item) => <ReturnCard data={item} key={item.id} />)}
    {to && <><p className="return-note">{returns.length ? 'Something else coming back?' : 'Wrong size, damaged or not wanted? Refund or replace only the items that come back.'}</p><Link className="admin-secondary" to={to}>Return or replace items</Link></>}
  </div></section>
}
