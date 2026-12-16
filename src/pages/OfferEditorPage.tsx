import { Img } from '../components/Img'
import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Check, Search } from 'lucide-react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { apiRequest } from '../lib/api'
import { PHOTOS_KEY, listPhotos } from '../lib/site-photos'
import { OFFERS_KEY, THEMES, fromNepalInput, listOffers, nepalTime, offerPrice, toNepalInput } from '../lib/offers'
import type { Offer, OfferScope, OfferTheme } from '../lib/offers'
import type { Category, Paginated } from '../types/admin'

type CatalogProduct = { id: string; name: string; images: string[]; category: { id: string; name: string }; minPrice: string | null; minOriginalPrice: string | null }

const OCCASIONS: Array<{ name: string; theme: OfferTheme; headline: string }> = [
  { name: 'Black Friday', theme: 'midnight', headline: 'When the clock stops, prices go back.' },
  { name: 'Christmas Sale', theme: 'festive', headline: 'Wrap up warm for less this Christmas.' },
  { name: 'Dashain Offer', theme: 'dashain', headline: 'New clothes for Dashain, at a better price.' },
  { name: 'End of Season', theme: 'classic', headline: 'Last sizes of the season.' },
]
const PERCENTS = [10, 15, 20, 25, 30, 50]
const SCOPES: Array<[OfferScope, string]> = [['all', 'All products'], ['categories', 'Categories'], ['products', 'Chosen products']]
const money = new Intl.NumberFormat('en-NP', { style: 'currency', currency: 'NPR', maximumFractionDigits: 0 })

/** Products customers can buy now, with the prices they normally have. */
async function loadCatalog() {
  const products: CatalogProduct[] = []
  for (let page = 1; ; page += 1) {
    const result = await apiRequest<Paginated<CatalogProduct>>(`/api/v1/products?limit=100&page=${page}`)
    products.push(...result.data)
    if (page >= result.pagination.totalPages) return products
  }
}

const normalPrice = (product: CatalogProduct) => Number(product.minOriginalPrice ?? product.minPrice ?? 0)

function toggled(current: Set<string>, id: string) {
  const next = new Set(current)
  if (!next.delete(id)) next.add(id)
  return next
}

export function OfferEditorPage() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const sourceId = id ?? params.get('from')
  const offers = useQuery({ queryKey: OFFERS_KEY, queryFn: listOffers, enabled: Boolean(sourceId) })
  if (sourceId && offers.isPending) return <main className="admin-page"><div className="admin-empty"><p>Loading offer…</p></div></main>
  const source = offers.data?.find((offer) => offer.id === sourceId)
  if (id && !source) return <main className="admin-page"><div className="admin-empty"><h2>Offer not found</h2><Link className="admin-secondary" to="/offers">Back to offers</Link></div></main>
  return <OfferForm key={`${id ?? 'new'}:${sourceId ?? ''}`} source={source} editing={id ? source : undefined} />
}

