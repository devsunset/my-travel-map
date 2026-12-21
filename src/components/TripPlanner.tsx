import { useEffect, useMemo, useRef, useState } from 'react'
import { MapContainer, Marker, Popup, Polyline, TileLayer, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { Memory } from './KoreaMap'

export type TripMemory = {
  id: number; place_name: string; memory_title?: string; visit_date: string; emotion: string;
  address?: string; place_category?: string; rating?: number; note?: string; lat: number; lng: number; image_url?: string;
}
export type Trip = {
  id: number; title: string; start_date: string; end_date: string; note: string; memory_count: number;
  memory_ids?: number[]; memories?: TripMemory[];
}
export type TripDraft = { title: string; start_date: string; end_date: string; note: string }

const numberIcon = (order: number) => L.divIcon({
  className: 'trip-pin-wrap',
  html: `<span class="trip-pin" role="img" aria-label="${order}번째 방문지"><i>${order}</i></span>`,
  iconSize: [30, 38], iconAnchor: [15, 36], popupAnchor: [0, -32],
})

function FitRoute({ points }: { points: [number, number][] }) {
  const map = useMap()
  useEffect(() => {
    if (points.length === 1) { map.setView(points[0], 11); return }
    if (points.length > 1) map.fitBounds(L.latLngBounds(points), { padding: [38, 38], maxZoom: 12 })
  }, [map, points])
  return null
}

function TripRouteMap({ memories }: { memories: TripMemory[] }) {
  const located = useMemo(() => memories.filter(m => Number.isFinite(m.lat) && Number.isFinite(m.lng)), [memories])
  const points = useMemo(() => located.map(m => [m.lat, m.lng] as [number, number]), [located])
  if (!located.length) return null
  return <div className="trip-route-map">
    <MapContainer center={points[0]} zoom={points.length > 1 ? 9 : 11} scrollWheelZoom className="map-view trip-map-view">
      <TileLayer attribution="&copy; OpenStreetMap contributors" url="https://tiles.osm.kr/hot/{z}/{x}/{y}.png" />
      <FitRoute points={points} />
      {points.length > 1 && <Polyline positions={points} pathOptions={{ color: '#c96d45', weight: 4, opacity: 0.85, dashArray: '2 8', lineCap: 'round' }} />}
      {located.map((m, index) => <Marker key={m.id} position={[m.lat, m.lng]} icon={numberIcon(index + 1)}>
        <Popup><div className="popup-card"><b>{index + 1}. {m.memory_title || m.place_name}</b><span>{m.visit_date} · {m.emotion}</span><p>{m.address || '선택한 지도 위치'}</p></div></Popup>
      </Marker>)}
    </MapContainer>
  </div>
}

export default function TripPlanner({ memories, trips, loading = false, onAdd, onRemove }: {
  memories: Memory[]; trips: Trip[]; loading?: boolean;
  onAdd: (trip: TripDraft, memoryIds: number[], id?: number) => Promise<unknown>;
  onRemove: (id: number) => Promise<void>;
}) {
  const [editingId, setEditingId] = useState<number | null>(null)
  const [title, setTitle] = useState(''); const [start, setStart] = useState(''); const [end, setEnd] = useState(''); const [note, setNote] = useState('')
  const [selected, setSelected] = useState<number[]>([])
  const [message, setMessage] = useState(''); const [messageKind, setMessageKind] = useState<'ok' | 'error'>('ok')
  const [saving, setSaving] = useState(false)
  const [expandedId, setExpandedId] = useState<number | null>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const sorted = useMemo(() => [...memories].sort((a, b) => a.visit_date.localeCompare(b.visit_date)), [memories])
  const toggle = (id: number) => setSelected(old => old.includes(id) ? old.filter(x => x !== id) : [...old, id])
  const notify = (text: string, kind: 'ok' | 'error' = 'ok') => { setMessage(text); setMessageKind(kind) }
  const resetForm = () => { setEditingId(null); setTitle(''); setStart(''); setEnd(''); setNote(''); setSelected([]) }

  const startEdit = (trip: Trip) => {
    setEditingId(trip.id); setTitle(trip.title); setStart(trip.start_date); setEnd(trip.end_date); setNote(trip.note || '')
    const ids = trip.memory_ids ?? (trip.memories || []).map(m => m.id)
    setSelected(ids.filter(id => memories.some(m => m.id === id)))
    notify(`'${trip.title}' 일정을 수정하고 있어요.`)
    window.requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      formRef.current?.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true })
    })
  }

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!title.trim() || !start || !end) return notify('여행 제목과 시작일, 종료일을 입력해 주세요.', 'error')
    if (end < start) return notify('종료일은 시작일보다 빠를 수 없어요.', 'error')
    setSaving(true); setMessage('')
    const orderedIds = sorted.filter(m => selected.includes(m.id)).map(m => m.id)
    const wasEditing = editingId != null
    try {
      await onAdd({ title: title.trim(), start_date: start, end_date: end, note: note.trim() }, orderedIds, editingId ?? undefined)
      resetForm()
      notify(wasEditing ? '여행 동선을 수정했어요.' : '여행 동선을 저장했어요.')
    } catch (error) {
      notify(error instanceof Error ? error.message : '여행 동선을 저장하지 못했어요.', 'error')
    } finally { setSaving(false) }
  }

  const remove = async (id: number, tripTitle: string) => {
    if (!confirm(`'${tripTitle}' 여행 일정을 지울까요?`)) return
    try {
      await onRemove(id)
      if (editingId === id) resetForm()
      if (expandedId === id) setExpandedId(null)
      notify('여행 동선을 삭제했어요.')
    } catch (error) {
      notify(error instanceof Error ? error.message : '여행 동선을 삭제하지 못했어요.', 'error')
    }
  }

  return <section className="trip-panel">
    <div className="page-heading"><div><span className="eyebrow">TRIP ROUTES</span><h2>여행 동선</h2><p>기록한 장소를 골라 하나의 여행 이야기로 묶고, 지도와 타임라인으로 동선을 확인해 보세요.</p></div></div>
    <form className={`trip-form${editingId != null ? ' editing' : ''}`} onSubmit={save} ref={formRef} aria-label={editingId != null ? '여행 동선 수정' : '새 여행 동선 만들기'}>
      <div className="trip-form-head wide">
        <div><span className="eyebrow">{editingId != null ? 'EDIT ROUTE' : 'NEW ROUTE'}</span><h3>{editingId != null ? '여행 동선 수정' : '새 여행 동선 만들기'}</h3></div>
        {editingId != null && <button type="button" className="trip-cancel" onClick={() => { resetForm(); setMessage('') }}>수정 취소</button>}
      </div>
      <label>여행 제목<input value={title} onChange={e => setTitle(e.target.value)} placeholder="여행 이름을 적어 주세요" maxLength={80} required/></label>
      <label>시작일<input type="date" value={start} onChange={e => setStart(e.target.value)} required/></label>
      <label>종료일<input type="date" value={end} onChange={e => setEnd(e.target.value)} min={start || undefined} required/></label>
      <label className="wide">여행 후기<textarea value={note} onChange={e => setNote(e.target.value)} placeholder="여행을 한 문장으로 남겨 보세요" rows={2} maxLength={1000}/></label>
      <div className="trip-memory-picker wide">
        <b>동선에 넣을 기록{selected.length ? ` (${selected.length}곳 선택)` : ''}</b>
        {sorted.length ? <div>{sorted.map(m => <label key={m.id}><input type="checkbox" checked={selected.includes(m.id)} onChange={() => toggle(m.id)}/><span>{m.visit_date} · {m.memory_title || m.place_name}</span></label>)}</div> : <p>먼저 '나의 추억'에서 여행 기록을 저장해 주세요.</p>}
      </div>
      <div className="trip-form-actions wide">
        <button className="primary-button" disabled={saving}>{saving ? '저장 중…' : editingId != null ? '수정 내용 저장하기' : '여행 동선 저장하기'} <span>→</span></button>
      </div>
    </form>
    {message && <p className={messageKind === 'error' ? 'form-error trip-message' : 'state trip-message'} role="status">{message}</p>}
    <div className="trip-list">
      {loading ? <div className="loading-state"><span className="spinner" aria-hidden="true"/><span>여행 동선을 불러오는 중이에요…</span></div>
        : !trips.length ? <p className="empty">아직 저장한 여행 동선이 없어요. 위에서 첫 여행 일정을 만들어 보세요.</p>
        : trips.map(trip => {
          const route = trip.memories || []
          const count = route.length || trip.memory_count || 0
          const expanded = expandedId === trip.id
          return <article key={trip.id} className={`trip-card${expanded ? ' expanded' : ''}${editingId === trip.id ? ' editing' : ''}`}>
            <div className="trip-card-head">
              <div className="trip-card-copy">
                <span className="trip-dates">{trip.start_date} — {trip.end_date}</span>
                <h3>{trip.title}</h3>
                <p>{trip.note || '남긴 여행 후기가 없어요.'}</p>
                <small>연결한 장소 {count}곳</small>
              </div>
              <div className="trip-actions">
                <button type="button" className="trip-view-button" onClick={() => setExpandedId(expanded ? null : trip.id)} aria-expanded={expanded} aria-controls={`trip-detail-${trip.id}`}>{expanded ? '동선 접기' : '동선 보기'}</button>
                <button type="button" onClick={() => startEdit(trip)}>수정</button>
                <button type="button" className="trip-delete" onClick={() => remove(trip.id, trip.title)}>삭제</button>
              </div>
            </div>
            {expanded && <div className="trip-detail" id={`trip-detail-${trip.id}`}>
              {route.length ? <>
                <TripRouteMap memories={route} />
                <ol className="trip-timeline" aria-label={`${trip.title} 동선 순서`}>
                  {route.map((m, index) => <li key={m.id}>
                    <span className="trip-step" aria-hidden="true">{index + 1}</span>
                    <div>
                      <small>{m.visit_date}{m.address ? ` · ${m.address}` : ''}</small>
                      <b>{m.memory_title || m.place_name}</b>
                      {m.note && <p>{m.note}</p>}
                    </div>
                  </li>)}
                </ol>
              </> : <p className="empty trip-empty">아직 연결된 추억이 없어요. '수정'을 눌러 이 일정에 추억을 연결해 보세요.</p>}
            </div>}
          </article>
        })}
    </div>
  </section>
}
