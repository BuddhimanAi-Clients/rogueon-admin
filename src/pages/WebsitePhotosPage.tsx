import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Camera, Film, ImagePlus, RotateCcw, Upload, X } from 'lucide-react'
import { Img } from '../components/Img'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { ApiError } from '../lib/api'
import { PHOTOS_KEY, SLOTS, VIDEO_ACCEPT, checkVideo, listPhotos, prepareForWeb, publishPhoto, publishVideo, resetPhoto } from '../lib/site-photos'
import type { PhotoMap, PhotoSlot, VideoProgress } from '../lib/site-photos'

function Media({ slot, src, alt }: { slot: PhotoSlot; src: string; alt: string }) {
  return slot.video
    ? <video src={src} muted loop autoPlay playsInline aria-label={alt || undefined} key={src} />
    : <Img size="small" src={src} alt={alt} />
}

/** The picked file before it is published. Some browsers cannot play an iPhone MOV, so that shows as a file. */
function Picked({ slot, src, file }: { slot: PhotoSlot; src: string; file: File }) {
  const [unplayable, setUnplayable] = useState(false)
  if (!slot.video) return <img src={src} alt="New photo" />
  if (unplayable) return <span className="wp-file"><Film aria-hidden="true" /><strong>{file.name}</strong><small>{Math.max(1, Math.round(file.size / 1024 / 1024))} MB. No preview in this browser, that is fine. It is converted when you publish.</small></span>
  return <video src={src} muted loop autoPlay playsInline onError={() => setUnplayable(true)} onLoadedMetadata={(event) => { if (!event.currentTarget.videoWidth) setUnplayable(true) }} aria-label="New video" />
}

type TileProps = { slot: PhotoSlot; photos: PhotoMap; onPick: (slot: PhotoSlot) => void; className?: string }

/** A photo exactly where it sits on the website. The whole photo is the button. */
function Tile({ slot, photos, onPick, className = '' }: TileProps) {
  return (
    <button type="button" className={`wp-tile ${className}`} style={{ aspectRatio: String(slot.ratio) }} onClick={() => onPick(slot)} aria-label={`Change ${slot.name}`}>
      <Media slot={slot} src={photos[slot.id] ?? slot.builtIn} alt="" />
      {photos[slot.id] && <em>Yours</em>}
      <span><Camera aria-hidden="true" />Change</span>
      <b>{slot.name}</b>
    </button>
  )
}

function Section({ step, title, hint, children }: { step: string; title: string; hint: string; children: ReactNode }) {
  return (
    <section className="admin-panel wp-section">
      <header><div><p>{step}</p><h2>{title}</h2></div><span>{hint}</span></header>
      {children}
    </section>
  )
}

function Copy({ eyebrow, title, dark = false }: { eyebrow: string; title: string; dark?: boolean }) {
  return <div className={`wp-copy ${dark ? 'dark' : ''}`} aria-hidden="true"><small>{eyebrow}</small><strong>{title}</strong><i /><i /><i /></div>
}

export function WebsitePhotosPage() {
  const photos = useQuery({ queryKey: PHOTOS_KEY, queryFn: listPhotos, retry: false })
  const [picked, setPicked] = useState<PhotoSlot | null>(null)
  const map = photos.data ?? {}
  const tile = (slot: PhotoSlot, className?: string) => <Tile slot={slot} photos={map} onPick={setPicked} className={className} />
  const notDeployed = photos.error instanceof ApiError && photos.error.status === 404

  return (
    <main className="admin-page wp-page">
      <header className="admin-page-head"><div><p>STOREFRONT</p><h1>PHOTOS & VIDEOS</h1><span>This is your website, top to bottom. Click the photo or video you want to change.</span></div></header>
      {photos.isPending ? <div className="admin-loading">Loading photos…</div> : photos.isError ? (
        <div className="admin-empty"><ImagePlus /><h2>{notDeployed ? 'ALMOST READY' : 'COULD NOT LOAD'}</h2><p>{notDeployed ? 'The server has not been updated for this page yet. Deploy the backend, then refresh.' : photos.error.message}</p><button className="admin-secondary" onClick={() => photos.refetch()}>Try again</button></div>
      ) : (
        <>
          <h3 className="wp-group">Home page</h3>
          <Section step="1 · TOP OF THE PAGE" title="Opening video" hint="The video, plus the stills around it">
            <div className="wp-row wp-hero">{tile(SLOTS.heroVideo)}{tile(SLOTS.heroPoster)}{tile(SLOTS.heroBackdrop)}</div>
          </Section>
          <p className="wp-note">Category photos come next on the page. Those are changed in <Link to="/categories">Categories</Link>, and product photos in <Link to="/products">Products</Link>.</p>
          <Section step="2 · MIDDLE" title="Campaign film" hint="2 videos and a still">
            <div className="wp-row wp-film">{tile(SLOTS.filmPreviewVideo)}{tile(SLOTS.filmVideo)}{tile(SLOTS.filmPoster)}<Copy dark eyebrow="The campaign film" title="Shot in the rain. Made for the street." /></div>
          </Section>
          <Section step="3 · BELOW THE FILM" title="Lookbook" hint="3 photos">
            <div className="wp-row wp-lookbook">{tile(SLOTS.lookbookMain)}<div><Copy eyebrow="Lookbook" title="Worn in. Not worn out." /><div className="wp-pair">{tile(SLOTS.lookbookLeft)}{tile(SLOTS.lookbookRight)}</div></div></div>
          </Section>
          <Section step="4 · AFTER THE LOOKBOOK" title="Brand story" hint="1 photo">
            <div className="wp-row wp-story">{tile(SLOTS.story)}<Copy dark eyebrow="The ROGUEON syndicate" title="Not made to blend in." /></div>
          </Section>
          <Section step="5 · BOTTOM OF THE PAGE" title="Seen on the street" hint="6 photos, left to right">
            <div className="wp-row wp-street">{SLOTS.street.map((slot) => <Tile slot={slot} photos={map} onPick={setPicked} key={slot.id} />)}</div>
          </Section>
          <h3 className="wp-group">Other places</h3>
          <Section step="SHOWS ONLY DURING A SALE" title="Sale banners" hint="One per offer colour">
            <div className="wp-row wp-sale">{SLOTS.sale.map((slot) => <Tile slot={slot} photos={map} onPick={setPicked} key={slot.id} />)}</div>
          </Section>
          <div className="wp-two">
            <Section step="CUSTOMER ACCOUNTS" title="Sign-in page" hint="1 photo">
              <div className="wp-row wp-auth">{tile(SLOTS.auth)}</div>
            </Section>
            <Section step="WHATSAPP, FACEBOOK, DMS" title="Link preview" hint="1 photo">
              <div className="wp-row wp-share">{tile(SLOTS.share)}</div>
            </Section>
          </div>
        </>
      )}
      {picked && <PhotoDialog slot={picked} current={map[picked.id]} onClose={() => setPicked(null)} />}
    </main>
  )
}

