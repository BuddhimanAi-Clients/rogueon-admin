import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ExternalLink, RotateCcw, Smartphone, Type, X } from 'lucide-react'
import { toast } from 'sonner'
import { ApiError } from '../lib/api'
import { TEXTS_KEY, displayed, listTexts, lookOf, problemWith, resetText, saveText, shown, tidy } from '../lib/site-text'
import type { SiteText } from '../lib/site-text'

const STORE_URL = (import.meta.env.VITE_STORE_URL ?? 'https://www.rogueon.store').replace(/\/$/, '')

/** The words exactly as the website styles them, on the background they sit on. */
function Sample({ text, value, className = '' }: { text: SiteText; value: string; className?: string }) {
  const look = lookOf(text.key)
  return <span className={`wt-chip wt-${look.kind} ${look.dark ? 'dark' : ''} ${className}`}>{displayed(text.key, value)}</span>
}

type Texts = Record<string, SiteText>

function Section({ step, title, hint, children }: { step: string; title: string; hint: string; children: ReactNode }) {
  return (
    <section className="admin-panel wp-section">
      <header><div><p>{step}</p><h2>{title}</h2></div><span>{hint}</span></header>
      {children}
    </section>
  )
}

export function WebsiteTextPage() {
  const texts = useQuery({ queryKey: TEXTS_KEY, queryFn: listTexts, retry: false })
  const [picked, setPicked] = useState<SiteText | null>(null)
  const notDeployed = texts.error instanceof ApiError && texts.error.status === 404
  const byKey: Texts = Object.fromEntries((texts.data ?? []).map((text) => [text.key, text]))
  const changed = (texts.data ?? []).filter((text) => text.value !== null).length

  /** One piece of wording, in place. The whole thing is the button. */
  const chip = (key: string, tag?: string) => {
    const text = byKey[key]
    if (!text) return null
    const look = lookOf(key)
    return (
      <span className="wt-slot" key={key}>
        {tag && <small className="wt-tag">{tag}</small>}
        <button type="button" className={`wt-edit wt-${look.kind} ${look.dark ? 'dark' : ''}`} onClick={() => setPicked(text)} aria-label={`Change ${text.group}: ${text.label}`}>
          {displayed(key, shown(text))}
          {text.value !== null && <em>Yours</em>}
        </button>
      </span>
    )
  }
  const photo = (className = '') => <i className={`wt-ph ${className}`} aria-hidden="true" />

  return (
    <main className="admin-page wp-page wt-page">
      <header className="admin-page-head">
        <div><p>STOREFRONT</p><h1>WEBSITE TEXT</h1><span>This is your website, top to bottom. Click any words you want to change.{changed > 0 && ` ${changed} ${changed === 1 ? 'text is' : 'texts are'} changed from the original.`}</span></div>
        <a className="admin-secondary wt-open" href={STORE_URL} target="_blank" rel="noreferrer"><ExternalLink aria-hidden="true" />Open the website</a>
      </header>
      {texts.isPending ? <div className="admin-loading">Loading the website text…</div> : texts.isError ? (
        <div className="admin-empty"><Type /><h2>{notDeployed ? 'ALMOST READY' : 'COULD NOT LOAD'}</h2><p>{notDeployed ? 'The server has not been updated for this page yet. Deploy the backend, then refresh.' : texts.error.message}</p><button className="admin-secondary" onClick={() => texts.refetch()}>Try again</button></div>
      ) : (
        <>
          <h3 className="wp-group">Home page</h3>
          <Section step="1 · ABOVE THE MENU" title="Top bar" hint="Three messages that slide across. Hidden while an offer is running.">
            <div className="wt-box dark wt-bar-row">{chip('bar.1')}<b aria-hidden="true">★</b>{chip('bar.2')}<b aria-hidden="true">★</b>{chip('bar.3')}</div>
          </Section>
          <Section step="2 · TOP OF THE PAGE" title="Opening banner" hint="Over the opening video">
            <div className="wt-box dark wt-hero"><div className="wt-stack">{chip('home.hero.title')}{chip('home.hero.cta')}</div>{photo('tall')}</div>
          </Section>
          <p className="wp-note">While an offer is running, the opening button talks about the offer, and the big offer banner shows under the video. Offer names and wording are changed in Offers.</p>
          <Section step="3 · BELOW THE VIDEO" title="Shop by category" hint="Heading above the category photos">
            <div className="wt-box"><div className="wt-head"><div className="wt-stack">{chip('home.categories.eyebrow')}{chip('home.categories.title')}</div>{chip('home.categories.link')}</div><div className="wt-grid4">{photo()}{photo()}{photo()}{photo()}</div></div>
          </Section>
          <Section step="4 · NEXT" title="New arrivals" hint="Heading above the newest products">
            <div className="wt-box"><div className="wt-head"><div className="wt-stack">{chip('home.arrivals.eyebrow')}{chip('home.arrivals.title')}</div>{chip('home.arrivals.link')}</div><div className="wt-grid4">{photo('prod')}{photo('prod')}{photo('prod')}{photo('prod')}</div></div>
          </Section>
          <Section step="5 · UNDER THE PRODUCTS" title="Delivery strip" hint="Four boxes">
            <div className="wt-box wt-usp">{[1, 2, 3, 4].map((n) => <div className="wt-stack" key={n}>{chip(`usp.${n}.title`)}{chip(`usp.${n}.text`)}</div>)}</div>
          </Section>
          <Section step="6 · MIDDLE" title="Campaign film" hint="The dark section with the second video">
            <div className="wt-box dark wt-split">{photo('tall')}<div className="wt-stack">{chip('home.film.eyebrow')}{chip('home.film.title', 'On computers')}{chip('home.film.titlePhone', 'On phones')}{chip('home.film.text')}{chip('home.film.link')}</div></div>
          </Section>
          <Section step="7 · BELOW THE FILM" title="Lookbook" hint="Big photo and text">
            <div className="wt-box wt-split">{photo('tall')}<div className="wt-stack">{chip('home.lookbook.eyebrow')}{chip('home.lookbook.title')}{chip('home.lookbook.text')}{chip('home.lookbook.button')}</div></div>
          </Section>
          <Section step="8 · AFTER THE LOOKBOOK" title="Brand story" hint="The dark section about the brand">
            <div className="wt-box dark wt-split reverse"><div className="wt-stack">{chip('home.story.eyebrow')}{chip('home.story.title')}{chip('home.story.text')}{chip('home.story.button')}</div>{photo('tall')}</div>
          </Section>
          <Section step="9 · AFTER THE STORY" title="Membership" hint="Shows once a tier is set up in Membership tiers">
            <div className="wt-box"><div className="wt-head"><div className="wt-stack">{chip('home.member.eyebrow')}{chip('home.member.title')}{chip('home.member.text')}</div>{chip('home.member.link')}</div><div className="wt-grid4">{photo('prod')}{photo('prod')}{photo('prod')}</div></div>
          </Section>
          <Section step="10 · BOTTOM OF THE PAGE" title="Seen on the street" hint="Heading above the six photos">
            <div className="wt-box"><div className="wt-head">{chip('home.social.title')}{chip('home.social.link')}</div><div className="wt-grid6">{photo('sq')}{photo('sq')}{photo('sq')}{photo('sq')}{photo('sq')}{photo('sq')}</div></div>
          </Section>
          <h3 className="wp-group">Every page</h3>
          <Section step="VERY BOTTOM" title="Footer" hint="At the bottom of every page">
            <div className="wt-box dark wt-footer"><div className="wt-stack">{chip('footer.about')}</div><div className="wt-footer-end">{chip('footer.note')}</div></div>
          </Section>
        </>
      )}
      {picked && <TextDialog text={byKey[picked.key] ?? picked} onClose={() => setPicked(null)} />}
    </main>
  )
}

