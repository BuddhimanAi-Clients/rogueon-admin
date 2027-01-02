import { useEffect, useEffectEvent } from 'react'

/** Closes a dialog with Escape, also when the focused button was just disabled and the focus is nowhere. */
export function useEscape(onClose: () => void) {
  const close = useEffectEvent((event: KeyboardEvent) => { if (event.key === 'Escape') onClose() })
  useEffect(() => {
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [])
}
