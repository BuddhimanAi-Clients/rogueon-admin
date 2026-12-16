import { Img } from '../components/Img'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Boxes, ImageOff, Plus, Search, Upload, X } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { apiRequest } from '../lib/api'
import { followSlug } from '../lib/catalog'
import { freeProductSlug, isSlug } from '../lib/product-slug'
import type { Category, Paginated, Product } from '../types/admin'

const emptyProduct = { categoryId: '', name: '', slug: '', description: '', status: 'draft' as Product['status'], membershipDiscountEligible: true }

export function ProductsPage() {
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState(params.get('search') ?? '')
  const [creating, setCreating] = useState(false)
  const [form, setForm] = useState(emptyProduct)
  const [images, setImages] = useState<File[]>([])
  const client = useQueryClient()
  const navigate = useNavigate()
  const products = useQuery({ queryKey: ['admin-products', params.toString()], queryFn: () => apiRequest<Paginated<Product>>(`/api/v1/admin/products?${new URLSearchParams({ page: '1', limit: '20', ...Object.fromEntries(params) })}`) })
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
      const product = await apiRequest<{ data: Product }>('/api/v1/admin/products', { method: 'POST', body: JSON.stringify({ ...form, slug, images: [] }) })
      let imageError: string | null = null
      if (images.length) {
        try { const body = new FormData(); images.forEach((image) => body.append('images', image)); await apiRequest(`/api/v1/admin/products/${product.data.id}/images`, { method: 'POST', body }) }
        catch (error) { imageError = error instanceof Error ? error.message : 'Upload failed' }
      }
      return { product: product.data, imageError }
    },
    onSuccess: ({ product, imageError }) => {
      client.invalidateQueries({ queryKey: ['admin-products'] }); setCreating(false); setForm(emptyProduct); setImages([])
      // The product is saved either way. Sending the form again would make a
      // second copy, so a failed photo upload continues on the product page.
      if (imageError) { toast.warning(`Product saved, but the photos did not upload (${imageError}). Add them here.`); navigate(`/products/${product.id}`) }
      else toast.success('Product created')
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : 'Could not create product'),
  })
  function submitSearch(event: React.FormEvent) { event.preventDefault(); const next = new URLSearchParams(params); search.trim() ? next.set('search', search.trim()) : next.delete('search'); setParams(next) }
  return <main className="admin-page"><header className="admin-page-head"><div><p>CATALOGUE CONTROL</p><h1>PRODUCTS</h1><span>Create products, manage variants, and upload controlled product images.</span></div><div className="admin-head-actions"><Link className="admin-secondary" to="/products/import"><Upload />Import from Excel</Link><button className="admin-primary" onClick={() => setCreating(true)}><Plus />New product</button></div></header><section className="admin-toolbar"><form onSubmit={submitSearch}><Search /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name or slug"/><button>Search</button></form><select value={params.get('status') ?? ''} onChange={(event) => { const next = new URLSearchParams(params); event.target.value ? next.set('status', event.target.value) : next.delete('status'); setParams(next) }}><option value="">All statuses</option><option value="draft">Draft</option><option value="active">Active</option><option value="archived">Archived</option></select><button type="button" className={`admin-filter-chip${params.get('photos') === 'missing' ? ' on' : ''}`} aria-pressed={params.get('photos') === 'missing'} onClick={() => { const next = new URLSearchParams(params); next.get('photos') ? next.delete('photos') : next.set('photos', 'missing'); setParams(next) }}><ImageOff />Missing photos{params.get('photos') === 'missing' && products.data ? <b>{products.data.pagination.total}</b> : null}</button></section>{products.isPending ? <div className="admin-loading">Loading catalogue…</div> : products.data?.data.length ? <div className="admin-data-table product-table"><div className="admin-table-head"><span>Product</span><span>Category</span><span>Status</span><span>Variants</span><span>Created</span><span /></div>{products.data.data.map((product) => <Link to={`/products/${product.id}`} key={product.id}><div className="table-product"><div>{product.images[0] ? <Img size="thumb" src={product.images[0]} alt=""/> : <span className="no-photo"><ImageOff aria-hidden="true" />No photo</span>}</div><p><strong>{product.name}</strong><small>/{product.slug}</small></p></div><span>{product.category.name}</span><em className={`admin-status ${product.status}`}>{product.status}{product.membershipDiscountEligible === false ? ' · no member discount' : ''}</em><strong>{product._count?.variants ?? 0}</strong><span>{new Date(product.createdAt).toLocaleDateString()}</span><ArrowRight /></Link>)}</div> : <div className="admin-empty"><Boxes /><h2>NO PRODUCTS FOUND</h2><p>Create the first catalogue entry or clear the current filters.</p></div>}{creating && <div className="admin-modal-backdrop"><section className="admin-modal"><header><div><p>NEW CATALOGUE ENTRY</p><h2>Create product</h2></div><button onClick={() => setCreating(false)}><X /></button></header><form onSubmit={(event) => { event.preventDefault(); create.mutate() }} className="admin-form"><label><span>Name</span><input required maxLength={180} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value, slug: followSlug(form.name, form.slug, event.target.value) })}/></label><label><span>Slug (web address, fills in by itself)</span><input required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" value={form.slug} onChange={(event) => setForm({ ...form, slug: event.target.value })}/>{slugPlan.data && slugPlan.data !== form.slug && <small className="slug-note">"{form.slug}" is used by another product, so this one will be saved as <b>{slugPlan.data}</b>.</small>}</label><label><span>Category</span><select required value={form.categoryId} onChange={(event) => setForm({ ...form, categoryId: event.target.value })}><option value="">Select category</option>{categories.data?.flatMap((item) => [item, ...item.children]).map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label><label><span>Status</span><select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as Product['status'] })}><option value="draft">Draft</option><option value="active">Active</option><option value="archived">Archived</option></select></label><label className="wide"><span>Description</span><textarea required rows={5} maxLength={20000} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })}/></label><label className="wide admin-toggle"><input type="checkbox" checked={form.membershipDiscountEligible} onChange={(event) => setForm({ ...form, membershipDiscountEligible: event.target.checked })}/><span><strong>Allow membership discount</strong><small>Turn off for limited launches or items that must always sell at full price.</small></span></label><label className="wide"><span>Product images (PNG only; up to 8 MB each)</span><input type="file" multiple accept="image/png,.png" onChange={(event) => { const files = Array.from(event.target.files ?? []); const wrong = files.filter((file) => file.type !== 'image/png' || file.size > 8 * 1024 * 1024); if (wrong.length) toast.error(`${wrong.map((file) => file.name).join(', ')}: product photos must be PNG and at most 8 MB`); setImages(files.filter((file) => !wrong.includes(file))) }}/>{images.length ? <small>{images.map((image) => image.name).join(', ')}</small> : <small><Upload /> You can add images later from the product detail page.</small>}</label><footer><button type="button" className="admin-secondary" onClick={() => setCreating(false)}>Cancel</button><button className="admin-primary" disabled={create.isPending}>{create.isPending ? 'Creating…' : 'Create product'}<ArrowRight /></button></footer></form></section></div>}</main>
}
