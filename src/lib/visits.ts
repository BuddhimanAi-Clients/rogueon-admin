export type VisitSource = 'meta_ad' | 'instagram' | 'facebook' | 'google' | 'direct' | 'other'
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

export const SOURCE_LABELS: Record<VisitSource, string> = {
  meta_ad: 'Your Meta ad',
  instagram: 'Instagram (not the ad)',
  facebook: 'Facebook (not the ad)',
  google: 'Google',
  direct: 'Typed or saved link',
  other: 'Other websites',
}
