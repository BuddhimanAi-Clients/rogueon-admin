import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { closestCenter, DndContext, DragOverlay, KeyboardSensor, MouseSensor, TouchSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ArrowDown, ArrowLeft, ArrowUp, ArrowUpToLine, Check, GripVertical, ImageOff, Sparkles, Undo2 } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Img } from '../components/Img'
import { Select } from '../components/Select'
import { apiRequest } from '../lib/api'

type Row = { id: string; name: string; position: number | null; createdAt: string; category: { id: string; name: string }; image: string | null; stock: number; price: string | null }

/** How many products the home page shows. */
const HOME_COUNT = 8
const KEY = ['admin-product-order']
const PATH = '/api/v1/admin/products/order'
/** An arrangement not saved yet survives a detour to another page. */
let unsaved: string[] | null = null
const rupees = (price: string) => `Rs ${Number(price).toLocaleString('en-IN')}`

function Face({ row, place, isNew }: { row: Row; place: number; isNew: boolean }) {
  return <>
    <span className="po-place">{place}</span>
    <span className="po-photo">{row.image ? <Img size="thumb" src={row.image} alt="" loading="lazy" draggable={false} /> : <ImageOff />}</span>
    <span className="po-name"><Link to={`/products/${row.id}`}>{row.name}</Link><small>{row.category.name}{row.price && ` · ${rupees(row.price)}`}</small></span>
    {isNew && <em className="po-tag new">New</em>}
    {row.stock === 0 && <em className="po-tag out">Sold out</em>}
  </>
}

function SortableRow({ row, place, isNew, last, onMove }: { row: Row; place: number; isNew: boolean; last: boolean; onMove: (to: 'up' | 'down' | 'top') => void }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: row.id })
  return <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={`po-row${isDragging ? ' dragging' : ''}${row.stock === 0 ? ' sold-out' : ''}`}>
    <button type="button" ref={setActivatorNodeRef} className="po-grip" aria-label={`Drag ${row.name}`} {...attributes} {...listeners}><GripVertical /></button>
    <Face row={row} place={place} isNew={isNew} />
    <span className="po-moves">
      <button type="button" aria-label={`Move ${row.name} to the top`} title="Move to the top" disabled={place === 1} onClick={() => onMove('top')}><ArrowUpToLine /></button>
      <button type="button" aria-label={`Move ${row.name} up`} title="Move up" disabled={place === 1} onClick={() => onMove('up')}><ArrowUp /></button>
      <button type="button" aria-label={`Move ${row.name} down`} title="Move down" disabled={last} onClick={() => onMove('down')}><ArrowDown /></button>
    </span>
  </li>
}

