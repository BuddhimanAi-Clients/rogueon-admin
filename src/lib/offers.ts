import type { CSSProperties } from 'react'
import { apiRequest } from './api'

export type OfferTheme = 'classic' | 'midnight' | 'festive' | 'dashain'
export type BannerStyle = 'products' | 'photo'
/** The admin's own banner colours, in place of the theme's. */
export type BannerColors = { background: string; accent: string }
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
  colors?: BannerColors | null
  bannerStyle?: BannerStyle
  bannerImageUrl?: string | null
  /** The smallest and biggest discount really given. */
  range?: { min: number; max: number }
  products: Array<{ id: string; name: string; imageUrl: string | null }>
  categories: Array<{ id: string; name: string }>
  /** A discount per product; empty (or missing on an older server) when all get `percent`. */
  productPercents?: Array<{ productId: string; percent: number }>
  /** Colours or sizes with another discount than their product; 0 is not on sale. */
  variantPercents?: Array<{ variantId: string; percent: number }>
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
export function offerRange(offer: Pick<Offer, 'percent' | 'productPercents' | 'range'>) {
  if (offer.range) return offer.range
  const percents = offer.productPercents?.map((entry) => entry.percent) ?? []
  return percents.length ? { min: Math.min(...percents), max: Math.max(...percents) } : { min: offer.percent, max: offer.percent }
}

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((at) => { const value = parseInt(hex.slice(at, at + 2), 16) / 255; return value <= .03928 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4 })
  return .2126 * r! + .7152 * g! + .0722 * b!
}
const contrast = (a: string, b: string) => { const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y); return (high! + .05) / (low! + .05) }

/** The admin's colours as the preview's CSS variables; the same rule as the website's saleVars. */
export function bannerVars(colors: BannerColors | null | undefined): CSSProperties | undefined {
  if (!colors) return undefined
  const { background, accent } = colors
  const text = contrast('#ffffff', background) >= contrast('#0b0b0d', background) ? '#ffffff' : '#0b0b0d'
  // A number nobody can read on its background falls back to the text colour.
  return { '--o-bg': background, '--o-fg': text, '--o-figure': contrast(accent, background) >= 2.5 ? accent : text, '--o-bar': background, '--o-bar-fg': text } as CSSProperties
}

export const SETTINGS_KEY = ['offer-settings']
export const offerSettings = async () => (await apiRequest<{ data: { offersFirst: boolean } }>('/api/v1/admin/sale-campaigns/settings')).data
export const saveOfferSettings = (offersFirst: boolean) => apiRequest('/api/v1/admin/sale-campaigns/settings', { method: 'PUT', body: JSON.stringify({ offersFirst }) })

export function saveBanner(id: string, file: File | null) {
  if (!file) return apiRequest(`/api/v1/admin/sale-campaigns/${id}/banner`, { method: 'DELETE' })
  const body = new FormData()
  body.append('image', file)
  return apiRequest(`/api/v1/admin/sale-campaigns/${id}/banner`, { method: 'PUT', body })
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
