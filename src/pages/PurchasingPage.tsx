import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Banknote, Boxes, ChevronLeft, ChevronRight, ClipboardList, Factory, Pencil, Plus, Search, Trash2, Truck, Undo2, Wallet, X } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Img } from '../components/Img'
import { apiRequest } from '../lib/api'
import {
  API, KEYS, METHOD_LABEL, REASON_LABEL, RESOLUTION_HELP, RESOLUTION_LABEL, RESOLUTION_STYLE, orderValue, STATUS_LABEL, STATUS_STYLE, bySize, day, getSuppliers, npr, todayIso,
} from '../lib/purchasing'
import type { CatalogProduct, OrderSummary, Overview, Payment, PaymentMethod, Resolution, ReturnReason, ReturnRow, Supplier } from '../lib/purchasing'
import type { Paginated } from '../types/admin'
import '../purchasing.css'
import { Select } from '../components/Select'

type Tab = 'overview' | 'orders' | 'suppliers' | 'returns' | 'payments'
const TABS: Array<[Tab, string, typeof Factory]> = [['overview', 'Overview', ClipboardList], ['orders', 'Purchase orders', Truck], ['suppliers', 'Suppliers', Factory], ['returns', 'Returns to factory', Undo2], ['payments', 'Payments', Wallet]]

export function PurchasingPage() {
  const [params, setParams] = useSearchParams()
  const tab = (TABS.some(([key]) => key === params.get('tab')) ? params.get('tab') : 'overview') as Tab
  const go = (next: Tab, extra: Record<string, string> = {}) => setParams({ ...(next === 'overview' ? {} : { tab: next }), ...extra })
  const [dialog, setDialog] = useState<null | 'supplier' | 'payment' | 'return'>(null)

  return <main className="admin-page purchasing">
    <header className="admin-page-head">
      <div><p>WAREHOUSE</p><h1>PURCHASING</h1><span>What you buy from factories, what arrives, what goes back, and what you owe.</span></div>
      <div className="admin-head-actions">
        <button className="admin-secondary" onClick={() => setDialog('return')}><Undo2 />Return to factory</button>
        <button className="admin-secondary" onClick={() => setDialog('payment')}><Banknote />Record payment</button>
        <Link className="admin-primary" to="/purchasing/orders/new"><Plus />New purchase order</Link>
      </div>
    </header>
    <div className="inv-tabs" role="tablist">
      {TABS.map(([key, label, Icon]) => <button key={key} role="tab" aria-selected={tab === key} onClick={() => go(key)}><Icon />{label}</button>)}
    </div>
    {tab === 'overview' && <OverviewTab go={go} />}
    {tab === 'orders' && <OrdersTab />}
    {tab === 'suppliers' && <SuppliersTab go={go} onNew={() => setDialog('supplier')} />}
    {tab === 'returns' && <ReturnsTab onNew={() => setDialog('return')} />}
    {tab === 'payments' && <PaymentsTab onNew={() => setDialog('payment')} />}
    {dialog === 'supplier' && <SupplierDialog onClose={() => setDialog(null)} />}
    {dialog === 'payment' && <PaymentDialog onClose={() => setDialog(null)} />}
    {dialog === 'return' && <StockReturnDialog onClose={() => setDialog(null)} />}
  </main>
}

function Failed({ error, retry }: { error: Error; retry: () => void }) {
  return <div className="admin-empty compact"><AlertTriangle /><h2>Could not load</h2><p>{error.message}</p><button className="admin-secondary" onClick={retry}>Try again</button></div>
}

/* Overview */

