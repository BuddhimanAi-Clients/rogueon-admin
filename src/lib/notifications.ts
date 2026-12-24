import { useEffect, useRef } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { apiRequest } from './api'
import { checkPush, usePushState } from './push'

export type NotificationState = 'waiting_payment' | 'check_payment' | 'to_pack' | 'to_book' | 'done' | 'cancelled'
export type AdminNotification = {
  id: string; kind: 'order_placed' | 'payment_submitted' | 'pr_parcel' | 'parcel_delivered' | 'parcel_returned' | 'booking_cancelled'; title: string; body: string; createdAt: string
  orderId: string; orderNumber: string; state: NotificationState; read: boolean
}
/** The order an alert was tapped for, if the app has not gone there yet. */
async function takeOpened() {
  if (!('caches' in window)) return null
  const cache = await caches.open('rogueon-open')
  const saved = await cache.match('/__open')
  if (!saved) return null
  await cache.delete('/__open')
  const { url, at } = await saved.json() as { url: string; at: number }
  return Date.now() - at < 60_000 && /^\/(?![/\\])/.test(url) ? url : null
}
type Feed = { unread: number; items: AdminNotification[] }

const KEY = ['admin-notifications']
const CHECK_EVERY_MS = 20_000

/** The bell's list, kept fresh while the app is open. Use it once, in the layout. */
export function useNotifications() {
  const client = useQueryClient()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const push = usePushState()
  // An older server has no such route; the bell then stays hidden.
  const feed = useQuery({ queryKey: KEY, queryFn: async () => (await apiRequest<{ data: Feed }>('/api/v1/admin/notifications')).data, refetchInterval: CHECK_EVERY_MS, refetchIntervalInBackground: true, refetchOnWindowFocus: true, retry: false })
  const read = useMutation({
    mutationFn: (orderId?: string) => apiRequest('/api/v1/admin/notifications/read', { method: 'POST', body: JSON.stringify(orderId ? { orderId } : {}) }),
    onMutate: (orderId) => {
      client.setQueryData<Feed>(KEY, (current) => {
        if (!current) return current
        const items = current.items.map((item) => !orderId || item.orderId === orderId ? { ...item, read: true } : item)
        return { items, unread: orderId ? Math.max(0, current.unread - current.items.filter((item) => item.orderId === orderId && !item.read).length) : 0 }
      })
    },
    onSettled: () => client.invalidateQueries({ queryKey: KEY }),
  })
  const markRead = read.mutate

  useEffect(() => { void checkPush() }, [])

  // The service worker: an alert arrived, or someone tapped one.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === 'ALERT') void client.invalidateQueries({ queryKey: KEY })
      if (event.data?.type === 'OPEN') openTapped()
    }
    const openTapped = () => { void takeOpened().then((url) => { if (url) navigate(url) }).catch(() => undefined) }
    const onVisible = () => { if (document.visibilityState === 'visible') { openTapped(); void client.invalidateQueries({ queryKey: KEY }) } }
    openTapped()
    document.addEventListener('visibilitychange', onVisible)
    navigator.serviceWorker?.addEventListener('message', onMessage)
    return () => { navigator.serviceWorker?.removeEventListener('message', onMessage); document.removeEventListener('visibilitychange', onVisible) }
  }, [client, navigate])

  // Something new while the app is open: refresh the order screens, and say so
  // on screen unless this device already gets the real alert.
  const newest = useRef<string | null>(null)
  const latest = feed.data?.items[0]
  useEffect(() => {
    if (!feed.data) return
    const before = newest.current
    newest.current = latest?.createdAt ?? ''
    if (before === null || !latest || latest.createdAt <= before) return
    void client.invalidateQueries({ queryKey: ['admin-orders'] })
    void client.invalidateQueries({ queryKey: ['courier-cash'] })
    void client.invalidateQueries({ queryKey: ['admin-order', latest.orderId] })
    if (push !== 'on' && !latest.read) toast.info(latest.title, { description: latest.body, duration: 12_000, action: { label: 'Open', onClick: () => navigate(`/orders/${latest.orderId}`) } })
  }, [feed.data, latest, client, navigate, push])

  // Opening an order from anywhere counts as having seen its alert.
  const openOrder = /^\/orders\/([^/]+)$/.exec(pathname)?.[1]
  const unseen = Boolean(openOrder && feed.data?.items.some((item) => item.orderId === openOrder && !item.read))
  useEffect(() => { if (openOrder && unseen) markRead(openOrder) }, [openOrder, unseen, markRead])

  const unread = feed.data?.unread ?? 0
  const title = useRef(document.title)
  useEffect(() => {
    document.title = unread ? `(${unread}) ${title.current}` : title.current
    void (unread ? navigator.setAppBadge?.(unread) : navigator.clearAppBadge?.())?.catch(() => undefined)
  }, [unread])

  return { ready: Boolean(feed.data), items: feed.data?.items ?? [], unread, markRead }
}