function OfferForm({ source, editing }: { source?: Offer; editing?: Offer }) {
  const navigate = useNavigate()
  const client = useQueryClient()
  const [name, setName] = useState(source?.name ?? '')
  const [headline, setHeadline] = useState(source?.headline ?? '')
  const [percent, setPercent] = useState(String(source?.percent ?? 10))
  const [scope, setScope] = useState<OfferScope>(source?.scope ?? 'all')
  const [productIds, setProductIds] = useState(() => new Set(source?.products.map((product) => product.id)))
  const [categoryIds, setCategoryIds] = useState(() => new Set(source?.categories.map((category) => category.id)))
  // A duplicate gets fresh dates; an existing offer keeps its own.
  const [startsAt, setStartsAt] = useState(() => toNepalInput(editing ? new Date(editing.startsAt) : new Date()))
  const [endsAt, setEndsAt] = useState(() => {
    if (editing) return editing.endsAt ? toNepalInput(new Date(editing.endsAt)) : ''
    return `${toNepalInput(new Date(Date.now() + 3 * 86_400_000)).slice(0, 10)}T23:59`
  })
  const [theme, setTheme] = useState<OfferTheme>(source?.theme ?? 'classic')
  const [showCountdown, setShowCountdown] = useState(source?.showCountdown ?? true)
  const [appliesInStore, setAppliesInStore] = useState(source?.appliesInStore ?? true)
  const [stackWithMembership, setStackWithMembership] = useState(source?.stackWithMembership ?? false)

  const catalog = useQuery({ queryKey: ['offer-catalog'], queryFn: loadCatalog, staleTime: 60_000 })
  const categories = useQuery({ queryKey: ['admin-categories'], queryFn: async () => (await apiRequest<{ data: Category[] }>('/api/v1/admin/categories')).data })
  const flatCategories = useMemo(() => (categories.data ?? []).flatMap((category) => [category, ...category.children]), [categories.data])

  const percentValue = Number(percent)
  const percentValid = Number.isInteger(percentValue) && percentValue >= 1 && percentValue <= 90
  const starts = startsAt ? fromNepalInput(startsAt) : null
  const ends = endsAt ? fromNepalInput(endsAt) : null
  const problem = name.trim().length < 2 ? 'Give the offer a name.'
    : !percentValid ? 'The discount must be a whole number from 1 to 90.'
    : scope === 'categories' && categoryIds.size === 0 ? 'Choose at least one category.'
    : scope === 'products' && productIds.size === 0 ? 'Choose at least one product.'
    : !starts ? 'Choose when the offer starts.'
    : ends && ends <= starts ? 'The offer must end after it starts.'
    : null

  // Choosing a category also covers the categories under it.
  const covered = useMemo(() => {
    const reach = new Set([...categoryIds, ...flatCategories.filter((category) => category.parentId && categoryIds.has(category.parentId)).map((category) => category.id)])
    return (catalog.data ?? []).filter((product) => scope === 'products'
      ? productIds.has(product.id)
      : !productIds.has(product.id) && (scope === 'all' || reach.has(product.category.id)))
  }, [catalog.data, flatCategories, categoryIds, productIds, scope])

  const save = useMutation({
    mutationFn: () => apiRequest<{ data: Offer }>(`/api/v1/admin/sale-campaigns${editing ? `/${editing.id}` : ''}`, {
      method: editing ? 'PATCH' : 'POST',
      body: JSON.stringify({
        name: name.trim(), headline: headline.trim() || null, percent: percentValue, scope,
        productIds: [...productIds], categoryIds: scope === 'categories' ? [...categoryIds] : [],
        startsAt: starts!.toISOString(), endsAt: ends?.toISOString() ?? null,
        theme, showCountdown, appliesInStore, stackWithMembership,
      }),
    }),
    onSuccess: ({ data }) => {
      void client.invalidateQueries({ queryKey: OFFERS_KEY })
      toast.success(data.status === 'live' ? 'The offer is live' : data.status === 'scheduled' ? `Scheduled for ${nepalTime(data.startsAt)}` : 'Offer saved')
      navigate('/offers')
    },
    onError: (error) => toast.error(error.message),
  })

  function changeScope(next: OfferScope) {
    // The picked products mean "on sale" in one mode and "left out" in the others.
    if ((next === 'products') !== (scope === 'products')) setProductIds(new Set())
    setScope(next)
  }
  function submit(event: FormEvent) {
    event.preventDefault()
    if (problem) toast.error(problem)
    else save.mutate()
  }
  const startsNow = !starts || starts <= new Date()
  const submitLabel = save.isPending ? 'Saving…' : editing ? 'Save changes' : startsNow ? 'Start offer' : 'Schedule offer'
  const picker = <ProductPicker products={catalog.data ?? []} selected={productIds} onChange={setProductIds} />

  return (
    <main className="admin-page">
      <Link className="admin-back" to="/offers"><ArrowLeft />Offers</Link>
      <header className="admin-page-head"><div><p>PROMOTIONS</p><h1>{editing ? 'EDIT OFFER' : 'NEW OFFER'}</h1></div></header>
      <div className="offer-editor">
        <form onSubmit={submit}>
          <section className="admin-panel">
            <header><h2>The offer</h2></header>
            <div className="admin-form">
              {!editing && (
                <div className="wide offer-field"><span>Start from</span>
                  <div className="offer-chips">{OCCASIONS.map((occasion) => <button type="button" key={occasion.name} className={name === occasion.name ? 'active' : ''} onClick={() => { setName(occasion.name); setTheme(occasion.theme); setHeadline(occasion.headline) }}>{occasion.name}</button>)}</div>
                </div>
              )}
              <label><span>Name customers see</span><input required minLength={2} maxLength={60} value={name} onChange={(event) => setName(event.target.value)} placeholder="Black Friday" /></label>
              <label><span>Discount (%)</span><input required type="number" min={1} max={90} step={1} value={percent} onChange={(event) => setPercent(event.target.value)} /></label>
              <div className="wide offer-chips" role="group" aria-label="Common discounts">{PERCENTS.map((value) => <button type="button" key={value} className={percentValue === value ? 'active' : ''} onClick={() => setPercent(String(value))}>{value}%</button>)}</div>
              <label className="wide"><span>Short message (optional)</span><input maxLength={120} value={headline} onChange={(event) => setHeadline(event.target.value)} placeholder="When the clock stops, prices go back." /></label>
            </div>
          </section>

          <section className="admin-panel">
            <header><h2>What is on sale</h2><span>{catalog.isSuccess ? `${covered.length} of ${catalog.data.length} products` : ''}</span></header>
            <div className="admin-form single">
              <div className="offer-chips" role="radiogroup" aria-label="What is on sale">
                {SCOPES.map(([value, label]) => <button type="button" role="radio" aria-checked={scope === value} key={value} className={scope === value ? 'active' : ''} onClick={() => changeScope(value)}>{label}</button>)}
              </div>
              {scope === 'categories' && (
                <div className="offer-chips" role="group" aria-label="Categories">
                  {flatCategories.map((category) => <button type="button" key={category.id} aria-pressed={categoryIds.has(category.id)} className={categoryIds.has(category.id) ? 'active' : ''} onClick={() => setCategoryIds(toggled(categoryIds, category.id))}>{categoryIds.has(category.id) && <Check />}{category.name}</button>)}
                </div>
              )}
              {scope === 'products' ? picker : <details className="offer-exclude"><summary>Leave products out{productIds.size ? ` (${productIds.size})` : ''}</summary>{picker}</details>}
              {catalog.isError && <p className="ncm-warning">The product list did not load. <button type="button" className="offer-link" onClick={() => catalog.refetch()}>Try again</button></p>}
            </div>
          </section>

          <section className="admin-panel">
            <header><h2>When</h2><span>Nepal time</span></header>
            <div className="admin-form">
              <label><span>Starts</span><input type="datetime-local" required value={startsAt} onChange={(event) => setStartsAt(event.target.value)} /></label>
              <div className="offer-field">
                <label><span>Ends</span><input type="datetime-local" value={endsAt} min={startsAt} onChange={(event) => setEndsAt(event.target.value)} /></label>
                {endsAt ? <button type="button" className="offer-link" onClick={() => setEndsAt('')}>Remove end date</button> : <small>It runs until you end it.</small>}
              </div>
            </div>
          </section>

          <section className="admin-panel">
            <header><h2>Look and rules</h2></header>
            <div className="admin-form single">
              <div className="offer-themes" role="radiogroup" aria-label="Colours">{THEMES.map((option) => <button type="button" role="radio" aria-checked={theme === option.value} key={option.value} className={theme === option.value ? 'active' : ''} onClick={() => setTheme(option.value)}><i data-offer-theme={option.value} aria-hidden="true">%</i>{option.label}</button>)}</div>
              <label className="admin-toggle"><input type="checkbox" checked={showCountdown} onChange={(event) => setShowCountdown(event.target.checked)} /><span><strong>Show a countdown</strong><small>Customers see the time left. Needs an end date.</small></span></label>
              <label className="admin-toggle"><input type="checkbox" checked={appliesInStore} onChange={(event) => setAppliesInStore(event.target.checked)} /><span><strong>Use it in the store too</strong><small>The POS charges the sale price. Turn off for a website-only offer.</small></span></label>
              <label className="admin-toggle"><input type="checkbox" checked={stackWithMembership} onChange={(event) => setStackWithMembership(event.target.checked)} /><span><strong>Add member discounts on top</strong><small>Off: a member pays the sale price or their member price, whichever is lower. On: they get both.</small></span></label>
            </div>
          </section>

          <footer className="offer-save">
            {problem && <p>{problem}</p>}
            <Link className="admin-secondary" to="/offers">Cancel</Link>
            <button className="admin-primary" disabled={save.isPending || Boolean(problem)}>{submitLabel}</button>
          </footer>
        </form>

        <OfferPreview name={name.trim() || 'Your offer'} headline={headline.trim()} percent={percentValid ? percentValue : 0} everything={scope === 'all' && productIds.size === 0} theme={theme} ends={ends} showCountdown={showCountdown} products={covered} />
      </div>
    </main>
  )
}

