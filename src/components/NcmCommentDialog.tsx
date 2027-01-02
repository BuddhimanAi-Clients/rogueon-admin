import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, Send, X } from 'lucide-react'
import { toast } from 'sonner'
import { apiRequest } from '../lib/api'
import { useEscape } from '../lib/use-escape'
import { dateTime } from '../lib/time'
import '../past-sale.css'
import '../social-order.css'

type Comment = { text: string; by: string; at: string | null }
type Props = {
  orderId: string
  /** NCM's own number for the parcel. */
  ncmId: string
  /** Set while NCM would collect another amount than the order needs. */
  cash: { told: number; needed: number } | null
  onClose: () => void
}

const rs = (value: number) => 'Rs. ' + value.toLocaleString()

function cashRequest({ told, needed }: { told: number; needed: number }) {
  return needed > 0
    ? `Please change the COD amount of this order from ${rs(told)} to ${rs(needed)}. The price was corrected after booking, so please collect ${rs(needed)} from the customer. Thank you.`
    : `Please change the COD amount of this order from ${rs(told)} to Rs. 0. The customer has already paid in full, so please do not collect any money. Thank you.`
}

/** Writes to NCM's staff on the parcel itself, or copies the words for their portal. */
export function NcmCommentDialog({ orderId, ncmId, cash, onClose }: Props) {
  const client = useQueryClient()
  useEscape(onClose)
  const [text, setText] = useState(() => cash ? cashRequest(cash) : '')
  const path = `/api/v1/admin/orders/${orderId}/shipment/ncm/comments`
  const key = ['ncm-comments', orderId]
  const comments = useQuery({ queryKey: key, queryFn: async () => (await apiRequest<{ data: Comment[] }>(path)).data, retry: false, staleTime: 0 })
  const send = useMutation({
    mutationFn: () => apiRequest(path, { method: 'POST', body: JSON.stringify({ comment: text.trim() }) }),
    onSuccess: () => { toast.success('Comment sent to Nepal Can Move'); setText('') },
    onError: (error) => toast.error(error.message, { duration: 10000 }),
    // Also after an error: the comment may have arrived.
    onSettled: () => client.invalidateQueries({ queryKey: key }),
  })
  const copy = async () => {
    try { await navigator.clipboard.writeText(text.trim()); toast.success(`Copied. Paste it in the comments of order ${ncmId} in the NCM portal.`) }
    catch { toast.error('Could not copy. Select the text and copy it yourself.') }
  }
  const short = text.trim().length < 3
  const already = comments.data?.some((comment) => comment.text === text.trim())

  return <div className="admin-modal-backdrop">
    <section className="admin-modal discount-dialog" role="dialog" aria-modal="true" aria-labelledby="ncm-comment-title">
      <header><div><p>NCM ORDER {ncmId}</p><h2 id="ncm-comment-title">{cash ? 'Tell NCM the new amount' : 'Comment to NCM'}</h2></div><button aria-label="Close" onClick={onClose}><X /></button></header>
      <div className="past-body">
        {cash && <p className="past-notice"><span>NCM will collect <b>{rs(cash.told)}</b>, but this order now needs <b>{rs(cash.needed)}</b>. Send this comment so their staff can change it.</span></p>}
        <label className="social-field"><span>Comment for NCM staff</span><textarea autoFocus rows={5} maxLength={500} value={text} placeholder="What should NCM know about this parcel?" onChange={(event) => setText(event.target.value)} /></label>
        {already && <p className="past-hint">This exact comment is already on the parcel.</p>}
        <p className="past-hint">It is written on the parcel in the NCM portal, where their staff see it. If sending fails, copy it and paste it there.</p>
        <div className="ncm-comments" aria-live="polite"><strong>Comments on this parcel</strong>
          {comments.isPending ? <p className="past-hint">Loading…</p>
            : comments.isError ? <p className="past-error">{comments.error.message}</p>
              : comments.data.length ? <ul>{comments.data.map((comment, index) => <li key={index}><span>{comment.text}</span><small>{comment.by === 'Vendor' ? 'Our store' : comment.by || 'NCM'}{comment.at ? `, ${dateTime(comment.at)}` : ''}</small></li>)}</ul>
                : <p className="past-hint">None yet.</p>}
        </div>
      </div>
      <footer><button type="button" className="admin-secondary" disabled={short} onClick={() => void copy()}><Copy />Copy</button><button type="button" className="admin-primary" disabled={short || send.isPending} onClick={() => send.mutate()}><Send />{send.isPending ? 'Sending…' : 'Send to NCM'}</button></footer>
    </section>
  </div>
}
