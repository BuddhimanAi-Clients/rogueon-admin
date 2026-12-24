import { ApiError, apiRequest } from './api'

const STORE_URL = (import.meta.env.VITE_STORE_URL ?? 'https://www.rogueon.store').replace(/\/$/, '')

/** Every photo and video an admin can replace. `id` matches the backend's slot names. */
export type PhotoSlot = {
  id: string
  video?: boolean
  name: string
  where: string
  /** The shape it has on the website, width / height. */
  ratio: number
  best: string
  builtIn: string
}

const slot = (id: string, name: string, where: string, ratio: number, best: string, path: string): PhotoSlot => ({ id, name, where, ratio, best, builtIn: `${STORE_URL}${path}` })
const video = (id: string, name: string, where: string, ratio: number, best: string, path: string): PhotoSlot => ({ ...slot(id, name, where, ratio, best, path), video: true })
const street = (n: number, file: string) => slot(`home-street-${n}`, `Street photo ${n}`, `Home page, “Seen on the street”, photo ${n} of 6 counting from the left.`, 1, 'Square photo', `/media/look/${file}.jpg`)

export const SLOTS = {
  heroVideo: video('home-hero-video', 'Top video', 'Home page, very top. Plays by itself, muted, on a loop, on phones and computers.', 9 / 16, 'Tall video (9:16), 10 to 25 seconds', '/media/film/hero-film.mp4'),
  filmPreviewVideo: video('home-film-preview-video', 'Second video', 'Home page, campaign film section. Plays by itself, muted, on a loop.', 9 / 16, 'Tall video (9:16), 10 to 25 seconds', '/media/film/hero-film.mp4'),
  filmVideo: video('home-film-video', 'Full film', 'Opens full screen when someone taps the second video. Plays muted, on a loop.', 9 / 16, 'Tall video (9:16)', '/media/film/campaign-film.mp4'),
  heroPoster: slot('home-hero-poster', 'Top video still', 'Home page, very top. Shows for a moment while the top video loads, and instead of it on data saver.', 9 / 16, 'Tall photo (9:16)', '/media/film/hero-film.jpg'),
  heroBackdrop: slot('home-hero-backdrop', 'Top blurred background', 'Home page, very top, on computers only. The blurred colour behind the headline.', 16 / 9, 'Wide photo. It is blurred heavily', '/media/film/hero-ambient.jpg'),
  filmPoster: slot('home-film-poster', 'Campaign film still', 'Home page, campaign film section. Shows until the film starts playing.', 9 / 16, 'Tall photo (9:16)', '/media/film/campaign-film.jpg'),
  lookbookMain: slot('home-lookbook-main', 'Lookbook, big photo', 'Home page, Lookbook section, the large photo next to “Worn in. Not worn out.”', 4 / 5, 'Upright photo (4:5)', '/media/look/6832.jpg'),
  lookbookLeft: slot('home-lookbook-left', 'Lookbook, small left', 'Home page, Lookbook section, left of the two small photos under the text.', 3 / 4, 'Upright photo (3:4)', '/media/look/6624.jpg'),
  lookbookRight: slot('home-lookbook-right', 'Lookbook, small right', 'Home page, Lookbook section, right of the two small photos under the text.', 3 / 4, 'Upright photo (3:4)', '/media/look/7108.jpg'),
  story: slot('home-story', 'Brand story photo', 'Home page, the dark “Not made to blend in.” section.', 4 / 5, 'Upright photo (4:5)', '/media/look/7107.jpg'),
  street: [street(1, '4371'), street(2, '5158'), street(3, '6527'), street(4, '7105'), street(5, '6077'), street(6, '5439')],
  sale: [
    slot('sale-classic', 'Classic sale banner', 'For offers with One photo as banner and no photo of their own, in the Classic colours.', 4 / 3, 'Landscape or upright, subject in the middle', '/media/sale/classic.jpg'),
    slot('sale-dashain', 'Dashain sale banner', 'For offers with One photo as banner and no photo of their own, in the Dashain colours.', 4 / 3, 'Landscape or upright, subject in the middle', '/media/sale/dashain.jpg'),
    slot('sale-festive', 'Festive sale banner', 'For offers with One photo as banner and no photo of their own, in the Festive colours.', 4 / 3, 'Landscape or upright, subject in the middle', '/media/sale/festive.jpg'),
    slot('sale-midnight', 'Midnight sale banner', 'For offers with One photo as banner and no photo of their own, in the Midnight colours.', 4 / 3, 'Landscape or upright, subject in the middle', '/media/sale/midnight.jpg'),
  ],
  auth: slot('auth-photo', 'Sign-in photo', 'The photo beside the form on the customer Sign in and Create account pages.', 4 / 5, 'Upright photo (4:5)', '/media/look/7108.jpg'),
  share: slot('share-preview', 'Link preview', 'The picture people see when your website link is shared on WhatsApp, Instagram DMs or Facebook. Apps remember old previews for a while.', 1200 / 630, 'Wide photo (1200 × 630)', '/og/store.jpg'),
}

