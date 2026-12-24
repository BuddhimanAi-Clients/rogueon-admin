import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, ChevronRight, Search, X } from 'lucide-react'
import { Img } from './Img'
import { offerPrice } from '../lib/offers'
import { colourGroups, colourSummary, money, normalPrice, planOf, stockLabel, stockOf, stockTone, validPercent } from '../lib/offer-products'
import type { OfferProduct, OfferVariant, Percents } from '../lib/offer-products'
import { swatchOf } from '../pages/product-groups'

type Discounts = { limit: number; values: Percents; onChange: (next: Percents) => void }
type PickerProps = {
  products: OfferProduct[]
  selected: Set<string>
  onChange: (next: Set<string>) => void
  /** Filled in when every product has a discount of its own. */
  discounts?: Discounts
  /** Lets the popup switch the offer to different discounts. */
  onVary?: () => void
}

const STATUSES = [['', 'All'], ['active', 'Active'], ['draft', 'Draft']] as const
const digits = (value: string) => value.replace(/\D/g, '')
/** Enter in a small box must not submit the whole offer. */
const holdEnter = (event: KeyboardEvent) => { if (event.key === 'Enter') event.preventDefault() }

function toggled(current: Set<string>, id: string) {
  const next = new Set(current)
  if (!next.delete(id)) next.add(id)
  return next
}

function StockTag({ stock }: { stock: number }) {
  return <em className={`offer-stock ${stockTone(stock)}`}>{stockLabel(stock)}</em>
}

export function OfferProductPicker({ products, selected, onChange, discounts, onVary }: PickerProps) {
  const [term, setTerm] = useState('')
  const [bulk, setBulk] = useState('')
  const [chosenOnly, setChosenOnly] = useState(false)
  const [status, setStatus] = useState<(typeof STATUSES)[number][0]>('')
  const [showArchived, setShowArchived] = useState(false)
  const [openId, setOpenId] = useState('')
  const needle = term.trim().toLowerCase()
  const archived = products.filter((product) => product.status === 'archived').length
  const shown = products.filter((product) =>
    // A chosen product always stays reachable, archived or not.
    (product.status !== 'archived' || showArchived || selected.has(product.id))
    && (!status || product.status === status)
    && (!chosenOnly || selected.has(product.id))
    && (!needle || `${product.name} ${product.category.name} ${product.variants.map((variant) => variant.color).join(' ')}`.toLowerCase().includes(needle)))
  const bulkValid = validPercent(bulk, discounts?.limit)
  const open = products.find((product) => product.id === openId)

  function applyBulk() {
    if (!discounts || !bulkValid || shown.length === 0) return
    discounts.onChange({ ...discounts.values, products: { ...discounts.values.products, ...Object.fromEntries(shown.map((product) => [product.id, bulk])) } })
    onChange(new Set([...selected, ...shown.map((product) => product.id)]))
  }
  function setDiscount(id: string, value: string) {
    discounts?.onChange({ ...discounts.values, products: { ...discounts.values.products, [id]: value } })
    // Typing a discount chooses the product.
    if (value && !selected.has(id)) onChange(new Set([...selected, id]))
  }

  return (
    <div className="offer-picker">
      <div className="offer-picker__bar">
        <Search aria-hidden="true" />
        <input value={term} onChange={(event) => setTerm(event.target.value)} onKeyDown={holdEnter} placeholder="Search name, category or colour" aria-label="Search products" />
        <span>{selected.size} chosen</span>
        {(selected.size > 0 || chosenOnly) && <button type="button" className="offer-link" onClick={() => setChosenOnly(!chosenOnly)}>{chosenOnly ? 'Show all' : 'Show chosen'}</button>}
        {!discounts && shown.length > 0 && <button type="button" className="offer-link" onClick={() => onChange(new Set([...selected, ...shown.map((product) => product.id)]))}>Choose all shown</button>}
        {selected.size > 0 && <button type="button" className="offer-link" onClick={() => { onChange(new Set()); setChosenOnly(false); discounts?.onChange({ products: {}, variants: {} }) }}>Clear</button>}
      </div>
      <div className="offer-picker__filters">
        <div role="group" aria-label="Show products that are">{STATUSES.map(([value, label]) => <button type="button" key={label} aria-pressed={status === value} className={status === value ? 'active' : ''} onClick={() => setStatus(value)}>{label}</button>)}</div>
        {archived > 0 && <label><input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} />Show archived ({archived})</label>}
      </div>
      {discounts && (
        <div className="offer-picker__bulk">
          <span>Give the {shown.length} {shown.length === 1 ? 'product' : 'products'} shown</span>
          <span className="offer-percent"><input inputMode="numeric" maxLength={2} value={bulk} onChange={(event) => setBulk(digits(event.target.value))} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); applyBulk() } }} aria-label="Discount for all products shown" />%</span>
          <button type="button" className="admin-secondary" disabled={!bulkValid || shown.length === 0} onClick={applyBulk}>Apply</button>
          {bulk && !bulkValid && <small>1 to {discounts.limit}%</small>}
        </div>
      )}
      <ul>
        {shown.map((product) => {
          const on = selected.has(product.id)
          const plan = discounts && on ? planOf(product, discounts.values, discounts.limit) : null
          const price = normalPrice(product)
          const summary = plan && colourSummary(product, plan)
          const typed = discounts?.values.products[product.id] ?? ''
          const colours = new Set(product.variants.map((variant) => variant.color)).size
          return (
            <li key={product.id} className={on ? 'chosen' : ''}>
              <input type="checkbox" checked={on} onChange={() => onChange(toggled(selected, product.id))} aria-label={`Choose ${product.name}`} />
              <button type="button" className="offer-product" onClick={() => setOpenId(product.id)} aria-haspopup="dialog" aria-label={`${product.name}: colours, sizes and stock`}>
                {product.images[0] ? <Img size="thumb" src={product.images[0]} alt="" loading="lazy" /> : <i aria-hidden="true">R</i>}
                <span>
                  <strong>{product.name}</strong>
                  <span className="offer-product__tags"><em className={`admin-status ${product.status}`}>{product.status}</em><StockTag stock={stockOf(product.variants)} /></span>
                  <small>{product.category.name}{price > 0 && <> · {plan?.base && !summary ? <><s>{money.format(price)}</s> <b>{money.format(offerPrice(price, plan.base))}</b></> : money.format(price)}</>}{colours > 1 && ` · ${colours} colours`}</small>
                  {summary && <small className="offer-product__colours">{summary}</small>}
                </span>
                <ChevronRight aria-hidden="true" />
              </button>
              {discounts && <span className="offer-percent"><input inputMode="numeric" maxLength={2} value={on ? typed : ''} placeholder={on && !typed && plan?.base ? 'mix' : ''} aria-invalid={on && (plan?.base === null || plan?.isInvalid)} onChange={(event) => setDiscount(product.id, digits(event.target.value))} onKeyDown={holdEnter} aria-label={`Discount for ${product.name}`} />%</span>}
            </li>
          )
        })}
        {shown.length === 0 && <li className="admin-empty-inline">No products match.</li>}
      </ul>
      {open && <VariantsDialog product={open} isChosen={selected.has(open.id)} onToggle={() => onChange(toggled(selected, open.id))} discounts={discounts} onVary={onVary && (() => { onVary(); if (!selected.has(open.id)) onChange(new Set([...selected, open.id])) })} onProduct={(value) => setDiscount(open.id, value)} onClose={() => setOpenId('')} />}
    </div>
  )
}

