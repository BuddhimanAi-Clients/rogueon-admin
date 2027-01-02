import { useEffect, useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { toast } from 'sonner'
import { apiRequest } from '../lib/api'
import { useEscape } from '../lib/use-escape'
import { DISCOUNT_REASONS } from '../lib/discount'
import { dateTime } from '../lib/time'
import type { DiscountChange } from '../types/admin'
import '../past-sale.css'
import '../social-order.css'

type Money = { percent: string; amount: string; total: string; paid: string; rest: string }
type Preview = { goods: string; before: Money; after: Money; isPaid: boolean; canSplit: boolean; needsConfirmation: boolean; courierTold: string | null }
type Props = {
  /** An online order or a counter sale; both are changed the same way. */
  kind: 'order' | 'sale'
  id: string
  number: string
  current: { percent: number; amount: number }
  /** Counter sales paid by QR have no cash part. */
  paidByQr?: boolean
  onClose: () => void
  /** After saving, when NCM was told to collect another amount. */
  onCourierDiffers?: () => void
}

const rs = (value: string | number) => 'Rs. ' + Number(value).toLocaleString()
const isMoney = (value: string) => /^\d{1,10}(\.\d{1,2})?$/.test(value)

/** Adds, changes or removes the discount of an order or sale that is already saved. */
export function DiscountDialog({ kind, id, number, current, paidByQr, onClose, onCourierDiffers }: Props) {
  const client = useQueryClient()
  useEscape(onClose)
  const had = current.amount > 0
  // A discount typed in rupees has a rounded percentage, so it is shown in rupees again.
  const asAmount = had && !Number.isInteger(current.percent)
  const [mode, setMode] = useState<'percent' | 'amount' | 'none'>(asAmount ? 'amount' : 'percent')
  const [value, setValue] = useState(had ? String(asAmount ? current.amount : current.percent) : '')
  const [reason, setReason] = useState('')
  // Null: worked out by the server.
  const [paid, setPaid] = useState<string | null>(null)
  const [confirmed, setConfirmed] = useState(false)
  const base = kind === 'order' ? `/api/v1/admin/orders/${id}/discount` : `/api/v1/admin/pos-sales/${id}/discount`

  const typed = value.trim()
  const wrong = mode === 'none' || !typed ? ''
    : !isMoney(typed) || !(Number(typed) > 0) ? mode === 'percent' ? 'Enter a percentage' : 'Enter an amount in rupees'
      : mode === 'percent' && Number(typed) > 100 ? 'At most 100%' : ''
  const ready = mode === 'none' || (typed !== '' && !wrong)
  const paidWrong = paid !== null && !isMoney(paid.trim())
  const change = { discount: mode === 'none' ? null : { [mode]: typed }, ...(paid !== null ? { paid: paid.trim() } : {}) }
  const key = JSON.stringify(change)
  // Waits for a pause in typing.
  const [asked, setAsked] = useState(key)
  useEffect(() => { const timer = setTimeout(() => setAsked(key), 250); return () => clearTimeout(timer) }, [key])
  const preview = useQuery({
    queryKey: ['discount-preview', base, asked],
    queryFn: async () => (await apiRequest<{ data: Preview }>(`${base}/preview`, { method: 'POST', body: asked })).data,
    enabled: ready && !paidWrong && asked === key, placeholderData: keepPreviousData, retry: false, gcTime: 0, staleTime: 0,
  })
  const seen = ready && !paidWrong && !preview.isError ? preview.data : undefined
  const checked = Boolean(seen) && asked === key && !preview.isFetching
  const problem = wrong || (ready && preview.isError ? preview.error.message : '')
  const edit = (next: () => void) => { next(); setConfirmed(false) }

  const save = useMutation({
    mutationFn: () => apiRequest(base, { method: 'PATCH', body: JSON.stringify({ ...change, reason: reason.trim(), expectedTotal: seen!.after.total, moneyConfirmed: confirmed }) }),
    onSuccess: async () => {
      const differs = Boolean(seen?.courierTold)
      // The comment is written from the order as it is now.
      const loaded = client.invalidateQueries()
      if (differs) await loaded; else void loaded
      toast.success(mode === 'none' ? 'Discount removed' : 'Discount saved')
      onClose()
      if (differs) onCourierDiffers?.()
    },
    onError: (error) => { toast.error(error.message); void preview.refetch() },
  })

  const names = kind === 'order' ? ['Paid to the store', 'Courier collects'] as const : ['Cash', 'QR'] as const
  const show = seen && (kind === 'sale' || seen.isPaid || Number(seen.after.rest) > 0)
  const blocked = mode !== 'none' && !typed ? 'Enter the discount'
    : problem ? 'Check the discount'
      : paidWrong ? 'Check the money'
        : reason.trim().length < 3 ? 'Give a reason'
          : !checked ? 'Checking…'
            : seen!.needsConfirmation && !confirmed ? 'Confirm the money' : ''

  return <div className="admin-modal-backdrop">
    <section className="admin-modal discount-dialog" role="dialog" aria-modal="true" aria-labelledby="discount-title">
      <header><div><p>{number}</p><h2 id="discount-title">{had ? 'Change the discount' : 'Add a discount'}</h2></div><button aria-label="Close" onClick={onClose}><X /></button></header>
      <div className="discount-body past-body">
        {had && <div className="social-chips"><button type="button" aria-pressed={mode !== 'none'} onClick={() => edit(() => { if (mode === 'none') { setMode('percent'); setValue('') } setPaid(null) })}>Another discount</button><button type="button" aria-pressed={mode === 'none'} onClick={() => edit(() => { setMode('none'); setPaid(null) })}>No discount</button></div>}
        {mode !== 'none' && <>
          <div className="social-discount-value">
            {(['percent', 'amount'] as const).map((next) => <button type="button" key={next} aria-pressed={mode === next} aria-label={next === 'percent' ? 'Percentage' : 'Rupees'} onClick={() => edit(() => { if (next !== mode) setValue(''); setMode(next); setPaid(null) })}>{next === 'percent' ? '%' : 'Rs.'}</button>)}
            <input autoFocus inputMode="decimal" autoComplete="off" value={value} placeholder={mode === 'percent' ? '10' : '500'} aria-label={mode === 'percent' ? 'Discount percent' : 'Discount in rupees'} aria-invalid={Boolean(problem)} aria-describedby="discount-problem" onChange={(event) => edit(() => { setValue(event.target.value.replace(/[^\d.]/g, '')); setPaid(null) })} />
          </div>
          {mode === 'percent' && <div className="social-chips">{[5, 10, 15, 20, 25].map((percent) => <button type="button" key={percent} aria-pressed={Number(typed) === percent} onClick={() => edit(() => { setValue(String(percent)); setPaid(null) })}>{percent}%</button>)}</div>}
        </>}
        <div id="discount-problem" aria-live="polite">{problem ? <p className="past-error">{problem}</p> : <p className="past-hint">The whole discount on the products{had ? ', instead of the old one' : ''}.{kind === 'order' ? ' Delivery stays the same.' : ''}</p>}</div>
        <label className="social-field"><span>Reason (only your team sees it)</span><input value={reason} maxLength={300} autoComplete="off" placeholder="Why is it changed?" onChange={(event) => setReason(event.target.value)} /></label>
        <div className="social-chips">{['Forgot to add it', 'Wrong discount given', ...(mode === 'none' ? [] : DISCOUNT_REASONS)].map((text) => <button type="button" key={text} aria-pressed={reason === text} onClick={() => setReason(text)}>{text}</button>)}</div>
        {seen && <div className="discount-compare" aria-live="polite">
          <p><span /><small>Before</small><small>After</small></p>
          <p><span>Discount</span><span>{rs(seen.before.amount)}</span><b>{rs(seen.after.amount)}</b></p>
          <p><span>Total</span><span>{rs(seen.before.total)}</span><b>{rs(seen.after.total)}</b></p>
          {show && <><p><span>{kind === 'order' && !seen.isPaid ? 'To pay first' : names[0]}</span><span>{rs(seen.before.paid)}</span><b>{rs(seen.after.paid)}</b></p>
            <p><span>{names[1]}</span><span>{rs(seen.before.rest)}</span><b>{rs(seen.after.rest)}</b></p></>}
        </div>}
        {(seen?.canSplit || paid !== null) && <label className="social-field"><span>{kind === 'order' ? 'What the customer paid the store, in total' : 'Cash part'}</span><input inputMode="decimal" autoComplete="off" value={paid ?? seen?.after.paid.replace(/\.00$/, '') ?? ''} aria-invalid={paidWrong} onChange={(event) => edit(() => setPaid(event.target.value.replace(/[^\d.]/g, '')))} />{paid !== null && <button type="button" className="discount-reset" onClick={() => edit(() => setPaid(null))}>Work it out again</button>}</label>}
        {seen?.courierTold && <p className="past-notice"><span>Nepal Can Move was told to collect <b>{rs(seen.courierTold)}</b>. After saving, you can send NCM a ready comment to change it to <b>{rs(seen.after.rest)}</b>.</span></p>}
        {seen?.needsConfirmation && <label className="discount-confirm"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /><span>{confirmText(kind, seen, Boolean(paidByQr))}</span></label>}
      </div>
      <footer><button type="button" className="admin-secondary" onClick={onClose}>Close</button><button type="button" className="admin-primary" disabled={Boolean(blocked) || save.isPending} onClick={() => save.mutate()}>{save.isPending ? 'Saving…' : blocked || (mode === 'none' ? 'Remove discount' : 'Save discount')}</button></footer>
    </section>
  </div>
}

function confirmText(kind: Props['kind'], { before, after }: Preview, paidByQr: boolean) {
  const less = Number(after.total) < Number(before.total)
  const parts = kind === 'sale' ? (Number(after.paid) && Number(after.rest) ? `${rs(after.paid)} in cash and ${rs(after.rest)} by QR` : `${rs(after.total)} ${paidByQr ? 'by QR' : 'in cash'}`)
    : Number(after.rest) ? `${rs(after.paid)} to the store, and ${rs(after.rest)} goes through the courier` : `${rs(after.total)} to the store`
  return `The customer paid ${parts}.${less ? ' If they had paid more, the difference was given back.' : ''}`
}

/** Who changed the discount, when and why. */
export function DiscountHistory({ changes }: { changes?: DiscountChange[] }) {
  if (!changes?.length) return null
  const label = (percent: string, amount: string) => Number(amount) > 0 ? `${Number(percent)}% (${rs(amount)})` : 'no discount'
  return <div className="discount-history"><strong>Discount changes</strong><ul>{changes.map((change) => <li key={change.id}>
    <span>{label(change.beforePercent, change.beforeAmount)} → <b>{label(change.afterPercent, change.afterAmount)}</b></span>
    <small>{change.changedByName}, {dateTime(change.createdAt)}. {change.reason}{change.beforeReason ? ` (before: ${change.beforeReason})` : ''}</small>
  </li>)}</ul></div>
}