function OverviewTab({ go }: { go: (tab: Tab, extra?: Record<string, string>) => void }) {
  const overview = useQuery({ queryKey: KEYS.overview, queryFn: async () => (await apiRequest<{ data: Overview }>(`${API}/overview`)).data })
  if (overview.isPending) return <div className="admin-loading">Adding up purchases…</div>
  if (overview.isError) return <Failed error={overview.error} retry={() => overview.refetch()} />
  const data = overview.data
  const peak = Math.max(1, ...data.months.map((month) => Number(month.value)))
  const monthName = (month: number) => new Date(2000, month - 1, 1).toLocaleString('en', { month: 'short' })
  return <>
    <div className="metric-grid">
      <article className="metric-primary"><div><Truck />Bought in {data.year}</div><strong>{npr(data.purchasedThisYear)}</strong><small>{data.unitsReceivedThisYear.toLocaleString()} units accepted into stock</small></article>
      <article><div><ClipboardList />On order</div><strong>{data.unitsOnOrder.toLocaleString()}</strong><small>units still to come on {data.openOrders} open order{data.openOrders === 1 ? '' : 's'} · {npr(data.valueOnOrder)}</small></article>
      <article><div><Wallet />Owed to suppliers</div><strong>{npr(data.owedToSuppliers)}</strong><small>{Number(data.creditWithSuppliers) > 0 ? `Suppliers owe you ${npr(data.creditWithSuppliers)}` : 'Goods received less payments'}{data.costMissing && ' · some goods have no cost yet'}</small></article>
      <article><div><Undo2 />Faulty stock</div><strong>{data.rejectedAwaitingReturn.toLocaleString()}</strong><small>rejected units waiting to go back · {data.pendingReturns} return{data.pendingReturns === 1 ? '' : 's'} awaiting the factory</small></article>
    </div>
    <div className="po-overview">
      <section className="admin-panel">
        <header><div><p>{data.year}</p><h2>Purchases by month</h2></div><span>Value of goods accepted</span></header>
        <div className="po-bars">{data.months.map((month) => <div key={month.month} title={`${monthName(month.month)}: ${npr(month.value)} · ${month.units} units`}>
          <i style={{ height: `${(Number(month.value) / peak) * 100}%` }} /><span>{monthName(month.month)}</span>
        </div>)}</div>
      </section>
      <section className="admin-panel">
        <header><div><p>NEEDS ATTENTION</p><h2>Late orders</h2></div><strong>{data.overdueOrders.length}</strong></header>
        {data.overdueOrders.length === 0 ? <p className="po-quiet">Nothing is late. {data.draftOrders > 0 && <button className="po-link" onClick={() => go('orders', { status: 'draft' })}>{data.draftOrders} draft{data.draftOrders === 1 ? '' : 's'} not placed yet.</button>}</p>
          : <div className="po-mini-list">{data.overdueOrders.map((order) => <Link key={order.id} to={`/purchasing/orders/${order.id}`}><strong>{order.poNumber}</strong><span>{order.supplier.name}</span><small>due {day(order.expectedDate)} · {order.totals.outstandingQty} units to come</small></Link>)}</div>}
      </section>
    </div>
    <section className="admin-panel po-scorecard">
      <header><div><p>SUPPLIERS</p><h2>How each factory is doing</h2></div><button className="admin-secondary" onClick={() => go('suppliers')}>All suppliers</button></header>
      {data.suppliers.length === 0 ? <div className="admin-empty compact"><Factory /><h2>No purchases yet</h2><p>Add your factories under Suppliers, then raise a purchase order.</p></div>
        : <div className="admin-data-table">
          <div className="admin-table-head"><span>Supplier</span><span>Orders</span><span>Units delivered</span><span>Faulty</span><span>Avg. lead time</span><span>Balance</span></div>
          {data.suppliers.map((row) => <article key={row.id} onClick={() => go('orders', { supplier: row.id })}>
            <strong>{row.name}{!row.isActive && <em className="admin-status neutral">inactive</em>}</strong>
            <span data-label="Orders">{row.orders}</span>
            <span data-label="Delivered">{row.unitsDelivered.toLocaleString()}</span>
            <span data-label="Faulty" className={row.defectRate !== null && row.defectRate >= 5 ? 'po-bad' : ''}>{row.faultyUnits} {row.defectRate !== null && `(${row.defectRate}%)`}</span>
            <span data-label="Lead time">{row.averageLeadDays === null ? '—' : `${row.averageLeadDays} day${row.averageLeadDays === 1 ? '' : 's'}`}</span>
            <span data-label="Balance"><Balance value={row.balance} costMissing={row.costMissing} /></span>
          </article>)}
        </div>}
    </section>
  </>
}

function Balance({ value, costMissing }: { value: string | undefined; costMissing?: boolean }) {
  const amount = Number(value ?? 0)
  if (costMissing) return amount > 0 ? <strong className="po-owe">{npr(amount)} owed + cost not added</strong> : <span>Cost not added</span>
  if (amount === 0) return <span>Settled</span>
  return amount > 0 ? <strong className="po-owe">{npr(amount)} owed</strong> : <strong className="po-credit">{npr(-amount)} credit</strong>
}

/* Orders */

const FILTERS: Array<[string, string]> = [['', 'All'], ['open', 'Open'], ['draft', 'Drafts'], ['received', 'Received'], ['closed', 'Closed'], ['cancelled', 'Cancelled']]

