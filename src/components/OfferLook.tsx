import { useEffect, useRef, useState } from 'react'
import { ImagePlus, Images, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { THEMES, bannerVars } from '../lib/offers'
import type { BannerColors, BannerStyle, OfferTheme } from '../lib/offers'
import { prepareForWeb } from '../lib/site-photos'

type LookProps = {
  theme: OfferTheme
  onTheme: (theme: OfferTheme) => void
  colors: BannerColors | null
  onColors: (colors: BannerColors | null) => void
  bannerStyle: BannerStyle
  onBannerStyle: (style: BannerStyle) => void
  /** What the banner shows now: a new photo, the saved one, or the theme's. */
  photoUrl: string
  isOwnPhoto: boolean
  onPhoto: (file: File | null) => void
}

const START: BannerColors = { background: '#1b1f3b', accent: '#ffd166' }

/** Colours and picture of the website banner. */
export function OfferLook({ theme, onTheme, colors, onColors, bannerStyle, onBannerStyle, photoUrl, isOwnPhoto, onPhoto }: LookProps) {
  const input = useRef<HTMLInputElement>(null)
  const [preparing, setPreparing] = useState(false)
  // Going back to a ready-made look and returning keeps the colours chosen before.
  const [lastColors, setLastColors] = useState(colors ?? START)
  useEffect(() => { if (colors) setLastColors(colors) }, [colors])

  async function choose(file: File | undefined) {
    if (!file) return
    setPreparing(true)
    try { onPhoto(await prepareForWeb(file)) } catch (error) { toast.error((error as Error).message) } finally { setPreparing(false) }
  }

  return (
    <>
      <div className="offer-field wide"><span>Colours</span>
        <div className="offer-themes" role="radiogroup" aria-label="Colours">
          {THEMES.map((option) => <button type="button" role="radio" aria-checked={!colors && theme === option.value} key={option.value} className={!colors && theme === option.value ? 'active' : ''} onClick={() => { onColors(null); onTheme(option.value) }}><i data-offer-theme={option.value} aria-hidden="true">%</i>{option.label}</button>)}
          <button type="button" role="radio" aria-checked={Boolean(colors)} className={colors ? 'active' : ''} onClick={() => onColors(lastColors)}><i style={bannerVars(lastColors)} aria-hidden="true">%</i>My own colours</button>
        </div>
        {colors && (
          <div className="offer-colours">
            <label><input type="color" value={colors.background} onChange={(event) => onColors({ ...colors, background: event.target.value })} /><span>Background</span></label>
            <label><input type="color" value={colors.accent} onChange={(event) => onColors({ ...colors, accent: event.target.value })} /><span>Number and button</span></label>
          </div>
        )}
      </div>
      <div className="offer-field wide"><span>Banner picture</span>
        <div className="offer-banner-styles" role="radiogroup" aria-label="Banner picture">
          <button type="button" role="radio" aria-checked={bannerStyle === 'products'} className={bannerStyle === 'products' ? 'active' : ''} onClick={() => onBannerStyle('products')}><Images aria-hidden="true" /><strong>Moving products</strong><small>The products on sale swipe past by themselves, biggest discounts first.</small></button>
          <button type="button" role="radio" aria-checked={bannerStyle === 'photo'} className={bannerStyle === 'photo' ? 'active' : ''} onClick={() => onBannerStyle('photo')}><ImagePlus aria-hidden="true" /><strong>One photo</strong><small>Your own campaign photo, or the ready-made one.</small></button>
        </div>
        {bannerStyle === 'photo' && (
          <div className="offer-photo">
            <img src={photoUrl} alt="Banner now" />
            <div>
              <button type="button" className="admin-secondary" disabled={preparing} onClick={() => input.current?.click()}><Upload aria-hidden="true" />{preparing ? 'Preparing…' : isOwnPhoto ? 'Change photo' : 'Upload your photo'}</button>
              {isOwnPhoto && <button type="button" className="offer-link" onClick={() => onPhoto(null)}>Use the ready-made photo</button>}
              <small>Best: a landscape or square photo with the subject in the middle. It goes live when you save the offer.</small>
            </div>
            <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(event) => { void choose(event.target.files?.[0]); event.target.value = '' }} />
          </div>
        )}
      </div>
    </>
  )
}
