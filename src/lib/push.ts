import { useSyncExternalStore } from 'react'
import { apiRequest } from './api'

/**
 * Order alerts on this device.
 * install: an iPhone or iPad in the browser, where Apple allows alerts only for the Home Screen app.
 */
export type PushState = 'loading' | 'unsupported' | 'install' | 'blocked' | 'off' | 'on'

const PATH = '/api/v1/admin/notifications/push'
const WANTED = 'rogueon-admin-alerts-on'
let state: PushState = 'loading'
const listeners = new Set<() => void>()
function set(next: PushState) { if (next === state) return; state = next; listeners.forEach((listener) => listener()) }
export function usePushState() {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener) } }, () => state)
}

// An iPad says it is a Mac; only the touch screen gives it away.
const isApple = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
const canPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

const publicKey = async () => (await apiRequest<{ data: { publicKey: string } }>(PATH)).data.publicKey
const bytes = (key: string) => Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(key.length / 4) * 4, '=')), (letter) => letter.charCodeAt(0))
const sameKey = (current: ArrayBuffer | null | undefined, wanted: Uint8Array) => Boolean(current) && new Uint8Array(current!).join() === wanted.join()

async function currentSubscription() {
  const registration = await navigator.serviceWorker.getRegistration()
  return registration?.pushManager.getSubscription() ?? null
}

async function connect() {
  const registration = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) => { window.setTimeout(() => reject(new Error('The app is still getting ready. Reload the page and try again.')), 8000) }),
  ])
  const key = bytes(await publicKey())
  let subscription = await registration.pushManager.getSubscription()
  if (subscription && !sameKey(subscription.options.applicationServerKey, key)) { await subscription.unsubscribe(); subscription = null }
  subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
  try {
    await apiRequest(PATH, { method: 'PUT', body: JSON.stringify(subscription.toJSON()) })
  } catch (error) {
    // Never look switched on when the server does not know this device.
    await subscription.unsubscribe().catch(() => undefined)
    throw error
  }
}

/** Reads where this device stands and, when alerts are on, tells the server it is still here. */
export async function checkPush() {
  if (!canPush()) return set(isApple() && !isInstalled() ? 'install' : 'unsupported')
  if (Notification.permission === 'denied') return set('blocked')
  const subscription = await currentSubscription().catch(() => null)
  if (Notification.permission !== 'granted') return set('off')
  if (!subscription) {
    // Phones sometimes drop the connection by themselves: rejoin, unless it was switched off here.
    if (!localStorage.getItem(WANTED)) return set('off')
    return connect().then(() => set('on'), () => set('off'))
  }
  set('on')
  try {
    if (sameKey(subscription.options.applicationServerKey, bytes(await publicKey()))) await apiRequest(PATH, { method: 'PUT', body: JSON.stringify(subscription.toJSON()) })
    else await connect()
  } catch { /* Offline or the server is restarting: the next visit repeats this. */ }
}

/** Must be called straight from a tap: iPhones ignore the question otherwise. */
export async function turnOnPush() {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') {
    set(permission === 'denied' ? 'blocked' : 'off')
    throw new Error(permission === 'denied' ? 'Alerts are blocked for this app in your browser settings.' : 'Alerts were not allowed, so nothing changed.')
  }
  try {
    await connect()
  } catch (error) {
    set('off')
    if (error instanceof DOMException) throw new Error('This browser could not connect to its alert service. Try Chrome, Edge or Safari.', { cause: error })
    throw error
  }
  localStorage.setItem(WANTED, '1')
  set('on')
}

export async function turnOffPush() {
  localStorage.removeItem(WANTED)
  if (!canPush()) return
  const subscription = await currentSubscription().catch(() => null)
  if (subscription) {
    await apiRequest(PATH, { method: 'DELETE', body: JSON.stringify({ endpoint: subscription.endpoint }) }).catch(() => undefined)
    await subscription.unsubscribe().catch(() => undefined)
  }
  await navigator.clearAppBadge?.().catch(() => undefined)
  if (state === 'on') set('off')
}

export async function testPush() {
  const subscription = await currentSubscription()
  if (!subscription) throw new Error('Alerts are not on for this device.')
  await apiRequest(`${PATH}/test`, { method: 'POST', body: JSON.stringify({ endpoint: subscription.endpoint }) })
}
