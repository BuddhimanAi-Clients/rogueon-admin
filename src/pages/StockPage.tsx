import { Img } from '../components/Img'
import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, Boxes, ClipboardCheck, History, PackagePlus, Search, X } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { apiRequest } from '../lib/api'
import type { Category, InventoryLog, LowStockVariant, Paginated, Product, Variant } from '../types/admin'
import { Select } from '../components/Select'
import { dateTime } from '../lib/time'

type Mode = 'restock' | 'recount'
type Level = 'all' | 'low' | 'out'
type Item = { variant: Variant; name: string; category: string; image: string | null; status: Product['status'] }
type Action = { item: Item; mode: Mode }

async function fetchAllPages<T>(path: string): Promise<T[]> {
  const page = (number: number) => apiRequest<Paginated<T>>(`${path}?page=${number}&limit=100`)
  const first = await page(1)
  const rows = [...first.data]
  for (let next = 2; next <= first.pagination.totalPages; next += 5) {
    const count = Math.min(5, first.pagination.totalPages - next + 1)
    const batch = await Promise.all(Array.from({ length: count }, (_, index) => page(next + index)))
    rows.push(...batch.flatMap((result) => result.data))
  }
  return rows
}

async function fetchInventory() {
  const [products, categories, stock] = await Promise.all([
    fetchAllPages<Product>('/api/v1/admin/products'),
    apiRequest<{ data: Category[] }>('/api/v1/admin/categories'),
    // Active and draft products in one call: after the launch reset every product is a draft.
    apiRequest<{ data: LowStockVariant[] }>('/api/v1/admin/dashboards/low-stock?threshold=2147483647&includeDrafts=true'),
  ])
  const variants: Variant[] = stock.data

  const labels = new Map<string, string>()
  const label = (nodes: Category[], parent: string) => nodes.forEach((node) => {
    const path = parent ? `${parent} › ${node.name}` : node.name
    labels.set(node.id, path)
    label(node.children ?? [], path)
  })
  label(categories.data, '')

  return { products: new Map(products.map((product) => [product.id, product])), labels, variants }
}

type Inventory = Awaited<ReturnType<typeof fetchInventory>>

function describe(variant: Variant, inventory: Inventory, fallbackName = 'Unknown product'): Item {
  const product = inventory.products.get(variant.productId)
  const color = variant.color.trim().toLowerCase()
  const media = product?.media ?? []
  const photo = media.find((image) => image.color?.trim().toLowerCase() === color) ?? media.find((image) => !image.color) ?? media[0]
  return {
    variant,
    name: product?.name ?? fallbackName,
    category: product ? inventory.labels.get(product.categoryId) ?? product.category.name : '',
    image: photo?.publicUrl ?? product?.images[0] ?? null,
    status: product?.status ?? 'active',
  }
}

const sizeOrder = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '2XL', 'XXXL', '3XL', '4XL', '5XL']
const sizeRank = (size: string) => { const rank = sizeOrder.indexOf(size.trim().toUpperCase()); return rank < 0 ? sizeOrder.length : rank }

const words = (text: string) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)

/** Every typed word must match. Short words match the start of a word, so "L" finds size L and not every name with an l in it. */
function matches(item: Item, query: string, extra = '') {
  const text = [item.name, item.category, item.variant.color, item.variant.size, item.variant.sku, extra].join(' ').toLowerCase()
  const parts = words(text)
  return words(query).every((token) => token.length <= 2
    ? (words(item.variant.size).includes(token) || (token.length === 2 && parts.some((part) => part.startsWith(token))))
    : text.includes(token))
}

function Photo({ src }: { src: string | null }) {
  return <span className="inv-photo">{src ? <Img size="thumb" src={src} alt="" loading="lazy" /> : <Boxes />}</span>
}

const reasons: Record<InventoryLog['reason'], string> = {
  restock: 'Restock', adjustment: 'Recount / adjustment', web_order: 'Online order', pos_sale: 'POS sale', initial_stock: 'Initial stock',
  purchase_receipt: 'Purchase delivery', supplier_return: 'Returned to supplier', pr_giveaway: 'PR giveaway (POS)',
}

