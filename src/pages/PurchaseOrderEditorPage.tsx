import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Boxes, PackagePlus, Plus, Search, Send, Trash2, X } from 'lucide-react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Img } from '../components/Img'
import { apiRequest } from '../lib/api'
import { API, KEYS, bySize, getOrder, getSuppliers, npr, todayIso } from '../lib/purchasing'
import type { CatalogProduct, OrderDetail } from '../lib/purchasing'
import { NewProductForm } from './NewPurchaseProduct'
import { SupplierDialog } from './PurchasingPage'
import '../purchasing.css'
import { Select } from '../components/Select'

/** One row per variant on the order, kept with what is needed to show it. */
type Line = { variantId: string; productId: string; productName: string; sku: string; size: string; color: string; imageUrl: string | null; qty: string; unitCost: string; locked: boolean }

export function PurchaseOrderEditorPage() {
  const { id } = useParams()
  const order = useQuery({ queryKey: KEYS.order(id ?? ''), queryFn: () => getOrder(id!), enabled: Boolean(id) })
  if (id && order.isPending) return <main className="admin-page"><div className="admin-loading">Loading order…</div></main>
  if (id && !order.data) return <main className="admin-page"><div className="admin-empty"><h2>Order not found</h2><Link className="admin-secondary" to="/purchasing?tab=orders">Back to orders</Link></div></main>
  return <OrderForm key={id ?? 'new'} existing={order.data} />
}