export type PhotoMap = Record<string, string>
export const PHOTOS_KEY = ['site-images']
export const listPhotos = async () => (await apiRequest<{ data: PhotoMap }>('/api/v1/admin/site-images')).data
export const resetPhoto = (id: string) => apiRequest(`/api/v1/admin/site-images/${id}`, { method: 'DELETE' })
export function publishPhoto(id: string, file: File) {
  const body = new FormData()
  body.append('image', file)
  return apiRequest(`/api/v1/admin/site-images/${id}`, { method: 'PUT', body })
}

export const MAX_VIDEO_MB = 500
export const VIDEO_ACCEPT = '.mov,.mp4,.m4v,.webm,video/quicktime,video/mp4,video/webm'

/** Checks a picked video before it is uploaded. Whether this browser can play it does not matter: the server converts it. */
export async function checkVideo(file: File): Promise<File> {
  if (!/\.(mov|mp4|m4v|webm)$/i.test(file.name)) throw new Error('Choose a MOV, MP4 or WebM video.')
  if (file.size > MAX_VIDEO_MB * 1024 * 1024) throw new Error(`That video is ${Math.ceil(file.size / 1024 / 1024)} MB. The limit is ${MAX_VIDEO_MB} MB: trim it or export it at 1080p and try again.`)
  return file
}

export type VideoProgress = { step: 'uploading'; percent: number } | { step: 'converting' }
type VideoStatus = { status: 'uploading' | 'processing' | 'done' | 'failed'; error?: string }

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** A dropped connection or a busy moment is retried; a real answer from the server is not. */
async function patiently<T>(request: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try { return await request() } catch (error) {
      const retryable = error instanceof ApiError && (error.status === 0 || error.status === 502 || error.status === 503 || error.status === 504)
      if (!retryable || attempt >= 5) throw error
      await wait(attempt * 1500)
    }
  }
}

/** Sends the video in pieces, then waits while the server converts it and puts it on the website. */
export async function publishVideo(id: string, file: File, onProgress: (progress: VideoProgress) => void) {
  const base = '/api/v1/admin/site-images'
  onProgress({ step: 'uploading', percent: 0 })
  const { data } = await apiRequest<{ data: { id: string; chunkSize: number } }>(`${base}/${id}/video-uploads`, { method: 'POST', body: JSON.stringify({ size: file.size }) })
  for (let index = 0, offset = 0; offset < file.size; index += 1, offset += data.chunkSize) {
    const chunk = file.slice(offset, offset + data.chunkSize)
    await patiently(() => apiRequest(`${base}/video-uploads/${data.id}/chunks/${index}`, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: chunk }))
    onProgress({ step: 'uploading', percent: Math.round((Math.min(offset + data.chunkSize, file.size) / file.size) * 100) })
  }
  onProgress({ step: 'converting' })
  let state = (await patiently(() => apiRequest<{ data: VideoStatus }>(`${base}/video-uploads/${data.id}/finish`, { method: 'POST' }))).data
  while (state.status === 'processing') {
    await wait(2500)
    state = (await patiently(() => apiRequest<{ data: VideoStatus }>(`${base}/video-uploads/${data.id}`))).data
  }
  if (state.status !== 'done') throw new Error(state.error ?? 'That video could not be published. Please try again.')
}

/**
 * Turns whatever was picked (often a 10 MB phone photo) into a web-sized JPEG,
 * at most 2000px on the long side, so the storefront stays fast.
 */
export async function prepareForWeb(file: File): Promise<File> {
  let bitmap: ImageBitmap
  try { bitmap = await createImageBitmap(file) } catch { throw new Error('That file could not be opened as a photo. Use a JPG, PNG or WebP.') }
  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('This browser could not prepare the photo.')
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.imageSmoothingQuality = 'high'
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.86))
  if (!blob) throw new Error('This browser could not prepare the photo.')
  return new File([blob], 'photo.jpg', { type: 'image/jpeg' })
}
