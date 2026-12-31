import { apiRequest } from './api'

export const API = '/api/v1/admin/purchasing'

export type OrderStatus = 'draft' | 'ordered' | 'partially_received' | 'received' | 'closed' | 'cancelled'
export type ReturnSource = 'rejected' | 'stock'
export type ReturnReason = 'defective' | 'damaged_in_transit' | 'wrong_item' | 'wrong_size_or_colour' | 'excess' | 'other'
export type Resolution = 'pending' | 'replacement' | 'credit' | 'written_off'
export type PaymentMethod = 'cash' | 'bank_transfer' | 'qr' | 'cheque' | 'other'

export type Supplier = {
  id: string; name: string; contactPerson: string | null; phone: string | null; email: string | null; address: string | null; notes: string | null; isActive: boolean
  orderCount?: number; openOrderCount?: number; billed?: string; paid?: string; balance?: string; costMissing?: boolean
}

export type Totals = {
  orderedQty: number; acceptedQty: number; rejectedQty: number; heldRejectedQty: number; returnedFromStockQty: number; outstandingQty: number; overQty: number
  goodsValue: string; extraCosts: string; orderValue: string; billed: string
  /** Ordered units with no cost entered yet. Missing until the server is updated. */
  unpricedQty?: number
}

export type OrderSummary = {
  id: string; poNumber: string; status: OrderStatus; supplier: { id: string; name: string }; supplierReference: string | null
  orderDate: string; expectedDate: string | null; overdue: boolean; lineCount: number; totals: Totals; createdAt: string
}

export type OrderLine = {
  id: string; variantId: string; unitCost: string | null; landedUnitCost: string | null
  orderedQty: number; acceptedQty: number; rejectedQty: number; heldRejectedQty: number; returnedFromStockQty: number; outstandingQty: number; overQty: number
  variant: { id: string; sku: string; size: string; color: string; price: string; stockQty: number; archivedAt: string | null; imageUrl: string | null; product: { id: string; name: string; status: string } }
}

type LineRef = { variantId: string; productName: string; sku: string; size: string; color: string } | null
export type Receipt = {
  id: string; receiptNumber: string; receivedAt: string; deliveryReference: string | null; notes: string | null; voidedAt: string | null; voidReason: string | null
  receivedBy: { id: string; name: string } | null
  items: Array<{ id: string; purchaseOrderItemId: string; acceptedQty: number; rejectedQty: number; rejectReason: string | null; line: LineRef }>
}
export type OrderReturn = {
  id: string; returnNumber: string; source: ReturnSource; reason: ReturnReason; resolution: Resolution; returnedAt: string; notes: string | null
  resolutionNote: string | null; cancelledAt: string | null; value: string | null
  items: Array<{ id: string; qty: number; unitCost: string | null; purchaseOrderItemId: string | null; line: LineRef }>
}
export type Payment = {
  id: string; supplierId: string; purchaseOrderId: string | null; kind: 'payment' | 'refund'; amount: string; method: PaymentMethod; paidAt: string
  reference: string | null; notes: string | null; supplier?: { id: string; name: string }; purchaseOrder?: { id: string; poNumber: string } | null
}

export type OrderDetail = OrderSummary & {
  supplier: Supplier; freightCost: string; dutyCost: string; otherCost: string; notes: string | null; createdBy: { id: string; name: string } | null
  placedAt: string | null; closedAt: string | null; closeReason: string | null; cancelledAt: string | null; paid: string; balance: string; costMissing?: boolean
  items: OrderLine[]; receipts: Receipt[]; returns: OrderReturn[]; payments: Payment[]
}

export type ReturnRow = Omit<OrderReturn, 'items'> & {
  supplier: { id: string; name: string }; purchaseOrder: { id: string; poNumber: string } | null
  items: Array<{ id: string; qty: number; unitCost: string | null; purchaseOrderItemId: string | null; variant: { id: string; sku: string; size: string; color: string; imageUrl: string | null; product: { id: string; name: string } } }>
}

export type CatalogVariant = { id: string; sku: string; size: string; color: string; price: string; stockQty: number; imageUrl: string | null; lastUnitCost: string | null }
export type CatalogProduct = { id: string; name: string; status: string; category: string; imageUrl: string | null; variants: CatalogVariant[] }

