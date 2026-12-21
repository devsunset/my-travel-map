import { useState } from 'react'
import { apiJson } from '../lib/api'
import type { Place } from '../data'

export default function AddressSearchPanel({ onSelect, onFavorite }: { onSelect: (place: Partial<Place>) => void; onFavorite: (place: Partial<Place>) => Promise<boolean> | boolean | void }) {
  const [keyword, setKeyword] = useState('')
  const [places, setPlaces] = useState<Place[]>([])
  const [loading, setLoading] = useState(false)
  const [savingId, setSavingId] = useState('')
  const [message, setMessage] = useState('관광지나 지역명을 검색해 보세요.')

  const search = async (event: React.FormEvent) => {
    event.preventDefault()
    const query = keyword.trim()
    if (!query) { setMessage('검색어를 입력해 주세요.'); return }
    if (query.length < 2) { setMessage('검색어를 두 글자 이상 입력해 주세요.'); return }
    setLoading(true); setMessage('')
    try {
      const result = await apiJson<Place[]>(`places/address?keyword=${encodeURIComponent(query)}`)
      setPlaces(result)
      setMessage(result.length ? `${result.length}곳의 검색 결과를 찾았어요.` : '검색 결과가 없어요. 다른 검색어로 다시 찾아보세요.')
    } catch (error) {
      setPlaces([])
      setMessage(error instanceof Error ? error.message : '관광 정보를 불러오지 못했어요.')
    } finally { setLoading(false) }
  }

  const saveFavorite = async (place: Place) => {
    setSavingId(place.id)
    try {
      const saved = await onFavorite(place)
      if (saved) setMessage(`'${place.title}'을(를) 즐겨찾기에 저장했어요. ♥`)
    } finally { setSavingId('') }
  }

  return <section className="content-panel address-panel">
    <div className="page-heading"><div><span className="eyebrow">MAP ADDRESS SEARCH</span><h1>주소 찾기</h1><p>장소나 주소를 찾아 지도에서 여행 기록을 시작해 보세요.</p></div></div>
    <form className="explore-search" onSubmit={search}><input value={keyword} onChange={event => setKeyword(event.target.value)} maxLength={100} placeholder="예: 서울특별시 종로구 세종대로 175" aria-label="주소 또는 장소명 검색" minLength={2}/><button className="primary-button" disabled={loading}>{loading ? '찾는 중…' : '주소 검색'} <span>→</span></button></form>
    {(message || loading) && <p className={loading ? 'state' : 'state search-message'} role="status">{loading ? '주소를 찾고 있어요…' : message}</p>}
    {!!places.length && <div className="place-grid">{places.map(place => <article className="place-card" key={place.id}><div className="place-symbol" aria-hidden="true">⌖</div><div><span>{place.region} · {place.category}</span><h3>{place.title}</h3><p>{place.address || place.description}</p><button type="button" className="text-button" onClick={() => onSelect(place)}>이 장소 기록하기 <b>→</b></button><button type="button" className="text-button" onClick={() => saveFavorite(place)} disabled={savingId === place.id}>{savingId === place.id ? '저장 중…' : '즐겨찾기에 저장 ♡'}</button></div></article>)}</div>}
  </section>
}
