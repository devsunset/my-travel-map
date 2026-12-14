import { useState } from 'react'
import { apiJson } from '../lib/api'

type Transport = { name: string; depart: string; arrive: string; mode: 'rail' | 'bus' }
const localDate = () => { const now = new Date(); return `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}` }

export default function TransportSearchPanel() {
  const [mode, setMode] = useState<'rail' | 'bus'>('rail')
  const [departure, setDeparture] = useState('')
  const [arrival, setArrival] = useState('')
  const [date, setDate] = useState(localDate())
  const [items, setItems] = useState<Transport[]>([])
  const [message, setMessage] = useState('출발지와 도착지, 날짜를 입력해 시간표를 조회하세요.')
  const [loading, setLoading] = useState(false)

  const search = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!departure.trim() || !arrival.trim()) { setMessage('출발지와 도착지를 입력해 주세요.'); return }
    setLoading(true); setMessage(''); setItems([])
    try {
      const travelDate = `${date.slice(0, 4)}${date.slice(5, 7)}${date.slice(8, 10)}`
      const query = new URLSearchParams({ mode, departure: departure.trim(), arrival: arrival.trim(), travel_date: travelDate })
      const result = await apiJson<Transport[]>(`transport/search?${query}`)
      setItems(result)
      if (!result.length) setMessage('조회된 시간표가 없어요.')
    } catch (error) { setMessage(error instanceof Error ? error.message : '교통 정보를 불러오지 못했어요.') }
    finally { setLoading(false) }
  }

  return <section className="transport-panel">
    <div className="transport-heading"><div><span className="eyebrow">GETTING THERE</span><h3>대중교통 시간표</h3><p>연결한 철도 또는 버스 운행 정보를 조회합니다.</p></div></div>
    <div className="transport-toggle"><button type="button" className={mode === 'rail' ? 'active' : ''} onClick={() => setMode('rail')}>기차</button><button type="button" className={mode === 'bus' ? 'active' : ''} onClick={() => setMode('bus')}>고속·시외버스</button></div>
    <form className="transport-form" onSubmit={search}><label>출발지<input value={departure} onChange={event => setDeparture(event.target.value)} placeholder="예: 서울"/></label><label>도착지<input value={arrival} onChange={event => setArrival(event.target.value)} placeholder="예: 부산"/></label><label>출발일<input type="date" value={`${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`} onChange={event => setDate(event.target.value.replace(/-/g, ''))}/></label><button className="primary-button" disabled={loading}>{loading ? '조회 중…' : '시간표 조회'}</button></form>
    {message && <p className="transport-message">{loading ? '운행 정보를 조회하고 있어요…' : message}</p>}
    {!!items.length && <div className="transport-results">{items.map((item, index) => <article className="transport-row" key={`${item.name}-${index}`}><b>{item.name}</b><span>{item.depart || '시간 정보 없음'} <i>→</i> {item.arrive || '시간 정보 없음'}</span></article>)}</div>}
  </section>
}
