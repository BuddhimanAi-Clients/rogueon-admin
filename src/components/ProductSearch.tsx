import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Boxes, Search } from 'lucide-react'
import { apiRequest } from '../lib/api'
import { bySize } from '../lib/purchasing'
import { useDebounced } from '../lib/use-debounced'
import type { Paginated } from '../types/admin'
import { Img } from './Img'
import '../past-sale.css'

export type Variant = { id: string; sku: string; size: string; color: string; price: string; stockQty?: number }
export type Product = { id: string; name: string; images: string[]; variants: Variant[] }

/** Search the shop's products and tap a size to add it. Sold-out sizes stay available for a sale that already happened. */
export function ProductSearch({ onAdd, inSale, inStockOnly = false, start = '' }: { onAdd: (product: Product, variant: Variant) => void; inSale: (variantId: string) => number; inStockOnly?: boolean; /** Searched for when it opens. */ start?: string }) {
  const [search, setSearch] = useState(start)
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
        return <button type="button" key={variant.id} disabled={inStockOnly && count >= (variant.stockQty ?? 0)} className={count ? 'on' : ''} aria-label={`Add ${product.name} ${color} ${variant.size}, ${variant.stockQty ?? 0} in stock`} onClick={() => onAdd(product, variant)}><b>{variant.size}{count > 0 && ` ×${count}`}</b><small>{(variant.stockQty ?? 0) > 0 ? `${variant.stockQty} left` : 'none left'}</small></button>
      })}</div>)}</div>
    </article>)}</div>}
  </div>
}
