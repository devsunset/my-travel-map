import { useCallback, useEffect, useState } from 'react'
import { api } from '../lib/api'
type Restaurant = {
  id: number
  title: string
  description: string
  spatial: string
  dataStdDt: string
  rstrNm: string
  rstrBhfNm: string
  rstrClNm: string
  rstrRoadAddr: string
  rstrLatPos: string
  rstrLotPos: string
  rstrInfoStdDt: string
  dataOfferInst: string
}
type Response = { items: Restaurant[]; total: number; is_example: boolean }
export default function CityTourRestaurants({ onChoose }: { onChoose: (place: { title: string; address: string; region: string; lat: number; lng: number }) => void }) {
  const [items, setItems] = useState<Restaurant[]>([])
  const [total, setTotal] = useState(0)
  const [offset, setOffset] = useState(0)
  const [query, setQuery] = useState('')
  const [applied, setApplied] = useState('')
  const [isExample, setIsExample] = useState(true)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const limit = 6
  const load = useCallback(async (nextOffset = offset, keyword = applied) => {
    setLoading(true); setError('')
    try {
      const response = await api(`city-tour-restaurants?limit=${limit}&offset=${nextOffset}&keyword=${encodeURIComponent(keyword)}`)
      const data: Response = await response.json()
      if (!response.ok) throw new Error('맛집 정보를 불러오지 못했어요.')
      setItems(data.items); setTotal(data.total); setOffset(nextOffset); setIsExample(data.is_example)
    } catch (cause) { setError(cause instanceof Error ? cause.message : '맛집 정보를 불러오지 못했어요.') }
    finally { setLoading(false) }
  }, [])
  useEffect(() => { load(0, '') }, [])
  const search = (event: React.FormEvent) => { event.preventDefault(); setApplied(query.trim()); load(0, query.trim()) }
  const record = (item: Restaurant) => {
    const lat = Number(item.rstrLatPos); const lng = Number(item.rstrLotPos)
    onChoose({ title: item.rstrBhfNm ? `${item.rstrNm} ${item.rstrBhfNm}` : item.rstrNm, address: item.rstrRoadAddr, region: item.spatial || '시티투어 맛집', lat: Number.isFinite(lat) ? lat : 37.5665, lng: Number.isFinite(lng) ? lng : 126.978 })
  }
  return <section className="content-panel citytour-panel">
    <div className="page-heading"><div><span className="eyebrow">CITY TOUR FOOD</span><h1>시티투어 맛집</h1><p>시티투어 코스와 함께 살펴보는 맛집 정보예요. 인증키 연결 전에는 준비된 예시 데이터가 표시됩니다.</p></div><span className="source-badge">{isExample ? '예시 데이터' : '공식 데이터'}</span></div>
    <form className="explore-search" onSubmit={search}><input value={query} onChange={event => setQuery(event.target.value)} maxLength={80} placeholder="도시, 코스 또는 음식 분류로 찾아보세요"/><button className="primary-button">맛집 찾기 <span>→</span></button></form>
    {loading ? <p className="state">맛집 정보를 준비하고 있어요…</p> : error ? <p className="state">{error}</p> : <>
      <p className="citytour-summary">총 {total}개의 시티투어 맛집 정보를 보고 있어요.</p>
      <div className="citytour-grid">{items.map(item => <article key={item.id} className="citytour-card"><div className="citytour-card-top"><span>{item.spatial || '시티투어'}</span><small>{item.rstrClNm || '음식점'}</small></div><h3>{item.rstrBhfNm ? `${item.rstrNm} ${item.rstrBhfNm}` : item.rstrNm}</h3><p>{item.rstrRoadAddr || '주소 정보 없음'}</p><dl><div><dt>연계 코스</dt><dd>{item.title || '정보 없음'}</dd></div><div><dt>제공 기관</dt><dd>{item.dataOfferInst || '정보 없음'}</dd></div></dl><button className="text-button" onClick={() => record(item)}>이곳을 여행 기록에 담기 <b>→</b></button></article>)}</div>
      {!items.length && <p className="state">조건에 맞는 맛집 정보가 없어요.</p>}
      <div className="pager"><button disabled={offset === 0} onClick={() => load(Math.max(0, offset - limit))}>이전</button><span>{Math.floor(offset / limit) + 1} / {Math.max(1, Math.ceil(total / limit))}</span><button disabled={offset + limit >= total} onClick={() => load(offset + limit)}>다음</button></div>
    </>}
  </section>
}
