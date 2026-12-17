import { apiRequest } from './api'

/** One piece of storefront wording, as the server describes it. */
export type SiteText = {
  key: string
  group: string
  label: string
  where: string
  fallback: string
  maxLength: number
  maxLines: number
  /** The admin's wording, or null while the website's own is used. */
  value: string | null
}

export const TEXTS_KEY = ['site-texts']
export const listTexts = async () => (await apiRequest<{ data: SiteText[] }>('/api/v1/admin/site-texts')).data
export const saveText = async (key: string, value: string) => (await apiRequest<{ data: SiteText }>(`/api/v1/admin/site-texts/${encodeURIComponent(key)}`, { method: 'PUT', body: JSON.stringify({ value }) })).data
export const resetText = async (key: string) => (await apiRequest<{ data: SiteText }>(`/api/v1/admin/site-texts/${encodeURIComponent(key)}`, { method: 'DELETE' })).data

/** What the website shows for a text right now. */
export const shown = (text: SiteText) => text.value ?? text.fallback

/** Tidies typed text the way the server does, so mistakes show while typing. Returns the problem, or null. */
export function problemWith(text: SiteText, raw: string): string | null {
  const lines = raw.replace(/\r\n?/g, '\n').split('\n').map((line) => line.trim())
  while (lines.length > 0 && lines[0] === '') lines.shift()
  while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
  if (lines.length === 0) return 'Write something, or use “Use the original”.'
  if (lines.length > text.maxLines) return text.maxLines === 1 ? 'This is a single line. Remove the line break.' : `This can have at most ${text.maxLines} lines.`
  if (lines.some((line) => line === '')) return 'Remove the empty line in the middle.'
  if (lines.join('').length > text.maxLength) return `Too long by ${lines.join('').length - text.maxLength} characters.`
  return null
}

/** The wording as it will be saved. */
export const tidy = (raw: string) => raw.replace(/\r\n?/g, '\n').split('\n').map((line) => line.replace(/[ \t]+/g, ' ').trim()).join('\n').replace(/^\n+|\n+$/g, '')

/** How a text looks on the website, so the mock-up and the preview in the editor match it. */
export type Look = { kind: 'bar' | 'headline' | 'big' | 'eyebrow' | 'body' | 'strong' | 'small' | 'button' | 'link'; dark: boolean }

export function lookOf(key: string): Look {
  const dark = key.startsWith('bar.') || key.startsWith('footer.') || key.startsWith('home.film.') || key.startsWith('home.story.') || key.startsWith('home.hero.')
  if (key.startsWith('bar.')) return { kind: 'bar', dark }
  if (key === 'home.hero.title') return { kind: 'big', dark }
  if (key === 'home.hero.cta') return { kind: 'button', dark: true }
  if (key === 'footer.note') return { kind: 'small', dark }
  if (key.endsWith('.eyebrow')) return { kind: 'eyebrow', dark }
  if (key.endsWith('.title') && key.startsWith('usp.')) return { kind: 'strong', dark }
  if (key.endsWith('.title') || key.endsWith('.titlePhone')) return { kind: 'headline', dark }
  if (key.startsWith('usp.')) return { kind: 'small', dark }
  if (key.endsWith('.link')) return { kind: 'link', dark }
  if (key.endsWith('.button')) return { kind: 'button', dark: key.startsWith('home.story.') }
  return { kind: 'body', dark }
}

/** The hero headline puts every word on its own line. */
export function displayed(key: string, text: string) {
  return key === 'home.hero.title' ? text.trim().split(/\s+/).join('\n') : text
}
