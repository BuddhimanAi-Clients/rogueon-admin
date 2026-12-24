import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BadgePercent, Copy, Pause, Pencil, Play, Plus, Square, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { apiRequest } from '../lib/api'
import { OFFERS_KEY, SETTINGS_KEY, bannerVars, listOffers, offerSettings, saveOfferSettings, nepalTime, offerRange, offerReach } from '../lib/offers'
import type { Offer } from '../lib/offers'

const GROUPS: Array<{ title: string; statuses: Offer['status'][] }> = [
  { title: 'On now', statuses: ['live'] },
  { title: 'Coming up and paused', statuses: ['scheduled', 'paused'] },
  { title: 'Ended', statuses: ['ended'] },
]
const STATUS_STYLE = { live: 'active', scheduled: 'confirmed', paused: 'warning', ended: 'neutral' }

type Action = 'pause' | 'resume' | 'end' | 'delete'
const DONE: Record<Action, string> = { pause: 'Offer paused. Prices are back to normal.', resume: 'Offer resumed', end: 'Offer ended. Prices are back to normal.', delete: 'Offer deleted' }

export function OffersPage() {
  const client = useQueryClient()
  const [confirming, setConfirming] = useState('')
  const offers = useQuery({ queryKey: OFFERS_KEY, queryFn: listOffers, refetchInterval: 60_000 })
  const act = useMutation({
    mutationFn: ({ id, action }: { id: string; action: Action }) =>
      apiRequest(`/api/v1/admin/sale-campaigns/${id}${action === 'delete' ? '' : `/${action}`}`, { method: action === 'delete' ? 'DELETE' : 'POST' }),
    onSuccess: (_result, { action }) => toast.success(DONE[action]),
    onError: (error) => toast.error(error.message),
    onSettled: () => { setConfirming(''); void client.invalidateQueries({ queryKey: OFFERS_KEY }) },
  })
  const settings = useQuery({ queryKey: SETTINGS_KEY, queryFn: offerSettings, retry: false })
  const arrange = useMutation({
    mutationFn: saveOfferSettings,
    onSuccess: (_result, on) => toast.success(on ? 'Biggest discounts now come first' : 'Products are back in your own order'),
    onError: (error) => toast.error(error.message),
    onSettled: () => client.invalidateQueries({ queryKey: SETTINGS_KEY }),
  })
  const offersFirst = arrange.isPending ? arrange.variables : settings.data?.offersFirst
  // Ending and deleting cannot be undone, so they take a second click.
  function confirmed(offer: Offer, action: Action) {
    const key = offer.id + action
    if (confirming === key) act.mutate({ id: offer.id, action })
    else setConfirming(key)
  }

  return (
    <main className="admin-page">
      <header className="admin-page-head">
        <div><p>PROMOTIONS</p><h1>OFFERS</h1><span>Run a sale on everything, a category or chosen products. Normal prices come back by themselves when it ends.</span></div>
        <Link className="admin-primary" to="/offers/new"><Plus />New offer</Link>
      </header>

      {offersFirst !== undefined && (
        <label className="offer-switch">
          <input type="checkbox" role="switch" checked={offersFirst} disabled={arrange.isPending} onChange={(event) => arrange.mutate(event.target.checked)} />
          <span><strong>Biggest discounts first</strong><small>While an offer runs, the home page and shop list 70% off before 50%, 30% and so on. Your own product order is kept, and comes back when this is off or the offer ends.</small></span>
        </label>
      )}

      {offers.isPending ? <div className="admin-empty compact"><p>Loading offers…</p></div>
        : offers.isError ? <div className="admin-empty compact"><h2>Offers did not load</h2><p>{offers.error.message}</p><button className="admin-secondary" onClick={() => offers.refetch()}>Try again</button></div>
        : offers.data.length === 0 ? <div className="admin-panel admin-empty"><BadgePercent /><h2>No offers yet</h2><p>Create one now and schedule it for later, or start it right away.</p><Link className="admin-primary" to="/offers/new"><Plus />New offer</Link></div>
        : GROUPS.map((group) => {
          const list = offers.data.filter((offer) => group.statuses.includes(offer.status))
          return list.length > 0 && (
            <section className="offer-group" key={group.title}>
              <h2>{group.title}</h2>
              {list.map((offer) => {
                const { min, max } = offerRange(offer)
                return (
                <article className={`offer-row ${offer.status}`} key={offer.id}>
                  <Link className="offer-row__figure" data-offer-theme={offer.theme} style={bannerVars(offer.colors)} to={`/offers/${offer.id}`} aria-label={`Edit ${offer.name}`}>{min < max && <em>Up to</em>}<span>{max}<small>%</small></span></Link>
                  <div className="offer-row__main">
                    <h3><Link to={`/offers/${offer.id}`}>{offer.name}</Link><em className={`admin-status ${STATUS_STYLE[offer.status]}`}>{offer.status}</em></h3>
                    <p>{offerReach(offer)}{min < max && `, ${min}% to ${max}% off`}</p>
                    <small>{nepalTime(offer.startsAt)} to {offer.endsAt ? nepalTime(offer.endsAt) : 'no end date'} · {offer.appliesInStore ? 'Website and store' : 'Website only'}</small>
                  </div>
                  <div className="offer-row__actions">
                    {offer.status === 'live' && <button className="admin-secondary" disabled={act.isPending} onClick={() => act.mutate({ id: offer.id, action: 'pause' })}><Pause />Pause</button>}
                    {offer.status === 'paused' && <button className="admin-secondary" disabled={act.isPending} onClick={() => act.mutate({ id: offer.id, action: 'resume' })}><Play />Resume</button>}
                    {offer.status !== 'ended' && <Link className="admin-secondary" to={`/offers/${offer.id}`}><Pencil />Edit</Link>}
                    <Link className="admin-secondary" to={`/offers/new?from=${offer.id}`}><Copy />Duplicate</Link>
                    {offer.status === 'live'
                      ? <button className="admin-danger" disabled={act.isPending} onBlur={() => setConfirming('')} onClick={() => confirmed(offer, 'end')}><Square />{confirming === `${offer.id}end` ? 'Click to end' : 'End now'}</button>
                      : <button className="admin-danger" disabled={act.isPending} onBlur={() => setConfirming('')} onClick={() => confirmed(offer, 'delete')}><Trash2 />{confirming === `${offer.id}delete` ? 'Click to delete' : 'Delete'}</button>}
                  </div>
                </article>
                )
              })}
            </section>
          )
        })}
    </main>
  )
}
