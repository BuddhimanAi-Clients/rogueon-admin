import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Eye, PartyPopper } from 'lucide-react'
import { toast } from 'sonner'
import { ApiError, apiRequest } from '../lib/api'

const STORE_URL = (import.meta.env.VITE_STORE_URL ?? 'https://www.rogueon.store').replace(/\/$/, '')

const THEMES = [
  { id: 'winter', name: 'Winter', icon: '❄️', what: 'Soft snow falling across the website.', when: 'December to February' },
  { id: 'christmas', name: 'Christmas', icon: '🎄', what: 'Christmas red across the site, a Santa hat on the logo, soft snow and warm fairy lights. On the home page: glass baubles, a snowman and Santa waving, which slip away as shoppers scroll.', when: 'Mid December to New Year' },
  { id: 'new-year', name: 'New Year', icon: '🎆', what: 'Fireworks, confetti and warm gold lights.', when: 'New Year, Losar, Nepali New Year' },
  { id: 'holi', name: 'Holi', icon: '🎨', what: 'Clouds of colour powder drifting in from the sides.', when: 'Fagun Purnima (March)' },
  { id: 'dashain', name: 'Dashain', icon: '🪁', what: 'Kites riding the wind and marigold petals.', when: 'September or October' },
  { id: 'tihar', name: 'Tihar', icon: '🪔', what: 'A marigold garland up top and diyas flickering along the bottom.', when: 'October or November' },
]

type Setting = { theme: string | null }
const KEY = ['site-theme']

export function ThemesPage() {
  const client = useQueryClient()
  const setting = useQuery({ queryKey: KEY, queryFn: async () => (await apiRequest<{ data: Setting }>('/api/v1/admin/site-theme')).data, retry: false })
  const change = useMutation({
    mutationFn: (theme: string | null) => apiRequest<{ data: Setting }>('/api/v1/admin/site-theme', { method: 'PUT', body: JSON.stringify({ theme }) }),
    onSuccess: ({ data }) => {
      client.setQueryData(KEY, data)
      toast.success(data.theme ? `${THEMES.find((theme) => theme.id === data.theme)?.name} is on` : 'Theme turned off', { description: 'Customers see it the next time they open or refresh the website.' })
    },
    onError: (error) => toast.error(error.message),
  })
  const active = THEMES.find((theme) => theme.id === setting.data?.theme)
  const notDeployed = setting.error instanceof ApiError && setting.error.status === 404

  return (
    <main className="admin-page th-page">
      <header className="admin-page-head"><div><p>STOREFRONT</p><h1>THEMES</h1><span>Dress the website up for the season. One theme at a time, and never on checkout or payment pages.</span></div></header>
      {setting.isPending ? <div className="admin-loading">Loading themes…</div> : setting.isError ? (
        <div className="admin-empty"><PartyPopper /><h2>{notDeployed ? 'ALMOST READY' : 'COULD NOT LOAD'}</h2><p>{notDeployed ? 'The server has not been updated for this page yet. Deploy the backend, then refresh.' : setting.error.message}</p><button className="admin-secondary" onClick={() => setting.refetch()}>Try again</button></div>
      ) : (
        <>
          <div className={`th-status ${active ? 'on' : ''}`} role="status">
            <i aria-hidden="true" />
            <p>{active ? <><strong>{active.name} is live on your website</strong><span>Turn it off any time. It disappears straight away for new visitors.</span></> : <><strong>No theme is on</strong><span>Your website looks normal. Preview one below, then turn it on.</span></>}</p>
            {active && <button className="admin-secondary" disabled={change.isPending} onClick={() => change.mutate(null)}>Turn off</button>}
          </div>
          <div className="th-grid">
            {THEMES.map((theme) => {
              const on = theme.id === active?.id
              return (
                <article key={theme.id} className={`th-card ${on ? 'on' : ''}`}>
                  <div className="th-art" data-art={theme.id} aria-hidden="true"><b>{theme.icon}</b><i>{theme.icon}</i><i>{theme.icon}</i><i>{theme.icon}</i>{on && <em>Live</em>}</div>
                  <div className="th-body"><h2>{theme.name}</h2><p>{theme.what}</p><small>{theme.when}</small></div>
                  <footer>
                    <a className="admin-secondary" href={`${STORE_URL}/?theme=${theme.id}`} target="_blank" rel="noreferrer"><Eye />Preview</a>
                    {on
                      ? <button className="admin-secondary" disabled={change.isPending} onClick={() => change.mutate(null)}><Check />On</button>
                      : <button className="admin-primary" disabled={change.isPending} onClick={() => change.mutate(theme.id)}>Turn on</button>}
                  </footer>
                </article>
              )
            })}
          </div>
          <p className="th-note">Preview opens your website with the theme on, for you only. Customers see nothing until you press Turn on.</p>
        </>
      )}
    </main>
  )
}
