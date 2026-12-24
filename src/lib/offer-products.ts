import { apiRequest } from './api'
import { bySize } from './purchasing'
import type { Paginated } from '../types/admin'

export type OfferVariant = { id: string; color: string; size: string; stockQty: number; price: string }
export type OfferProduct = { id: string; name: string; images: string[]; status: 'draft' | 'active' | 'archived'; category: { id: string; name: string }; variants: OfferVariant[] }

export const LOW_STOCK = 5
export const money = new Intl.NumberFormat('en-NP', { style: 'currency', currency: 'NPR', maximumFractionDigits: 0 })
const STATUS_ORDER = { active: 0, draft: 1, archived: 2 }

/** Every product with its stock, the ones on the website first. */
export async function loadOfferProducts() {
  const products: OfferProduct[] = []
  for (let page = 1; ; page += 1) {
    const result = await apiRequest<Paginated<OfferProduct>>(`/api/v1/admin/products?sort=name&limit=100&page=${page}`)
    products.push(...result.data)
    if (page >= result.pagination.totalPages) return products.sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status])
  }
}

export const stockOf = (variants: OfferVariant[]) => variants.reduce((sum, variant) => sum + Math.max(variant.stockQty, 0), 0)
export const stockLabel = (stock: number) => stock <= 0 ? 'Sold out' : `${stock} in stock`
export const stockTone = (stock: number) => stock <= 0 ? 'out' : stock <= LOW_STOCK ? 'low' : ''
export const normalPrice = (product: OfferProduct) => product.variants.length ? Math.min(...product.variants.map((variant) => Number(variant.price))) : 0

export function colourGroups(product: OfferProduct) {
  const colours = [...new Set(product.variants.map((variant) => variant.color))]
  return colours.map((color) => ({ color, variants: product.variants.filter((variant) => variant.color === color).sort((a, b) => bySize(a.size, b.size)) }))
}

/** What was typed: a discount per product, and per variant where it differs. Empty follows the product. */
export type Percents = { products: Record<string, string>; variants: Record<string, string> }

export const validPercent = (value: string | undefined, limit = 90, least = 1) => value !== undefined && /^\d+$/.test(value) && Number(value) >= least && Number(value) <= limit

export type Plan = {
  /** The product's own discount; null until one is typed. */
  base: number | null
  /** Each variant's discount, 0 for the normal price. */
  byVariant: Map<string, number>
  isInvalid: boolean
}

/**
 * Works out what each variant gets. When only colours were typed (blue 10%) and
 * the product has no discount of its own, the colours left empty get none.
 */
export function planOf(product: OfferProduct, percents: Percents, limit: number): Plan {
  const typed = percents.products[product.id] ?? ''
  const own = product.variants.map((variant) => [variant.id, percents.variants[variant.id] ?? ''] as const)
  const isInvalid = (typed !== '' && !validPercent(typed, limit)) || own.some(([, value]) => value !== '' && !validPercent(value, limit, 0))
  const highest = Math.max(0, ...own.filter(([, value]) => validPercent(value, limit, 0)).map(([, value]) => Number(value)))
  const base = validPercent(typed, limit) ? Number(typed) : typed === '' && highest > 0 ? highest : null
  const rest = typed === '' ? 0 : base ?? 0
  const byVariant = new Map(own.map(([id, value]) => [id, validPercent(value, limit, 0) ? Number(value) : rest]))
  // Every colour at 0 leaves nothing on sale.
  const isOnSale = base !== null && (byVariant.size === 0 || [...byVariant.values()].some((percent) => percent > 0))
  return { base: isOnSale ? base : null, byVariant, isInvalid }
}

/** The variants to save: only those that differ from their product. */
export function differing(plan: Plan) {
  return [...plan.byVariant].filter(([, percent]) => percent !== plan.base).map(([variantId, percent]) => ({ variantId, percent }))
}

/** "Blue 10%, Red none" for a product whose colours differ, otherwise null. */
export function colourSummary(product: OfferProduct, plan: Plan) {
  if (plan.base === null || new Set(plan.byVariant.values()).size < 2) return null
  return colourGroups(product).map(({ color, variants }) => {
    const percents = [...new Set(variants.map((variant) => plan.byVariant.get(variant.id) ?? 0))].sort((a, b) => a - b)
    return `${color} ${percents.length > 1 ? `${percents[0]} to ${percents.at(-1)}%` : percents[0] === 0 ? 'no discount' : `${percents[0]}%`}`
  }).join(', ')
}