function ProductPicker({ products, selected, onChange }: { products: CatalogProduct[]; selected: Set<string>; onChange: (next: Set<string>) => void }) {
  const [term, setTerm] = useState('')
  const needle = term.trim().toLowerCase()
  const shown = products.filter((product) => !needle || `${product.name} ${product.category.name}`.toLowerCase().includes(needle))
  return (
    <div className="offer-picker">
      <div className="offer-picker__bar">
        <Search aria-hidden="true" />
        {/* Enter must not submit the whole offer. */}
        <input value={term} onChange={(event) => setTerm(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault() }} placeholder="Search name or category" aria-label="Search products" />
        <span>{selected.size} chosen</span>
        {shown.length > 0 && <button type="button" className="offer-link" onClick={() => onChange(new Set([...selected, ...shown.map((product) => product.id)]))}>Choose all shown</button>}
        {selected.size > 0 && <button type="button" className="offer-link" onClick={() => onChange(new Set())}>Clear</button>}
      </div>
      <ul>
        {shown.map((product) => (
          <li key={product.id}>
            <label className={selected.has(product.id) ? 'chosen' : ''}>
              <input type="checkbox" checked={selected.has(product.id)} onChange={() => onChange(toggled(selected, product.id))} />
              {product.images[0] ? <Img size="thumb" src={product.images[0]} alt="" loading="lazy" /> : <i aria-hidden="true">R</i>}
              <span><strong>{product.name}</strong><small>{product.category.name} · {money.format(normalPrice(product))}</small></span>
            </label>
          </li>
        ))}
        {shown.length === 0 && <li className="admin-empty-inline">No products match.</li>}
      </ul>
    </div>
  )
}