function TextDialog({ text, onClose }: { text: SiteText; onClose: () => void }) {
  const client = useQueryClient()
  const field = useRef<HTMLTextAreaElement>(null)
  const current = shown(text)
  const [draft, setDraft] = useState(current)
  const multi = text.maxLines > 1
  const problem = problemWith(text, draft)
  const unchanged = tidy(draft) === current
  const length = tidy(draft).replace(/\n/g, '').length
  const preview = problem ? current : tidy(draft)

  const done = (message: string) => { client.invalidateQueries({ queryKey: TEXTS_KEY }); toast.success(message, { description: 'The website picks it up within about a minute.' }); onClose() }
  const save = useMutation({ mutationFn: () => saveText(text.key, tidy(draft)), onSuccess: () => done(`${text.label} updated`), onError: (error) => toast.error(error.message) })
  const reset = useMutation({ mutationFn: () => resetText(text.key), onSuccess: () => done(`${text.label} is back to the original`), onError: (error) => toast.error(error.message) })
  const busy = save.isPending || reset.isPending
  const canSave = !problem && !unchanged && !busy

  useEffect(() => { field.current?.focus(); field.current?.select() }, [])
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && !busy) onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [busy, onClose])

  const look = lookOf(text.key)
  return (
    <div className="admin-modal-backdrop" onClick={(event) => { if (event.target === event.currentTarget && !busy) onClose() }}>
      <section className="admin-modal wp-modal wt-modal" role="dialog" aria-modal="true" aria-labelledby="wt-title">
        <header><div><p>YOU ARE CHANGING · {text.group.toUpperCase()}</p><h2 id="wt-title">{text.label}</h2></div><button onClick={onClose} disabled={busy} aria-label="Close"><X /></button></header>
        <p className="wp-where">{text.where}</p>
        <div className="wt-compare">
          <figure><figcaption>On the website now</figcaption><div className={`wt-stage ${look.dark ? 'dark' : ''}`}><Sample text={text} value={current} /></div></figure>
          <figure><figcaption>{problem || unchanged ? 'Your new wording shows here' : 'How it will look'}</figcaption><div className={`wt-stage ${look.dark ? 'dark' : ''}`}><Sample text={text} value={preview} /></div></figure>
        </div>
        <div className="wt-field">
          <label htmlFor="wt-input">New wording</label>
          <textarea id="wt-input" ref={field} value={draft} rows={multi ? text.maxLines + 1 : text.maxLength > 70 ? 3 : 2} onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && canSave) save.mutate(); else if (event.key === 'Enter' && !multi && !event.shiftKey) event.preventDefault() }}
            aria-invalid={problem !== null} aria-describedby="wt-help" disabled={busy} />
          <p id="wt-help" className={problem ? 'bad' : ''}>
            <span>{problem ?? (multi ? `Press Enter to start a new line. Up to ${text.maxLines} lines.` : text.key === 'home.hero.title' ? 'Each word goes on its own line.' : 'One line.')}</span>
            <b className={length > text.maxLength ? 'bad' : ''}>{length} / {text.maxLength}</b>
          </p>
        </div>
        {text.key === 'home.film.title' && <p className="wt-hint"><Smartphone aria-hidden="true" />Phones show the shorter “On phones” headline instead. Change that one too if you want them to match.</p>}
        <footer>
          {text.value !== null && <button type="button" className="admin-secondary wp-reset" disabled={busy} onClick={() => reset.mutate()}><RotateCcw aria-hidden="true" />{reset.isPending ? 'Restoring…' : 'Use the original'}</button>}
          <button type="button" className="admin-secondary" disabled={busy} onClick={onClose}>Cancel</button>
          <button type="button" className="admin-primary" disabled={!canSave} onClick={() => save.mutate()}>{save.isPending ? 'Publishing…' : 'Publish to website'}</button>
        </footer>
      </section>
    </div>
  )
}
