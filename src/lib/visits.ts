export type VisitSource = 'meta_ad' | 'instagram' | 'facebook' | 'google' | 'direct' | 'other'
/** Whose visits a page follows. `ad` in the report always means the chosen audience. */
export type Audience = 'ads' | 'dm'
export type VisitDay = { key: string; ad: number; other: number }
export type VisitReport = {
  period: { from: string; to: string }
  /** When counting started; null until the first visit. */
  firstVisit: string | null
  visits: { total: number; ad: number }
  ad: { productViews: number; addToBag: number; checkout: number; orders: number; orderValue: number; paidOrders: number; paidValue: number }
  series: VisitDay[]
  sources: Array<{ source: VisitSource; visits: number }>
  products: Array<{ productId: string; name: string; category: string; views: number; bags: number; sold: number }>
  orders: Array<{ id: string; orderNumber: string; createdAt: string; value: number; paid: boolean; items: string[] }>
}

export type AudienceText = { title: string; intro: string; empty: string; from: string; inSentence: string; visitors: string; note: string }
export const AUDIENCES: Record<Audience, AudienceText> = {
  ads: {
    title: 'AD VISITS',
    intro: 'Who came to the website from your Facebook and Instagram ads, and what they did.',
    empty: 'No visits from an ad in this period.',
    from: 'From ads',
    inSentence: 'from ads',
    visitors: 'ad visitors',
    note: 'An ad visit is someone who tapped an ad, or came back in the same browser within 7 days of tapping it. Orders placed in Instagram chat or in the shop are not counted here. Meta counts differently, so its own numbers will not match exactly.',
  },
  dm: {
    title: 'INSTAGRAM DM VISITS',
    intro: 'Who came to the website from the links in your Instagram messages, and what they did.',
    empty: 'No visits from a message link in this period.',
    from: 'From DMs',
    inSentence: 'from DMs',
    visitors: 'DM visitors',
    note: 'Only the links rogueon.store/sale and rogueon.store/new are counted, from the moment someone opens one until they leave the website. If they come back later by themselves, or order by sending a screenshot in chat, it is not counted here. It cannot show which person tapped.',
  },
}

export const SOURCE_LABELS: Record<VisitSource, string> = {
  meta_ad: 'Your Meta ad',
  instagram: 'Instagram (not the ad)',
  facebook: 'Facebook (not the ad)',
  google: 'Google',
  direct: 'Typed or saved link',
  other: 'Other websites',
}
