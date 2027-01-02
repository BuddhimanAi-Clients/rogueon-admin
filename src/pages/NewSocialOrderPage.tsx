import { useMemo, useRef, useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Boxes, Check, Copy, MessageCircle, Minus, PackageX, Percent, Plus, Trash2, Truck, UserCheck } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { DeliveryAreaSelect } from '../components/DeliveryAreaSelect'
import { Img } from '../components/Img'
import { ProductSearch, type Product, type Variant } from '../components/ProductSearch'
import { ApiError, apiRequest } from '../lib/api'
import { areaLabel, isNepalMobile, useDeliveryQuote } from '../lib/delivery'
import { SOCIAL_SOURCES, SOURCE_LABELS, type SocialSource } from '../lib/order-source'
import { findCustomers, nepalPhone } from '../lib/sale-customer'
import { useDebounced } from '../lib/use-debounced'
import { Select } from '../components/Select'
import type { AdminOrder } from '../types/admin'
import type { DeliveryType } from '../types/delivery'
import '../past-sale.css'
import '../social-order.css'

type Line = { product: Product; variant: Variant; qty: number }
type Preview = {
  lines: { variantId: string; price: string; originalPrice: string | null; saleName: string | null; lineTotal: string; stockQty: number }[]
  problems: { variantId: string; message: string }[]
  subtotal: string
  /** Missing on an older server, which takes no discount. */
  discount?: { percent: string; amount: string; problem: string | null }
  advancePercent: string
  delivery: { fee: string; deliveryType: DeliveryType | 'SelfPickup'; total: string; payNow: string; payCourier: string } | null
}
const EMPTY = { name: '', phone: '', address: '', email: '' }
const NO_BIRTHDAY = { calendar: 'AD' as 'AD' | 'BS', date: '' }
const DISCOUNT_REASONS = ['Loyal customer', 'Price match', 'Bulk purchase', 'Damaged / stained item', 'Staff purchase']
const rs = (value: number | string) => `Rs. ${Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`