export type Overview = {
  year: number; purchasedThisYear: string; unitsReceivedThisYear: number; months: Array<{ month: number; value: string; units: number }>
  openOrders: number; draftOrders: number; unitsOnOrder: number; valueOnOrder: string; overdueOrders: OrderSummary[]
  owedToSuppliers: string; creditWithSuppliers: string; rejectedAwaitingReturn: number; pendingReturns: number; costMissing?: boolean
  suppliers: Array<{ id: string; name: string; isActive: boolean; orders: number; unitsDelivered: number; faultyUnits: number; defectRate: number | null; averageLeadDays: number | null; balance: string; costMissing?: boolean }>
}

export const STATUS_LABEL: Record<OrderStatus, string> = {
  draft: 'Draft', ordered: 'Ordered', partially_received: 'Part received', received: 'Received', closed: 'Closed', cancelled: 'Cancelled',
}
export const STATUS_STYLE: Record<OrderStatus, string> = {
  draft: 'draft', ordered: 'confirmed', partially_received: 'warning', received: 'active', closed: 'neutral', cancelled: 'cancelled',
}
export const REASON_LABEL: Record<ReturnReason, string> = {
  defective: 'Defective', damaged_in_transit: 'Damaged in transit', wrong_item: 'Wrong item', wrong_size_or_colour: 'Wrong size or colour', excess: 'Extra units', other: 'Other',
}
export const RESOLUTION_LABEL: Record<Resolution, string> = {
  pending: 'Waiting on factory', replacement: 'Factory replacing', credit: 'Credited / refunded', written_off: 'Written off',
}
export const RESOLUTION_HELP: Record<Resolution, string> = {
  pending: 'Sent back, no answer from the factory yet.',
  replacement: 'The factory will send new units. Receive them on the order as a normal delivery.',
  credit: 'The factory will not charge for them, or pays the money back. Record any cash refund under Payments.',
  written_off: 'The factory refuses. You keep paying for them; it is a loss.',
}
export const RESOLUTION_STYLE: Record<Resolution, string> = { pending: 'warning', replacement: 'confirmed', credit: 'active', written_off: 'cancelled' }
export const METHOD_LABEL: Record<PaymentMethod, string> = { cash: 'Cash', bank_transfer: 'Bank transfer', qr: 'QR / wallet', cheque: 'Cheque', other: 'Other' }

const rupees = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 })
export const npr = (value: string | number | null | undefined) => `Rs. ${rupees.format(Number(value ?? 0))}`
/** An order's value, saying so when some costs are not entered instead of showing a wrong total. */
export const orderValue = (totals: Totals) => {
  if (!totals.unpricedQty) return npr(totals.orderValue)
  return Number(totals.orderValue) > 0 ? `${npr(totals.orderValue)} + cost not added` : 'Cost not added'
}
/** Dates read in Nepal time wherever the admin's computer is. Plain yyyy-mm-dd dates are calendar days and are not shifted. */
export const day = (value: string | null | undefined) => {
  if (!value) return '—'
  const plain = value.length === 10
  return new Date(plain ? `${value}T00:00:00Z` : value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: plain ? 'UTC' : 'Asia/Kathmandu' })
}
/** Today in Nepal, as yyyy-mm-dd. */
export const todayIso = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kathmandu' }).format(new Date())

export const sizeOrder = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '2XL', 'XXXL', '3XL', '4XL', '5XL']
export const sizeRank = (size: string) => { const rank = sizeOrder.indexOf(size.trim().toUpperCase()); return rank < 0 ? sizeOrder.length : rank }
export const bySize = (a: string, b: string) => sizeRank(a) - sizeRank(b) || a.localeCompare(b, undefined, { numeric: true })

export const getOrder = async (id: string) => (await apiRequest<{ data: OrderDetail }>(`${API}/orders/${id}`)).data
export const getSuppliers = async () => (await apiRequest<{ data: Supplier[] }>(`${API}/suppliers`)).data

export const KEYS = {
  overview: ['purchasing', 'overview'],
  suppliers: ['purchasing', 'suppliers'],
  orders: ['purchasing', 'orders'],
  order: (id: string) => ['purchasing', 'order', id],
  returns: ['purchasing', 'returns'],
  payments: ['purchasing', 'payments'],
}
