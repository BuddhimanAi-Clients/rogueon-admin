import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { toast } from 'sonner'
import { apiRequest } from '../lib/api'
import { localPhone, nepalPhone, registerCustomer, type CustomerInput } from '../lib/sale-customer'
import type { AdminPosSale } from '../types/admin'
import { CustomerSearch, NewCustomerForm, type PickedCustomer } from './CustomerFields'

type Way = 'find' | 'new' | 'note'

/** Someone bought without giving details and came back with them. */
export function AddCustomerDialog({ sale, onClose }: { sale: AdminPosSale; onClose: () => void }) {
  const client = useQueryClient()
  const [way, setWay] = useState<Way>('find')
  const [picked, setPicked] = useState<PickedCustomer | null>(null)
  const [name, setName] = useState(sale.walkInName ?? '')
  const [phone, setPhone] = useState(localPhone(sale.walkInPhone))
  const noteWrong = phone.trim() !== '' && !nepalPhone(phone)
  const save = useMutation({
    mutationFn: async (body: { customerProfileId: string } | { walkInName: string; walkInPhone: string } | { create: CustomerInput }) => {
      let send: unknown = body
      if ('create' in body) {
        const { customer, known } = await registerCustomer(body.create)
        if (known) return { known: customer }
        send = { customerProfileId: customer.id }
      }
      return (await apiRequest<{ data: { customer: { fullName: string } | null; newTier: string | null } }>(`/api/v1/admin/pos-sales/${sale.id}/customer`, { method: 'PATCH', body: JSON.stringify(send) })).data
    },
    onSuccess: (result) => {
      if ('known' in result) { setPicked(result.known); setWay('find'); toast.info(`${result.known.fullName} is already a customer. Check and add them.`); return }
      for (const queryKey of [['admin-pos-sale', sale.id], ['admin-pos-sales'], ['admin-customers']]) void client.invalidateQueries({ queryKey })
      toast.success(result.customer ? `${result.customer.fullName} added to this sale${result.newTier ? `, and is now ${result.newTier}` : ''}` : 'Details saved')
      onClose()
    },
    onError: (error) => toast.error(error.message),
  })
  return <div className="admin-modal-backdrop" onKeyDown={(event) => { if (event.key === 'Escape') onClose() }}>
    <section className="admin-modal add-customer" role="dialog" aria-modal="true" aria-labelledby="add-customer-title">
      <header><div><p>UNKNOWN CUSTOMER</p><h2 id="add-customer-title">Add their details</h2></div><button aria-label="Close" onClick={onClose}><X /></button></header>
      <div className="add-customer-body">
        <div className="segmented" role="tablist">{([['find', 'Find'], ['new', 'New'], ['note', 'Name only']] as const).map(([id, label]) => <button type="button" role="tab" key={id} aria-selected={way === id} onClick={() => setWay(id)}>{label}</button>)}</div>
        {way === 'find' && <>
          <CustomerSearch autoFocus value={picked} initial={localPhone(sale.walkInPhone)} onChange={setPicked} onNew={(typed) => { if (/^[\d\s+-]+$/.test(typed)) setPhone(typed); else setName(typed); setWay('new') }} />
          <button type="button" className="admin-primary" disabled={!picked || save.isPending} onClick={() => picked && save.mutate({ customerProfileId: picked.id })}>{save.isPending ? 'Saving…' : picked ? `Add ${picked.fullName}` : 'Choose a customer'}</button>
        </>}
        {way === 'new' && <NewCustomerForm pending={save.isPending} submitLabel="Create and add to sale" name={name} phone={phone} onSubmit={(create) => save.mutate({ create })} />}
        {way === 'note' && <form className="admin-form new-customer" onSubmit={(event) => { event.preventDefault(); if (!noteWrong) save.mutate({ walkInName: name.trim(), walkInPhone: phone.trim() }) }}>
          <label><span>Name</span><input value={name} maxLength={120} onChange={(event) => setName(event.target.value)} /></label>
          <label><span>Phone (optional)</span><input type="tel" inputMode="tel" value={phone} maxLength={32} aria-invalid={noteWrong} onChange={(event) => setPhone(event.target.value)} placeholder="98XXXXXXXX" /></label>
          <button className="admin-primary" disabled={save.isPending || noteWrong || (!name.trim() && !phone.trim())}>{save.isPending ? 'Saving…' : noteWrong ? 'Check the phone number' : 'Save name'}</button>
        </form>}
        <small>{way === 'note' ? 'Only noted on this sale. No membership, and you can add the full details later.' : `The amount paid stays the same. Rs. ${Number(sale.total).toLocaleString()} counts towards their ${new Date(sale.createdAt).getFullYear()} membership. This cannot be changed to another customer afterwards.`}</small>
      </div>
    </section>
  </div>
}