/** Stock an Admin sold in chat or by phone leaves with the same reason as a website order. */
const reasonOf = (log: InventoryLog) => log.reason === 'web_order' && log.source === 'admin' ? 'Social order' : log.reason === 'web_order' ? 'Website order' : reasons[log.reason]

export function StockPage() {
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'audit' ? 'audit' : 'stock'
  // Kept in state, not the URL: URL updates land a tick late and drop characters from a fast typist.
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const update = (changes: Record<string, string>) => setParams((current) => {
    const next = new URLSearchParams(current)
    Object.entries(changes).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)))
    return next
  }, { replace: true })

  const [level, setLevel] = useState<Level>('all')
  const [threshold, setThreshold] = useState(10)
  const [reason, setReason] = useState('')
  const [shown, setShown] = useState(50)
  const [action, setAction] = useState<Action | null>(null)

  const inventory = useQuery({ queryKey: ['admin-inventory'], queryFn: fetchInventory })
  const logs = useQuery({ queryKey: ['admin-stock-logs'], queryFn: () => fetchAllPages<InventoryLog>('/api/v1/admin/stock/logs'), enabled: tab === 'audit' })

  const items = useMemo(() => inventory.data ? inventory.data.variants.map((variant) => describe(variant, inventory.data)) : [], [inventory.data])
  const categories = useMemo(() => [...new Set(items.map((item) => item.category).filter(Boolean))].sort(), [items])

  const found = items.filter((item) => (!category || item.category === category) && matches(item, query))
  const counts = { all: found.length, low: found.filter((item) => item.variant.stockQty <= threshold).length, out: found.filter((item) => item.variant.stockQty <= 0).length }
  const visible = found.filter((item) => level === 'all' || item.variant.stockQty <= (level === 'out' ? 0 : threshold))
  const groups = new Map<string, Item[]>()
  visible.forEach((item) => groups.set(item.variant.productId, [...(groups.get(item.variant.productId) ?? []), item]))
  const products = [...groups.values()]
    .map((rows) => rows.sort((a, b) => a.variant.color.localeCompare(b.variant.color) || sizeRank(a.variant.size) - sizeRank(b.variant.size) || a.variant.size.localeCompare(b.variant.size, undefined, { numeric: true })))
    .sort((a, b) => a[0].name.localeCompare(b[0].name) || a[0].category.localeCompare(b[0].category))

  const entries = inventory.data ? (logs.data ?? [])
    .map((log) => ({ log, item: describe(log.variant, inventory.data, log.variant.product.name) }))
    .filter(({ log, item }) => (!reason || log.reason === reason) && (!category || item.category === category) && matches(item, query, reasonOf(log))) : []
  const editable = new Map(items.map((item) => [item.variant.id, item]))

  const loading = inventory.isPending || (tab === 'audit' && logs.isPending)
  const failed = inventory.isError || (tab === 'audit' && logs.isError)

  return <main className="admin-page">
    <header className="admin-page-head"><div><p>SHARED INVENTORY</p><h1>STOCK</h1><span>One source of truth across Website, POS and Admin.</span></div></header>
    <div className="inv-tabs" role="tablist">
      <button role="tab" aria-selected={tab === 'stock'} onClick={() => update({ tab: '' })}><PackagePlus />Restock & recount</button>
      <button role="tab" aria-selected={tab === 'audit'} onClick={() => update({ tab: 'audit' })}><History />Audit log</button>
    </div>
    <div className="inv-toolbar">
      <label className="inv-search"><Search />
        <input autoFocus type="search" value={query} onChange={(event) => { setQuery(event.target.value); setShown(50) }} placeholder="Search name, category, colour, size or SKU" aria-label="Search stock" />
        {query && <button type="button" aria-label="Clear search" onClick={() => setQuery('')}><X /></button>}
      </label>
      <Select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Category">
        <option value="">All categories</option>
        {categories.map((name) => <option key={name}>{name}</option>)}
      </Select>
      {tab === 'audit' && <Select value={reason} onChange={(event) => setReason(event.target.value)} aria-label="Type of change">
        <option value="">All changes</option>
        {Object.entries(reasons).map(([value, text]) => <option value={value} key={value}>{text}</option>)}
      </Select>}
    </div>
    {tab === 'stock' && <div className="inv-levels">
      {([['all', 'All'], ['low', 'Low stock'], ['out', 'Out of stock']] as const).map(([value, text]) => <button key={value} aria-pressed={level === value} onClick={() => setLevel(value)}>{text}<b>{counts[value]}</b></button>)}
      <label><span>Low means</span><input type="number" min="0" max="100000" value={threshold} onChange={(event) => setThreshold(Number(event.target.value))} /><span>or fewer</span></label>
    </div>}

    {failed ? <div className="admin-empty compact"><Boxes /><h2>COULD NOT LOAD STOCK</h2><p>{(inventory.error ?? logs.error)?.message}</p><button className="admin-secondary" onClick={() => { inventory.refetch(); if (tab === 'audit') logs.refetch() }}>Try again</button></div>
      : loading ? <div className="admin-loading">{tab === 'audit' ? 'Loading audit log…' : 'Reading inventory…'}</div>
      : tab === 'stock' ? (products.length ? <div className="inv-products">{products.map((rows) => <section className="inv-product" key={rows[0].variant.productId}>
        <header>
          <Photo src={rows[0].image} />
          <div><h3>{rows[0].name}</h3><p>{rows[0].category && <em className="inv-category">{rows[0].category}</em>}{rows[0].status === 'draft' && <em className="admin-status draft">Draft</em>}<span>{rows.length} {rows.length === 1 ? 'variant' : 'variants'}</span></p></div>
        </header>
        {rows.map((item) => <article key={item.variant.id}>
          <Photo src={item.image} />
          <div className="inv-variant"><strong>{item.variant.color} · {item.variant.size}</strong><small>{item.variant.sku} · Rs. {Number(item.variant.price).toLocaleString()}</small></div>
          <b className={`inv-qty ${item.variant.stockQty <= 0 ? 'out' : item.variant.stockQty <= threshold ? 'low' : ''}`}>{item.variant.stockQty}<small>in stock</small></b>
          <div className="inv-actions">
            <button onClick={() => setAction({ item, mode: 'restock' })}><PackagePlus />Restock</button>
            <button onClick={() => setAction({ item, mode: 'recount' })}><ClipboardCheck />Recount</button>
            <button aria-label={`History for ${item.variant.sku}`} title="History" onClick={() => { setReason(''); setQuery(item.variant.sku); setCategory(''); update({ tab: 'audit' }) }}><History /></button>
          </div>
        </article>)}
      </section>)}</div> : <div className="admin-empty compact"><Boxes /><h2>NOTHING FOUND</h2><p>{query || category ? 'No variant matches this search and these filters.' : level === 'all' ? 'No variants yet.' : 'No variants are at this stock level.'}</p></div>)
      : (entries.length ? <section className="admin-panel inv-log">
        {entries.slice(0, shown).map(({ log, item }) => { const current = editable.get(log.variantId); return <article key={log.id}>
          <Photo src={item.image} />
          <div className="inv-variant"><strong>{item.name}</strong><p>{item.category && <em className="inv-category">{item.category}</em>}<span>{item.variant.color} · {item.variant.size}</span></p><small>{item.variant.sku}</small></div>
          <span className={`inv-change ${log.changeQty > 0 ? 'positive' : 'negative'}`}>{log.changeQty > 0 ? <ArrowUp /> : <ArrowDown />}{log.changeQty > 0 ? '+' : ''}{log.changeQty}</span>
          <div className="inv-when"><strong>{reasonOf(log)}</strong><small>{log.source} · {dateTime(log.createdAt)}</small></div>
          <div className="inv-actions">{current && <><button onClick={() => setAction({ item: current, mode: 'restock' })}><PackagePlus />Restock</button><button onClick={() => setAction({ item: current, mode: 'recount' })}><ClipboardCheck />Recount</button></>}</div>
        </article> })}
        <footer><span>Showing {Math.min(shown, entries.length)} of {entries.length}</span>{entries.length > shown && <button className="admin-secondary" onClick={() => setShown(shown + 50)}>Show more</button>}</footer>
      </section> : <div className="admin-empty compact"><History /><h2>NO MOVEMENTS FOUND</h2><p>No stock changes match this search and these filters.</p></div>)}
    {action && <StockDialog key={`${action.item.variant.id}-${action.mode}`} action={action} onClose={() => setAction(null)} />}
  </main>
}