type PreviewProps = { name: string; headline: string; percent: number; everything: boolean; theme: OfferTheme; ends: Date | null; showCountdown: boolean; products: CatalogProduct[] }

function OfferPreview({ name, headline, percent, everything, theme, ends, showCountdown, products }: PreviewProps) {
  const photos = useQuery({ queryKey: PHOTOS_KEY, queryFn: listPhotos, retry: false })
  const offer = `${percent}% off ${everything ? 'everything' : 'selected styles'}`
  return (
    <aside className="offer-preview" aria-label="Preview">
      <h2>How customers see it</h2>
      <div className="offer-preview__bar" data-offer-theme={theme}><b>{name}</b><span>{offer}</span>{ends && showCountdown && <span>Ends in 2d 04:10:32</span>}</div>
      <div className="offer-preview__panel" data-offer-theme={theme}>
        <Img size="small" src={photos.data?.[`sale-${theme}`] ?? `/offers/${theme}.jpg`} alt="" />
        <div><b>{name}</b><span aria-hidden="true">{percent}<em>%</em></span><strong>{offer}</strong>{headline && <p>{headline}</p>}{ends && <small>Ends {nepalTime(ends.toISOString())}</small>}</div>
      </div>
      {products.length > 0 ? (
        <ul>
          {products.slice(0, 3).map((product) => (
            <li key={product.id}>{product.images[0] ? <Img size="thumb" src={product.images[0]} alt="" /> : <i />}<span>{product.name}</span><span><b>{money.format(offerPrice(normalPrice(product), percent))}</b> <s>{money.format(normalPrice(product))}</s></span></li>
          ))}
        </ul>
      ) : <p className="offer-preview__none">No products chosen yet.</p>}
    </aside>
  )
}
