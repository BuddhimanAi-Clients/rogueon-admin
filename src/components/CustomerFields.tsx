import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Check, Search, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { findCustomers, localPhone, type CustomerInput } from '../lib/sale-customer'
import type { Customer } from '../types/admin'
import { Select } from './Select'

export type PickedCustomer = Pick<Customer, 'id' | 'fullName' | 'normalizedPhone'> & { tierName?: string | null; discountPercent?: string }

/** Find a registered customer by phone, email or name. */
export function CustomerSearch({ value, initial = '', autoFocus, onChange, onNew }: { value: PickedCustomer | null; initial?: string; autoFocus?: boolean; onChange: (customer: PickedCustomer | null) => void; onNew: (typed: string) => void }) {
  const [search, setSearch] = useState(initial)
  const term = search.trim()
  const matches = useQuery({ queryKey: ['admin-customers', 'pick', term], enabled: !value && term.length >= 2, queryFn: () => findCustomers(term) })
  if (value) return <div className="customer-picked"><Check /><span><strong>{value.fullName}</strong><small>{localPhone(value.normalizedPhone)}{value.tierName ? ` · ${value.tierName}` : ''}</small></span><button type="button" onClick={() => onChange(null)}>Change</button></div>
  return <div className="customer-search">
    <label><Search /><input type="search" autoFocus={autoFocus} value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault() }} placeholder="Search phone, email or name" aria-label="Search customers" /></label>
    {matches.data?.map((item) => <button type="button" key={item.id} onClick={() => onChange(item)}><strong>{item.fullName}</strong><span>{localPhone(item.normalizedPhone)}</span></button>)}
    {matches.isError && <p>{matches.error.message}</p>}
    {matches.data?.length === 0 && <button type="button" className="none" onClick={() => onNew(term)}><strong><UserPlus />No match</strong><span>Add as a new customer</span></button>}
  </div>
}

/** The details of a new customer. */
export function NewCustomerForm({ pending, submitLabel, name = '', phone = '', onSubmit }: { pending: boolean; submitLabel: string; name?: string; phone?: string; onSubmit: (input: CustomerInput) => void }) {
  const [calendar, setCalendar] = useState<'AD' | 'BS'>('AD')
  return <form className="admin-form new-customer" onSubmit={(event) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const text = (field: string) => String(form.get(field) ?? '').trim()
    const [year, month, day] = text('dob').split('-').map(Number)
    if (month! > 12 || day! > 32) { toast.error('Check the date of birth'); return }
    onSubmit({ fullName: text('fullName'), phone: text('phone'), email: text('email'), dobCalendar: calendar, dob: { year: year!, month: month!, day: day! } })
  }}>
    <label><span>Full name</span><input name="fullName" defaultValue={name} maxLength={120} required /></label>
    <label><span>Phone</span><input name="phone" type="tel" inputMode="tel" autoComplete="off" defaultValue={phone} placeholder="98XXXXXXXX" required /></label>
    <label><span>Email</span><input name="email" type="email" inputMode="email" autoComplete="off" required /></label>
    <label><span>Birthday calendar</span><Select value={calendar} onChange={(event) => setCalendar(event.target.value as 'AD' | 'BS')}><option value="AD">AD (English)</option><option value="BS">BS (Nepali)</option></Select></label>
    {calendar === 'AD'
      ? <label><span>Date of birth</span><input key="ad" name="dob" type="date" max={new Date().toISOString().slice(0, 10)} required /></label>
      : <label><span>Date of birth (BS)</span><input key="bs" name="dob" pattern="\d{4}-\d{1,2}-\d{1,2}" placeholder="2057-05-15" required /></label>}
    <button className="admin-primary" disabled={pending}>{pending ? 'Saving…' : submitLabel}</button>
  </form>
}
