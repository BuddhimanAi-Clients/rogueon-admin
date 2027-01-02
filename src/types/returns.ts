import type { AdminOrder } from './admin'

export type ReturnPlace = 'awaiting' | 'good' | 'damaged' | 'missing'
export type ReturnReason = 'wrong_size' | 'other_product' | 'not_wanted' | 'damaged' | 'wrong_item' | 'missing_item' | 'other'
export type Side = 'customer' | 'store'

/** Some items of a finished order or shop sale that came back, and what was given instead. */
export type OrderReturn = {
  id: string; returnNumber: string; reason: ReturnReason; fault: Side; note: string | null
  creditAmount: string; goodsAmount: string; deliveryCost: string; deliveryCharge: string; courierRefund: string
  /** Above 0 the customer pays it, below 0 the store gives it back. */
  balance: string; collectByCourier: boolean
  settledAt: string | null; settledMethod: 'cash' | 'qr' | null; settledNote: string | null; settledByName: string | null
  createdByName: string; createdAt: string; cancelledAt: string | null; cancelledByName: string | null
  order: { id: string; orderNumber: string; guestName: string | null; guestPhone: string | null } | null
  posSale: { id: string; saleNumber: string; walkInName: string | null; walkInPhone: string | null; customerProfile: { fullName: string; normalizedPhone: string | null } | null } | null
  replacementOrder: { id: string; orderNumber: string; status: AdminOrder['status']; shippingDeliveryType: string; items: Array<{ id: string; productName: string; variantSize: string; variantColor: string; qty: number }> } | null
  items: Array<{ id: string; productName: string; productImageUrl: string | null; variantSize: string; variantColor: string; qty: number; awaitingQty: number; goodQty: number; damagedQty: number; missingQty: number }>
  state: { cancelled: boolean; cameBack: boolean; awaiting: number; money: 'none' | 'customer_pays' | 'store_pays' | 'courier' | 'done'; open: boolean; canSettle: boolean; canUnsettle: boolean; canCancel: boolean; canPlace: boolean }
}

/** On a replacement order: the return it belongs to. */
export type ReplacementFor = { id: string; returnNumber?: string; balance?: string; collectByCourier?: boolean; settledAt?: string | null; order?: { id: string; orderNumber: string } | null; posSale?: { id: string; saleNumber: string } | null }

export type ReturnSource = {
  number: string; customer: { name: string | null; phone: string | null; address: string | null; branch: string | null }; problem: string | null
  items: Array<{ id: string; variantId: string; productName: string; productImageUrl: string | null; variantSize: string; variantColor: string; qty: number; left: number; price: string; unitValue: string }>
}
export type ReturnPreview = {
  credit: string; subtotal: string; discount: string; goodsAmount: string; deliveryKnown: boolean; deliveryCost: string; deliveryCharge: string; courierRefund: string; balance: string
  newItems: Array<{ variantId: string; lineTotal: string; sameProduct: boolean; saleName: string | null; stockQty: number }>; problems: string[]
}
