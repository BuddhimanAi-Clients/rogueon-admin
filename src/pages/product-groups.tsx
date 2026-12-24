import { AlertTriangle, ArrowRight, ImageOff, Plus } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Img } from '../components/Img'
import { coloursWithoutPhoto } from '../lib/catalog'
import type { Product, Variant } from '../types/admin'

type ListVariant = Pick<Variant, 'id' | 'color' | 'size' | 'stockQty' | 'price'>

// Sizes read small to large, then joined sizes, then free size, then anything else.
const SIZE_ORDER = ['XXS', 'XS', 'S', 'S/M', 'M', 'M/L', 'L', 'L/XL', 'XL', 'XXL', '2XL', 'XXXL', '3XL', 'FREE SIZE']
const sizeRank = (size = '') => { const index = SIZE_ORDER.indexOf(size.trim().toUpperCase()); return index === -1 ? 100 : index }
const bySize = (a: ListVariant, b: ListVariant) => sizeRank(a.size) - sizeRank(b.size) || (a.size ?? '').localeCompare(b.size ?? '', undefined, { numeric: true })

// A dot of the colour beside its name, so a colour reads at a glance.
const SWATCHES: Record<string, string> = {
  black: '#16171a', white: '#ffffff', grey: '#9a9a9a', gray: '#9a9a9a', navy: '#1f2a52', blue: '#2f5bd3', green: '#2f7a46', 'olive green': '#6b7a34', olive: '#6b7a34',
  red: '#c8312f', maroon: '#7a1f2b', pink: '#f2a7c3', babypink: '#f7c6d6', 'baby pink': '#f7c6d6', purple: '#7a4bc4', brown: '#7a4f2c', beige: '#d9c6a3', cream: '#f1e7cf',
  yellow: '#f2c230', orange: '#ec7a2c', charcoal: '#3b3d42', sand: '#d8c29a', khaki: '#b3a17a', mustard: '#c9a227', lavender: '#b9a6e0', sky: '#8cc4ec',
}
export const swatchOf = (color: string) => SWATCHES[color.trim().toLowerCase()]

function groupByColour(variants: ListVariant[]) {
  const groups = new Map<string, ListVariant[]>()
  // An older API sends only the stock of each variant: show them under one row until it is updated.
  for (const variant of variants) { const key = (variant.color ?? '').trim() || 'Variants'; groups.set(key, [...(groups.get(key) ?? []), variant]) }
  return [...groups.entries()].map(([color, list]) => ({ color, variants: [...list].sort(bySize), stock: list.reduce((sum, variant) => sum + variant.stockQty, 0) }))
}

function priceLabel(variants: ListVariant[]) {
  const prices = [...new Set(variants.map((variant) => Number(variant.price)).filter((value) => Number.isFinite(value)))].sort((a, b) => a - b)
  if (!prices.length) return null
  const rs = (value: number) => `Rs ${value.toLocaleString('en-IN')}`
  return prices.length === 1 ? rs(prices[0]) : `${rs(prices[0])} – ${rs(prices[prices.length - 1])}`
}

type Props = { product: Product; picked: boolean; onToggle: () => void; onSameName: (name: string) => void; search: string }

export function ProductGroup({ product, picked, onToggle, onSameName, search }: Props) {
  const variants = (product.variants ?? []) as ListVariant[]
  const colours = groupByColour(variants)
  const stock = variants.reduce((sum, variant) => sum + variant.stockQty, 0)
  const price = priceLabel(variants)
  const archived = product.status === 'archived'
  const href = `/products/${product.id}`
  const noPhoto = archived ? [] : coloursWithoutPhoto(product)
  const others = product.sameNameCount ?? 0
  const sameKey = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase()
  // Already showing the products with this name: say how to fix it instead.
  const showingThem = sameKey(search) === sameKey(product.name)
  return <article className={`pgroup${picked ? ' picked' : ''}${archived ? ' archived' : ''}`}>
    <div className="pgroup-head">
      <label className="pgroup-pick" title={archived ? 'Archived products cannot be made live from here' : undefined}>
        <input type="checkbox" checked={picked} disabled={archived} onChange={onToggle} aria-label={`Select ${product.name}`}/>
      </label>
      <Link to={href} className="pgroup-main">
        <span className="pgroup-photo">{product.images[0] ? <Img size="thumb" src={product.images[0]} alt=""/> : <span className="no-photo"><ImageOff aria-hidden="true"/>No photo</span>}</span>
        <span className="pgroup-title">
          <strong>{product.name}</strong>
          <small><span className="cat-chip">{product.category.name}</span>{price ? <span>{price}</span> : null}</small>
        </span>
        <span className="pgroup-meta">
          <em className={`admin-status ${product.status}`}>{product.status === 'active' ? 'live' : product.status}</em>
          <b className={stock <= 0 ? 'empty' : undefined}>{stock <= 0 ? 'No stock' : `${stock} pcs`}</b>
        </span>
        <ArrowRight className="pgroup-go" aria-hidden="true"/>
      </Link>
    </div>
    {noPhoto.length > 0 && <Link to={href} className="pgroup-warn"><ImageOff aria-hidden="true"/><span><b>No photo for {noPhoto.join(', ')}.</b> Open the product to add one</span></Link>}
    {others > 0 && (showingThem
      ? <p className="pgroup-warn"><AlertTriangle aria-hidden="true"/><span className="plain"><b>Same name and category as {others} other product{others === 1 ? '' : 's'}.</b> To fix: keep one, add the other colours to it as variants with their stock, then archive the rest.</span></p>
      : <button type="button" className="pgroup-warn" onClick={() => onSameName(product.name)}>
        <AlertTriangle aria-hidden="true"/>
        <span><b>{others} other {product.category.name} product{others === 1 ? ' has' : 's have'} this same name.</b> It should be one product with every colour inside. Show them</span>
      </button>)}
    <Link to={href} className="pgroup-variants" tabIndex={-1} aria-label={`${product.name}: ${variants.length} variant${variants.length === 1 ? '' : 's'}`}>
      {colours.length ? colours.map((group) => <div className="pgroup-colour" key={group.color}>
        <span className="pgroup-colour-name">
          <i className="swatch" style={swatchOf(group.color) ? { background: swatchOf(group.color) } : undefined} data-unknown={swatchOf(group.color) ? undefined : ''}/>
          {group.color}
          <small>{group.stock} pcs</small>
        </span>
        <span className="pgroup-sizes">{group.variants.map((variant, index) => <span key={variant.id ?? index} className={`size-chip${variant.stockQty <= 0 ? ' empty' : ''}`} title={`${group.color} / ${variant.size}: ${variant.stockQty} in stock, Rs ${Number(variant.price).toLocaleString('en-IN')}`}><b>{variant.size}</b>{variant.stockQty}</span>)}</span>
      </div>) : <p className="pgroup-none"><Plus aria-hidden="true"/>No variants yet. Open the product to add a colour and size.</p>}
    </Link>
  </article>
}