/** An order agreed in a chat or on the phone, typed in by the Admin with the website's prices and payment rules. */
export function NewSocialOrderPage() {
  const navigate = useNavigate()
  const client = useQueryClient()
  const [source, setSource] = useState<SocialSource>('instagram')
  const [handle, setHandle] = useState('')
  const [lines, setLines] = useState<Line[]>([])
  const [customer, setCustomer] = useState(EMPTY)
  const [birthday, setBirthday] = useState(NO_BIRTHDAY)
  const [branch, setBranch] = useState('')
  const [deliveryType, setDeliveryType] = useState<DeliveryType>('Door2Door')
  const [pickup, setPickup] = useState(false)
  const [courierPayment, setCourierPayment] = useState<'cod' | 'qr'>('cod')
  // Nobody collects cash for a pickup, so it is always paid in full.
  const paymentMethod = pickup ? 'qr' : courierPayment
  // Null while no discount is being given.
  const [discount, setDiscount] = useState<{ mode: 'percent' | 'amount'; value: string; reason: string } | null>(null)
  const [paid, setPaid] = useState('')
  const [note, setNote] = useState('')
  const attempt = useRef({ body: '', id: '' })

  const options = useDeliveryQuote(branch)
  const discountValue = Number(discount?.value)
  const discountTyped = discount?.value.trim() ?? ''
  const discountWrong = !discountTyped ? ''
    : !/^\d{1,10}(\.\d{1,2})?$/.test(discountTyped) || !(discountValue > 0) ? discount!.mode === 'percent' ? 'Enter a percentage' : 'Enter an amount in rupees'
    : discount!.mode === 'percent' && discountValue > 100 ? 'At most 100%' : ''
  const discountOff = discount && discountTyped && !discountWrong ? { [discount.mode]: discountTyped } : null
  const order = { items: lines.map((line) => ({ variantId: line.variant.id, qty: line.qty })), paymentMethod, ...(discountOff ? { discount: discountOff } : {}), ...(pickup ? { deliveryType: 'SelfPickup' } : { deliveryType, ...(branch ? { branch } : {}) }) }
  const key = JSON.stringify(order)
  const settled = useDebounced(key, 250)
  const preview = useQuery({
    queryKey: ['social-order-preview', settled],
    enabled: lines.length > 0 && settled === key,
    queryFn: async () => (await apiRequest<{ data: Preview }>('/api/v1/admin/orders/preview', { method: 'POST', body: settled })).data,
    placeholderData: keepPreviousData,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  })
  const checked = lines.length > 0 && settled === key && preview.isSuccess && !preview.isPlaceholderData && !preview.isFetching
  const quote = lines.length ? preview.data : undefined
  const quoted = useMemo(() => new Map(quote?.lines.map((line) => [line.variantId, line])), [quote])
  const problems = quote?.problems ?? []
  const discountProblem = discountWrong || (discountOff && quote?.discount?.problem) || ''
  const off = discountOff ? Number(quote?.discount?.amount ?? 0) : 0
  const due = pickup || branch ? quote?.delivery ?? null : null
  // What they really paid; the rest is worked out from the current total. In paisa, so the sums are exact.
  const paisa = (value: string) => Math.round(Number(value) * 100)
  const typed = paid.trim()
  const paidValid = /^\d{1,10}(\.\d{1,2})?$/.test(typed) && paisa(typed) > 0
  const left = due && paidValid ? (paisa(due.total) - paisa(typed)) / 100 : null
  const short = due && paidValid ? (paisa(due.payNow) - paisa(typed)) / 100 : 0
  // Everything given away and nothing to deliver: no money changes hands.
  const nothingToPay = Boolean(due) && Number(due!.total) === 0
  const paidProblem = !due || !typed ? ''
    : !paidValid ? 'Enter an amount in rupees'
    : left! < 0 ? `That is ${rs(-left!)} more than the total`
    : paymentMethod === 'qr' && left! > 0 ? `${rs(left!)} is missing. ${pickup ? 'A pickup order is paid in full before you hand it over.' : 'If the courier should collect it, choose Cash on delivery.'}` : ''
  const phoneWrong = customer.phone.trim() !== '' && !isNepalMobile(customer.phone)
  const emailWrong = customer.email.trim() !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email.trim())
  // Every order counts towards the membership of this phone number.
  const mobile = useDebounced(nepalPhone(customer.phone), 300)
  const known = useQuery({ queryKey: ['admin-customers', 'phone', mobile], enabled: Boolean(mobile), queryFn: async () => (await findCustomers(mobile!)).find((item) => item.normalizedPhone === mobile) ?? null })
  const member = mobile && mobile === nepalPhone(customer.phone) ? known.data ?? null : null
  const [birthYear, birthMonth, birthDay] = birthday.date.split('-').map(Number)
  const askBirthday = !member?.birthDate
  const birthdayTyped = askBirthday && birthday.date.trim() !== ''
  const birthdayWrong = birthdayTyped && !(/^\d{4}-\d{1,2}-\d{1,2}$/.test(birthday.date.trim()) && birthMonth! >= 1 && birthMonth! <= 12 && birthDay! >= 1 && birthDay! <= 32)
  const blocker = !lines.length ? 'Add what they want'
    : discount && !discountTyped ? 'Enter or remove the discount'
    : discountProblem ? 'Check the discount'
    : discount && discount.reason.trim().length < 3 ? 'Give a reason for the discount'
    : customer.name.trim().length < 2 ? 'Enter the customer’s name'
    : !isNepalMobile(customer.phone) ? 'Enter a valid mobile number'
    : !pickup && !branch ? 'Choose the delivery area'
    : !pickup && customer.address.trim().length < 5 ? 'Enter the full address'
    : emailWrong ? 'Check the email address'
    : birthdayWrong ? 'Check the date of birth'
    : preview.isError && settled === key ? preview.error.message
    : problems.length ? 'Not enough stock'
    : !checked || !due ? 'Checking…'
    : !typed && !nothingToPay ? 'Enter what they paid'
    : paidProblem ? 'Check the amount paid' : ''

  const set = (change: Partial<typeof EMPTY>) => setCustomer((current) => ({ ...current, ...change }))
  function add(product: Product, variant: Variant) {
    setLines((current) => current.some((line) => line.variant.id === variant.id)
      ? current.map((line) => line.variant.id === variant.id ? { ...line, qty: line.qty + 1 } : line)
      : [...current, { product, variant, qty: 1 }])
  }
  const setQty = (id: string, qty: number) => setLines((current) => current.map((line) => line.variant.id === id ? { ...line, qty } : line))
  const remove = (id: string) => setLines((current) => current.filter((line) => line.variant.id !== id))

  const messageReady = Boolean(due) && checked && !problems.length && !discountProblem
  const message = due ? [
    `Hi${customer.name.trim() ? ` ${customer.name.trim()}` : ''}, here is your ROGUEON order:`,
    ...lines.map((line) => `• ${line.qty} × ${line.product.name}, ${line.variant.size} / ${line.variant.color}: ${rs(quoted.get(line.variant.id)?.lineTotal ?? 0)}`),
    ...(off > 0 ? [`Discount${discount!.mode === 'percent' ? ` (${discountValue}%)` : ''}: -${rs(off)}`] : []),
    pickup ? 'Pickup from our store: come yourself or send a rider (Pathao, inDrive). You pay the rider.' : `Delivery to ${areaLabel(branch)}${deliveryType === 'Door2Branch' ? ' (collect from the courier branch)' : ''}: ${rs(due.fee)}`,
    `Total: ${rs(due.total)}`,
    '',
    nothingToPay ? 'There is nothing to pay.' : paymentMethod === 'cod' ? `Please pay ${rs(due.payNow)} now to confirm, and ${rs(due.payCourier)} in cash when it arrives.` : `Please pay ${rs(due.payNow)} to confirm.`,
    ...(nothingToPay ? [] : ['Send us a screenshot after paying.']),
  ].join('\n') : ''
  async function copy() {
    try { await navigator.clipboard.writeText(message); toast.success('Message copied. Paste it in the chat.') }
    catch { toast.error('Copy did not work in this browser') }
  }

  const save = useMutation({
    mutationFn: async (bookNow: boolean) => {
      const { email, address, ...who } = customer
      const body = {
        ...order, source, sourceHandle: handle, bookNow,
        customer: { ...who, ...(pickup ? {} : { address }), ...(email.trim() ? { email: email.trim() } : {}), ...(birthdayTyped ? { birthday: { dobCalendar: birthday.calendar, dob: { year: birthYear, month: birthMonth, day: birthDay } } } : {}) },
        ...(discountOff ? { discount: { ...discountOff, reason: discount!.reason.trim() } } : {}),
        staffNote: note, paymentReceived: true, expectedTotal: due!.total,
        // Only sent when it differs from what we asked for.
        ...(short !== 0 ? { amountReceived: typed } : {}),
      }
      // Pressing again after a lost answer sends the same id, so there is one order.
      const signature = JSON.stringify({ ...body, bookNow: undefined })
      if (attempt.current.body !== signature) attempt.current = { body: signature, id: crypto.randomUUID() }
      return apiRequest<{ data: AdminOrder; bookingError: string | null }>('/api/v1/admin/orders', { method: 'POST', body: JSON.stringify({ ...body, requestId: attempt.current.id }) })
    },
    onSuccess: ({ data, bookingError }) => {
      void client.invalidateQueries()
      if (bookingError) toast.warning(`Order saved, but the courier was not booked. ${bookingError}`, { duration: 12_000 })
      else toast.success(data.status === 'shipped' ? 'Order created and courier booked' : 'Order created')
      navigate(`/orders/${data.id}`)
    },
    onError: (error) => {
      toast.error(error.message, { duration: 7_000 })
      // Stock or prices changed meanwhile: show the new state.
      if (error instanceof ApiError && error.status === 409) void preview.refetch()
    },
  })

  const advance = Number(quote?.advancePercent ?? 0)
  return <main className="admin-page past-sale">
    <Link className="admin-back" to="/orders"><ArrowLeft />Online orders</Link>
    <header className="admin-page-head"><div><p>ORDERED IN CHAT OR BY PHONE</p><h1>NEW SOCIAL ORDER</h1><span>Fill this in for the customer. Then pack and send it like a website order.</span></div></header>
    <div className="past-grid">
      <div className="past-steps">
        <section className="admin-panel">
          <header><div><p>STEP 1</p><h2>Where did they order?</h2></div></header>
          <div className="past-body">
            <div className="social-sources" role="group" aria-label="Where they ordered">{SOCIAL_SOURCES.map((id) => <button type="button" key={id} aria-pressed={source === id} onClick={() => setSource(id)}>{SOURCE_LABELS[id]}</button>)}</div>
            {source !== 'phone' && <label className="social-field"><span>Their username (optional)</span><input value={handle} maxLength={120} autoCapitalize="none" autoComplete="off" placeholder="@username" onChange={(event) => setHandle(event.target.value)} /></label>}
          </div>
        </section>

        <section className="admin-panel">
          <header><div><p>STEP 2</p><h2>What do they want?</h2></div></header>
          <div className="past-body">
            <ProductSearch inStockOnly onAdd={add} inSale={(id) => lines.find((line) => line.variant.id === id)?.qty ?? 0} />
            {lines.length > 0 && <div className="past-lines social-lines">{lines.map((line) => {
              const info = quoted.get(line.variant.id)
              const stock = info?.stockQty ?? line.variant.stockQty ?? 0
              return <article key={line.variant.id} className={line.qty > stock ? 'short' : ''}>
                <span className="inv-photo">{line.product.images[0] ? <Img size="thumb" src={line.product.images[0]} alt="" /> : <Boxes />}</span>
                <div className="past-line-name"><strong>{line.product.name}</strong><small>{line.variant.size} / {line.variant.color}{info?.saleName ? ` · ${info.saleName}` : ''}</small><em>{line.qty > stock ? stock > 0 ? `Only ${stock} in stock` : 'None left in stock' : `${stock} in stock`}</em></div>
                <div className="past-qty"><button type="button" aria-label="One less" disabled={line.qty <= 1} onClick={() => setQty(line.variant.id, line.qty - 1)}><Minus /></button><b>{line.qty}</b><button type="button" aria-label="One more" disabled={line.qty >= stock} onClick={() => setQty(line.variant.id, line.qty + 1)}><Plus /></button></div>
                <div className="social-price">{info ? <>{info.originalPrice && <s>{rs(Number(info.originalPrice) * line.qty)}</s>}<span>{rs(info.lineTotal)}</span></> : '…'}</div>
                <button type="button" className="past-remove" aria-label={`Remove ${line.product.name} ${line.variant.size}`} onClick={() => remove(line.variant.id)}><Trash2 /></button>
              </article>
            })}</div>}
            {lines.length > 0 && !discount && <button type="button" className="admin-secondary social-discount-add" onClick={() => setDiscount({ mode: 'percent', value: '', reason: '' })}><Percent />Give a discount</button>}
            {lines.length > 0 && discount && <div className="social-discount" role="group" aria-label="Discount">
              <div className="social-discount-head"><strong>Discount</strong><button type="button" onClick={() => setDiscount(null)}>Remove</button></div>
              <div className="social-discount-value">
                {(['percent', 'amount'] as const).map((mode) => <button type="button" key={mode} aria-pressed={discount.mode === mode} aria-label={mode === 'percent' ? 'Percentage' : 'Rupees'} onClick={() => setDiscount({ ...discount, mode, value: mode === discount.mode ? discount.value : '' })}>{mode === 'percent' ? '%' : 'Rs.'}</button>)}
                <input autoFocus inputMode="decimal" autoComplete="off" value={discount.value} placeholder={discount.mode === 'percent' ? '10' : '500'} aria-label={discount.mode === 'percent' ? 'Discount percent' : 'Discount in rupees'} aria-invalid={Boolean(discountProblem)} aria-describedby="social-discount-result" onChange={(event) => setDiscount({ ...discount, value: event.target.value.replace(/[^\d.]/g, '') })} />
              </div>
              {discount.mode === 'percent' && <div className="social-chips">{[5, 10, 15, 20, 25].map((percent) => <button type="button" key={percent} aria-pressed={discountValue === percent} onClick={() => setDiscount({ ...discount, value: String(percent) })}>{percent}%</button>)}</div>}
              <label className="social-field"><span>Reason (only your team sees it)</span><input value={discount.reason} maxLength={300} autoComplete="off" placeholder="Why this discount?" onChange={(event) => setDiscount({ ...discount, reason: event.target.value })} /></label>
              <div className="social-chips">{DISCOUNT_REASONS.map((reason) => <button type="button" key={reason} aria-pressed={discount.reason === reason} onClick={() => setDiscount({ ...discount, reason })}>{reason}</button>)}</div>
              <div id="social-discount-result" aria-live="polite">{discountProblem ? <p className="past-error">{discountProblem}</p> : <p className="past-hint">{off > 0 && quote ? `${rs(off)} off. The products now cost ${rs(Number(quote.subtotal) - off)}.` : 'Taken off the products, not the delivery fee.'}</p>}</div>
            </div>}
          </div>
        </section>

        <section className="admin-panel">
          <header><div><p>STEP 3</p><h2>Who and where?</h2></div></header>
          <div className="past-body">
            <div className="social-pay" role="group" aria-label="How they get it">
              <button type="button" aria-pressed={!pickup} onClick={() => setPickup(false)}><strong>Nepal Can Move</strong><small>The courier delivers, delivery fee added</small></button>
              <button type="button" aria-pressed={pickup} onClick={() => setPickup(true)}><strong>Self pickup / own rider</strong><small>They come or send Pathao or inDrive, no delivery fee</small></button>
            </div>
            <div className="past-two">
              <label><span>Name</span><input value={customer.name} maxLength={120} autoComplete="off" onChange={(event) => set({ name: event.target.value })} /></label>
              <label><span>Phone</span><input type="tel" inputMode="tel" value={customer.phone} maxLength={20} autoComplete="off" placeholder="98XXXXXXXX" aria-invalid={phoneWrong} onChange={(event) => set({ phone: event.target.value })} /></label>
            </div>
            {member && <p className="past-hint" role="status"><UserCheck />{member.fullName} · {member.tierName ?? 'No tier yet'} · {rs(member.eligibleNetSpend)} this year</p>}
            {!pickup && <><div className="social-field"><label htmlFor="social-area"><span>Delivery area</span><i hidden /></label><DeliveryAreaSelect id="social-area" value={branch} onChange={(next) => { setBranch(next); setDeliveryType('Door2Door') }} /></div>
            <label className="social-field"><span>Full address</span><textarea rows={2} value={customer.address} maxLength={500} placeholder="Street, house or a landmark near it" onChange={(event) => set({ address: event.target.value })} /></label>
            {branch && options.isError && <p className="past-error" role="alert">{options.error.message}</p>}
            {(options.data?.length ?? 0) > 1 && <div className="pr-types" role="radiogroup" aria-label="Delivery type">{options.data!.map((option) => <button type="button" role="radio" key={option.deliveryType} aria-checked={option.deliveryType === deliveryType} onClick={() => setDeliveryType(option.deliveryType)}>{option.deliveryType === 'Door2Branch' ? 'Branch pickup' : 'Home delivery'}<b>{rs(option.deliveryFee)}</b></button>)}</div>}</>}
            <label className="social-field"><span>Email (optional, sends them a receipt)</span><input type="email" value={customer.email} maxLength={320} autoComplete="off" aria-invalid={emailWrong} onChange={(event) => set({ email: event.target.value })} /></label>
            {askBirthday && <div className="past-two">
              <label><span>Date of birth (optional)</span>{birthday.calendar === 'AD'
                ? <input key="ad" type="date" value={birthday.date} max={new Date().toISOString().slice(0, 10)} onChange={(event) => setBirthday({ ...birthday, date: event.target.value })} />
                : <input key="bs" value={birthday.date} maxLength={10} autoComplete="off" placeholder="2057-05-15" aria-invalid={birthdayWrong} onChange={(event) => setBirthday({ ...birthday, date: event.target.value })} />}</label>
              <label><span>Birthday calendar</span><Select value={birthday.calendar} onChange={(event) => setBirthday({ calendar: event.target.value as 'AD' | 'BS', date: '' })}><option value="AD">AD (English)</option><option value="BS">BS (Nepali)</option></Select></label>
            </div>}
            <p className="past-hint">The order counts towards their membership by phone number.</p>
          </div>
        </section>

        <section className="admin-panel">
          <header><div><p>STEP 4</p><h2>How will they pay?</h2></div></header>
          <div className="past-body">
            <div className="social-pay" role="group" aria-label="Payment method">
              {!pickup && <button type="button" aria-pressed={paymentMethod === 'cod'} onClick={() => setCourierPayment('cod')}><strong>Cash on delivery</strong><small>{!quote ? 'Part of it now' : advance > 0 ? `Delivery fee and ${advance}% of the items now` : 'Delivery fee now'}, the rest to the courier</small></button>}
              <button type="button" aria-pressed={paymentMethod === 'qr'} onClick={() => setCourierPayment('qr')}><strong>Full payment</strong><small>{pickup ? 'Paid in full before you hand it over' : 'Everything now, nothing to the courier'}</small></button>
            </div>
            <label className="social-field"><span>Note for the team (optional)</span><input value={note} maxLength={1000} onChange={(event) => setNote(event.target.value)} placeholder="e.g. Call after 5pm" /></label>
          </div>
        </section>
      </div>

      <aside className="past-summary admin-panel">
        <header><div><p>CHECK AND CREATE</p><h2>{SOURCE_LABELS[source]} order</h2></div></header>
        <div className="past-body">
          {lines.length ? <><ul>{lines.map((line) => <li key={line.variant.id}><span>{line.qty} × {line.product.name} · {line.variant.size}</span><b>{quoted.has(line.variant.id) ? rs(quoted.get(line.variant.id)!.lineTotal) : '…'}</b></li>)}</ul>
            {off > 0 && <p className="past-row"><span>Discount{discount!.mode === 'percent' ? ` ${discountValue}%` : ''}</span><b>−{rs(off)}</b></p>}
            <p className="past-row"><span>{pickup ? 'Self pickup / own rider' : `Delivery${branch ? ` to ${areaLabel(branch)}` : ''}`}</span><b>{pickup ? 'No fee' : due ? rs(due.fee) : branch ? '…' : 'Choose the area'}</b></p>
            <p className="past-total"><span>{due ? 'Total' : 'Items'}</span><strong>{due ? rs(due.total) : quote ? rs(Number(quote.subtotal) - off) : '…'}</strong></p></>
            : <p className="past-hint">Add products to see the total.</p>}
          {problems.length > 0 && <div className="past-notice bad" role="alert"><PackageX /><div><strong>Not enough stock</strong>{problems.map((item) => <span key={item.variantId}>{item.message}</span>)}</div></div>}
          {due && lines.length > 0 && <>
            <div className="social-due"><p><span>Ask them to pay</span><b>{rs(due.payNow)}</b></p></div>
            <div className="social-message"><button type="button" className="admin-secondary" disabled={!messageReady} onClick={copy}><Copy />Copy message</button>
              {source === 'whatsapp' && messageReady && isNepalMobile(customer.phone) && <a className="admin-secondary" target="_blank" rel="noreferrer" href={`https://wa.me/977${customer.phone.replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(message)}`}><MessageCircle />WhatsApp</a>}</div>
            {nothingToPay ? <p className="past-hint">The discount covers everything, so there is nothing to pay.</p> : <div className="social-paid">
              <label htmlFor="social-paid">How much did they pay?</label>
              <div><span aria-hidden="true">Rs.</span><input id="social-paid" inputMode="decimal" autoComplete="off" value={paid} placeholder="0" aria-invalid={Boolean(paidProblem)} aria-describedby="social-paid-result" onChange={(event) => setPaid(event.target.value.replace(/[^\d.]/g, ''))} />
                <button type="button" disabled={!checked} onClick={() => setPaid(String(Number(due.payNow)))}>{rs(due.payNow)}</button></div>
              <div id="social-paid-result" aria-live="polite">
                {paidProblem ? <p className="past-error">{paidProblem}</p> : left === null ? <small>Check the money arrived, then type the amount.</small> : <>
                  <p><span>Paid now</span><b>{rs(typed)}</b></p>
                  {!pickup && <p><span>Courier collects</span><b>{rs(left)}</b></p>}
                  {left === 0 && paymentMethod === 'cod' ? <small>Paid in full, so it is saved as a full payment.</small> : short > 0 && <small>{rs(short)} less than you asked for. The courier collects it.</small>}
                </>}
              </div>
            </div>}
          </>}
          <button type="button" className="admin-primary past-save" disabled={Boolean(blocker) || save.isPending} onClick={() => save.mutate(false)}><Check />{save.isPending ? 'Saving…' : blocker || 'Create order'}</button>
          {!pickup && <button type="button" className="admin-secondary past-save" disabled={Boolean(blocker) || save.isPending} onClick={() => save.mutate(true)}><Truck />Create and book courier</button>}
        </div>
      </aside>
    </div>
  </main>
}
