import { useState } from 'react'
import { apiJson } from '../lib/api'
import type { Place } from '../data'

export default function TourSearchPanel({ onSelect }: { onSelect: (place: Place) => void }) {
  const [keyword, setKeyword] = useState('')
  const [mode, setMode] = useState<'tour' | 'festival' | 'address'>('tour')
  const [places, setPlaces] = useState<Place[]>([])
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('관광지나 지역명을 검색해 보세요.')

  const search = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!keyword.trim()) { setMessage('검색어를 입력해 주세요.'); return }
    setLoading(true); setMessage('')
    try {
      const path = mode === 'address' ? `places/address?keyword=${encodeURIComponent(keyword.trim())}` : `tour/search?keyword=${encodeURIComponent(keyword.trim())}&kind=${mode === 'festival' ? 'festival' : 'place'}`
      const result = await apiJson<Place[]>(path)
      setPlaces(result)
      if (!result.length) setMessage('검색 결과가 없어요. 다른 검색어로 다시 찾아보세요.')
    } catch (error) {
      setPlaces([])
      setMessage(error instanceof Error ? error.message : '관광 정보를 불러오지 못했어요.')
    } finally { setLoading(false) }
  }

  return <section className="content-panel">
    <div className="page-heading"><div><span className="eyebrow">KOREA TOUR API</span><h1>여행지 찾기</h1><p>관광지와 축제 정보를 검색하고 상세 내용을 확인해 보세요.</p></div></div>
    <div className="regional-tabs"><button type="button" className={mode === 'tour' ? 'active' : ''} onClick={() => setMode('tour')}>관광지</button><button type="button" className={mode === 'festival' ? 'active' : ''} onClick={() => setMode('festival')}>축제</button><button type="button" className={mode === 'address' ? 'active' : ''} onClick={() => setMode('address')}>주소</button></div>
    <form className="explore-search" onSubmit={search}><input value={keyword} onChange={event => setKeyword(event.target.value)} maxLength={100} placeholder={mode === 'address' ? '예: 서울특별시 종로구 세종대로 175' : '예: 경주, 한라산, 부산 축제'}/><button className="primary-button" disabled={loading}>{loading ? '찾는 중…' : mode === 'address' ? '주소 검색' : '여행지 검색'} <span>→</span></button></form>
    {(message || loading) && <p className="state">{loading ? '여행 정보를 불러오고 있어요…' : message}</p>}
    {!!places.length && <div className="place-grid">{places.map(place => <article className="place-card" key={place.id}><div className="place-symbol">⌖</div><div><span>{place.region} · {place.category}</span><h3>{place.title}</h3><p>{place.address || place.description}</p><button className="text-button" onClick={() => onSelect(place)}>상세 정보 보기 <b>→</b></button></div></article>)}</div>}
  </section>
}
