import { useRef, useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Boxes, Check, Minus, PackageX, Plus, Trash2 } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { DeliveryAreaSelect } from '../components/DeliveryAreaSelect'
import { Img } from '../components/Img'
import { ProductSearch } from '../components/ProductSearch'
import { Select } from '../components/Select'
import { ApiError, apiRequest } from '../lib/api'
import { areaLabel, isNepalMobile, useDeliveryQuote } from '../lib/delivery'
import { PLACES, REASONS, rupees } from '../lib/returns'
import { useDebounced } from '../lib/use-debounced'
import type { DeliveryType } from '../types/delivery'
import type { OrderReturn, ReturnPlace, ReturnPreview, ReturnReason, ReturnSource, Side } from '../types/returns'
import '../past-sale.css'
import '../social-order.css'
import '../returns.css'

type NewLine = { id: string; name: string; size: string; color: string; image: string | null; stock: number | null; qty: number }
const isMoney = (value: string) => /^\d{1,10}(\.\d{1,2})?$/.test(value)

/** Starts with the purchase in the address: ?orderId= or ?posSaleId=. */
export function NewReturnPage() {
  const [params] = useSearchParams()
  const orderId = params.get('orderId'); const posSaleId = params.get('posSaleId')
  const from: Record<string, string> = orderId ? { orderId } : { posSaleId: posSaleId ?? '' }
  const back = orderId ? `/orders/${orderId}` : `/pos-sales/${posSaleId}`
  const source = useQuery({ queryKey: ['return-source', orderId, posSaleId], enabled: Boolean(orderId || posSaleId), staleTime: 0, gcTime: 0, queryFn: async () => (await apiRequest<{ data: ReturnSource }>(`/api/v1/admin/returns/source?${new URLSearchParams(from)}`)).data })
  if (!orderId && !posSaleId) return <div className="admin-empty"><h2>CHOOSE A PURCHASE FIRST</h2><Link to="/orders">Open the order</Link></div>
  if (source.isPending) return <div className="admin-loading">Loading items…</div>
  if (source.isError || source.data.problem) return <div className="admin-empty"><PackageX /><h2>NOTHING TO RETURN HERE</h2><p>{source.error?.message ?? source.data?.problem}</p><Link to={back}>Go back</Link></div>
  return <ReturnForm key={source.data.number} source={source.data} from={from} back={back} inShop={Boolean(posSaleId)} />
}

