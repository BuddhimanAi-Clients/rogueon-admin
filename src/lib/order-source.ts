import type { OrderSource } from '../types/admin'

export const SOURCE_LABELS: Record<OrderSource, string> = { website: 'Website', instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok', whatsapp: 'WhatsApp', phone: 'Phone', other: 'Other' }
export type SocialSource = Exclude<OrderSource, 'website'>
export const SOCIAL_SOURCES: SocialSource[] = ['instagram', 'facebook', 'whatsapp', 'tiktok', 'phone', 'other']
