import type { Customer } from '../types/admin'
import { ApiError, apiRequest } from './api'

export type CustomerInput = { fullName: string; phone: string; email: string; dobCalendar: 'AD' | 'BS'; dob: { year: number; month: number; day: number } }

/** The server's rule (normalizeNepalPhone): a Nepal mobile number, with or without +977. */
export function nepalPhone(phone: string) {
  const compact = phone.trim().replace(/[\s().-]/g, '')
  const number = compact.startsWith('+977') ? compact.slice(4) : compact.startsWith('977') && compact.length === 13 ? compact.slice(3) : compact
  return /^9\d{9}$/.test(number) ? `+977${number}` : null
}
export const localPhone = (phone: string | null | undefined) => phone?.replace('+977', '') ?? ''

export const findCustomers = async (term: string) => (await apiRequest<{ data: Customer[] }>(`/api/v1/admin/customers?limit=6&sort=name_asc&search=${encodeURIComponent(term)}`)).data

/** Registers a customer. Someone already registered comes back as `known`, to be checked and picked. */
export async function registerCustomer(input: CustomerInput): Promise<{ customer: Pick<Customer, 'id' | 'fullName' | 'normalizedPhone'>; known: boolean }> {
  try {
    return { customer: (await apiRequest<{ data: Customer }>('/api/v1/admin/customers', { method: 'POST', body: JSON.stringify(input) })).data, known: false }
  } catch (error) {
    if (!(error instanceof ApiError) || error.code !== 'CUSTOMER_ALREADY_EXISTS') throw error
    const match = (await findCustomers(nepalPhone(input.phone) ?? input.phone))[0] ?? (await findCustomers(input.email))[0]
    if (!match) throw error
    return { customer: match, known: true }
  }
}