function PhotoDialog({ slot, current, onClose }: { slot: PhotoSlot; current: string | undefined; onClose: () => void }) {
  const client = useQueryClient()
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [preparing, setPreparing] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [progress, setProgress] = useState<VideoProgress | null>(null)

  useEffect(() => {
    if (!file) { setPreview(null); return }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  const done = (message: string) => { client.invalidateQueries({ queryKey: PHOTOS_KEY }); toast.success(message, { description: 'The website picks it up within about a minute.' }); onClose() }
  const publish = useMutation({ mutationFn: async () => { if (slot.video) await publishVideo(slot.id, file!, setProgress); else await publishPhoto(slot.id, file!) }, onSettled: () => setProgress(null), onSuccess: () => done(`${slot.name} updated`), onError: (error) => toast.error(error.message) })
  const reset = useMutation({ mutationFn: () => resetPhoto(slot.id), onSuccess: () => done(`${slot.name} is back to the original`), onError: (error) => toast.error(error.message) })
  const busy = preparing || publish.isPending || reset.isPending

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && !busy) onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [busy, onClose])

  async function choose(picked: File | undefined) {
    if (!picked || busy) return
    setPreparing(true)
    try { setFile(await (slot.video ? checkVideo(picked) : prepareForWeb(picked))) } catch (error) { toast.error((error as Error).message) } finally { setPreparing(false) }
  }

  const frame = { aspectRatio: String(slot.ratio) }
  const kind = slot.video ? 'video' : 'photo'
  return (
    <div className="admin-modal-backdrop" onClick={(event) => { if (event.target === event.currentTarget && !busy) onClose() }}>
      <section className="admin-modal wp-modal" role="dialog" aria-modal="true" aria-labelledby="wp-title">
        <header><div><p>YOU ARE CHANGING</p><h2 id="wp-title">{slot.name}</h2></div><button onClick={onClose} disabled={busy} aria-label="Close"><X /></button></header>
        <p className="wp-where">{slot.where}</p>
        <div className={`wp-compare ${slot.ratio > 1 ? 'wide' : ''}`}>
          <figure><div style={frame}><Media slot={slot} src={current ?? slot.builtIn} alt={`Current ${kind}`} /></div><figcaption>On the website now</figcaption></figure>
          <figure>
            <button type="button" className={`wp-drop ${dragging ? 'over' : ''} ${preview ? 'has' : ''}`} style={frame} disabled={busy}
              onClick={() => input.current?.click()}
              onDragOver={(event) => { event.preventDefault(); setDragging(true) }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => { event.preventDefault(); setDragging(false); void choose(event.dataTransfer.files[0]) }}>
              {preview && file ? <Picked slot={slot} src={preview} file={file} key={preview} /> : <span><Upload aria-hidden="true" />{preparing ? 'Preparing…' : <>Choose a {kind}<small>or drop it here</small></>}</span>}
            </button>
            <figcaption>{preview ? `New ${kind}. Click it to pick another` : `New ${kind}`}</figcaption>
          </figure>
        </div>
        <input ref={input} type="file" accept={slot.video ? VIDEO_ACCEPT : 'image/jpeg,image/png,image/webp'} hidden onChange={(event) => { void choose(event.target.files?.[0]); event.target.value = '' }} />
        <p className="wp-best">Best: {slot.best}. Both previews are in the shape the website uses, so what gets cut off here gets cut off there.</p>
        {progress && (
          <div className="wp-progress" role="status">
            {progress.step === 'uploading'
              ? <><strong>Uploading… {progress.percent}%</strong><i><b style={{ width: `${progress.percent}%` }} /></i></>
              : <strong>Converting it for the website… this takes a minute or two.</strong>}
            <span>Keep this window open until it says it is done.</span>
          </div>
        )}
        <footer>
          {current && <button type="button" className="admin-secondary wp-reset" disabled={busy} onClick={() => reset.mutate()}><RotateCcw aria-hidden="true" />{reset.isPending ? 'Restoring…' : 'Use the original'}</button>}
          <button type="button" className="admin-secondary" disabled={busy} onClick={onClose}>Cancel</button>
          <button type="button" className="admin-primary" disabled={!file || busy} onClick={() => publish.mutate()}>{publish.isPending ? (progress?.step === 'converting' ? 'Converting…' : progress ? 'Uploading…' : 'Publishing…') : 'Publish to website'}</button>
        </footer>
      </section>
    </div>
  )
}
