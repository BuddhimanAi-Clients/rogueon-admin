import { Img } from '../components/Img'
import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Check } from 'lucide-react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { apiRequest } from '../lib/api'
import { PHOTOS_KEY, listPhotos } from '../lib/site-photos'
import { OFFERS_KEY, bannerVars, fromNepalInput, listOffers, nepalTime, offerPrice, saveBanner, toNepalInput } from '../lib/offers'
import type { BannerColors, BannerStyle, Offer, OfferScope, OfferTheme } from '../lib/offers'
import { differing, loadOfferProducts, money, normalPrice, planOf } from '../lib/offer-products'
import type { OfferProduct, Percents, Plan } from '../lib/offer-products'
import { OfferProductPicker } from '../components/OfferProducts'
import { OfferLook } from '../components/OfferLook'
import type { Category } from '../types/admin'

const OCCASIONS: Array<{ name: string; theme: OfferTheme; headline: string }> = [
  { name: 'Black Friday', theme: 'midnight', headline: 'When the clock stops, prices go back.' },
  { name: 'Christmas Sale', theme: 'festive', headline: 'Wrap up warm for less this Christmas.' },
  { name: 'Dashain Offer', theme: 'dashain', headline: 'New clothes for Dashain, at a better price.' },
  { name: 'End of Season', theme: 'classic', headline: 'Last sizes of the season.' },
]
const PERCENTS = [10, 15, 20, 25, 30, 50, 70]
const SCOPES: Array<[OfferScope, string]> = [['all', 'All products'], ['categories', 'Categories'], ['products', 'Chosen products']]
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
  // Each product has a discount of its own; `percent` is then the limit.
  const [varied, setVaried] = useState(Boolean(source?.productPercents?.length))
  const [percents, setPercents] = useState<Percents>(() => ({
    products: Object.fromEntries((source?.productPercents ?? []).map((entry) => [entry.productId, String(entry.percent)])),
    variants: Object.fromEntries((source?.variantPercents ?? []).map((entry) => [entry.variantId, String(entry.percent)])),
  }))
  const [productIds, setProductIds] = useState(() => new Set(source?.products.map((product) => product.id)))
  const [categoryIds, setCategoryIds] = useState(() => new Set(source?.categories.map((category) => category.id)))
  // A duplicate gets fresh dates; an existing offer keeps its own.
  const [startsAt, setStartsAt] = useState(() => toNepalInput(editing ? new Date(editing.startsAt) : new Date()))
  const [endsAt, setEndsAt] = useState(() => {
    if (editing) return editing.endsAt ? toNepalInput(new Date(editing.endsAt)) : ''
    return `${toNepalInput(new Date(Date.now() + 3 * 86_400_000)).slice(0, 10)}T23:59`
  })
  const [theme, setTheme] = useState<OfferTheme>(source?.theme ?? 'classic')
  const [colors, setColors] = useState<BannerColors | null>(source?.colors ?? null)
  const [bannerStyle, setBannerStyle] = useState<BannerStyle>(source?.bannerStyle ?? 'products')
  // A photo picked now (file), or going back to the ready-made one (null). Undefined keeps what is saved.
  const [photo, setPhoto] = useState<File | null | undefined>(undefined)
  const [photoUrl, setPhotoUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!photo) { setPhotoUrl(null); return }
    const url = URL.createObjectURL(photo)
    setPhotoUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [photo])
  const [showCountdown, setShowCountdown] = useState(source?.showCountdown ?? true)
  const [appliesInStore, setAppliesInStore] = useState(source?.appliesInStore ?? true)
  const [stackWithMembership, setStackWithMembership] = useState(source?.stackWithMembership ?? false)

  const catalog = useQuery({ queryKey: ['offer-products'], queryFn: loadOfferProducts, staleTime: 60_000 })
  const categories = useQuery({ queryKey: ['admin-categories'], queryFn: async () => (await apiRequest<{ data: Category[] }>('/api/v1/admin/categories')).data })
  const flatCategories = useMemo(() => (categories.data ?? []).flatMap((category) => [category, ...category.children]), [categories.data])

  const percentValue = Number(percent)
  const percentValid = Number.isInteger(percentValue) && percentValue >= 1 && percentValue <= 90
  const chosen = [...productIds]
  const limit = percentValid ? percentValue : 90
  const plans = useMemo(() => {
    const result = new Map<string, Plan>()
    if (varied) for (const product of catalog.data ?? []) if (productIds.has(product.id)) result.set(product.id, planOf(product, percents, limit))
    return result
  }, [varied, catalog.data, productIds, percents, limit])
  const missing = [...plans.values()].filter((plan) => plan.base === null && !plan.isInvalid).length
  const wrong = [...plans.values()].filter((plan) => plan.isInvalid).length
  const starts = startsAt ? fromNepalInput(startsAt) : null
  const ends = endsAt ? fromNepalInput(endsAt) : null
  const problem = name.trim().length < 2 ? 'Give the offer a name.'
    : !percentValid ? `The ${varied ? 'highest ' : ''}discount must be a whole number from 1 to 90.`
    : scope === 'categories' && categoryIds.size === 0 ? 'Choose at least one category.'
    : scope === 'products' && productIds.size === 0 ? 'Choose at least one product.'
    : varied && !catalog.data ? 'Loading products…'
    : wrong ? `${wrong} ${wrong === 1 ? 'product has' : 'products have'} a discount above the ${percentValue}% limit.`
    : missing ? `${missing} chosen ${missing === 1 ? 'product needs' : 'products need'} a discount from 1 to ${percentValue}%.`
    : !starts ? 'Choose when the offer starts.'
    : ends && ends <= starts ? 'The offer must end after it starts.'
    : null

  // Choosing a category also covers the categories under it.
  const covered = useMemo(() => {
    const reach = new Set([...categoryIds, ...flatCategories.filter((category) => category.parentId && categoryIds.has(category.parentId)).map((category) => category.id)])
    return (catalog.data ?? []).filter((product) => scope === 'products'
      ? productIds.has(product.id)
      : product.status === 'active' && !productIds.has(product.id) && (scope === 'all' || reach.has(product.category.id)))
  }, [catalog.data, flatCategories, categoryIds, productIds, scope])

  const save = useMutation({
    mutationFn: async () => {
      const saved = await apiRequest<{ data: Offer }>(`/api/v1/admin/sale-campaigns${editing ? `/${editing.id}` : ''}`, {
      method: editing ? 'PATCH' : 'POST',
      body: JSON.stringify({
        name: name.trim(), headline: headline.trim() || null, percent: percentValue, scope,
        productIds: chosen, categoryIds: scope === 'categories' ? [...categoryIds] : [],
        startsAt: starts!.toISOString(), endsAt: ends?.toISOString() ?? null,
        theme, colors, bannerStyle, showCountdown, appliesInStore, stackWithMembership,
        ...(varied ? {
          productPercents: [...plans].map(([productId, plan]) => ({ productId, percent: plan.base! })),
          variantPercents: [...plans.values()].flatMap(differing),
        } : {}),
        ...(!editing && source?.bannerImageUrl && photo === undefined ? { copyBannerFrom: source.id } : {}),
      }),
      })
      // The photo needs a saved offer to belong to.
      let photoError = ''
      if ((photo && bannerStyle === 'photo') || (photo === null && saved.data.bannerImageUrl)) {
        await saveBanner(saved.data.id, photo).catch((error: Error) => { photoError = error.message })
      }
      return { ...saved, photoError }
    },
    onSuccess: ({ data, photoError }) => {
      void client.invalidateQueries({ queryKey: OFFERS_KEY })
      if (photoError) {
        toast.error(`The offer is saved, but the photo is not: ${photoError}`)
        navigate(`/offers/${data.id}`)
        return
      }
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
  function changeVaried(next: boolean) {
    if (next === varied) return
    if (next) {
      const kept = scope === 'products' ? chosen : []
      changeScope('products')
      // Products already chosen start from the discount they had.
      setPercents({ products: Object.fromEntries(kept.map((productId) => [productId, percents.products[productId] ?? percent])), variants: percents.variants })
      if (kept.length === 0 && percent === '10') setPercent('70')
    }
    setVaried(next)
  }
  function submit(event: FormEvent) {
    event.preventDefault()
    if (problem) toast.error(problem)
    else save.mutate()
  }
  const startsNow = !starts || starts <= new Date()
  const submitLabel = save.isPending ? 'Saving…' : editing ? 'Save changes' : startsNow ? 'Start offer' : 'Schedule offer'
  const picker = <OfferProductPicker products={catalog.data ?? []} selected={productIds} onChange={setProductIds} discounts={varied ? { limit, values: percents, onChange: setPercents } : undefined} onVary={scope === 'products' && !varied ? () => changeVaried(true) : undefined} />
  // What customers are told: the biggest discount really given.
  const given = [...plans.values()].flatMap((plan) => plan.base === null ? [] : plan.byVariant.size ? [...plan.byVariant.values()] : [plan.base]).filter((value) => value > 0)
  const range = varied && given.length ? { min: Math.min(...given), max: Math.max(...given) } : { min: percentValid ? percentValue : 0, max: percentValid ? percentValue : 0 }
  const live = (catalog.data ?? []).filter((product) => product.status === 'active').length
  const drafts = covered.filter((product) => product.status === 'draft').length
  const photos = useQuery({ queryKey: PHOTOS_KEY, queryFn: listPhotos, retry: false })
  const savedPhoto = photo === undefined ? source?.bannerImageUrl ?? null : null
  const banner = photoUrl ?? savedPhoto ?? photos.data?.[`sale-${theme}`] ?? `/offers/${theme}.jpg`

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
              <div className="wide offer-field"><span>Discount</span>
                <div className="offer-chips" role="radiogroup" aria-label="Discount">
                  <button type="button" role="radio" aria-checked={!varied} className={varied ? '' : 'active'} onClick={() => changeVaried(false)}>Same for every product</button>
                  <button type="button" role="radio" aria-checked={varied} className={varied ? 'active' : ''} onClick={() => changeVaried(true)}>Different per product</button>
                </div>
              </div>
              <label><span>{varied ? 'Highest discount allowed (%)' : 'Discount (%)'}</span><input required type="number" min={1} max={90} step={1} value={percent} onChange={(event) => setPercent(event.target.value)} /></label>
              <div className="wide offer-chips" role="group" aria-label="Common discounts">{PERCENTS.map((value) => <button type="button" key={value} className={percentValue === value ? 'active' : ''} onClick={() => setPercent(String(value))}>{value}%</button>)}</div>
              {varied && <p className="wide offer-hint">{given.length === 0 ? `Choose products below and give each one its own discount, up to ${limit}%. Click a product to give its colours different discounts.` : range.min === range.max ? `Customers see "${range.max}% off".` : `Customers see "Up to ${range.max}% off", the biggest discount you have given.`}</p>}
              <label className="wide"><span>Short message (optional)</span><input maxLength={120} value={headline} onChange={(event) => setHeadline(event.target.value)} placeholder="When the clock stops, prices go back." /></label>
            </div>
          </section>

          <section className="admin-panel">
            <header><h2>What is on sale</h2><span>{!catalog.isSuccess ? '' : scope === 'products' ? `${covered.length} ${covered.length === 1 ? 'product' : 'products'}${drafts ? `, ${drafts} ${drafts === 1 ? 'draft' : 'drafts'}` : ''}` : `${covered.length} of ${live} active products`}</span></header>
            <div className="admin-form single">
              {!varied && <div className="offer-chips" role="radiogroup" aria-label="What is on sale">
                {SCOPES.map(([value, label]) => <button type="button" role="radio" aria-checked={scope === value} key={value} className={scope === value ? 'active' : ''} onClick={() => changeScope(value)}>{label}</button>)}
              </div>}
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
              <OfferLook theme={theme} onTheme={setTheme} colors={colors} onColors={setColors} bannerStyle={bannerStyle} onBannerStyle={setBannerStyle} photoUrl={banner} isOwnPhoto={Boolean(photoUrl ?? savedPhoto)} onPhoto={setPhoto} />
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

        <OfferPreview name={name.trim() || 'Your offer'} headline={headline.trim()} percent={range.max} isUpTo={range.min < range.max} plans={varied ? plans : undefined} everything={scope === 'all' && productIds.size === 0} theme={theme} colors={colors} photo={bannerStyle === 'photo' ? banner : null} ends={ends} showCountdown={showCountdown} products={covered} />
      </div>
    </main>
  )
}

type PreviewProps = { name: string; headline: string; percent: number; isUpTo: boolean; plans?: Map<string, Plan>; everything: boolean; theme: OfferTheme; colors: BannerColors | null; photo: string | null; ends: Date | null; showCountdown: boolean; products: OfferProduct[] }

function OfferPreview({ name, headline, percent, isUpTo, plans, everything, theme, colors, photo, ends, showCountdown, products }: PreviewProps) {
  // A product counts with its biggest colour discount, as on the website.
  const own = (product: OfferProduct) => plans ? Math.max(0, ...(plans.get(product.id)?.base ? [...plans.get(product.id)!.byVariant.values()] : [])) : percent
  const vars = bannerVars(colors)
  const listed = products.filter((product) => product.status === 'active').sort((a, b) => own(b) - own(a))
  const offer = `${isUpTo ? 'Up to ' : ''}${percent}% off ${everything ? 'everything' : 'selected styles'}`
  return (
    <aside className="offer-preview" aria-label="Preview">
      <h2>How customers see it</h2>
      <div className="offer-preview__bar" data-offer-theme={theme} style={vars}><b>{name}</b><span>{offer}</span>{ends && showCountdown && <span>Ends in 2d 04:10:32</span>}</div>
      <div className="offer-preview__panel" data-offer-theme={theme} style={vars}>
        {photo ? <img src={photo} alt="" /> : (
          <div className="offer-preview__reel">{listed.slice(0, 2).map((product) => <figure key={product.id}>{product.images[0] ? <Img size="small" src={product.images[0]} alt="" /> : <i />}{own(product) > 0 && <figcaption>{own(product)}% off</figcaption>}</figure>)}</div>
        )}
        <div><b>{name}</b>{isUpTo && <em className="offer-preview__upto">Up to</em>}<span aria-hidden="true">{percent}<em>%</em></span><strong>{offer}</strong>{headline && <p>{headline}</p>}{ends && <small>Ends {nepalTime(ends.toISOString())}</small>}</div>
      </div>
      {listed.length > 0 ? (
        <ul>
          {listed.slice(0, 3).map((product) => (
            <li key={product.id}>{product.images[0] ? <Img size="thumb" src={product.images[0]} alt="" /> : <i />}<span>{product.name}</span><span><b>{money.format(offerPrice(normalPrice(product), own(product)))}</b> {own(product) > 0 && <s>{money.format(normalPrice(product))}</s>}{plans && own(product) > 0 && <em>−{own(product)}%</em>}</span></li>
          ))}
        </ul>
      ) : <p className="offer-preview__none">{products.length > 0 ? 'Only drafts are chosen. Customers see nothing until you publish them.' : 'No products chosen yet.'}</p>}
    </aside>
  )
}
