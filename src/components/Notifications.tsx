import { useEffect, useRef, useState } from 'react'
import { Bell, BellOff, BellRing, CheckCheck, Gift, PackageCheck, PackageX, Share, ShoppingBag, ShieldAlert, SquarePlus, Undo2, X } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { toast } from 'sonner'
import type { AdminNotification, NotificationState } from '../lib/notifications'
import { testPush, turnOffPush, turnOnPush, usePushState } from '../lib/push'

const icons = { order_placed: ShoppingBag, payment_submitted: ShieldAlert, pr_parcel: Gift, parcel_delivered: PackageCheck, parcel_returned: Undo2, booking_cancelled: PackageX }
const states: Record<NotificationState, string> = { waiting_payment: 'Waiting for payment', check_payment: 'Check payment', to_pack: 'To pack', to_book: 'Book again', done: 'Done', cancelled: 'Cancelled' }

function when(iso: string) {
  const date = new Date(iso)
  const minutes = Math.floor((Date.now() - date.getTime()) / 60_000)
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return `${minutes} min ago`
  if (minutes < 12 * 60) return `${Math.floor(minutes / 60)} h ago`
  return date.toLocaleString('en-GB', { timeZone: 'Asia/Kathmandu', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).replace(/\b(am|pm)\b/, (half) => half.toUpperCase())
}
const isToday = (iso: string) => new Date(iso).toDateString() === new Date().toDateString()

function usePushAction() {
  const [busy, setBusy] = useState(false)
  const run = async (action: () => Promise<void>, done: string) => {
    setBusy(true)
    try { await action(); toast.success(done) } catch (error) { toast.error(error instanceof Error ? error.message : 'That did not work. Try again.') }
    setBusy(false)
  }
  return { busy, turnOn: () => run(turnOnPush, 'Alerts are on for this device'), turnOff: () => run(turnOffPush, 'Alerts are off for this device'), test: () => run(testPush, 'Test alert sent') }
}

function InstallSteps() {
  return <ol className="push-steps"><li><Share /><span>Tap <b>Share</b> in Safari</span></li><li><SquarePlus /><span>Tap <b>Add to Home Screen</b></span></li><li><Bell /><span>Open the app from there and turn on alerts</span></li></ol>
}

/** The switch at the bottom of the bell. */
function PushSwitch() {
  const state = usePushState()
  const { busy, turnOn, turnOff, test } = usePushAction()
  if (state === 'loading') return null
  if (state === 'install') return <footer className="notif-foot stack"><div><strong>Get alerts on this iPhone</strong><small>Apple allows them only for the Home Screen app.</small></div><InstallSteps /></footer>
  if (state === 'unsupported') return <footer className="notif-foot"><BellOff /><div><strong>No alerts on this browser</strong><small>Use Chrome, Edge or the installed app.</small></div></footer>
  if (state === 'blocked') return <footer className="notif-foot"><BellOff /><div><strong>Alerts are blocked</strong><small>Allow notifications for this app in your browser or phone settings, then reload.</small></div></footer>
  const on = state === 'on'
  return <footer className={`notif-foot${on ? ' on' : ''}`}>{on ? <BellRing /> : <BellOff />}<div><strong>{on ? 'Alerts are on' : 'Alerts are off'}</strong><small>{on ? <button type="button" disabled={busy} onClick={test}>Send a test alert</button> : 'Get them even when the app is closed.'}</small></div><button type="button" role="switch" aria-checked={on} aria-label="Alerts on this device" className="notif-switch" disabled={busy} onClick={on ? turnOff : turnOn}><i /></button></footer>
}

export function NotificationBell({ items, unread, markRead }: { items: AdminNotification[]; unread: number; markRead: (orderId?: string) => void }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => { if (!box.current?.contains(event.target as Node)) setOpen(false) }
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(false); button.current?.focus() } }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape) }
  }, [open])
  const groups = [{ name: 'Today', rows: items.filter((item) => isToday(item.createdAt)) }, { name: 'Earlier', rows: items.filter((item) => !isToday(item.createdAt)) }].filter((group) => group.rows.length)
  return <div className="notif" ref={box}>
    <button type="button" ref={button} className={`notif-bell${unread ? ' ringing' : ''}`} aria-haspopup="dialog" aria-expanded={open} aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'} onClick={() => setOpen(!open)}><Bell />{unread > 0 && <b>{unread > 99 ? '99+' : unread}</b>}</button>
    {open && <section className="notif-panel" role="dialog" aria-label="Notifications">
      <header><h2>Notifications</h2>{unread > 0 && <button type="button" onClick={() => markRead()}><CheckCheck />Mark all read</button>}<button type="button" className="notif-close" aria-label="Close" onClick={() => setOpen(false)}><X /></button></header>
      <div className="notif-list">
        {groups.length ? groups.map((group) => <div key={group.name}><h3>{group.name}</h3>{group.rows.map((item) => {
          // A newer server may send a kind this version does not know.
          const Icon = icons[item.kind] ?? Bell
          return <Link to={`/orders/${item.orderId}`} key={item.id} className={`notif-row ${item.kind}${item.read ? '' : ' unread'}`} onClick={() => setOpen(false)}>
            <span className="notif-icon"><Icon /></span>
            <span className="notif-text"><strong>{item.title}</strong><span>{item.body}</span><small><em className={item.state}>{states[item.state]}</em><time dateTime={item.createdAt}>{when(item.createdAt)}</time></small></span>
          </Link>
        })}</div>) : <div className="notif-empty"><Bell /><strong>All quiet</strong><span>New orders, payments to check and deliveries will show up here.</span></div>}
      </div>
      <PushSwitch />
    </section>}
  </div>
}

const DISMISSED = 'rogueon-admin-alerts-later'
const LATER_MS = 14 * 24 * 60 * 60 * 1000

/** Offers alerts where orders are watched, without the browser's question popping up by itself. */
export function PushOffer() {
  const { pathname } = useLocation()
  const state = usePushState()
  const { busy, turnOn } = usePushAction()
  const [hidden, setHidden] = useState(() => Date.now() - Number(localStorage.getItem(DISMISSED) ?? 0) < LATER_MS)
  if (hidden || (state !== 'off' && state !== 'install') || (pathname !== '/' && pathname !== '/orders')) return null
  const later = () => { localStorage.setItem(DISMISSED, String(Date.now())); setHidden(true) }
  return <aside className="push-offer"><span className="push-offer-icon"><BellRing /></span><div><strong>Know the moment someone orders</strong><p>{state === 'install' ? 'On iPhone, alerts work from the Home Screen app:' : 'Get an alert on this device for new orders and payments to check, even when the app is closed.'}</p>{state === 'install' && <InstallSteps />}</div><div className="push-offer-actions">{state === 'off' && <button type="button" className="admin-primary" disabled={busy} onClick={turnOn}>{busy ? 'Turning on…' : 'Turn on alerts'}</button>}<button type="button" className="push-later" onClick={later}>Not now</button></div></aside>
}
