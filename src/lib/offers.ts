import { apiRequest } from './api'

export type OfferTheme = 'classic' | 'midnight' | 'festive' | 'dashain'
export type OfferScope = 'all' | 'categories' | 'products'
export type Offer = {
  id: string
  name: string
  headline: string | null
  /** Every product's discount, or the limit when `productPercents` is filled in. */
  percent: number
  scope: OfferScope
  status: 'live' | 'scheduled' | 'paused' | 'ended'
  startsAt: string
  endsAt: string | null
  theme: OfferTheme
  showCountdown: boolean
  appliesInStore: boolean
  stackWithMembership: boolean
  products: Array<{ id: string; name: string; imageUrl: string | null }>
  categories: Array<{ id: string; name: string }>
  /** A discount per product; empty (or missing on an older server) when all get `percent`. */
  productPercents?: Array<{ productId: string; percent: number }>
}

export const OFFERS_KEY = ['offers']
export const THEMES: Array<{ value: OfferTheme; label: string }> = [
  { value: 'classic', label: 'Classic red' },
  { value: 'midnight', label: 'Black Friday' },
  { value: 'festive', label: 'Christmas' },
  { value: 'dashain', label: 'Dashain' },
]

export const listOffers = async () => (await apiRequest<{ data: Offer[] }>('/api/v1/admin/sale-campaigns')).data

/** Sale prices are whole rupees rounded down, the same rule the server uses. */
export function offerPrice(price: number, percent: number) {
  const reduced = Math.floor(Math.round(price * 100) * (100 - percent) / 10_000)
  return reduced < 1 ? price : reduced
}

/** The smallest and biggest discount in an offer. Customers are told the biggest one, not the limit. */
export function offerRange(offer: Pick<Offer, 'percent' | 'productPercents'>) {
  const percents = offer.productPercents?.map((entry) => entry.percent) ?? []
  return percents.length ? { min: Math.min(...percents), max: Math.max(...percents) } : { min: offer.percent, max: offer.percent }
}

export function offerReach(offer: Pick<Offer, 'scope' | 'products' | 'categories'>) {
  if (offer.scope === 'products') return `${offer.products.length} ${offer.products.length === 1 ? 'product' : 'products'}`
  const base = offer.scope === 'all' ? 'All products' : offer.categories.map((category) => category.name).join(', ')
  return offer.products.length ? `${base}, except ${offer.products.length}` : base
}

// Offers run on Nepal time (UTC+5:45) whatever the clock of this computer says.
const NEPAL_OFFSET_MS = (5 * 60 + 45) * 60_000
export const toNepalInput = (date: Date) => new Date(date.getTime() + NEPAL_OFFSET_MS).toISOString().slice(0, 16)
export const fromNepalInput = (value: string) => new Date(new Date(`${value}:00Z`).getTime() - NEPAL_OFFSET_MS)
const nepalFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kathmandu', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true })
export const nepalTime = (iso: string) => nepalFormat.format(new Date(iso))
