import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Select } from '../components/Select'
import { apiRequest } from '../lib/api'
import { STANDARD_SIZES } from '../lib/catalog'
import type { CatalogProduct } from '../lib/purchasing'
import type { Category, Product, Variant } from '../types/admin'

const splitList = (text: string) => {
  const seen = new Set<string>()
  return text.split(',').map((part) => part.trim()).filter((part) => part && !seen.has(part.toLowerCase()) && Boolean(seen.add(part.toLowerCase())))
}

/** Adds a new style as a draft without leaving the purchase order, so nothing typed there is lost. */
export function NewProductForm({ name: startName, onBack, onCreated }: { name: string; onBack: () => void; onCreated: (product: CatalogProduct) => void }) {
  const client = useQueryClient()
  const categories = useQuery({ queryKey: ['admin-categories'], queryFn: async () => (await apiRequest<{ data: Category[] }>('/api/v1/admin/categories')).data })
  const options = useQuery({ queryKey: ['admin-catalog-options'], queryFn: async () => (await apiRequest<{ data: { sizes: string[]; colors: string[] } }>('/api/v1/admin/products/options')).data })
  const [name, setName] = useState(startName)
  const [categoryId, setCategoryId] = useState('')
  const [price, setPrice] = useState('')
  const [colours, setColours] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const [otherSizes, setOtherSizes] = useState('')
  // What is already saved, so trying again after a failure continues instead of making a second product.
  const saved = useRef<{ product: Product | null; variants: Map<string, Variant> }>({ product: null, variants: new Map() })
  const [started, setStarted] = useState(false)

  const colourList = splitList(colours)
  const sizeList = splitList([...picked, otherSizes].join(','))
  const count = colourList.length * sizeList.length
  const ready = Boolean(name.trim() && categoryId && Number(price) > 0 && count > 0)

  const create = useMutation({
    mutationFn: async () => {
      if (!saved.current.product) {
        saved.current.product = (await apiRequest<{ data: Product }>('/api/v1/admin/products', { method: 'POST', body: JSON.stringify({ name: name.trim(), categoryId, description: name.trim(), status: 'draft', images: [] }) })).data
        setStarted(true)
      }
      const product = saved.current.product
      // One at a time: each new SKU is checked against the ones before it.
      for (const color of colourList) for (const size of sizeList) {
        const key = `${color}|${size}`.toLowerCase()
        if (saved.current.variants.has(key)) continue
        const variant = (await apiRequest<{ data: Variant }>(`/api/v1/admin/products/${product.id}/variants`, { method: 'POST', body: JSON.stringify({ color, size, price, initialStock: 0 }) })).data
        saved.current.variants.set(key, variant)
      }
      return product
    },
    onSuccess: (product) => {
      toast.success(`${product.name} saved as a draft`)
      onCreated({
        id: product.id, name: product.name, status: 'draft', imageUrl: null,
        category: categories.data?.flatMap((item) => [item, ...item.children]).find((item) => item.id === categoryId)?.name ?? '',
        variants: [...saved.current.variants.values()].map((variant) => ({ id: variant.id, sku: variant.sku, size: variant.size, color: variant.color, price: variant.price, stockQty: variant.stockQty, imageUrl: null, lastUnitCost: null })),
      })
    },
    onError: (error) => toast.error(error.message),
    onSettled: () => { for (const key of [['admin-products'], ['admin-catalog-options'], ['admin-inventory'], ['purchasing', 'catalog']]) client.invalidateQueries({ queryKey: key }) },
  })

  return <form className="po-picker-body" onSubmit={(event: FormEvent) => { event.preventDefault(); if (ready && !create.isPending) create.mutate() }}>
    <p className="po-hint">Saved as a draft, so customers cannot see it yet. Before it goes live, add photos and a description under Products.</p>
    <div className="admin-form po-new-form">
      <label><span>Product name</span><input autoFocus required maxLength={180} disabled={started} value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Winter Drop Hoodie" /></label>
      <label><span>Category</span><Select required disabled={started} value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
        <option value="">Choose a category…</option>
        {categories.data?.flatMap((item) => [item, ...item.children]).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </Select></label>
      <label><span>Selling price (Rs.)</span><input required type="number" min="0.01" step="0.01" inputMode="decimal" value={price} onChange={(event) => setPrice(event.target.value)} /><small>What customers pay. You can change it later.</small></label>
      <label><span>Colours</span><input required value={colours} onChange={(event) => setColours(event.target.value)} placeholder="Black, White" /><small>Separate colours with a comma.</small></label>
      <fieldset className="po-size-field wide"><legend>Sizes</legend>
        <div className="offer-chips">{(options.data?.sizes ?? STANDARD_SIZES).map((size) => <button key={size} type="button" className={picked.includes(size) ? 'active' : ''} aria-pressed={picked.includes(size)} onClick={() => setPicked(picked.includes(size) ? picked.filter((item) => item !== size) : [...picked, size])}>{size}</button>)}</div>
      </fieldset>
      <label className="wide"><span>Other sizes <em className="po-optional">optional</em></span><input value={otherSizes} onChange={(event) => setOtherSizes(event.target.value)} placeholder="e.g. 40, 42" /></label>
    </div>
    <footer className="po-picker-foot">
      <button type="button" className="admin-secondary" disabled={create.isPending} onClick={onBack}><ArrowLeft />Back to list</button>
      <button className="admin-primary" disabled={!ready || create.isPending}><Plus />{create.isPending ? 'Saving…' : started ? 'Try again' : 'Save and enter quantities'}</button>
    </footer>
  </form>
}
