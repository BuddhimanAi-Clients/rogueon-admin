import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Copy, Gift, MapPin, MessageCircle, Pencil } from 'lucide-react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { apiRequest } from '../lib/api'
import { areaLabel, isNepalMobile, useDeliveryQuote } from '../lib/delivery'
import type { AdminOrder } from '../types/admin'
import type { DeliveryType } from '../types/delivery'
import { DeliveryAreaSelect } from './DeliveryAreaSelect'

const rupees = (value: string | number) => `Rs. ${Number(value).toLocaleString()}`

/** The message staff send the receiver, so they expect the parcel and know it is free. */
function messageFor(order: AdminOrder) {
  const branchPickup = order.shippingDeliveryType === 'Door2Branch'
  return [
    `Hi ${order.guestName}, a gift from ROGUEON is on its way to you with Nepal Can Move.`,
    `Tracking number: ${order.shipment?.carrierOrderId}`,
    branchPickup ? `Please collect it from their ${areaLabel(order.shippingBranch)} branch.` : `It is coming to: ${order.guestFullAddress}, ${areaLabel(order.shippingBranch)}.`,
    'You do not pay anything. Please keep this phone reachable for the courier.',
  ].join('\n')
}

/** Who gets a PR parcel, why, and the message that tells them. Details can be corrected until it is booked. */
export function PrReceiver({ order, editing, canEdit, onEdit, onSaved }: { order: AdminOrder; editing: boolean; canEdit: boolean; onEdit: (editing: boolean) => void; onSaved: () => void }) {
  const booked = order.shipment?.bookingStatus === 'booked' && order.status === 'shipped'
  async function copy() {
    try { await navigator.clipboard.writeText(messageFor(order)); toast.success('Message copied') }
    catch { toast.error('Copy did not work in this browser') }
  }
  return <section className="admin-panel pr-receiver">
    <header><h2>Send to</h2>{canEdit && !editing ? <button type="button" className="pr-edit" onClick={() => onEdit(true)}><Pencil />Correct</button> : <MapPin />}</header>
    {editing && canEdit
      ? <EditDelivery order={order} onClose={() => onEdit(false)} onSaved={() => { onEdit(false); onSaved() }} />
      : <address><strong>{order.guestName}</strong><a href={`tel:${order.guestPhone}`}>{order.guestPhone}</a><span>{order.guestFullAddress}</span><span>{areaLabel(order.shippingBranch)} · {order.shippingDeliveryType === 'Door2Branch' ? 'Branch pickup' : 'Home delivery'}</span></address>}
    <p className="pr-why"><Gift /><span><b>{order.posSale?.prRecipient}</b> · {order.posSale?.manualDiscountReason}<small>Created by {order.posSale?.cashierName} · <Link to={`/pos-sales/${order.posSale?.id}`}>POS ticket</Link></small></span></p>
    {booked && <div className="pr-message"><span>Tell the receiver</span><p>{messageFor(order)}</p><div><button type="button" className="admin-secondary" onClick={copy}><Copy />Copy message</button><a className="admin-primary" target="_blank" rel="noreferrer" href={`https://wa.me/${order.guestPhone.replace(/\D/g, '')}?text=${encodeURIComponent(messageFor(order))}`}><MessageCircle />WhatsApp</a></div></div>}
  </section>
}

function EditDelivery({ order, onClose, onSaved }: { order: AdminOrder; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({ name: order.guestName, phone: order.guestPhone, address: order.guestFullAddress ?? '', branch: order.shippingBranch ?? '', deliveryType: (order.shippingDeliveryType ?? 'Door2Door') as DeliveryType })
  const quote = useDeliveryQuote(form.branch)
  const set = (change: Partial<typeof form>) => setForm({ ...form, ...change })
  const save = useMutation({
    mutationFn: () => apiRequest(`/api/v1/admin/orders/${order.id}/delivery`, { method: 'PATCH', body: JSON.stringify(form) }),
    onSuccess: () => { toast.success('Delivery details saved'); onSaved() },
    onError: (error: Error) => toast.error(error.message),
  })
  const problem = form.name.trim().length < 2 ? 'Enter the name' : !isNepalMobile(form.phone) ? 'Enter a valid mobile number' : !form.branch ? 'Choose the area' : form.address.trim().length < 5 ? 'Enter the full address' : ''
  return <form className="admin-form pr-edit-form" onSubmit={(event) => { event.preventDefault(); if (!problem) save.mutate() }}>
    <label><span>Receiver’s name</span><input value={form.name} maxLength={120} onChange={(event) => set({ name: event.target.value })} /></label>
    <label><span>Phone</span><input type="tel" value={form.phone} maxLength={20} onChange={(event) => set({ phone: event.target.value })} /></label>
    <label htmlFor="pr-area"><span>Delivery area</span></label>
    <DeliveryAreaSelect id="pr-area" value={form.branch} onChange={(branch) => set({ branch, deliveryType: 'Door2Door' })} />
    <label><span>Full address</span><textarea rows={3} value={form.address} maxLength={500} onChange={(event) => set({ address: event.target.value })} /></label>
    {(quote.data?.length ?? 0) > 1 && <div className="pr-types" role="radiogroup" aria-label="Delivery type">{quote.data!.map((option) => <button type="button" role="radio" key={option.deliveryType} aria-checked={option.deliveryType === form.deliveryType} onClick={() => set({ deliveryType: option.deliveryType })}>{option.deliveryType === 'Door2Branch' ? 'Branch pickup' : 'Home delivery'}<b>{rupees(option.deliveryFee)}</b></button>)}</div>}
    <div className="pr-edit-actions"><button type="button" className="admin-secondary" onClick={onClose}>Cancel</button><button className="admin-primary" disabled={Boolean(problem) || save.isPending}>{save.isPending ? 'Saving…' : problem || 'Save'}</button></div>
  </form>
}
