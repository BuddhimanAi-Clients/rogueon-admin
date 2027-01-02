import { API_BASE_URL, ApiError } from './api'

export type Group = { productId: string | null; name: string; category: string; status: string; units: number; soldWeb: number; soldPos: number; netSales: number; cost: number; grossProfit: number; margin: number | null; share: number | null; stockNow: number; received: number; variants: number; costMissing: number; sellThrough: number | null; coverDays: number | null; lastSold: string | null }
export type AttentionItem = { variantId: string; productId: string; product: string; category: string; sku: string; color: string; size: string; stockNow: number; sold: number; perDay: number; coverDays: number | null; runsOutOn: string | null; reorder: number; netSales: number; stockRetailValue: number }
export type Point = { key: string; web: number; pos: number; total: number; profit: number; units: number; transactions: number }
export type ReportOverview = {
  period: { from: string; to: string; days: number; elapsedDays: number }
  previousPeriod: { from: string; to: string; summary: { netSales: number; grossProfit: number; margin: number | null; units: number; transactions: number; averageOrder: number; costCoverage: number | null } }
  summary: {
    netSales: number; units: number; cost: number; grossProfit: number; margin: number | null; webSales: number; posSales: number; webUnits: number; posUnits: number; webOrders: number; posTickets: number
    transactions: number; averageOrder: number; unitsPerTransaction: number; averagePerDay: number; shippingCharged: number; costCoverage: number | null; salesWithoutCost: number
    discounts: { offers: number; member: number; manual: number; total: number }
    giveaways: { tickets: number; units: number; retailValue: number; cost: number; deliveryFee?: number }
    purchases: { units: number; rejected: number; value: number; paidToSuppliers: number; unitsWithoutCost?: number }
    stock: { units: number; retailValue: number; costValue: number; unitsWithoutCost: number }
    refunds: { count: number; amount: number }
    /** Missing from a server that has not been updated yet. */
    returns?: { count: number; units: number; value: number; replacements: number; replacedValue: number; courierCost: number }
    cancelled: { count: number; value: number }
    customers: { buyers: number; newProfiles: number }
    bestDay: Point | null
  }
  series: { unit: 'day' | 'month'; points: Point[] }
  weekdays: Array<{ day: string; netSales: number; transactions: number }>
  payments: Array<{ label: string; amount: number }>
  /** Missing from a server that has not been updated yet. */
  orderSources?: Array<{ source: string; orders: number; units: number; netSales: number }>
  products: Group[]
  categories: Group[]
  staff: Array<{ name: string; tickets: number; units: number; netSales: number; averageTicket: number; discounts: number; prTickets: number; prUnits: number }>
  customers: Array<{ name: string; phone: string; orders: number; units: number; netSales: number; channels: string; lastPurchase: string }>
  attention: Record<'runningOut' | 'soldOut' | 'notSelling' | 'costMissing', { count: number; items: AttentionItem[] }>
  settings: { coverTargetDays: number; runningOutDays: number }
}

/** Longest period one report covers: three years. */
export const MAX_PERIOD_DAYS = 1100
const SHOP_TIMEZONE = 'Asia/Kathmandu'
const iso = (date: Date) => date.toISOString().slice(0, 10)
/** Today's date in Nepal, whatever the device's time zone. */
export function shopToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: SHOP_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}
export const shiftDays = (day: string, days: number) => iso(new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000))
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1

export const PRESETS = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: '7d', label: 'Last 7 days' },
  { id: '30d', label: 'Last 30 days' },
  { id: 'month', label: 'This month' },
  { id: 'last-month', label: 'Last month' },
  { id: 'year', label: 'This year' },
  { id: '12m', label: 'Last 12 months' },
] as const
export type PresetId = (typeof PRESETS)[number]['id']

export function presetRange(id: PresetId, today = shopToday()) {
  const year = today.slice(0, 4)
  const firstOfMonth = `${today.slice(0, 7)}-01`
  switch (id) {
    case 'today': return { from: today, to: today }
    case 'yesterday': { const day = shiftDays(today, -1); return { from: day, to: day } }
    case '7d': return { from: shiftDays(today, -6), to: today }
    case '30d': return { from: shiftDays(today, -29), to: today }
    case 'month': return { from: firstOfMonth, to: today }
    case 'last-month': { const end = shiftDays(firstOfMonth, -1); return { from: `${end.slice(0, 7)}-01`, to: end } }
    case 'year': return { from: `${year}-01-01`, to: today }
    case '12m': return { from: shiftDays(today, -364), to: today }
  }
}

export function matchPreset(from: string, to: string): PresetId | null {
  return PRESETS.find((preset) => { const range = presetRange(preset.id); return range?.from === from && range.to === to })?.id ?? null
}

const longDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const shortDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const monthName = new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })
export const formatDay = (day: string, withYear = true) => (withYear ? longDate : shortDate).format(new Date(`${day}T00:00:00Z`))
export const formatMonth = (key: string) => monthName.format(new Date(`${key}-01T00:00:00Z`))
export function periodLabel(from: string, to: string) {
  if (from === to) return formatDay(from)
  const sameYear = from.slice(0, 4) === to.slice(0, 4)
  return `${formatDay(from, !sameYear)} – ${formatDay(to)}`
}

const rupee = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 })
export const rs = (value: number) => `Rs ${rupee.format(Math.round(value))}`
/** Short money for tight spaces: Rs 1.2L, Rs 45K. */
export function rsShort(value: number) {
  const abs = Math.abs(value)
  if (abs >= 10_000_000) return `Rs ${(value / 10_000_000).toFixed(abs >= 100_000_000 ? 0 : 1)}Cr`
  if (abs >= 100_000) return `Rs ${(value / 100_000).toFixed(abs >= 1_000_000 ? 0 : 1)}L`
  if (abs >= 1_000) return `Rs ${(value / 1_000).toFixed(abs >= 10_000 ? 0 : 1)}K`
  return `Rs ${Math.round(value)}`
}
export const count = (value: number) => rupee.format(value)
export const percent = (value: number | null, digits = 0) => (value === null ? '–' : `${(value * 100).toFixed(digits)}%`)

/** Change against the period before: null when there is nothing to compare with. */
export function change(now: number | null, before: number | null) {
  if (now === null || before === null) return null
  if (before === 0) return now === 0 ? 0 : null
  return (now - before) / Math.abs(before)
}

export async function downloadReport(from: string, to: string) {
  let response: Response
  try { response = await fetch(`${API_BASE_URL}/api/v1/admin/reports/export?from=${from}&to=${to}`, { credentials: 'include' }) } catch { throw new ApiError(0) }
  if (!response.ok) throw new ApiError(response.status, await response.json().catch(() => ({})))
  const blob = await response.blob()
  const name = /filename="([^"]+)"/.exec(response.headers.get('content-disposition') ?? '')?.[1] ?? `rogueon-report-${from}-to-${to}.xlsx`
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