export function ProductOrderPage() {
  const client = useQueryClient()
  const saved = useQuery({ queryKey: KEY, queryFn: async () => (await apiRequest<{ data: Row[] }>(PATH)).data })
  // The arrangement being made; null while it matches what is saved.
  const [draft, setDraft] = useState<string[] | null>(unsaved)
  useEffect(() => { unsaved = draft }, [draft])
  const [leavingTo, setLeavingTo] = useState<string | null>(null)
  const navigate = useNavigate()
  const [categoryId, setCategoryId] = useState('')
  const [dragging, setDragging] = useState<string | null>(null)
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 80, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const rows = useMemo(() => {
    const list = saved.data ?? []
    if (!draft) return list
    const byId = new Map(list.map((row) => [row.id, row]))
    const placed = draft.flatMap((id) => byId.get(id) ?? [])
    const known = new Set(draft)
    // One that went live while this page was open: first, as on the website.
    return [...list.filter((row) => !known.has(row.id)), ...placed]
  }, [saved.data, draft])
  // "New" means added since the order was last saved, so it needs an order first.
  const arranged = rows.some((row) => row.position !== null)
  const isNew = (row: Row) => arranged && row.position === null
  const shown = categoryId ? rows.filter((row) => row.category.id === categoryId) : rows
  const categories = [...new Map((saved.data ?? []).map((row) => [row.category.id, row.category.name]))].sort((left, right) => left[1].localeCompare(right[1]))
  const homeEnd = categoryId ? undefined : rows.filter((row) => row.stock > 0)[HOME_COUNT - 1]?.id

  /** Puts a new order of the shown rows back into the places those rows held. */
  function arrange(next: Row[]) {
    const queue = [...next]
    const inView = new Set(next.map((row) => row.id))
    const ids = rows.map((row) => inView.has(row.id) ? queue.shift()!.id : row.id)
    setDraft(ids.join() === (saved.data ?? []).map((row) => row.id).join() ? null : ids)
  }
  function move(from: number, to: number) { if (from !== to && to >= 0 && to < shown.length) arrange(arrayMove(shown, from, to)) }
  function onDragEnd({ active, over }: DragEndEvent) {
    setDragging(null)
    if (over) move(shown.findIndex((row) => row.id === active.id), shown.findIndex((row) => row.id === over.id))
  }

  const save = useMutation({
    mutationFn: async () => (await apiRequest<{ data: Row[] }>(PATH, { method: 'PUT', body: JSON.stringify({ ids: rows.map((row) => row.id) }) })).data,
    onSuccess: (data) => { client.setQueryData(KEY, data); setDraft(null); setLeavingTo(null); toast.success('Saved. The website now shows this order.') },
    onError: (error) => toast.error(error instanceof Error ? error.message : 'Could not save the order'),
  })

  const changed = draft !== null
  useEffect(() => {
    if (!changed) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault() }
    // A tap on any link out of the page asks first.
    const ask = (event: MouseEvent) => {
      const link = (event.target as Element).closest?.('a[href^="/"]')
      if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return
      event.preventDefault()
      event.stopPropagation()
      setLeavingTo(link.getAttribute('href'))
    }
    window.addEventListener('beforeunload', warn)
    document.addEventListener('click', ask, true)
    return () => { window.removeEventListener('beforeunload', warn); document.removeEventListener('click', ask, true) }
  }, [changed])

  const lifted = rows.find((row) => row.id === dragging)
  return <main className="admin-page po-page">
    <header className="admin-page-head"><div><p><Link className="po-back" to="/products"><ArrowLeft />Products</Link></p><h1>WEBSITE ORDER</h1><span>Drag products into the order customers see. New products start at the top.</span></div></header>
    <section className="po-tools">
      <Select aria-label="Category" value={categoryId} onChange={(event) => setCategoryId(event.target.value)}><option value="">All products</option>{categories.map(([id, name]) => <option value={id} key={id}>{name}</option>)}</Select>
      <button type="button" className="admin-secondary" disabled={!shown.length} onClick={() => arrange([...shown].sort((left, right) => right.createdAt.localeCompare(left.createdAt)))}><Sparkles />Newest first</button>
    </section>
    {saved.isPending ? <div className="admin-loader">Loading products</div> : saved.isError ? <div className="po-empty"><strong>Could not load the products</strong><button type="button" className="admin-secondary" onClick={() => saved.refetch()}>Try again</button></div> : !shown.length ? <div className="po-empty"><strong>No live products yet</strong><span>Make a product live and it will appear here.</span></div> :
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={({ active }) => setDragging(String(active.id))} onDragCancel={() => setDragging(null)} onDragEnd={onDragEnd}>
        <SortableContext items={shown.map((row) => row.id)} strategy={verticalListSortingStrategy}>
          {!categoryId && <p className="po-mark first">Home page and top of the shop</p>}
          <ol className="po-list">{shown.map((row, index) => <SortableRow key={row.id} row={row} place={index + 1} isNew={isNew(row)} last={index === shown.length - 1} onMove={(to) => move(index, to === 'top' ? 0 : to === 'up' ? index - 1 : index + 1)} />)
            .flatMap((item, index) => shown[index].id === homeEnd && index < shown.length - 1 ? [item, <li key="home-end" className="po-mark">Further down the shop page</li>] : [item])}</ol>
        </SortableContext>
        <DragOverlay>{lifted ? <div className="po-row lifted"><span className="po-grip"><GripVertical /></span><Face row={lifted} place={shown.indexOf(lifted) + 1} isNew={isNew(lifted)} /></div> : null}</DragOverlay>
      </DndContext>}
    {shown.some((row) => row.stock === 0) && <p className="po-note">Sold-out products always show last on the website, and return to their place here when restocked.</p>}
    {changed && <div className="po-save" role="status"><span>{leavingTo ? 'Leave without saving?' : 'New order not saved yet'}</span>{leavingTo
      ? <><button type="button" className="po-undo" onClick={() => setLeavingTo(null)}>Stay</button><button type="button" className="admin-primary" onClick={() => { setDraft(null); navigate(leavingTo) }}>Leave</button></>
      : <><button type="button" className="po-undo" disabled={save.isPending} onClick={() => setDraft(null)}><Undo2 />Undo</button><button type="button" className="admin-primary" disabled={save.isPending} onClick={() => save.mutate()}><Check />{save.isPending ? 'Saving…' : 'Save order'}</button></>}</div>}
  </main>
}
