import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter } from 'react-router-dom'
import { Toaster } from 'sonner'
import App from './App'
import './index.css'
import { PwaStatus } from './components/PwaStatus'
import { registerPwa } from './lib/pwa'

const queryClient = new QueryClient({ defaultOptions: {
  // offlineFirst: offline, queries still ask the service worker, which answers from saved data.
  // Mutations fail at once offline (read-only) instead of waiting to replay later.
  mutations: { networkMode: 'always' },
  queries: { networkMode: 'offlineFirst', staleTime: 20_000, retry: 1, refetchOnWindowFocus: false } } })

createRoot(document.getElementById('root')!).render(<StrictMode><QueryClientProvider client={queryClient}><BrowserRouter><App/><PwaStatus/><Toaster position="top-right" offset={{top:84}} mobileOffset={{top:"calc(72px + env(safe-area-inset-top))"}} richColors closeButton/></BrowserRouter></QueryClientProvider></StrictMode>)

registerPwa(() => { void queryClient.invalidateQueries() })
