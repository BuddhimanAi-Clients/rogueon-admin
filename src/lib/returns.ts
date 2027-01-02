import type { OrderReturn, ReturnPlace, ReturnReason, Side } from '../types/returns'

/** Why something came back, and whose mistake it usually is. */
export const REASONS: Array<{ id: ReturnReason; label: string; fault: Side }> = [
  { id: 'wrong_size', label: 'Wrong size', fault: 'customer' },
  { id: 'other_product', label: 'Wants another product', fault: 'customer' },
  { id: 'not_wanted', label: 'Does not want it', fault: 'customer' },
  { id: 'damaged', label: 'Damaged or faulty', fault: 'store' },
  { id: 'wrong_item', label: 'We sent the wrong item', fault: 'store' },
  { id: 'missing_item', label: 'Item was missing', fault: 'store' },
  { id: 'other', label: 'Other', fault: 'customer' },
]
export const reasonLabel = (id: ReturnReason) => REASONS.find((reason) => reason.id === id)?.label ?? id

/** Where a returned piece is. Only good ones go back into stock. */
export const PLACES: Array<{ id: ReturnPlace; label: string }> = [
  { id: 'awaiting', label: 'Not here yet' },
  { id: 'good', label: 'Here, good: back in stock' },
  { id: 'damaged', label: 'Here, damaged' },
  { id: 'missing', label: 'Will not come back' },
]
export const rupees = (value: number | string) => `Rs. ${Math.abs(Number(value)).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`

/** True while the customer still has to pay for this replacement, so it must not leave the store. */
export const replacementUnpaid = (link: { balance?: string; collectByCourier?: boolean; settledAt?: string | null } | null | undefined) => Boolean(link && Number(link.balance ?? 0) > 0 && !link.collectByCourier && !link.settledAt)

/** True while a piece of the purchase was not returned yet. */
export function canReturnMore(items: Array<{ qty: number }> | undefined, returns: OrderReturn[]) {
  const sum = (lines: Array<{ qty: number }>) => lines.reduce((total, line) => total + line.qty, 0)
  return sum(items ?? []) > sum(returns.filter((item) => !item.state.cancelled).flatMap((item) => item.items))
}