function StockDialog({ action, onClose }: { action: Action; onClose: () => void }) {
  const client = useQueryClient()
  const { item } = action
  const [mode, setMode] = useState(action.mode)
  const [current, setCurrent] = useState(item.variant.stockQty)
  const [value, setValue] = useState('')
  const number = value === '' ? null : Number(value)
  const valid = number !== null && Number.isSafeInteger(number) && (mode === 'restock' ? number > 0 : number >= 0 && number !== current)
  const after = number === null ? null : mode === 'restock' ? current + number : number

  const save = useMutation({
    mutationFn: async () => {
      if (number === null) return
      const path = `/api/v1/admin/stock/${item.variant.id}`
      if (mode === 'restock') { await apiRequest(`${path}/restock`, { method: 'PATCH', body: JSON.stringify({ quantity: number }) }); return }
      // A recount is sent as a difference, so it is only right if nothing sold since this screen loaded.
      const fresh = (await apiRequest<{ data: Product }>(`/api/v1/admin/products/${item.variant.productId}`)).data.variants?.find((variant) => variant.id === item.variant.id)
      if (!fresh) throw new Error('This variant no longer exists. Refresh the page.')
      if (fresh.stockQty !== current) {
        setCurrent(fresh.stockQty)
        client.invalidateQueries({ queryKey: ['admin-inventory'] })
        throw new Error(`Stock changed to ${fresh.stockQty} while you were counting (a sale, most likely). Check the count and save again.`)
      }
      await apiRequest(`${path}/adjust`, { method: 'PATCH', body: JSON.stringify({ adjustment: number - current }) })
    },
    onSuccess: () => {
      for (const key of ['admin-inventory', 'admin-stock-logs', 'low-stock']) client.invalidateQueries({ queryKey: [key] })
      toast.success(`${item.name} · ${item.variant.color} ${item.variant.size}: ${current} → ${after}`)
      onClose()
    },
    onError: (error) => toast.error(error.message),
  })

  return <div className="admin-modal-backdrop" onKeyDown={(event) => { if (event.key === 'Escape' && !save.isPending) onClose() }}>
    <section className="admin-modal small" role="dialog" aria-modal="true" aria-labelledby="stock-dialog-title">
      <header><div><p>SHARED INVENTORY</p><h2 id="stock-dialog-title">{mode === 'restock' ? 'Restock' : 'Recount'}</h2></div><button aria-label="Close" onClick={onClose}><X /></button></header>
      <form className="admin-form single" onSubmit={(event) => { event.preventDefault(); if (valid && !save.isPending) save.mutate() }}>
        <div className="inv-subject"><Photo src={item.image} /><div className="inv-variant"><strong>{item.name}</strong><p>{item.category && <em className="inv-category">{item.category}</em>}<span>{item.variant.color} · {item.variant.size}</span></p><small>{item.variant.sku}</small></div></div>
        <div className="inv-mode">
          <button type="button" aria-pressed={mode === 'restock'} onClick={() => { setMode('restock'); setValue('') }}><PackagePlus />New stock arrived</button>
          <button type="button" aria-pressed={mode === 'recount'} onClick={() => { setMode('recount'); setValue('') }}><ClipboardCheck />I counted the shelf</button>
        </div>
        <label><span>{mode === 'restock' ? 'How many arrived?' : 'How many are there in total?'}</span><input autoFocus required type="number" inputMode="numeric" step="1" min={mode === 'restock' ? 1 : 0} value={value} onChange={(event) => setValue(event.target.value)} /></label>
        <div className="inv-preview"><span>Now<strong>{current}</strong></span><i>→</i><span>After saving<strong>{after ?? '—'}</strong></span>{after !== null && after !== current && <em className={after > current ? 'positive' : 'negative'}>{after > current ? '+' : ''}{after - current}</em>}</div>
        {mode === 'recount' && number === current && <small>That matches what is recorded, so there is nothing to save.</small>}
        <footer><button type="button" className="admin-secondary" onClick={onClose}>Cancel</button><button className="admin-primary" disabled={!valid || save.isPending}>{save.isPending ? 'Saving…' : mode === 'restock' ? 'Add to stock' : 'Save count'}</button></footer>
      </form>
    </section>
  </div>
}