function OrderForm({ existing }: { existing?: OrderDetail }) {
  const navigate = useNavigate()
  const client = useQueryClient()
  const [params] = useSearchParams()
  const suppliers = useQuery({ queryKey: KEYS.suppliers, queryFn: getSuppliers })
  const [chosenSupplier, setSupplierId] = useState(existing?.supplier.id ?? params.get('supplier') ?? '')
  // With only one active supplier there is nothing to choose.
  const onlyActive = suppliers.data?.filter((supplier) => supplier.isActive)
  const supplierId = chosenSupplier || (onlyActive?.length === 1 ? onlyActive[0]!.id : '')
  const [supplierReference, setSupplierReference] = useState(existing?.supplierReference ?? '')
  const [orderDate, setOrderDate] = useState(existing?.orderDate ?? todayIso())
  const [expectedDate, setExpectedDate] = useState(existing?.expectedDate ?? '')
  const [freightCost, setFreightCost] = useState(existing ? String(Number(existing.freightCost) || '') : '')
  const [dutyCost, setDutyCost] = useState(existing ? String(Number(existing.dutyCost) || '') : '')
  const [otherCost, setOtherCost] = useState(existing ? String(Number(existing.otherCost) || '') : '')
  const [notes, setNotes] = useState(existing?.notes ?? '')
  const [lines, setLines] = useState<Line[]>(() => (existing?.items ?? []).map((item) => ({
    variantId: item.variantId, productId: item.variant.product.id, productName: item.variant.product.name, sku: item.variant.sku, size: item.variant.size, color: item.variant.color,
    imageUrl: item.variant.imageUrl, qty: String(item.orderedQty), unitCost: item.unitCost === null ? '' : String(Number(item.unitCost)), locked: item.acceptedQty + item.rejectedQty + item.returnedFromStockQty > 0,
  })))
  const [picking, setPicking] = useState(false)
  const [addingSupplier, setAddingSupplier] = useState(false)
  const delivered = Boolean(existing && existing.totals.acceptedQty + existing.totals.rejectedQty > 0)

  const groups = useMemo(() => {
    const map = new Map<string, Line[]>()
    lines.forEach((line) => map.set(line.productId, [...(map.get(line.productId) ?? []), line]))
    return [...map.values()]
  }, [lines])

  const number = (value: string) => (value.trim() === '' ? 0 : Number(value))
  const goods = lines.reduce((sum, line) => sum + number(line.qty) * number(line.unitCost), 0)
  const extras = number(freightCost) + number(dutyCost) + number(otherCost)
  const unpriced = lines.some((line) => line.unitCost.trim() === '')
  const units = lines.reduce((sum, line) => sum + number(line.qty), 0)
  const problems = [
    !supplierId && 'Choose a supplier',
    lines.length === 0 && 'Add at least one product',
    lines.some((line) => !Number.isInteger(number(line.qty)) || number(line.qty) < 1) && 'Every line needs a quantity of 1 or more (remove lines you do not want)',
    lines.some((line) => !(number(line.unitCost) >= 0)) && 'Unit cost cannot be negative',
    [freightCost, dutyCost, otherCost].some((value) => !(number(value) >= 0)) && 'Extra costs cannot be negative',
    expectedDate && expectedDate < orderDate && 'The expected date is before the order date',
  ].filter(Boolean) as string[]

  const save = useMutation({
    mutationFn: async (place: boolean) => {
      const body = JSON.stringify({
        supplierId, supplierReference, orderDate, expectedDate: expectedDate || null,
        freightCost: number(freightCost), dutyCost: number(dutyCost), otherCost: number(otherCost), notes, place,
        items: lines.map((line) => ({ variantId: line.variantId, orderedQty: number(line.qty), unitCost: line.unitCost.trim() === '' ? null : number(line.unitCost) })),
      })
      const path = existing ? `${API}/orders/${existing.id}` : `${API}/orders`
      return (await apiRequest<{ data: OrderDetail }>(path, { method: existing ? 'PUT' : 'POST', body })).data
    },
    onSuccess: (saved, place) => {
      client.invalidateQueries({ queryKey: ['purchasing'] })
      toast.success(place ? `${saved.poNumber} placed with ${saved.supplier.name}` : `${saved.poNumber} saved`)
      navigate(`/purchasing/orders/${saved.id}`)
    },
    onError: (error) => toast.error(error.message),
  })

  const update = (variantId: string, changes: Partial<Line>) => setLines((current) => current.map((line) => (line.variantId === variantId ? { ...line, ...changes } : line)))
  const remove = (variantIds: string[]) => setLines((current) => current.filter((line) => !variantIds.includes(line.variantId) || line.locked))
  function addProduct(product: CatalogProduct, quantities: Map<string, number>, cost: string) {
    setLines((current) => {
      const next = [...current]
      for (const variant of product.variants) {
        const qty = quantities.get(variant.id) ?? 0
        if (qty <= 0) continue
        const index = next.findIndex((line) => line.variantId === variant.id)
        if (index >= 0) { next[index] = { ...next[index]!, qty: String(number(next[index]!.qty) + qty) }; continue }
        next.push({ variantId: variant.id, productId: product.id, productName: product.name, sku: variant.sku, size: variant.size, color: variant.color, imageUrl: variant.imageUrl, qty: String(qty), unitCost: cost || variant.lastUnitCost || '', locked: false })
      }
      return next
    })
    setPicking(false)
  }

  const submit = (event: FormEvent, place: boolean) => { event.preventDefault(); if (problems.length === 0 && !save.isPending) save.mutate(place) }
  const isDraft = !existing || existing.status === 'draft'

  return <main className="admin-page po-editor">
    <Link className="admin-back" to={existing ? `/purchasing/orders/${existing.id}` : '/purchasing?tab=orders'}><ArrowLeft />{existing ? existing.poNumber : 'Purchase orders'}</Link>
    <header className="admin-page-head"><div><p>PURCHASING</p><h1>{existing ? `EDIT ${existing.poNumber}` : 'NEW PURCHASE ORDER'}</h1><span>What you are buying from the factory. Stock only changes when a delivery is received.</span></div></header>
    <form onSubmit={(event) => submit(event, false)}>
      <section className="admin-panel">
        <header><div><p>STEP 1</p><h2>Supplier and dates</h2></div></header>
        <div className="admin-form">
          <label><span>Supplier</span>
            <div className="po-inline">
              <Select required value={supplierId} disabled={delivered} onChange={(event) => setSupplierId(event.target.value)}>
                <option value="">Choose a supplier…</option>
                {(suppliers.data ?? []).filter((supplier) => supplier.isActive || supplier.id === supplierId).map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
              </Select>
              {!delivered && <button type="button" className="admin-secondary" onClick={() => setAddingSupplier(true)}><Plus />New</button>}
            </div>
            {delivered && <small>Goods have arrived, so the supplier is fixed.</small>}
          </label>
          <label><span>Factory invoice / PI number <em className="po-optional">optional</em></span><input value={supplierReference} maxLength={120} onChange={(event) => setSupplierReference(event.target.value)} placeholder="e.g. PI-2083" /></label>
          <label><span>Order date</span><input required type="date" value={orderDate} onChange={(event) => setOrderDate(event.target.value)} /></label>
          <label><span>Expected delivery <em className="po-optional">optional</em></span><input type="date" value={expectedDate} min={orderDate} onChange={(event) => setExpectedDate(event.target.value)} /><small>Orders past this date show as late.</small></label>
        </div>
      </section>

      <section className="admin-panel">
        <header><div><p>STEP 2</p><h2>What you are ordering</h2></div><button type="button" className="admin-primary" onClick={() => setPicking(true)}><PackagePlus />Add product</button></header>
        {groups.length === 0 ? <div className="admin-empty compact"><Boxes /><h2>No products yet</h2><p>Add a product, then type how many of each colour and size.</p><button type="button" className="admin-secondary" onClick={() => setPicking(true)}><Plus />Add product</button></div>
          : <div className="po-lines">{groups.map((group) => {
            const first = group[0]!
            const subtotal = group.reduce((sum, line) => sum + number(line.qty) * number(line.unitCost), 0)
            const sameCost = group.every((line) => line.unitCost === first.unitCost)
            return <article key={first.productId} className="po-group">
              <header>
                <span className="inv-photo">{first.imageUrl ? <Img size="thumb" src={first.imageUrl} alt="" /> : <Boxes />}</span>
                <div><h3>{first.productName}</h3><small>{group.reduce((sum, line) => sum + number(line.qty), 0)} units{subtotal > 0 && ` · ${npr(subtotal)}`}</small></div>
                <label className="po-cost-all"><span>Unit cost for all <em className="po-optional">optional</em></span><input type="number" min="0" step="0.01" inputMode="decimal" value={sameCost ? first.unitCost : ''} placeholder={sameCost ? 'Add later' : 'mixed'} onChange={(event) => group.forEach((line) => update(line.variantId, { unitCost: event.target.value }))} /></label>
                {!group.some((line) => line.locked) && <button type="button" className="po-icon" aria-label={`Remove ${first.productName}`} onClick={() => remove(group.map((line) => line.variantId))}><Trash2 /></button>}
              </header>
              <div className="po-line-table">
                <div className="po-line-head"><span>Colour · size</span><span>SKU</span><span>Qty</span><span>Unit cost</span><span>Line total</span><span /></div>
                {[...group].sort((a, b) => a.color.localeCompare(b.color) || bySize(a.size, b.size)).map((line) => <div className="po-line" key={line.variantId}>
                  <strong>{line.color} · {line.size}</strong>
                  <small>{line.sku}</small>
                  <label className="po-rc"><i>Qty</i><input aria-label={`Quantity of ${line.sku}`} type="number" min="1" step="1" inputMode="numeric" value={line.qty} onChange={(event) => update(line.variantId, { qty: event.target.value })} /></label>
                  <label className="po-rc"><i>Unit cost</i><input aria-label={`Unit cost of ${line.sku}`} type="number" min="0" step="0.01" inputMode="decimal" value={line.unitCost} placeholder="Add later" onChange={(event) => update(line.variantId, { unitCost: event.target.value })} /></label>
                  <b className="po-rc"><i>Total</i>{line.unitCost.trim() === '' ? '—' : npr(number(line.qty) * number(line.unitCost))}</b>
                  {line.locked ? <small title="Goods arrived for this line">received</small> : <button type="button" className="po-icon" aria-label={`Remove ${line.sku}`} onClick={() => remove([line.variantId])}><X /></button>}
                </div>)}
              </div>
            </article>
          })}</div>}
      </section>

      <section className="admin-panel">
        <header><div><p>STEP 3</p><h2>Extra costs and notes</h2></div><span>Spread over the units to give a landed cost per piece.</span></header>
        <div className="admin-form po-costs">
          <label><span>Freight / cargo</span><input type="number" min="0" step="0.01" inputMode="decimal" value={freightCost} onChange={(event) => setFreightCost(event.target.value)} placeholder="0" /></label>
          <label><span>Customs / duty</span><input type="number" min="0" step="0.01" inputMode="decimal" value={dutyCost} onChange={(event) => setDutyCost(event.target.value)} placeholder="0" /></label>
          <label><span>Other (labels, packing…)</span><input type="number" min="0" step="0.01" inputMode="decimal" value={otherCost} onChange={(event) => setOtherCost(event.target.value)} placeholder="0" /></label>
          <label className="wide"><span>Notes <em className="po-optional">optional</em></span><textarea rows={3} maxLength={2000} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Fabric, print details, payment terms agreed…" /></label>
        </div>
      </section>

      <footer className="po-savebar">
        <div className="po-total"><span>{units} units</span>{(goods > 0 || !unpriced) && <span>Goods {npr(goods)}</span>}{extras > 0 && <span>Extra {npr(extras)}</span>}{lines.length > 0 && unpriced && <span>Unit cost can be added later</span>}{(goods + extras > 0 || !unpriced) && <strong>{npr(goods + extras)}</strong>}</div>
        {problems.length > 0 && <small className="po-problem">{problems[0]}</small>}
        <div>
          {isDraft && <button type="submit" className="admin-secondary" disabled={problems.length > 0 || save.isPending}>Save as draft</button>}
          {isDraft
            ? <button type="button" className="admin-primary" disabled={problems.length > 0 || save.isPending} onClick={(event) => submit(event, true)}><Send />{save.isPending ? 'Saving…' : 'Save and place order'}</button>
            : <button type="submit" className="admin-primary" disabled={problems.length > 0 || save.isPending}>{save.isPending ? 'Saving…' : 'Save changes'}</button>}
        </div>
      </footer>
    </form>
    {picking && <ProductPicker onClose={() => setPicking(false)} onAdd={addProduct} />}
    {addingSupplier && <SupplierDialog onClose={() => setAddingSupplier(false)} onSaved={(supplier) => setSupplierId(supplier.id)} />}
  </main>
}

/** Search a product, then type quantities in a colour × size grid, the way factories quote. */
function ProductPicker({ onClose, onAdd }: { onClose: () => void; onAdd: (product: CatalogProduct, quantities: Map<string, number>, cost: string) => void }) {
  const [search, setSearch] = useState('')
  const [debounced, setDebounced] = useState('')
  const [product, setProduct] = useState<CatalogProduct | null>(null)
  const [creating, setCreating] = useState(false)
  useEffect(() => { const timer = setTimeout(() => setDebounced(search.trim()), 250); return () => clearTimeout(timer) }, [search])
  const results = useQuery({ queryKey: ['purchasing', 'catalog', debounced], queryFn: async () => (await apiRequest<{ data: CatalogProduct[] }>(`${API}/catalog?search=${encodeURIComponent(debounced)}`)).data })

  return <div className="admin-modal-backdrop" onKeyDown={(event) => { if (event.key === 'Escape') onClose() }}>
    <section className="admin-modal po-picker" role="dialog" aria-modal="true" aria-labelledby="picker-title">
      <header><div><p>ADD TO ORDER</p><h2 id="picker-title">{product ? product.name : creating ? 'New product' : 'Choose a product'}</h2></div><button aria-label="Close" onClick={onClose}><X /></button></header>
      {product ? <SizeGrid product={product} onBack={() => setProduct(null)} onAdd={onAdd} />
        : creating ? <NewProductForm name={search.trim()} onBack={() => setCreating(false)} onCreated={(created) => { setCreating(false); setProduct(created) }} />
        : <div className="po-picker-body">
          <label className="inv-search"><Search /><input autoFocus type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search product name, category or SKU" aria-label="Search products" /></label>
          <button type="button" className="admin-secondary po-new-product" onClick={() => setCreating(true)}><Plus />New product or drop</button>
          {results.isPending ? <div className="admin-loading">Searching…</div>
            : results.isError ? <div className="admin-empty compact"><p>{results.error.message}</p></div>
            : results.data.length === 0 ? <div className="admin-empty compact"><Boxes /><p>{debounced ? `No product matches “${debounced}”.` : 'No products yet.'} Use “New product or drop” above to add it.</p></div>
            : <div className="po-results">{results.data.map((item) => <button key={item.id} type="button" onClick={() => setProduct(item)}>
              <span className="inv-photo">{item.imageUrl ? <Img size="thumb" src={item.imageUrl} alt="" /> : <Boxes />}</span>
              <span><strong>{item.name}</strong><small>{item.category} · {item.variants.length} variants{item.status === 'draft' ? ' · draft' : ''}</small></span>
            </button>)}</div>}
        </div>}
    </section>
  </div>
}

function SizeGrid({ product, onBack, onAdd }: { product: CatalogProduct; onBack: () => void; onAdd: (product: CatalogProduct, quantities: Map<string, number>, cost: string) => void }) {
  const colors = [...new Set(product.variants.map((variant) => variant.color))].sort()
  const sizes = [...new Set(product.variants.map((variant) => variant.size))].sort(bySize)
  const cell = new Map(product.variants.map((variant) => [`${variant.color}|${variant.size}`, variant]))
  const [quantities, setQuantities] = useState(new Map<string, number>())
  const [fill, setFill] = useState('')
  const lastCosts = [...new Set(product.variants.map((variant) => variant.lastUnitCost).filter(Boolean))]
  const [cost, setCost] = useState(lastCosts.length === 1 ? String(Number(lastCosts[0])) : '')
  const total = [...quantities.values()].reduce((sum, qty) => sum + qty, 0)
  const set = (id: string, value: string) => setQuantities((current) => { const next = new Map(current); const qty = Math.max(0, Math.floor(Number(value) || 0)); if (qty) next.set(id, qty); else next.delete(id); return next })

  return <div className="po-picker-body">
    <p className="po-hint">Type how many of each colour and size. Empty cells are left out. Current stock is shown under each box.</p>
    <div className="po-grid-tools">
      <label><span>Same quantity in every box</span><input type="number" min="0" value={fill} onChange={(event) => setFill(event.target.value)} /></label>
      <button type="button" className="admin-secondary" disabled={!fill} onClick={() => product.variants.forEach((variant) => set(variant.id, fill))}>Fill all</button>
      <label><span>Unit cost (Rs.) <em className="po-optional">optional</em></span><input type="number" min="0" step="0.01" value={cost} onChange={(event) => setCost(event.target.value)} placeholder={lastCosts.length > 1 ? 'varies' : 'Add later'} /></label>
    </div>
    <div className="po-grid-scroll">
      <table className="po-grid">
        <thead><tr><th>Colour</th>{sizes.map((size) => <th key={size}>{size}</th>)}</tr></thead>
        <tbody>{colors.map((color) => <tr key={color}><th>{color}</th>{sizes.map((size) => {
          const variant = cell.get(`${color}|${size}`)
          return <td key={size}>{variant ? <><input aria-label={`${color} ${size}`} type="number" min="0" inputMode="numeric" value={quantities.get(variant.id) ?? ''} onChange={(event) => set(variant.id, event.target.value)} /><small>{variant.stockQty} in stock</small></> : <span className="po-nocell">—</span>}</td>
        })}</tr>)}</tbody>
      </table>
    </div>
    <footer className="po-picker-foot">
      <button type="button" className="admin-secondary" onClick={onBack}><ArrowLeft />Other product</button>
      <button type="button" className="admin-primary" disabled={total === 0} onClick={() => onAdd(product, quantities, cost)}><Plus />Add {total || ''} units</button>
    </footer>
  </div>
}