function ReturnForm({ source, from, back, inShop }: { source: ReturnSource; from: Record<string, string>; back: string; inShop: boolean }) {
  const navigate = useNavigate()
  const client = useQueryClient()
  const open = source.items.filter((item) => item.left > 0)
  // One item left: it can only be that one.
  const [picked, setPicked] = useState<Record<string, { qty: number; place?: ReturnPlace }>>(() => open.length === 1 ? { [open[0]!.id]: { qty: 1 } } : {})
  const [reason, setReason] = useState<ReturnReason | null>(null)
  // Where a piece is follows the reason, until the Admin says otherwise: a damaged one never goes into stock by itself.
  const usualPlace: ReturnPlace = reason === 'missing_item' ? 'missing' : !inShop ? 'awaiting' : reason === 'damaged' ? 'damaged' : 'good'
  const [fault, setFault] = useState<Side>('customer')
  // Null while the Admin has not decided against the suggestion.
  const [paidBy, setPaidBy] = useState<Side | null>(null)
  const [replace, setReplace] = useState<boolean | null>(null)
  const [lines, setLines] = useState<NewLine[]>([])
  const [discount, setDiscount] = useState('')
  const [way, setWay] = useState<'courier' | 'SelfPickup' | 'HandedOver'>(inShop ? 'HandedOver' : 'courier')
  const [branch, setBranch] = useState(source.customer.branch ?? '')
  const [deliveryType, setDeliveryType] = useState<DeliveryType>('Door2Door')
  const [customer, setCustomer] = useState({ name: source.customer.name ?? '', phone: source.customer.phone ?? '', address: source.customer.address ?? '' })
  const [courierRefund, setCourierRefund] = useState('')
  const [money, setMoney] = useState<'later' | 'courier' | 'qr' | 'cash'>('later')
  const [note, setNote] = useState('')
  const attempt = useRef({ body: '', id: '' })

  const courier = way === 'courier'
  const options = useDeliveryQuote(replace && courier ? branch : '')
  const chosen = open.filter((item) => picked[item.id])
  const deliveryPaidBy = paidBy ?? fault
  const discountWrong = discount.trim() !== '' && !isMoney(discount.trim())
  const refundWrong = courierRefund.trim() !== '' && !isMoney(courierRefund.trim())
  const body = {
    ...from,
    items: chosen.map((item) => ({ itemId: item.id, qty: picked[item.id]!.qty, place: picked[item.id]!.place ?? usualPlace })),
    newItems: replace ? lines.map((line) => ({ variantId: line.id, qty: line.qty })) : [],
    ...(replace && discount.trim() && !discountWrong ? { discount: discount.trim() } : {}),
    deliveryType: courier ? deliveryType : way, ...(replace && courier && branch ? { branch } : {}),
    deliveryPaidBy, ...(courierRefund.trim() && !refundWrong ? { courierRefund: courierRefund.trim() } : {}),
  }
  const key = JSON.stringify(body)
  const settled = useDebounced(key, 250)
  const ready = chosen.length > 0 && replace !== null && (!replace || lines.length > 0)
  const preview = useQuery({
    queryKey: ['return-preview', settled], enabled: ready && settled === key, placeholderData: keepPreviousData, staleTime: 0, gcTime: 0, retry: false,
    queryFn: async () => (await apiRequest<{ data: ReturnPreview }>('/api/v1/admin/returns/preview', { method: 'POST', body: settled })).data,
  })
  const checked = ready && settled === key && preview.isSuccess && !preview.isPlaceholderData && !preview.isFetching
  const quote = ready && !(preview.isError && settled === key) ? preview.data : undefined
  const balance = Number(quote?.balance ?? 0)
  // A choice that no longer fits the result falls back to one that does.
  const payment = money === 'courier' && !(balance > 0 && replace && courier) ? 'later' : money
  // Without the area the delivery is missing from the result, so there is none to show yet.
  const complete = quote !== undefined && (quote.deliveryKnown || deliveryPaidBy === 'store')
  const handover = replace && way === 'HandedOver'
  const phoneWrong = customer.phone.trim() !== '' && !isNepalMobile(customer.phone)
  const blocker = !chosen.length ? 'Choose what comes back'
    : !reason ? 'Choose the reason'
    : replace === null ? 'Choose refund or replace'
    : replace && !lines.length ? 'Add what they get instead'
    : discountWrong || refundWrong ? 'Check the amounts'
    : replace && courier && customer.name.trim().length < 2 ? 'Enter the customer’s name'
    : replace && courier && !isNepalMobile(customer.phone) ? 'Enter a valid mobile number'
    : replace && courier && !branch ? 'Choose the delivery area'
    : replace && courier && customer.address.trim().length < 5 ? 'Enter the full address'
    : preview.isError && settled === key ? preview.error.message
    : quote?.problems.length ? 'Not enough stock'
    : !checked || (replace && courier && !quote?.deliveryKnown) ? 'Checking…'
    : handover && balance > 0 && payment !== 'qr' && payment !== 'cash' ? 'Take the payment first' : ''

  const toggle = (id: string) => setPicked((current) => { const next = { ...current }; if (next[id]) delete next[id]; else next[id] = { qty: 1 }; return next })
  const change = (id: string, next: Partial<{ qty: number; place: ReturnPlace }>) => setPicked((current) => ({ ...current, [id]: { ...current[id]!, ...next } }))
  const add = (line: Omit<NewLine, 'qty'>) => setLines((current) => current.some((item) => item.id === line.id) ? current.map((item) => item.id === line.id ? { ...item, qty: item.qty + 1 } : item) : [...current, { ...line, qty: 1 }])
  const setQty = (id: string, qty: number) => setLines((current) => current.map((line) => line.id === id ? { ...line, qty } : line))

  const save = useMutation({
    mutationFn: () => {
      const full = { ...body, reason, fault, note, customer: replace ? { name: customer.name, phone: customer.phone, ...(courier ? { address: customer.address } : {}) } : {}, expectedBalance: quote!.balance, ...(balance === 0 || payment === 'later' ? { money: 'later' } : payment === 'courier' ? { money: 'courier' } : { money: 'now', method: payment }) }
      // Pressing again after a lost answer sends the same id, so there is one return.
      const signature = JSON.stringify(full)
      if (attempt.current.body !== signature) attempt.current = { body: signature, id: crypto.randomUUID() }
      return apiRequest<{ data: OrderReturn }>('/api/v1/admin/returns', { method: 'POST', body: JSON.stringify({ ...full, requestId: attempt.current.id }) })
    },
    onSuccess: ({ data }) => {
      // Not the calculation: these items are returned now, so it would only fail.
      void client.invalidateQueries({ predicate: (query) => query.queryKey[0] !== 'return-preview' && query.queryKey[0] !== 'return-source' })
      toast.success(data.replacementOrder ? data.replacementOrder.status === 'delivered' ? 'Replaced' : 'Saved. Pack and send the new item like any order.' : 'Refund saved')
      navigate(data.replacementOrder && data.replacementOrder.status !== 'delivered' && data.state.money !== 'customer_pays' ? `/orders/${data.replacementOrder.id}` : back)
    },
    onError: (error) => { toast.error(error.message, { duration: 8_000 }); if (error instanceof ApiError && error.status === 409) void preview.refetch() },
  })

  return <main className="admin-page past-sale">
    <Link className="admin-back" to={back}><ArrowLeft />{source.number}</Link>
    <header className="admin-page-head"><div><p>{source.number}{source.customer.name ? ` · ${source.customer.name}` : ''}</p><h1>RETURN OR REPLACE</h1><span>Only the items you choose. The original bill stays as it is.</span></div></header>
    <div className="past-grid">
      <div className="past-steps">
        <section className="admin-panel"><header><div><p>STEP 1</p><h2>What comes back?</h2></div></header>
          <div className="past-body return-pick">{open.map((item) => {
            const pick = picked[item.id]
            return <div key={item.id} className={pick ? 'on' : ''}>
              <label><input type="checkbox" checked={Boolean(pick)} onChange={() => toggle(item.id)} /><span className="inv-photo">{item.productImageUrl ? <Img size="thumb" src={item.productImageUrl} alt="" /> : <Boxes />}</span><div><strong>{item.productName}</strong><small>{item.variantSize} / {item.variantColor}{item.qty > 1 || item.left < item.qty ? ` · ${item.left} of ${item.qty} left` : ''}</small><small>Paid {rupees(item.unitValue)}{item.qty > 1 ? ' each' : ''}</small></div></label>
              {pick && <div className="return-pick-more">
                {item.left > 1 && <div className="past-qty"><button type="button" aria-label="One less" disabled={pick.qty <= 1} onClick={() => change(item.id, { qty: pick.qty - 1 })}><Minus /></button><b>{pick.qty}</b><button type="button" aria-label="One more" disabled={pick.qty >= item.left} onClick={() => change(item.id, { qty: pick.qty + 1 })}><Plus /></button></div>}
                <Select aria-label={`Where is the old ${item.productName}?`} value={pick.place ?? usualPlace} onChange={(event) => change(item.id, { place: event.target.value as ReturnPlace })}>{PLACES.map((place) => <option value={place.id} key={place.id}>{place.label}</option>)}</Select>
              </div>}
            </div>
          })}</div>
        </section>

        <section className="admin-panel"><header><div><p>STEP 2</p><h2>Why?</h2></div></header>
          <div className="past-body">
            <div className="social-chips" role="group" aria-label="Reason">{REASONS.map((item) => <button type="button" key={item.id} aria-pressed={reason === item.id} onClick={() => { setReason(item.id); setFault(item.fault) }}>{item.label}</button>)}</div>
            <div className="social-pay" role="group" aria-label="Whose mistake"><button type="button" aria-pressed={fault === 'customer'} onClick={() => setFault('customer')}><strong>Customer’s choice</strong><small>The customer pays the delivery</small></button><button type="button" aria-pressed={fault === 'store'} onClick={() => setFault('store')}><strong>Our mistake</strong><small>The store pays the delivery</small></button></div>
            {reason === 'missing_item' && <p className="past-hint">If the piece is still in the shop, choose “Here, good” in step 1 so stock is right.</p>}
          </div>
        </section>

        <section className="admin-panel"><header><div><p>STEP 3</p><h2>What do they get?</h2></div></header>
          <div className="past-body">
            <div className="social-pay" role="group" aria-label="Refund or replace"><button type="button" aria-pressed={replace === true} onClick={() => setReplace(true)}><strong>Replace</strong><small>Another size, colour or product</small></button><button type="button" aria-pressed={replace === false} onClick={() => setReplace(false)}><strong>Money back</strong><small>Nothing is sent</small></button></div>
            {replace && <>
              {chosen.length > 0 && <div className="social-chips">{chosen.map((item) => <button type="button" key={item.id} onClick={() => add({ id: item.variantId, name: item.productName, size: item.variantSize, color: item.variantColor, image: item.productImageUrl, stock: null })}><Plus />Same again: {item.productName} {item.variantSize}</button>)}</div>}
              <ProductSearch key={chosen[0]?.productName ?? ''} start={chosen[0]?.productName} inStockOnly onAdd={(product, variant) => add({ id: variant.id, name: product.name, size: variant.size, color: variant.color, image: product.images[0] ?? null, stock: variant.stockQty ?? 0 })} inSale={(id) => lines.find((line) => line.id === id)?.qty ?? 0} />
              {lines.length > 0 && <div className="past-lines social-lines">{lines.map((line) => {
                const info = quote?.newItems.find((item) => item.variantId === line.id)
                const stock = info?.stockQty ?? line.stock
                return <article key={line.id} className={stock !== null && line.qty > stock ? 'short' : ''}>
                  <span className="inv-photo">{line.image ? <Img size="thumb" src={line.image} alt="" /> : <Boxes />}</span>
                  <div className="past-line-name"><strong>{line.name}</strong><small>{line.size} / {line.color}{info?.saleName ? ` · ${info.saleName}` : ''}</small><em>{stock === null ? '' : line.qty > stock ? stock > 0 ? `Only ${stock} in stock` : 'None left in stock' : info?.sameProduct ? 'Same product, no price difference' : `${stock} in stock`}</em></div>
                  <div className="past-qty"><button type="button" aria-label="One less" disabled={line.qty <= 1} onClick={() => setQty(line.id, line.qty - 1)}><Minus /></button><b>{line.qty}</b><button type="button" aria-label="One more" disabled={stock !== null && line.qty >= stock} onClick={() => setQty(line.id, line.qty + 1)}><Plus /></button></div>
                  <div className="social-price">{info ? <span>{rupees(info.lineTotal)}</span> : '…'}</div>
                  <button type="button" className="past-remove" aria-label={`Remove ${line.name} ${line.size}`} onClick={() => setLines((current) => current.filter((item) => item.id !== line.id))}><Trash2 /></button>
                </article>
              })}</div>}
              {lines.length > 0 && <label className="social-field"><span>Discount on the new items, in rupees (optional)</span><input inputMode="decimal" autoComplete="off" value={discount} aria-invalid={discountWrong} placeholder="0" onChange={(event) => setDiscount(event.target.value.replace(/[^\d.]/g, ''))} /></label>}
            </>}
          </div>
        </section>

        {replace && <section className="admin-panel"><header><div><p>STEP 4</p><h2>How do they get it?</h2></div></header>
          <div className="past-body">
            <div className="social-pay return-ways" role="group" aria-label="How they get it">
              <button type="button" aria-pressed={courier} onClick={() => setWay('courier')}><strong>Nepal Can Move</strong><small>A normal delivery</small></button>
              <button type="button" aria-pressed={way === 'SelfPickup'} onClick={() => setWay('SelfPickup')}><strong>Self pickup / own rider</strong><small>No delivery fee</small></button>
              <button type="button" aria-pressed={way === 'HandedOver'} onClick={() => setWay('HandedOver')}><strong>Give it now</strong><small>The customer is here</small></button>
            </div>
            <div className="past-two"><label><span>Name{courier ? '' : ' (optional)'}</span><input value={customer.name} maxLength={120} autoComplete="off" onChange={(event) => setCustomer({ ...customer, name: event.target.value })} /></label><label><span>Phone{courier ? '' : ' (optional)'}</span><input type="tel" value={customer.phone} maxLength={20} autoComplete="off" aria-invalid={courier && phoneWrong} onChange={(event) => setCustomer({ ...customer, phone: event.target.value })} /></label></div>
            {courier && <>
              <div className="social-field"><label htmlFor="return-area"><span>Delivery area</span><i hidden /></label><DeliveryAreaSelect id="return-area" value={branch} onChange={(next) => { setBranch(next); setDeliveryType('Door2Door') }} /></div>
              <label className="social-field"><span>Full address</span><textarea rows={2} value={customer.address} maxLength={500} onChange={(event) => setCustomer({ ...customer, address: event.target.value })} /></label>
              {(options.data?.length ?? 0) > 1 && <div className="pr-types" role="radiogroup" aria-label="Delivery type">{options.data!.map((option) => <button type="button" role="radio" key={option.deliveryType} aria-checked={option.deliveryType === deliveryType} onClick={() => setDeliveryType(option.deliveryType)}>{option.deliveryType === 'Door2Branch' ? 'Branch pickup' : 'Home delivery'}<b>{rupees(option.deliveryFee)}</b></button>)}</div>}
              <div className="social-field"><span className="return-label">Who pays this delivery?</span><div className="social-chips" role="group" aria-label="Who pays this delivery"><button type="button" aria-pressed={deliveryPaidBy === 'customer'} onClick={() => setPaidBy('customer')}>Customer</button><button type="button" aria-pressed={deliveryPaidBy === 'store'} onClick={() => setPaidBy('store')}>Store</button></div></div>
            </>}
          </div>
        </section>}
      </div>

      <aside className="past-summary admin-panel"><header><div><p>CHECK AND SAVE</p><h2>{replace === false ? 'Money back' : 'Result'}</h2></div></header>
        <div className="past-body">
          {quote ? <>
            <p className="past-row"><span>Old items, as paid</span><b>{rupees(quote.credit)}</b></p>
            {replace && <p className="past-row"><span>New items</span><b>{rupees(quote.subtotal)}</b></p>}
            {/* Under a rupee it is only rounding. */}{Number(quote.discount) >= 1 && <p className="past-row"><span>Discount</span><b>−{rupees(quote.discount)}</b></p>}
            {replace && courier && <p className="past-row"><span>Delivery{branch ? ` to ${areaLabel(branch)}` : ''}</span><b>{!quote.deliveryKnown ? 'Choose the area' : deliveryPaidBy === 'store' ? `${rupees(quote.deliveryCost)}, store pays` : rupees(quote.deliveryCharge)}</b></p>}
            {Number(quote.courierRefund) > 0 && <p className="past-row"><span>For sending the old item</span><b>−{rupees(quote.courierRefund)}</b></p>}
            <p className="past-total" aria-live="polite"><span>{!complete ? 'Result' : balance > 0 ? 'Customer pays' : balance < 0 ? 'You return' : 'Result'}</span><strong>{!complete ? '…' : balance === 0 ? 'Nothing to pay' : rupees(balance)}</strong></p>
          </> : <p className="past-hint">Choose the items to see who pays what.</p>}
          {Boolean(quote?.problems.length) && <div className="past-notice bad" role="alert"><PackageX /><div><strong>Not enough stock</strong>{quote!.problems.map((problem) => <span key={problem}>{problem}</span>)}</div></div>}
          {complete && balance !== 0 && <div className="return-when" role="radiogroup" aria-label="When is it paid">{([
            ['later', balance > 0 ? 'They pay later' : 'I pay it later', balance > 0 ? 'You mark it when it arrives. The item waits until then.' : 'You mark it when it is done.'],
            ...(balance > 0 && replace && courier ? [['courier', 'Courier collects it', 'Nepal Can Move takes cash with the parcel.'] as const] : []),
            ['qr', balance > 0 ? 'Already paid by QR' : 'Already sent by QR', ''], ['cash', balance > 0 ? 'Already paid in cash' : 'Already given in cash', ''],
          ] as const).filter(([id]) => !(id === 'later' && handover && balance > 0)).map(([id, label, hint]) => <button type="button" role="radio" key={id} aria-checked={payment === id} onClick={() => setMoney(id)}><strong>{label}</strong>{hint && <small>{hint}</small>}</button>)}</div>}
          <label className="social-field"><span>Give back for sending the old item (optional)</span><input inputMode="decimal" autoComplete="off" value={courierRefund} aria-invalid={refundWrong} placeholder="0" onChange={(event) => setCourierRefund(event.target.value.replace(/[^\d.]/g, ''))} /></label>
          <label className="social-field"><span>Note for the team (optional)</span><input value={note} maxLength={1000} onChange={(event) => setNote(event.target.value)} /></label>
          {blocker && ready && preview.isError && settled === key && <p className="past-error" role="alert">{blocker}</p>}
          <button type="button" className="admin-primary past-save" disabled={Boolean(blocker) || save.isPending} onClick={() => save.mutate()}><Check />{save.isPending ? 'Saving…' : blocker || (replace ? 'Save replacement' : 'Save refund')}</button>
        </div>
      </aside>
    </div>
  </main>
}