function OrdersTab() {
  const [params, setParams] = useSearchParams()
  const status = params.get('status') ?? ''
  const supplier = params.get('supplier') ?? ''
  const [search, setSearch] = useState('')
  const [debounced, setDebounced] = useState('')
  const [page, setPage] = useState(1)
  useEffect(() => { const timer = setTimeout(() => { setDebounced(search.trim()); setPage(1) }, 300); return () => clearTimeout(timer) }, [search])
  const set = (key: string, value: string) => { setPage(1); setParams((current) => { const next = new URLSearchParams(current); if (value) next.set(key, value); else next.delete(key); return next }, { replace: true }) }
  const suppliers = useQuery({ queryKey: KEYS.suppliers, queryFn: getSuppliers })
  const query = new URLSearchParams({ page: String(page), limit: '25', ...(status ? { status } : {}), ...(supplier ? { supplierId: supplier } : {}), ...(debounced ? { search: debounced } : {}) })
  const orders = useQuery({ queryKey: [...KEYS.orders, query.toString()], queryFn: () => apiRequest<Paginated<OrderSummary>>(`${API}/orders?${query}`) })

  return <>
    <div className="inv-toolbar">
      <label className="inv-search"><Search /><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search PO number, factory invoice, supplier, product or SKU" aria-label="Search purchase orders" /></label>
      <Select value={supplier} onChange={(event) => set('supplier', event.target.value)} aria-label="Supplier"><option value="">All suppliers</option>{(suppliers.data ?? []).map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</Select>
    </div>
    <div className="inv-levels">{FILTERS.map(([value, label]) => <button key={value} aria-pressed={status === value} onClick={() => set('status', value)}>{label}</button>)}</div>
    {orders.isPending ? <div className="admin-loading">Loading orders…</div>
      : orders.isError ? <Failed error={orders.error} retry={() => orders.refetch()} />
      : orders.data.data.length === 0 ? <div className="admin-panel admin-empty"><Truck /><h2>No purchase orders{status || supplier || debounced ? ' match' : ' yet'}</h2><p>Raise one each time you order from a factory, even if the goods arrive the same day.</p><Link className="admin-primary" to="/purchasing/orders/new"><Plus />New purchase order</Link></div>
      : <>
        <div className="admin-data-table po-orders">
          <div className="admin-table-head"><span>Order</span><span>Supplier</span><span>Ordered</span><span>Received</span><span>Value</span><span>Status</span></div>
          {orders.data.data.map((order) => <Link key={order.id} to={`/purchasing/orders/${order.id}`}>
            <div><strong>{order.poNumber}</strong><small>{day(order.orderDate)}{order.supplierReference && ` · ${order.supplierReference}`}</small></div>
            <span data-label="Supplier">{order.supplier.name}</span>
            <span data-label="Ordered">{order.totals.orderedQty} units<small>{order.lineCount} line{order.lineCount === 1 ? '' : 's'}</small></span>
            <span data-label="Received"><Progress order={order} /></span>
            <span data-label="Value">{orderValue(order.totals)}</span>
            <span className="po-status-cell"><em className={`admin-status ${STATUS_STYLE[order.status]}`}>{STATUS_LABEL[order.status]}</em>{order.overdue && <em className="admin-status cancelled">Late</em>}</span>
          </Link>)}
        </div>
        <Pager page={page} pages={orders.data.pagination.totalPages} total={orders.data.pagination.total} onPage={setPage} />
      </>}
  </>
}

export function Progress({ order }: { order: Pick<OrderSummary, 'totals' | 'status'> }) {
  const { orderedQty, acceptedQty, rejectedQty } = order.totals
  const share = orderedQty > 0 ? Math.min(100, (acceptedQty / orderedQty) * 100) : 0
  return <span className="po-progress"><i><b style={{ width: `${share}%` }} /></i><small>{acceptedQty}/{orderedQty}{rejectedQty > 0 && ` · ${rejectedQty} rejected`}</small></span>
}

export function Pager({ page, pages, total, onPage }: { page: number; pages: number; total: number; onPage: (page: number) => void }) {
  if (pages <= 1) return <p className="po-count">{total} in total</p>
  return <div className="po-pager"><button className="admin-secondary" disabled={page <= 1} onClick={() => onPage(page - 1)}><ChevronLeft />Previous</button><span>Page {page} of {pages} · {total} in total</span><button className="admin-secondary" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next<ChevronRight /></button></div>
}

/* Suppliers */

function SuppliersTab({ go, onNew }: { go: (tab: Tab, extra?: Record<string, string>) => void; onNew: () => void }) {
  const suppliers = useQuery({ queryKey: KEYS.suppliers, queryFn: getSuppliers })
  const [editing, setEditing] = useState<Supplier | null>(null)
  if (suppliers.isPending) return <div className="admin-loading">Loading suppliers…</div>
  if (suppliers.isError) return <Failed error={suppliers.error} retry={() => suppliers.refetch()} />
  return <>
    {suppliers.data.length === 0 ? <div className="admin-panel admin-empty"><Factory /><h2>No suppliers yet</h2><p>Add each factory or wholesaler you buy from, with a contact number.</p><button className="admin-primary" onClick={onNew}><Plus />Add supplier</button></div>
      : <div className="po-suppliers">
        {suppliers.data.map((supplier) => <article key={supplier.id} className={`admin-panel ${supplier.isActive ? '' : 'inactive'}`}>
          <header><div><h3>{supplier.name}</h3><small>{[supplier.contactPerson, supplier.phone, supplier.email].filter(Boolean).join(' · ') || 'No contact details'}</small></div>{!supplier.isActive && <em className="admin-status neutral">Inactive</em>}</header>
          <dl>
            <div><dt>Orders</dt><dd>{supplier.orderCount}{supplier.openOrderCount ? ` (${supplier.openOrderCount} open)` : ''}</dd></div>
            <div><dt>Goods billed</dt><dd>{npr(supplier.billed)}</dd></div>
            <div><dt>Paid</dt><dd>{npr(supplier.paid)}</dd></div>
            <div><dt>Balance</dt><dd><Balance value={supplier.balance} costMissing={supplier.costMissing} /></dd></div>
          </dl>
          <footer>
            <button className="admin-secondary" onClick={() => setEditing(supplier)}><Pencil />Edit</button>
            <button className="admin-secondary" onClick={() => go('orders', { supplier: supplier.id })}>Orders</button>
            {supplier.isActive && <Link className="admin-primary" to={`/purchasing/orders/new?supplier=${supplier.id}`}><Plus />Order</Link>}
          </footer>
        </article>)}
        <button className="po-add-card" onClick={onNew}><Plus />Add supplier</button>
      </div>}
    {editing && <SupplierDialog supplier={editing} onClose={() => setEditing(null)} />}
  </>
}

export function SupplierDialog({ supplier, onClose, onSaved }: { supplier?: Supplier; onClose: () => void; onSaved?: (supplier: Supplier) => void }) {
  const client = useQueryClient()
  const [form, setForm] = useState({
    name: supplier?.name ?? '', contactPerson: supplier?.contactPerson ?? '', phone: supplier?.phone ?? '', email: supplier?.email ?? '',
    address: supplier?.address ?? '', notes: supplier?.notes ?? '', isActive: supplier?.isActive ?? true,
  })
  const [confirmDelete, setConfirmDelete] = useState(false)
  const field = (key: keyof typeof form) => ({ value: String(form[key]), onChange: (event: { target: { value: string } }) => setForm({ ...form, [key]: event.target.value }) })
  const save = useMutation({
    mutationFn: async () => (await apiRequest<{ data: Supplier }>(supplier ? `${API}/suppliers/${supplier.id}` : `${API}/suppliers`, { method: supplier ? 'PUT' : 'POST', body: JSON.stringify(form) })).data,
    onSuccess: (saved) => { client.invalidateQueries({ queryKey: ['purchasing'] }); toast.success(supplier ? 'Supplier updated' : `${saved.name} added`); onSaved?.(saved); onClose() },
    onError: (error) => toast.error(error.message),
  })
  const remove = useMutation({
    mutationFn: () => apiRequest(`${API}/suppliers/${supplier!.id}`, { method: 'DELETE' }),
    onSuccess: () => { client.invalidateQueries({ queryKey: ['purchasing'] }); toast.success('Supplier deleted'); onClose() },
    onError: (error) => { setConfirmDelete(false); toast.error(error.message) },
  })
  return <Modal title={supplier ? 'Edit supplier' : 'New supplier'} eyebrow="SUPPLIER" onClose={onClose}>
    <form className="admin-form" onSubmit={(event: FormEvent) => { event.preventDefault(); if (!save.isPending) save.mutate() }}>
      <label className="wide"><span>Name</span><input autoFocus required maxLength={160} {...field('name')} placeholder="e.g. Everest Garment Factory" /></label>
      <label><span>Contact person</span><input maxLength={160} {...field('contactPerson')} /></label>
      <label><span>Phone</span><input type="tel" maxLength={40} {...field('phone')} /></label>
      <label><span>Email</span><input type="email" maxLength={254} {...field('email')} /></label>
      <label><span>Address</span><input maxLength={500} {...field('address')} /></label>
      <label className="wide"><span>Notes</span><textarea rows={3} maxLength={2000} {...field('notes')} placeholder="Payment terms, minimum order, lead time…" /></label>
      {supplier && <label className="admin-toggle wide"><input type="checkbox" checked={form.isActive} onChange={(event) => setForm({ ...form, isActive: event.target.checked })} /><span><strong>Active</strong><small>Inactive suppliers keep their history but cannot get new orders.</small></span></label>}
      <footer>
        {supplier && <button type="button" className="admin-danger po-left" disabled={remove.isPending} onBlur={() => setConfirmDelete(false)} onClick={() => (confirmDelete ? remove.mutate() : setConfirmDelete(true))}><Trash2 />{confirmDelete ? 'Click to delete' : 'Delete'}</button>}
        <button type="button" className="admin-secondary" onClick={onClose}>Cancel</button>
        <button className="admin-primary" disabled={save.isPending || !form.name.trim()}>{save.isPending ? 'Saving…' : 'Save supplier'}</button>
      </footer>
    </form>
  </Modal>
}

/* Returns */

const RESOLUTIONS = Object.keys(RESOLUTION_LABEL) as Resolution[]

function ReturnsTab({ onNew }: { onNew: () => void }) {
  const [resolution, setResolution] = useState('')
  const [page, setPage] = useState(1)
  const [updating, setUpdating] = useState<ReturnRow | null>(null)
  const query = new URLSearchParams({ page: String(page), limit: '25', ...(resolution ? { resolution } : {}) })
  const returns = useQuery({ queryKey: [...KEYS.returns, query.toString()], queryFn: () => apiRequest<Paginated<ReturnRow>>(`${API}/returns?${query}`) })
  return <>
    <div className="inv-levels">{[['', 'All'], ...RESOLUTIONS.map((value) => [value, RESOLUTION_LABEL[value]])].map(([value, label]) => <button key={value} aria-pressed={resolution === value} onClick={() => { setResolution(value!); setPage(1) }}>{label}</button>)}</div>
    {returns.isPending ? <div className="admin-loading">Loading returns…</div>
      : returns.isError ? <Failed error={returns.error} retry={() => returns.refetch()} />
      : returns.data.data.length === 0 ? <div className="admin-panel admin-empty"><Undo2 /><h2>No returns{resolution ? ' here' : ' yet'}</h2><p>Faulty units rejected at delivery are returned from their purchase order. Defects found later on the shelf can be returned from here.</p><button className="admin-primary" onClick={onNew}><Undo2 />Return to factory</button></div>
      : <>
        <div className="po-returns">{returns.data.data.map((entry) => <ReturnCard key={entry.id} entry={entry} onUpdate={() => setUpdating(entry)} />)}</div>
        <Pager page={page} pages={returns.data.pagination.totalPages} total={returns.data.pagination.total} onPage={setPage} />
      </>}
    {updating && <ResolutionDialog entry={updating} onClose={() => setUpdating(null)} />}
  </>
}

function ReturnCard({ entry, onUpdate }: { entry: ReturnRow; onUpdate: () => void }) {
  const units = entry.items.reduce((sum, line) => sum + line.qty, 0)
  return <article className={`admin-panel po-return ${entry.cancelledAt ? 'inactive' : ''}`}>
    <header>
      <div><strong>{entry.returnNumber}</strong><small>{day(entry.returnedAt)} · {entry.supplier.name}{entry.purchaseOrder && <> · <Link to={`/purchasing/orders/${entry.purchaseOrder.id}`}>{entry.purchaseOrder.poNumber}</Link></>}</small></div>
      {entry.cancelledAt ? <em className="admin-status neutral">Cancelled</em> : <em className={`admin-status ${RESOLUTION_STYLE[entry.resolution]}`}>{RESOLUTION_LABEL[entry.resolution]}</em>}
    </header>
    <p>{units} unit{units === 1 ? '' : 's'} · {REASON_LABEL[entry.reason]} · {entry.source === 'stock' ? 'taken out of stock' : 'rejected at delivery'}{entry.value !== null && ` · ${npr(entry.value)}`}</p>
    <ul>{entry.items.map((line) => <li key={line.id}><span className="inv-photo">{line.variant.imageUrl ? <Img size="thumb" src={line.variant.imageUrl} alt="" /> : <Boxes />}</span>{line.variant.product.name} · {line.variant.color} {line.variant.size}<b>×{line.qty}</b></li>)}</ul>
    {(entry.notes || entry.resolutionNote) && <small>{[entry.notes, entry.resolutionNote].filter(Boolean).join(' — ')}</small>}
    {!entry.cancelledAt && <footer><button className="admin-secondary" onClick={onUpdate}>Update outcome</button></footer>}
  </article>
}

export function ResolutionDialog({ entry, onClose }: { entry: Pick<ReturnRow, 'id' | 'returnNumber' | 'resolution' | 'resolutionNote' | 'source'>; onClose: () => void }) {
  const client = useQueryClient()
  const [resolution, setResolution] = useState<Resolution>(entry.resolution)
  const [note, setNote] = useState(entry.resolutionNote ?? '')
  const [confirmCancel, setConfirmCancel] = useState(false)
  const done = (message: string) => { client.invalidateQueries({ queryKey: ['purchasing'] }); client.invalidateQueries({ queryKey: ['admin-inventory'] }); toast.success(message); onClose() }
  const save = useMutation({
    mutationFn: () => apiRequest(`${API}/returns/${entry.id}/resolution`, { method: 'PATCH', body: JSON.stringify({ resolution, resolutionNote: note }) }),
    onSuccess: () => done(`${entry.returnNumber}: ${RESOLUTION_LABEL[resolution]}`),
    onError: (error) => toast.error(error.message),
  })
  const cancel = useMutation({
    mutationFn: () => apiRequest(`${API}/returns/${entry.id}/cancel`, { method: 'POST' }),
    onSuccess: () => done(entry.source === 'stock' ? 'Return cancelled. The units are back in stock.' : 'Return cancelled'),
    onError: (error) => { setConfirmCancel(false); toast.error(error.message) },
  })
  return <Modal title={entry.returnNumber} eyebrow="RETURN OUTCOME" onClose={onClose} small>
    <form className="admin-form single" onSubmit={(event: FormEvent) => { event.preventDefault(); if (!save.isPending) save.mutate() }}>
      <div className="po-choices">{RESOLUTIONS.map((value) => <label key={value} className={resolution === value ? 'on' : ''}><input type="radio" name="resolution" checked={resolution === value} onChange={() => setResolution(value)} /><span><strong>{RESOLUTION_LABEL[value]}</strong><small>{RESOLUTION_HELP[value]}</small></span></label>)}</div>
      <label><span>Note <em className="po-optional">optional</em></span><input maxLength={1000} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Credit note number, who you spoke to…" /></label>
      <footer>
        {entry.resolution === 'pending' && <button type="button" className="admin-danger po-left" disabled={cancel.isPending} onBlur={() => setConfirmCancel(false)} onClick={() => (confirmCancel ? cancel.mutate() : setConfirmCancel(true))}>{confirmCancel ? 'Click to cancel return' : 'Recorded by mistake'}</button>}
        <button type="button" className="admin-secondary" onClick={onClose}>Close</button>
        <button className="admin-primary" disabled={save.isPending}>Save outcome</button>
      </footer>
    </form>
  </Modal>
}

/** Defects found after delivery: take them out of sellable stock and send them back. */
function StockReturnDialog({ onClose }: { onClose: () => void }) {
  const client = useQueryClient()
  const suppliers = useQuery({ queryKey: KEYS.suppliers, queryFn: getSuppliers })
  const [supplierId, setSupplierId] = useState('')
  const [reason, setReason] = useState<ReturnReason>('defective')
  const [notes, setNotes] = useState('')
  const [search, setSearch] = useState('')
  const [debounced, setDebounced] = useState('')
  const [lines, setLines] = useState<Array<{ variantId: string; label: string; stock: number; qty: string; unitCost: string }>>([])
  useEffect(() => { const timer = setTimeout(() => setDebounced(search.trim()), 250); return () => clearTimeout(timer) }, [search])
  const results = useQuery({ queryKey: ['purchasing', 'catalog', debounced], queryFn: async () => (await apiRequest<{ data: CatalogProduct[] }>(`${API}/catalog?search=${encodeURIComponent(debounced)}`)).data, enabled: debounced.length > 1 })
  const valid = supplierId && lines.length > 0 && lines.every((line) => Number.isInteger(Number(line.qty)) && Number(line.qty) >= 1 && Number(line.qty) <= line.stock)
  const save = useMutation({
    mutationFn: () => apiRequest(`${API}/returns`, { method: 'POST', body: JSON.stringify({ supplierId, source: 'stock', reason, notes, lines: lines.map((line) => ({ variantId: line.variantId, qty: Number(line.qty), unitCost: line.unitCost.trim() === '' ? undefined : Number(line.unitCost) })) }) }),
    onSuccess: () => { client.invalidateQueries({ queryKey: ['purchasing'] }); client.invalidateQueries({ queryKey: ['admin-inventory'] }); toast.success('Return recorded and units taken out of stock'); onClose() },
    onError: (error) => toast.error(error.message),
  })
  const add = (product: CatalogProduct, variant: CatalogProduct['variants'][number]) => {
    if (lines.some((line) => line.variantId === variant.id)) return
    setLines([...lines, { variantId: variant.id, label: `${product.name} · ${variant.color} ${variant.size}`, stock: variant.stockQty, qty: '1', unitCost: variant.lastUnitCost ? String(Number(variant.lastUnitCost)) : '' }])
    setSearch('')
  }
  return <Modal title="Return to factory" eyebrow="FROM STOCK" onClose={onClose}>
    <form className="admin-form" onSubmit={(event: FormEvent) => { event.preventDefault(); if (valid && !save.isPending) save.mutate() }}>
      <p className="po-hint wide">For defects found on the shelf or returned by customers. Units rejected when a delivery arrived are returned from that purchase order instead, so stock is not touched twice.</p>
      <label><span>Supplier</span><Select required value={supplierId} onChange={(event) => setSupplierId(event.target.value)}><option value="">Choose…</option>{(suppliers.data ?? []).map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</Select></label>
      <label><span>Reason</span><Select value={reason} onChange={(event) => setReason(event.target.value as ReturnReason)}>{Object.entries(REASON_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></label>
      <div className="wide po-find">
        <label className="inv-search"><Search /><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find the product to send back" aria-label="Find product" /></label>
        {debounced.length > 1 && <div className="po-find-results">{results.isPending ? <small>Searching…</small> : (results.data ?? []).flatMap((product) => [...product.variants].sort((a, b) => a.color.localeCompare(b.color) || bySize(a.size, b.size)).map((variant) => <button type="button" key={variant.id} disabled={variant.stockQty <= 0} onClick={() => add(product, variant)}>{product.name} · {variant.color} {variant.size}<small>{variant.stockQty} in stock</small></button>))}</div>}
      </div>
      {lines.length > 0 && <div className="wide po-return-lines">{lines.map((line, index) => <div key={line.variantId}>
        <strong>{line.label}<small>{line.stock} in stock</small></strong>
        <label><span>Qty</span><input type="number" min="1" max={line.stock} value={line.qty} onChange={(event) => setLines(lines.map((row, at) => (at === index ? { ...row, qty: event.target.value } : row)))} /></label>
        <label><span>Unit cost <em className="po-optional">optional</em></span><input type="number" min="0" step="0.01" value={line.unitCost} onChange={(event) => setLines(lines.map((row, at) => (at === index ? { ...row, unitCost: event.target.value } : row)))} /></label>
        <button type="button" className="po-icon" aria-label="Remove" onClick={() => setLines(lines.filter((_, at) => at !== index))}><X /></button>
      </div>)}</div>}
      <label className="wide"><span>Notes <em className="po-optional">optional</em></span><input maxLength={2000} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="What is wrong with them, courier used…" /></label>
      <footer><button type="button" className="admin-secondary" onClick={onClose}>Cancel</button><button className="admin-primary" disabled={!valid || save.isPending}>{save.isPending ? 'Saving…' : 'Take out of stock and return'}</button></footer>
    </form>
  </Modal>
}

/* Payments */

function PaymentsTab({ onNew }: { onNew: () => void }) {
  const client = useQueryClient()
  const [page, setPage] = useState(1)
  const [confirming, setConfirming] = useState('')
  const payments = useQuery({ queryKey: [...KEYS.payments, page], queryFn: () => apiRequest<Paginated<Payment>>(`${API}/payments?page=${page}&limit=25`) })
  const remove = useMutation({
    mutationFn: (id: string) => apiRequest(`${API}/payments/${id}`, { method: 'DELETE' }),
    onSuccess: () => { client.invalidateQueries({ queryKey: ['purchasing'] }); toast.success('Payment deleted') },
    onError: (error) => toast.error(error.message),
    onSettled: () => setConfirming(''),
  })
  if (payments.isPending) return <div className="admin-loading">Loading payments…</div>
  if (payments.isError) return <Failed error={payments.error} retry={() => payments.refetch()} />
  if (payments.data.data.length === 0) return <div className="admin-panel admin-empty"><Wallet /><h2>No payments yet</h2><p>Record advances and balance payments to factories, and any money they pay back.</p><button className="admin-primary" onClick={onNew}><Banknote />Record payment</button></div>
  return <>
    <div className="admin-data-table po-payments">
      <div className="admin-table-head"><span>Date</span><span>Supplier</span><span>Order</span><span>Method</span><span>Amount</span><span /></div>
      {payments.data.data.map((payment) => <article key={payment.id}>
        <span className="po-pay-date">{day(payment.paidAt)}</span>
        <strong className="po-pay-supplier">{payment.supplier?.name}</strong>
        <span data-label="Order">{payment.purchaseOrder ? <Link to={`/purchasing/orders/${payment.purchaseOrder.id}`}>{payment.purchaseOrder.poNumber}</Link> : 'General'}</span>
        <span data-label="Method">{METHOD_LABEL[payment.method]}{payment.reference && <small>{payment.reference}</small>}</span>
        <strong className={`po-pay-amount${payment.kind === 'refund' ? ' po-credit' : ''}`}>{payment.kind === 'refund' ? `+ ${npr(payment.amount)} refund` : npr(payment.amount)}</strong>
        <button className="admin-danger" disabled={remove.isPending} onBlur={() => setConfirming('')} onClick={() => (confirming === payment.id ? remove.mutate(payment.id) : setConfirming(payment.id))}><Trash2 /><span className="po-pay-delete">{confirming === payment.id ? 'Confirm delete' : 'Delete'}</span></button>
      </article>)}
    </div>
    <Pager page={page} pages={payments.data.pagination.totalPages} total={payments.data.pagination.total} onPage={setPage} />
  </>
}

export function PaymentDialog({ onClose, supplierId: fixedSupplier, order }: { onClose: () => void; supplierId?: string; order?: { id: string; poNumber: string; balance: string } }) {
  const client = useQueryClient()
  const suppliers = useQuery({ queryKey: KEYS.suppliers, queryFn: getSuppliers })
  const [supplierId, setSupplierId] = useState(fixedSupplier ?? '')
  const [kind, setKind] = useState<'payment' | 'refund'>('payment')
  const [amount, setAmount] = useState(order && Number(order.balance) > 0 ? String(Number(order.balance)) : '')
  const [method, setMethod] = useState<PaymentMethod>('bank_transfer')
  const [paidAt, setPaidAt] = useState(todayIso())
  const [reference, setReference] = useState('')
  const [notes, setNotes] = useState('')
  const chosen = suppliers.data?.find((row) => row.id === supplierId)
  const valid = supplierId && Number(amount) > 0
  const save = useMutation({
    mutationFn: () => apiRequest(`${API}/payments`, { method: 'POST', body: JSON.stringify({ supplierId, purchaseOrderId: order?.id ?? null, kind, amount: Number(amount), method, paidAt, reference, notes }) }),
    onSuccess: () => { client.invalidateQueries({ queryKey: ['purchasing'] }); toast.success(kind === 'refund' ? 'Refund recorded' : 'Payment recorded'); onClose() },
    onError: (error) => toast.error(error.message),
  })
  return <Modal title={kind === 'refund' ? 'Money back from supplier' : 'Pay a supplier'} eyebrow={order ? order.poNumber : 'PAYMENT'} onClose={onClose}>
    <form className="admin-form" onSubmit={(event: FormEvent) => { event.preventDefault(); if (valid && !save.isPending) save.mutate() }}>
      <div className="inv-mode wide">
        <button type="button" aria-pressed={kind === 'payment'} onClick={() => setKind('payment')}><Banknote />We paid them</button>
        <button type="button" aria-pressed={kind === 'refund'} onClick={() => setKind('refund')}><Undo2 />They paid us back</button>
      </div>
      {!fixedSupplier && <label className="wide"><span>Supplier</span><Select required value={supplierId} onChange={(event) => setSupplierId(event.target.value)}><option value="">Choose…</option>{(suppliers.data ?? []).map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</Select>{chosen && <small>Balance now: {chosen.costMissing ? 'cost not added on some goods' : Number(chosen.balance) >= 0 ? `${npr(chosen.balance)} owed` : `${npr(-Number(chosen.balance))} credit`}</small>}</label>}
      <label><span>Amount (Rs.)</span><input autoFocus required type="number" min="0.01" step="0.01" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
      <label><span>Date</span><input required type="date" value={paidAt} max={todayIso()} onChange={(event) => setPaidAt(event.target.value)} /></label>
      <label><span>Method</span><Select value={method} onChange={(event) => setMethod(event.target.value as PaymentMethod)}>{Object.entries(METHOD_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></label>
      <label><span>Reference <em className="po-optional">optional</em></span><input maxLength={120} value={reference} onChange={(event) => setReference(event.target.value)} placeholder="Transaction / cheque number" /></label>
      <label className="wide"><span>Notes <em className="po-optional">optional</em></span><input maxLength={1000} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="e.g. 50% advance" /></label>
      <footer><button type="button" className="admin-secondary" onClick={onClose}>Cancel</button><button className="admin-primary" disabled={!valid || save.isPending}>{save.isPending ? 'Saving…' : 'Record'}</button></footer>
    </form>
  </Modal>
}

export function Modal({ title, eyebrow, onClose, small, children }: { title: string; eyebrow: string; onClose: () => void; small?: boolean; children: ReactNode }) {
  return <div className="admin-modal-backdrop" onKeyDown={(event) => { if (event.key === 'Escape') onClose() }}>
    <section className={`admin-modal ${small ? 'small' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
      <header><div><p>{eyebrow}</p><h2>{title}</h2></div><button aria-label="Close" onClick={onClose}><X /></button></header>
      {children}
    </section>
  </div>
}

