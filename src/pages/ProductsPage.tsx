import { Img } from '../components/Img'
import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Boxes, Check, EyeOff, ImageOff, Info, Plus, Rocket, Search, Upload, X } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { apiRequest } from '../lib/api'
import { followSlug } from '../lib/catalog'
import { freeProductSlug, isSlug } from '../lib/product-slug'
import type { Category, Paginated, Product } from '../types/admin'
import { Pager } from './PurchasingPage'
import { Select } from '../components/Select'

type BulkResult = { status: 'active' | 'draft'; updated: number; skipped: Array<{ id: string; name: string | null; reason: string }>; liveWithoutStock: string[]; liveWithoutPhotos: string[] }
const PAGE_SIZE = 50
const stockOf = (product: Product) => (product.variants ?? []).reduce((sum, variant) => sum + variant.stockQty, 0)
const listOf = (names: string[]) => names.length > 3 ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more` : names.join(', ')

const emptyProduct = { categoryId: '', name: '', slug: '', description: '', status: 'draft' as Product['status'], membershipDiscountEligible: true }

export function ProductsPage() {
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState(params.get('search') ?? '')
  const [creating, setCreating] = useState(false)
  const [form, setForm] = useState(emptyProduct)
  const [images, setImages] = useState<File[]>([])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const client = useQueryClient()
  const navigate = useNavigate()
  const products = useQuery({ queryKey: ['admin-products', params.toString()], queryFn: () => apiRequest<Paginated<Product>>(`/api/v1/admin/products?${new URLSearchParams({ page: '1', limit: String(PAGE_SIZE), ...Object.fromEntries(params) })}`) })
  // Nothing live yet (as after the launch reset): explain how products go live.
  const liveCount = useQuery({ queryKey: ['admin-products', 'live-count'], queryFn: async () => (await apiRequest<Paginated<Product>>('/api/v1/admin/products?status=active&limit=1')).pagination.total })
  const bulk = useMutation({
    mutationFn: (status: 'active' | 'draft') => apiRequest<{ data: BulkResult }>('/api/v1/admin/products/status', { method: 'PATCH', body: JSON.stringify({ ids: [...selected], status }) }),
    onSuccess: ({ data }) => {
      client.invalidateQueries({ queryKey: ['admin-products'] })
      client.invalidateQueries({ queryKey: ['low-stock'] })
      setSelected(new Set())
      const done = data.status === 'active' ? `${data.updated} product${data.updated === 1 ? ' is' : 's are'} now live on the website` : `${data.updated} product${data.updated === 1 ? '' : 's'} moved to draft`
      if (data.updated) toast.success(done)
      if (data.skipped.length) toast.warning(`Not changed: ${data.skipped.map((entry) => `${entry.name ?? 'unknown product'} (${entry.reason})`).join('; ')}`, { duration: 9000 })
      if (data.liveWithoutStock.length) toast.warning(`Live but out of stock, so customers can't buy yet: ${listOf(data.liveWithoutStock)}. Add stock on the Stock page.`, { duration: 9000 })
      if (data.liveWithoutPhotos.length) toast.warning(`Live without photos: ${listOf(data.liveWithoutPhotos)}`, { duration: 9000 })
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : 'Could not change the products'),
  })
  const rows = products.data?.data ?? []
  const pickable = rows.filter((product) => product.status !== 'archived')
  const allPicked = pickable.length > 0 && pickable.every((product) => selected.has(product.id))
  const toggle = (id: string) => setSelected((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next })
  const toggleAll = () => setSelected((current) => { const next = new Set(current); pickable.forEach((product) => { if (allPicked) next.delete(product.id); else next.add(product.id) }); return next })
  const pickInStock = () => setSelected(new Set(pickable.filter((product) => product.status === 'draft' && stockOf(product) > 0).map((product) => product.id)))
  const setPage = (page: number) => { const next = new URLSearchParams(params); if (page > 1) next.set('page', String(page)); else next.delete('page'); setParams(next); window.scrollTo({ top: 0 }) }
  const categories = useQuery({ queryKey: ['admin-categories'], queryFn: async () => (await apiRequest<{ data: Category[] }>('/api/v1/admin/categories')).data })
  const categorySlug = categories.data?.flatMap((item) => [item, ...item.children]).find((item) => item.id === form.categoryId)?.slug
  // Products in different categories may share a name. When the web address
  // is taken, the category is added to it (project-reign-longsleeve).
  const slugPlan = useQuery({
    queryKey: ['admin-free-slug', form.slug, categorySlug ?? ''],
    queryFn: () => freeProductSlug(form.slug, categorySlug),
    enabled: creating && isSlug(form.slug),
    staleTime: 0,
  })
  const create = useMutation({
    mutationFn: async () => {
      const slug = await freeProductSlug(form.slug, categorySlug)
      // A product goes live only with photos, and these upload after it exists:
      // save it as a draft, then make it live once the photos are in.
      const wantsLive = form.status === 'active'
      const product = await apiRequest<{ data: Product }>('/api/v1/admin/products', { method: 'POST', body: JSON.stringify({ ...form, status: wantsLive ? 'draft' : form.status, slug, images: [] }) })
      let imageError: string | null = null
      if (images.length) {
        try { const body = new FormData(); images.forEach((image) => body.append('images', image)); await apiRequest(`/api/v1/admin/products/${product.data.id}/images`, { method: 'POST', body }) }
        catch (error) { imageError = error instanceof Error ? error.message : 'Upload failed' }
      }
      let liveError: string | null = null
      if (wantsLive && !imageError) {
        try { await apiRequest(`/api/v1/admin/products/${product.data.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'active' }) }) }
        catch (error) { liveError = error instanceof Error ? error.message : 'Could not make it live' }
      }
      return { product: product.data, imageError, liveError }
    },
    onSuccess: ({ product, imageError, liveError }) => {
      client.invalidateQueries({ queryKey: ['admin-products'] }); setCreating(false); setForm(emptyProduct); setImages([])
      // The product is saved either way. Sending the form again would make a
      // second copy, so a failed photo upload continues on the product page.
      if (imageError) { toast.warning(`Product saved, but the photos did not upload (${imageError}). Add them here.`); navigate(`/products/${product.id}`) }
      else if (liveError) { toast.warning(`Product saved as a draft. ${liveError}`, { duration: 9000 }); navigate(`/products/${product.id}`) }
      else toast.success('Product created')
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : 'Could not create product'),
  })
  // Search as the admin types, like the Stock page: a short pause, then the list refreshes.
  function applySearch(value: string) { const term = value.trim(); if (term === (params.get('search') ?? '')) return; const next = new URLSearchParams(params); if (term) next.set('search', term); else next.delete('search'); next.delete('page'); setParams(next, { replace: true }) }
  useEffect(() => { const timer = window.setTimeout(() => applySearch(search), 300); return () => window.clearTimeout(timer) })
  function submitSearch(event: React.FormEvent) { event.preventDefault(); applySearch(search) }
  return <main className="admin-page"><header className="admin-page-head"><div><p>CATALOGUE CONTROL</p><h1>PRODUCTS</h1><span>Create products, manage variants, and upload controlled product images.</span></div><div className="admin-head-actions"><Link className="admin-secondary" to="/products/import"><Upload />Import from Excel</Link><button className="admin-primary" onClick={() => setCreating(true)}><Plus />New product</button></div></header><section className="admin-toolbar"><form onSubmit={submitSearch}><Search /><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name, category, colour, size or SKU" aria-label="Search products"/>{search && <button type="button" className="admin-search-clear" aria-label="Clear search" onClick={() => { setSearch(''); applySearch('') }}><X /></button>}</form><Select value={params.get('status') ?? ''} onChange={(event) => { const next = new URLSearchParams(params); event.target.value ? next.set('status', event.target.value) : next.delete('status'); next.delete('page'); setParams(next) }}><option value="">All statuses</option><option value="draft">Draft</option><option value="active">Active</option><option value="archived">Archived</option></Select><button type="button" className={`admin-filter-chip${params.get('photos') === 'missing' ? ' on' : ''}`} aria-pressed={params.get('photos') === 'missing'} onClick={() => { const next = new URLSearchParams(params); next.get('photos') ? next.delete('photos') : next.set('photos', 'missing'); next.delete('page'); setParams(next) }}><ImageOff />Missing photos{params.get('photos') === 'missing' && products.data ? <b>{products.data.pagination.total}</b> : null}</button></section>{liveCount.data === 0 && !params.get('status') && <div className="launch-note"><Info /><p><strong>No product is live on the website yet.</strong> Add stock first (Stock page, or receive a delivery in Purchasing) and a photo for every colour, then tick the products here and choose <b>Make live</b>. Products missing a photo stay drafts.</p>{pickable.some((product) => product.status === 'draft' && stockOf(product) > 0) && <button type="button" className="admin-secondary" onClick={pickInStock}><Check />Select drafts that have stock</button>}</div>}{products.isPending ? <div className="admin-loading">Loading catalogue…</div> : rows.length ? <><div className="admin-data-table product-table"><div className="admin-table-head"><span className="pick-cell"><input type="checkbox" aria-label="Select every product on this page" checked={allPicked} onChange={toggleAll} disabled={!pickable.length}/></span><span>Product</span><span>Category</span><span>Status</span><span>In stock</span><span>Variants</span><span>Created</span><span /></div>{rows.map((product) => { const stock = stockOf(product); const picked = selected.has(product.id); return <Link to={`/products/${product.id}`} key={product.id} className={picked ? 'picked' : undefined}><span className="pick-cell" role="checkbox" aria-checked={picked} aria-disabled={product.status === 'archived'} aria-label={`Select ${product.name}`} tabIndex={product.status === 'archived' ? -1 : 0} title={product.status === 'archived' ? 'Archived products cannot be made live from here' : undefined} onClick={(event) => { event.preventDefault(); event.stopPropagation(); if (product.status !== 'archived') toggle(product.id) }} onKeyDown={(event) => { if (event.key !== ' ' && event.key !== 'Enter') return; event.preventDefault(); event.stopPropagation(); if (product.status !== 'archived') toggle(product.id) }}><input type="checkbox" aria-hidden="true" checked={picked} disabled={product.status === 'archived'} readOnly tabIndex={-1}/></span><div className="table-product"><div>{product.images[0] ? <Img size="thumb" src={product.images[0]} alt=""/> : <span className="no-photo"><ImageOff aria-hidden="true" />No photo</span>}</div><p><strong>{product.name}</strong><small>/{product.slug}</small></p></div><span>{product.category.name}</span><em className={`admin-status ${product.status}`}>{product.status === 'active' ? 'live' : product.status}{product.membershipDiscountEligible === false ? ' · no member discount' : ''}</em><span className={`stock-cell${stock <= 0 ? ' empty' : ''}`}>{stock <= 0 ? 'No stock' : `${stock} pcs`}</span><strong className="variants-cell">{product._count?.variants ?? 0}<small> variant{product._count?.variants === 1 ? '' : 's'}</small></strong><span className="created-cell">{new Date(product.createdAt).toLocaleDateString()}</span><ArrowRight /></Link> })}</div>{products.data && <Pager page={products.data.pagination.page} pages={products.data.pagination.totalPages} total={products.data.pagination.total} onPage={setPage} />}</> : <div className="admin-empty"><Boxes /><h2>NO PRODUCTS FOUND</h2><p>Create the first catalogue entry or clear the current filters.</p></div>}{creating && <div className="admin-modal-backdrop"><section className="admin-modal"><header><div><p>NEW CATALOGUE ENTRY</p><h2>Create product</h2></div><button onClick={() => setCreating(false)}><X /></button></header><form onSubmit={(event) => { event.preventDefault(); create.mutate() }} className="admin-form"><label><span>Name</span><input required maxLength={180} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value, slug: followSlug(form.name, form.slug, event.target.value) })}/></label><label><span>Slug (web address, fills in by itself)</span><input required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" value={form.slug} onChange={(event) => setForm({ ...form, slug: event.target.value })}/>{slugPlan.data && slugPlan.data !== form.slug && <small className="slug-note">"{form.slug}" is used by another product, so this one will be saved as <b>{slugPlan.data}</b>.</small>}</label><label><span>Category</span><Select required value={form.categoryId} onChange={(event) => setForm({ ...form, categoryId: event.target.value })}><option value="">Select category</option>{categories.data?.flatMap((item) => [item, ...item.children]).map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</Select></label><label><span>Status</span><Select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as Product['status'] })}><option value="draft">Draft</option><option value="active">Active</option><option value="archived">Archived</option></Select></label><label className="wide"><span>Description</span><textarea required rows={5} maxLength={20000} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })}/></label><label className="wide admin-toggle"><input type="checkbox" checked={form.membershipDiscountEligible} onChange={(event) => setForm({ ...form, membershipDiscountEligible: event.target.checked })}/><span><strong>Allow membership discount</strong><small>Turn off for limited launches or items that must always sell at full price.</small></span></label><label className="wide"><span>Product images (PNG only; up to 8 MB each)</span><input type="file" multiple accept="image/png,.png" onChange={(event) => { const files = Array.from(event.target.files ?? []); const wrong = files.filter((file) => file.type !== 'image/png' || file.size > 8 * 1024 * 1024); if (wrong.length) toast.error(`${wrong.map((file) => file.name).join(', ')}: product photos must be PNG and at most 8 MB`); setImages(files.filter((file) => !wrong.includes(file))) }}/>{images.length ? <small>{images.map((image) => image.name).join(', ')}</small> : <small><Upload /> You can add images later from the product detail page.</small>}</label><footer><button type="button" className="admin-secondary" onClick={() => setCreating(false)}>Cancel</button><button className="admin-primary" disabled={create.isPending}>{create.isPending ? 'Creating…' : 'Create product'}<ArrowRight /></button></footer></form></section></div>}{selected.size > 0 && <div className="bulk-bar" role="region" aria-label="Selected products"><span className="bulk-count"><b>{selected.size}</b> selected</span><button type="button" className="admin-primary" disabled={bulk.isPending} onClick={() => bulk.mutate('active')}><Rocket />{bulk.isPending ? 'Saving…' : 'Make live'}</button><button type="button" className="admin-secondary" disabled={bulk.isPending} onClick={() => bulk.mutate('draft')}><EyeOff />Move to draft</button><button type="button" className="bulk-clear" onClick={() => setSelected(new Set())}>Clear</button></div>}</main>
}
