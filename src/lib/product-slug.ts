import { apiRequest } from './api'
import type { Paginated, Product } from '../types/admin'

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function isSlug(value: string) {
  return SLUG.test(value)
}

/** Picks the web address to save: the one asked for, else with the category added, else numbered. */
export function pickFreeSlug(slug: string, taken: Set<string>, categorySlug?: string) {
  if (!taken.has(slug)) return slug
  const withCategory = categorySlug && !slug.endsWith(`-${categorySlug}`) ? `${slug}-${categorySlug}` : ''
  if (withCategory && !taken.has(withCategory)) return withCategory
  const base = withCategory || slug
  for (let index = 2; index < 1000; index += 1) {
    if (!taken.has(`${base}-${index}`)) return `${base}-${index}`
  }
  return slug
}

/** Looks up products whose web address contains this one and returns a free one. */
export async function freeProductSlug(slug: string, categorySlug?: string) {
  if (!isSlug(slug)) return slug
  const found = await apiRequest<Paginated<Product>>(`/api/v1/admin/products?${new URLSearchParams({ page: '1', limit: '100', search: slug })}`)
  return pickFreeSlug(slug, new Set(found.data.map((product) => product.slug)), categorySlug)
}