type DialogProps = { product: OfferProduct; isChosen: boolean; onToggle: () => void; discounts?: Discounts; onVary?: () => void; onProduct: (value: string) => void; onClose: () => void }

/** One product's colours and sizes with their stock, and what each gets off. */
function VariantsDialog({ product, isChosen, onToggle, discounts, onVary, onProduct, onClose }: DialogProps) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const dialog = useRef<HTMLElement>(null)
  const opener = useRef<Element | null>(null)
  const plan = discounts && planOf(product, discounts.values, discounts.limit)
  const base = discounts?.values.products[product.id] ?? ''
  const groups = colourGroups(product)

  useEffect(() => {
    opener.current = document.activeElement
    dialog.current?.focus()
    return () => { if (opener.current instanceof HTMLElement) opener.current.focus() }
  }, [])
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  function setVariants(variants: OfferVariant[], value: string) {
    if (!discounts) return
    discounts.onChange({ ...discounts.values, variants: { ...discounts.values.variants, ...Object.fromEntries(variants.map((variant) => [variant.id, value])) } })
    if (value && !isChosen) onToggle()
  }
  const typedOf = (variant: OfferVariant) => discounts?.values.variants[variant.id] ?? ''
  const percentOf = (variant: OfferVariant) => isChosen ? plan?.byVariant.get(variant.id) ?? 0 : 0
  const invalid = (value: string) => value !== '' && !validPercent(value, discounts?.limit, 0)
  const priceOf = (variant: OfferVariant) => {
    const percent = percentOf(variant)
    return percent > 0 ? <><s>{money.format(Number(variant.price))}</s> <b>{money.format(offerPrice(Number(variant.price), percent))}</b></> : money.format(Number(variant.price))
  }
  // An empty box shows what the colour gets now.
  const inherited = !isChosen ? '' : base || (plan?.base ? '0' : '')

  return createPortal(
    <div className="admin-modal-backdrop" onClick={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="admin-modal offer-variants" role="dialog" aria-modal="true" aria-labelledby="offer-variants-title" ref={dialog} tabIndex={-1}>
        <header>
          {product.images[0] ? <Img size="thumb" src={product.images[0]} alt="" /> : <i aria-hidden="true">R</i>}
          <div>
            <h2 id="offer-variants-title">{product.name}</h2>
            <span className="offer-product__tags"><em className={`admin-status ${product.status}`}>{product.status}</em><StockTag stock={stockOf(product.variants)} /><small>{product.category.name}</small></span>
          </div>
          <button type="button" onClick={onClose} aria-label="Close"><X /></button>
        </header>
        {product.status !== 'active' && <p className="offer-variants__note">{product.status === 'draft' ? 'This is a draft. Customers see it, and its discount, once you publish it.' : 'This is archived, so customers do not see it.'}</p>}
        {discounts && (
          <div className="offer-variants__base">
            <label htmlFor="offer-variants-base"><strong>Whole product</strong><small>Every colour gets this unless you type another one below.</small></label>
            <span className="offer-percent"><input id="offer-variants-base" inputMode="numeric" maxLength={2} value={base} aria-invalid={base !== '' && !validPercent(base, discounts.limit)} onChange={(event) => onProduct(digits(event.target.value))} />%</span>
          </div>
        )}
        {groups.length === 0 ? <p className="offer-variants__note">This product has no colours or sizes yet.</p> : (
          <ul>
            {groups.map(({ color, variants }) => {
              const values = new Set(variants.map(typedOf))
              const isMixed = values.size > 1
              const value = isMixed ? '' : [...values][0]!
              const isOpen = expanded.has(color) || isMixed
              const swatch = swatchOf(color)
              return (
                <li key={color}>
                  <div className="offer-variants__colour">
                    <i style={swatch ? { background: swatch } : undefined} aria-hidden="true" />
                    <div><strong>{color}</strong><span><StockTag stock={stockOf(variants)} /><small>{isMixed ? 'Different per size' : priceOf(variants[0]!)}</small></span></div>
                    {discounts && <span className="offer-percent"><input inputMode="numeric" maxLength={2} value={value} placeholder={isMixed ? 'mix' : inherited} aria-invalid={invalid(value)} onChange={(event) => setVariants(variants, digits(event.target.value))} aria-label={`Discount for ${color}`} />%</span>}
                  </div>
                  {isOpen && discounts ? (
                    <ul className="offer-variants__sizes">
                      {variants.map((variant) => (
                        <li key={variant.id}><strong>{variant.size}</strong><StockTag stock={variant.stockQty} /><small>{priceOf(variant)}</small>
                          <span className="offer-percent"><input inputMode="numeric" maxLength={2} value={typedOf(variant)} placeholder={inherited} aria-invalid={invalid(typedOf(variant))} onChange={(event) => setVariants([variant], digits(event.target.value))} aria-label={`Discount for ${color}, size ${variant.size}`} />%</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="offer-variants__chips">{variants.map((variant) => <span key={variant.id} className={stockTone(variant.stockQty)}><b>{variant.size}</b> {variant.stockQty <= 0 ? 'sold out' : variant.stockQty}</span>)}</p>
                  )}
                  {discounts && !isMixed && variants.length > 1 && <button type="button" className="offer-link offer-variants__more" aria-expanded={isOpen} onClick={() => setExpanded(toggled(expanded, color))}><ChevronDown aria-hidden="true" />{isOpen ? 'Same for every size' : 'Different per size'}</button>}
                </li>
              )
            })}
          </ul>
        )}
        {discounts
          ? <p className="offer-variants__note">Type 0 to keep a colour or size at its normal price. {plan?.isInvalid && <strong>Discounts go from 0 to {discounts.limit}%.</strong>}</p>
          : onVary && <p className="offer-variants__note">Every colour gets the same discount now. <button type="button" className="offer-link" onClick={onVary}>Give colours different discounts</button></p>}
        <footer>
          <button type="button" className="admin-secondary" onClick={onToggle}>{isChosen ? 'Remove from the list' : 'Add to the list'}</button>
          <button type="button" className="admin-primary" onClick={onClose}>Done</button>
        </footer>
      </section>
    </div>,
    document.body,
  )
}
