import { useEffect, useMemo, useRef, useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, ArrowLeft, Banknote, Boxes, CalendarRange, Check, Minus, PackageX, Plus, QrCode, Search, Split, Trash2, UserRoundX } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { CustomerSearch, NewCustomerForm, type PickedCustomer } from '../components/CustomerFields'
import { Img } from '../components/Img'
import { Select } from '../components/Select'
import { ApiError, apiRequest } from '../lib/api'
import { bySize } from '../lib/purchasing'
import { shiftDays, shopToday } from '../lib/reports'
import { nepalPhone, registerCustomer } from '../lib/sale-customer'
import type { AdminPosSale, Paginated, Staff } from '../types/admin'
import '../past-sale.css'

type Variant = { id: string; sku: string; size: string; color: string; price: string; stockQty?: number }
type Product = { id: string; name: string; images: string[]; variants: Variant[] }
type Line = { variant: Variant; product: Product; qty: number; /** Typed only when it was not the system's price. */ price: string | null }
type Notice = { code: string; message: string; variantId?: string }
type Preview = {
  lines: { variantId: string; systemPrice: string; price: string; stockQty: number; stockAfter: number; lineTotal: string }[]
  subtotal: string; memberDiscount: string; memberPercent: string; entitledDiscount: string; total: string; problems: Notice[]; warnings: Notice[]
}

