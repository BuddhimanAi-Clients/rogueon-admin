import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Undo2 } from 'lucide-react'
import { ReturnCard } from '../components/ReturnCard'
import { apiRequest } from '../lib/api'
import { LIVE } from '../lib/live'
import type { Paginated } from '../types/admin'
import type { OrderReturn } from '../types/returns'

/** Every refund and replacement; first the ones that still need something. */
export function ReturnsPage() {
  const [view, setView] = useState<'open' | 'all'>('open')
  const [page, setPage] = useState(1)
  const returns = useQuery({ queryKey: ['returns', view, page], queryFn: () => apiRequest<Paginated<OrderReturn>>(`/api/v1/admin/returns?view=${view}&page=${page}&limit=20`), ...LIVE })
  const pick = (next: 'open' | 'all') => { setView(next); setPage(1) }
  const pages = returns.data?.pagination.totalPages ?? 1
  return <main className="admin-page returns-page">
    <header className="admin-page-head"><div><p>AFTER THE SALE</p><h1>RETURNS</h1><span>Refunds and replacements. To start one, open the delivered order or the POS sale.</span></div>
      <div className="range-switch"><button className={view === 'open' ? 'active' : ''} aria-pressed={view === 'open'} onClick={() => pick('open')}>Open</button><button className={view === 'all' ? 'active' : ''} aria-pressed={view === 'all'} onClick={() => pick('all')}>All</button></div>
    </header>
    {returns.isPending ? <div className="admin-loading">Loading returns…</div>
      : returns.isError ? <div className="admin-empty"><Undo2 /><h2>COULD NOT LOAD</h2><p>{returns.error.message}</p></div>
      : returns.data.data.length === 0 ? <div className="admin-empty"><Undo2 /><h2>{view === 'open' ? 'NOTHING OPEN' : 'NO RETURNS YET'}</h2><p>{view === 'open' ? 'No money or items are being waited for.' : 'Refunds and replacements are kept here.'}</p></div>
      : <div className="return-list">{returns.data.data.map((item) => <ReturnCard data={item} showSource key={item.id} />)}</div>}
    {pages > 1 && <div className="return-pages"><button className="admin-secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Newer</button><span>{page} of {pages}</span><button className="admin-secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>Older</button></div>}
  </main>
}