const rs = (value: number | string) => `Rs. ${Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
const TIMES = [['11:00', 'Morning'], ['14:00', 'Afternoon'], ['18:00', 'Evening']] as const
const dayName = (day: string) => new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`))
const fullDay = (day: string) => new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`))
const shopClock = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kathmandu', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date())
const validPrice = (price: string) => /^\d{1,10}(\.\d{1,2})?$/.test(price) && Number(price) > 0

function useDebounced<T>(value: T, delay: number) {
  const [settled, setSettled] = useState(value)
  useEffect(() => { const timer = setTimeout(() => setSettled(value), delay); return () => clearTimeout(timer) }, [value, delay])
  return settled
}

/** For a sale the counter forgot to enter. It lands on its own day in the reports. */
export function AddPastSalePage() {
  const navigate = useNavigate()
  const client = useQueryClient()
  const today = shopToday()
  const [date, setDate] = useState(() => shiftDays(today, -1))
  const [custom, setCustom] = useState(false)
  const [time, setTime] = useState('14:00')
  const [soldById, setSoldById] = useState('')
  const [lines, setLines] = useState<Line[]>([])
  const [reduceStock, setReduceStock] = useState(true)
  const [who, setWho] = useState<'unknown' | 'find' | 'new'>('unknown')
  const [customer, setCustomer] = useState<PickedCustomer | null>(null)
  const [typed, setTyped] = useState({ name: '', phone: '' })
  const [walkInName, setWalkInName] = useState('')
  const [walkInPhone, setWalkInPhone] = useState('')
  const [memberDiscount, setMemberDiscount] = useState(true)
  const [payment, setPayment] = useState<'cash' | 'qr' | 'split'>('cash')
  const [qrPart, setQrPart] = useState('')
  const [note, setNote] = useState('')
  const [accepted, setAccepted] = useState<string[]>([])
  const attempt = useRef({ body: '', id: '' })

  const staff = useQuery({ queryKey: ['admin-staff', 'active'], queryFn: () => apiRequest<Paginated<Staff>>('/api/v1/admin/staffs?page=1&limit=50') })
  const sellers = (staff.data?.data ?? []).filter((person) => person.isActive !== false)

  const chosen = who === 'find' ? customer : null
  const pricesOk = lines.every((line) => line.price === null || validPrice(line.price))
  const dateOk = Boolean(date) && Boolean(time) && date <= today && (date < today || time <= shopClock())
  const sale = {
    date, time, reduceStock,
    items: lines.map((line) => ({ variantId: line.variant.id, qty: line.qty, ...(line.price === null ? {} : { price: line.price }) })),
    ...(chosen ? { customerProfileId: chosen.id, applyMembershipDiscount: memberDiscount } : {}),
    ...(soldById ? { soldById } : {}),
  }
  const key = JSON.stringify(sale)
  const settled = useDebounced(key, 300)
  const ready = lines.length > 0 && pricesOk && dateOk
  const preview = useQuery({
    queryKey: ['past-sale-preview', settled],
    enabled: ready && settled === key,
    queryFn: async () => (await apiRequest<{ data: Preview }>('/api/v1/admin/pos-sales/past/preview', { method: 'POST', body: settled })).data,
    placeholderData: keepPreviousData,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  })
  const checked = ready && settled === key && preview.isSuccess && !preview.isPlaceholderData && !preview.isFetching
  const quote = lines.length ? preview.data : undefined
  const quoted = useMemo(() => new Map(quote?.lines.map((line) => [line.variantId, line])), [quote])
  const problems = quote?.problems ?? []
  const warnings = useMemo(() => {
    const byCode = new Map<string, string[]>()
    for (const item of quote?.warnings ?? []) byCode.set(item.code, [...(byCode.get(item.code) ?? []), item.message])
    // The text is part of the key, so a different warning has to be read again.
    return [...byCode].map(([code, messages]) => ({ code, messages, key: `${code}:${messages.join()}` }))
  }, [quote])

  const total = Number(quote?.total ?? 0)
  const qr = Math.round((Number(qrPart) || 0) * 100) / 100
  const cash = Math.round((total - qr) * 100) / 100
  const priceChanged = lines.some((line) => line.price !== null && validPrice(line.price) && Number(line.price) !== Number(quoted.get(line.variant.id)?.systemPrice ?? line.variant.price))
  const phoneWrong = who === 'unknown' && walkInPhone.trim() !== '' && !nepalPhone(walkInPhone)
  const blocker = !date ? 'Choose the date of the sale'
    : !dateOk ? 'The date and time cannot be in the future'
    : !lines.length ? 'Add what was sold'
    : !pricesOk ? 'Check the prices'
    : who === 'find' && !customer ? 'Choose the customer, or use Unknown'
    : who === 'new' ? 'Save the new customer first, or use Unknown'
    : phoneWrong ? 'Check the phone number'
    : preview.isError && settled === key ? preview.error.message
    : problems.length ? 'Not enough stock'
    : payment === 'split' && !(qr > 0 && cash > 0) ? 'Enter how much was paid by QR'
    : priceChanged && note.trim().length < 3 ? 'Say why the price was different'
    : note.trim().length > 0 && note.trim().length < 3 ? 'The note is too short'
    : warnings.some((item) => !accepted.includes(item.key)) ? 'Confirm the points above'
    : !checked ? 'Checking…' : ''

  function add(product: Product, variant: Variant) {
    setLines((current) => current.some((line) => line.variant.id === variant.id)
      ? current.map((line) => line.variant.id === variant.id ? { ...line, qty: line.qty + 1 } : line)
      : [...current, { product, variant, qty: 1, price: null }])
  }
  const change = (id: string, changes: Partial<Line>) => setLines((current) => current.map((line) => line.variant.id === id ? { ...line, ...changes } : line))
  const remove = (id: string) => setLines((current) => current.filter((line) => line.variant.id !== id))

  const register = useMutation({
    mutationFn: registerCustomer,
    onSuccess: ({ customer: next, known }) => { setCustomer(next); setWho('find'); toast.success(known ? `${next.fullName} is already a customer. Selected.` : `${next.fullName} registered and selected`) },
    onError: (error) => toast.error(error.message),
  })
  const save = useMutation({
    mutationFn: async (_another: boolean) => {
      const body = {
        ...sale,
        paymentMethod: payment,
        ...(payment === 'split' ? { split: { cashAmount: cash.toFixed(2), qrAmount: qr.toFixed(2) } } : {}),
        ...(who === 'unknown' ? { ...(walkInName.trim() ? { walkInName: walkInName.trim() } : {}), ...(walkInPhone.trim() ? { walkInPhone: walkInPhone.trim() } : {}) } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
        expectedTotal: quote!.total,
        confirmed: warnings.map((item) => item.code),
      }
      // Pressing save again after a lost answer sends the same id, so the sale is saved once.
      const signature = JSON.stringify(body)
      if (attempt.current.body !== signature) attempt.current = { body: signature, id: crypto.randomUUID() }
      return (await apiRequest<{ data: AdminPosSale }>('/api/v1/admin/pos-sales/past', { method: 'POST', body: JSON.stringify({ ...body, requestId: attempt.current.id }) })).data
    },
    onSuccess: (saved, another) => {
      attempt.current = { body: '', id: '' }
      void client.invalidateQueries()
      toast.success(`${rs(saved.total)} added to ${dayName(date)}`)
      if (!another) { navigate(`/pos-sales/${saved.id}`); return }
      setLines([]); setCustomer(null); setWho('unknown'); setWalkInName(''); setWalkInPhone(''); setTyped({ name: '', phone: '' }); setMemberDiscount(true); setPayment('cash'); setQrPart(''); setNote(''); setAccepted([]); setReduceStock(true)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    },
    onError: (error) => {
      toast.error(error.message, { duration: 7_000 })
      // Stock, prices or another sale changed meanwhile: show the new state.
      if (error instanceof ApiError && error.status === 409) void preview.refetch()
    },
  })

  const yesterday = shiftDays(today, -1)
  const dayBefore = shiftDays(today, -2)
  function pick(day: string) {
    setCustom(false)
    setDate(day)
    if (day === today && time > shopClock()) setTime(shopClock())
  }
  const days = [[yesterday, 'Yesterday'], [dayBefore, 'Day before'], [today, 'Earlier today']] as const

  return <main className="admin-page past-sale">
    <Link className="admin-back" to="/pos-sales"><ArrowLeft />POS sales</Link>
    <header className="admin-page-head"><div><p>FORGOTTEN AT THE COUNTER</p><h1>ADD PAST SALE</h1><span>For an in-store sale nobody entered. It counts on the day it happened.</span></div></header>
    <div className="past-grid">
      <div className="past-steps">
        <section className="admin-panel">
          <header><div><p>STEP 1</p><h2>When was it sold?</h2></div></header>
          <div className="past-body">
            <div className="past-days" role="group" aria-label="Day of the sale">
              {days.map(([day, label]) => <button type="button" key={day} aria-pressed={!custom && date === day} onClick={() => pick(day)}><strong>{label}</strong><small>{dayName(day)}</small></button>)}
              <button type="button" aria-pressed={custom} onClick={() => setCustom(true)}><strong><CalendarRange />Custom date</strong><small>{custom && date ? dayName(date) : 'Any earlier day'}</small></button>
            </div>
            <div className="past-when">
              {custom && <label><span>Date</span><input type="date" autoFocus value={date} max={today} onChange={(event) => setDate(event.target.value)} /></label>}
              <label><span>Time, about</span><input type="time" value={time} onChange={(event) => setTime(event.target.value)} /></label>
              <div className="past-times">{TIMES.map(([at, label]) => <button type="button" key={at} aria-pressed={time === at} disabled={date === today && at > shopClock()} onClick={() => setTime(at)}>{label}</button>)}</div>
              <label className="past-seller"><span>Sold by</span><Select value={soldById} onChange={(event) => setSoldById(event.target.value)}><option value="">Me</option>{sellers.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</Select></label>
            </div>
            {!dateOk && <p className="past-error" role="alert">{date ? 'The date and time cannot be in the future.' : 'Choose a date.'}</p>}
          </div>
        </section>

        <section className="admin-panel">
          <header><div><p>STEP 2</p><h2>What was sold?</h2></div></header>
          <div className="past-body">
            <ProductSearch onAdd={add} inSale={(id) => lines.find((line) => line.variant.id === id)?.qty ?? 0} />
            {lines.length > 0 && <div className="past-lines">{lines.map((line) => {
              const info = quoted.get(line.variant.id)
              const system = info?.systemPrice ?? line.variant.price
              const problem = problems.find((item) => item.variantId === line.variant.id)
              const wrongPrice = line.price !== null && !validPrice(line.price)
              return <article key={line.variant.id} className={problem ? 'short' : ''}>
                <span className="inv-photo">{line.product.images[0] ? <Img size="thumb" src={line.product.images[0]} alt="" /> : <Boxes />}</span>
                <div className="past-line-name"><strong>{line.product.name}</strong><small>{line.variant.size} / {line.variant.color}</small>
                  <em>{problem ? (info?.stockQty ?? 0) > 0 ? `Only ${info!.stockQty} in stock` : 'None left in stock' : !info ? '' : reduceStock ? `Stock ${info.stockQty} → ${info.stockAfter}` : 'Stock not changed'}</em></div>
                <div className="past-qty"><button type="button" aria-label="One less" disabled={line.qty <= 1} onClick={() => change(line.variant.id, { qty: line.qty - 1 })}><Minus /></button><b>{line.qty}</b><button type="button" aria-label="One more" disabled={line.qty >= 999} onClick={() => change(line.variant.id, { qty: line.qty + 1 })}><Plus /></button></div>
                <label className="past-price"><span>Sold at (each)</span><input inputMode="decimal" aria-invalid={wrongPrice} value={line.price ?? String(Number(system))} onChange={(event) => change(line.variant.id, { price: event.target.value.replace(/[^0-9.]/g, '') })} />{line.price !== null && Number(line.price) !== Number(system) && <button type="button" onClick={() => change(line.variant.id, { price: null })}>Use {rs(system)}</button>}</label>
                <button type="button" className="past-remove" aria-label={`Remove ${line.product.name} ${line.variant.size}`} onClick={() => remove(line.variant.id)}><Trash2 /></button>
              </article>
            })}</div>}
            {lines.length > 0 && <fieldset className="past-stock"><legend>Stock</legend>
              <label className={reduceStock ? 'on' : ''}><input type="radio" name="stock" checked={reduceStock} onChange={() => setReduceStock(true)} /><span><strong>Take the items out of stock now</strong><small>Normal choice. The count still includes them.</small></span></label>
              <label className={reduceStock ? '' : 'on'}><input type="radio" name="stock" checked={!reduceStock} onChange={() => setReduceStock(false)} /><span><strong>Already taken out, only record the sale</strong><small>If someone corrected the stock by hand after this sale.</small></span></label>
            </fieldset>}
          </div>
        </section>

        <section className="admin-panel">
          <header><div><p>STEP 3</p><h2>Who bought it?</h2></div></header>
          <div className="past-body">
            <div className="segmented" role="tablist">{([['unknown', 'Unknown'], ['find', 'Find'], ['new', 'New']] as const).map(([id, label]) => <button type="button" role="tab" key={id} aria-selected={who === id} onClick={() => setWho(id)}>{label}</button>)}</div>
            {who === 'unknown' && <><p className="past-hint"><UserRoundX />No details needed. You can add them to the sale later.</p>
              <div className="past-two"><label><span>Name (optional)</span><input value={walkInName} maxLength={120} onChange={(event) => setWalkInName(event.target.value)} /></label><label><span>Phone (optional)</span><input type="tel" inputMode="tel" value={walkInPhone} maxLength={32} aria-invalid={phoneWrong} placeholder="98XXXXXXXX" onChange={(event) => setWalkInPhone(event.target.value)} /></label></div></>}
            {who === 'find' && <CustomerSearch value={customer} onChange={(next) => { setCustomer(next); setMemberDiscount(true) }} onNew={(text) => { setTyped(/^[\d\s+-]+$/.test(text) ? { name: '', phone: text } : { name: text, phone: '' }); setWho('new') }} />}
            {who === 'new' && <NewCustomerForm pending={register.isPending} submitLabel="Create and select" name={typed.name} phone={typed.phone} onSubmit={(input) => register.mutate(input)} />}
            {chosen && Number(quote?.entitledDiscount ?? 0) > 0 && <label className="past-check"><input type="checkbox" checked={memberDiscount} onChange={(event) => setMemberDiscount(event.target.checked)} /><span>They got their {Number(quote!.memberPercent)}% member discount ({rs(quote!.entitledDiscount)})</span></label>}
          </div>
        </section>

        <section className="admin-panel">
          <header><div><p>STEP 4</p><h2>How did they pay?</h2></div></header>
          <div className="past-body">
            <div className="past-pay" role="group" aria-label="Payment method">{([['cash', 'Cash', Banknote], ['qr', 'QR', QrCode], ['split', 'Split', Split]] as const).map(([id, label, Icon]) => <button type="button" key={id} aria-pressed={payment === id} onClick={() => setPayment(id)}><Icon />{label}</button>)}</div>
            {payment === 'split' && <div className="past-two"><label><span>Paid by QR</span><input inputMode="decimal" placeholder="0" value={qrPart} onChange={(event) => setQrPart(event.target.value.replace(/[^0-9.]/g, ''))} /></label><label><span>Paid in cash</span><input readOnly value={qr > 0 && cash >= 0 ? String(cash) : ''} placeholder="Fills in by itself" /></label></div>}
            <label className="past-note"><span>Note {priceChanged ? '(why was the price different?)' : '(optional)'}</span><input value={note} maxLength={300} onChange={(event) => setNote(event.target.value)} placeholder={priceChanged ? 'e.g. Small stain, agreed Rs. 1,800' : 'e.g. Counter was busy'} /></label>
          </div>
        </section>
      </div>

      <aside className="past-summary admin-panel">
        <header><div><p>CHECK AND SAVE</p><h2>{date ? fullDay(date) : 'Choose a date'}</h2></div></header>
        <div className="past-body">
          {lines.length ? <><ul>{lines.map((line) => <li key={line.variant.id}><span>{line.qty} × {line.product.name} · {line.variant.size}</span><b>{quoted.has(line.variant.id) ? rs(quoted.get(line.variant.id)!.lineTotal) : '…'}</b></li>)}</ul>
            {quote && Number(quote.memberDiscount) > 0 && <p className="past-row"><span>Member discount {Number(quote.memberPercent)}%</span><b>−{rs(quote.memberDiscount)}</b></p>}
            <p className="past-total"><span>Total</span><strong>{quote ? rs(quote.total) : '…'}</strong></p></>
            : <p className="past-hint">Add what was sold to see the total.</p>}
          {problems.length > 0 && <div className="past-notice bad" role="alert"><PackageX /><div><strong>Not enough stock</strong>{problems.map((item) => <span key={item.variantId}>{item.message}</span>)}<span>Lower the quantity, correct the stock count, or choose “Already taken out”.</span></div></div>}
          {warnings.map((item) => <div className="past-notice" key={item.key}><AlertTriangle /><div><strong>{item.code === 'POSSIBLE_DUPLICATE' ? 'Already entered?' : item.code === 'STOCK_COUNTED_LATER' ? 'Stock changed after this sale' : 'An old sale'}</strong>{item.messages.map((message) => <span key={message}>{message}</span>)}
            {item.code === 'STOCK_COUNTED_LATER' && <button type="button" onClick={() => setReduceStock(false)}>It is already taken out</button>}
            <label><input type="checkbox" checked={accepted.includes(item.key)} onChange={(event) => setAccepted((current) => event.target.checked ? [...current, item.key] : current.filter((other) => other !== item.key))} />{item.code === 'POSSIBLE_DUPLICATE' ? 'This is a different sale' : item.code === 'STOCK_COUNTED_LATER' ? 'Still take it out of stock' : 'The date is right'}</label></div></div>)}
          <button type="button" className="admin-primary past-save" disabled={Boolean(blocker) || save.isPending} onClick={() => save.mutate(false)}><Check />{save.isPending ? 'Saving…' : blocker || 'Save sale'}</button>
          <button type="button" className="admin-secondary past-save" disabled={Boolean(blocker) || save.isPending} onClick={() => save.mutate(true)}><Plus />Save and add another</button>
        </div>
      </aside>
    </div>
  </main>
}

/** Search the shop's products and tap a size to add it. Sold-out sizes stay available: the sale did happen. */
function ProductSearch({ onAdd, inSale }: { onAdd: (product: Product, variant: Variant) => void; inSale: (variantId: string) => number }) {
  const [search, setSearch] = useState('')
  const term = useDebounced(search.trim(), 250)
  const results = useQuery({ queryKey: ['past-sale-products', term], enabled: term.length > 0, placeholderData: keepPreviousData, queryFn: async () => (await apiRequest<Paginated<Product>>(`/api/v1/products?channel=pos&limit=8&search=${encodeURIComponent(term)}`)).data })
  return <div className="past-search">
    <label><Search /><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search product name or SKU" aria-label="Search products" /></label>
    {term && results.isError && <p className="past-error">{results.error.message}</p>}
    {term && results.data?.length === 0 && <p className="past-hint">Nothing found for “{term}”.</p>}
    {term && results.data && results.data.length > 0 && <div className="past-results">{results.data.map((product) => <article key={product.id}>
      <span className="inv-photo">{product.images[0] ? <Img size="thumb" src={product.images[0]} alt="" /> : <Boxes />}</span>
      <div><strong>{product.name}</strong>{[...new Set(product.variants.map((variant) => variant.color))].map((color) => <div className="past-sizes" key={color}><small>{color}</small>{product.variants.filter((variant) => variant.color === color).sort((a, b) => bySize(a.size, b.size)).map((variant) => {
        const count = inSale(variant.id)
        return <button type="button" key={variant.id} className={count ? 'on' : ''} aria-label={`Add ${product.name} ${color} ${variant.size}, ${variant.stockQty ?? 0} in stock`} onClick={() => onAdd(product, variant)}><b>{variant.size}{count > 0 && ` ×${count}`}</b><small>{(variant.stockQty ?? 0) > 0 ? `${variant.stockQty} left` : 'none left'}</small></button>
      })}</div>)}</div>
    </article>)}</div>}
  </div>
}
