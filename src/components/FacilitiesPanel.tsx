import { useState } from 'react'
import { api } from '../lib/api'
type Facility = { name: string; category?: string; address?: string; phone?: string; distance?: string }
type Source = { id: string; name: string; description: string; connected: boolean }
const categories = ['전체','공중화장실','주차장','관광안내소','편의점','카페','음식점','숙박시설','버스정류장','기차역','의료시설','장애인 편의시설']
export default function FacilitiesPanel({ sources }: { sources: Source[] }) {
  const [keyword, setKeyword] = useState('')
  const [category, setCategory] = useState('전체')
  const [items, setItems] = useState<Facility[]>([])
  const [message, setMessage] = useState('관광지 또는 지역명을 입력해 주변 편의시설을 찾아보세요.')
  const [loading, setLoading] = useState(false)
  const search = async () => {
    if (!keyword.trim()) return setMessage('관광지 또는 지역명을 입력해 주세요.')
    setLoading(true); setMessage(''); setItems([])
    try {
      const response = await api(`facilities/search?keyword=${encodeURIComponent(keyword.trim())}&category=${encodeURIComponent(category)}`)
      const data = await response.json()
      if (!response.ok) throw new Error(data.detail)
      setItems(data)
      if (!data.length) setMessage('조회된 편의시설이 없어요.')
    } catch (error) { setMessage(error instanceof Error ? error.message : '편의시설을 불러오지 못했어요.') }
    finally { setLoading(false) }
  }
  const connected = sources.some((source) => source.id === 'facilities' && source.connected)
  return <section className="content-panel facilities-panel"><div className="page-heading"><div><span className="eyebrow">AROUND YOUR TRIP</span><h1>주변 편의시설</h1><p>여행지 주변의 필요한 시설을 종류별로 확인해 보세요.</p></div><span className={connected ? 'connection-badge connected' : 'connection-badge'}>{connected ? '공식 데이터 연결됨' : '공식 데이터 연결 대기'}</span></div><div className="facility-search"><label>장소 또는 지역<input value={keyword} maxLength={100} onChange={(event) => setKeyword(event.target.value)} placeholder="관광지 또는 지역명 입력" /></label><label>시설 종류<select value={category} onChange={(event) => setCategory(event.target.value)}>{categories.map((item) => <option key={item}>{item}</option>)}</select></label><button className="primary-button" onClick={search} disabled={loading}>{loading ? '찾는 중…' : '주변 시설 찾기'} <span>→</span></button></div>{message && <p className="state">{message}</p>}{items.length > 0 && <div className="facility-list">{items.map((item, index) => <article key={`${item.name}-${index}`}><span>{item.category || '편의시설'}</span><h3>{item.name}</h3><p>{item.address || '주소 정보 없음'}</p><small>{item.distance ? `${item.distance} · ` : ''}{item.phone || '전화번호 정보 없음'}</small></article>)}</div>}<p className="personal-data-note">시설 정보는 연결된 공공 또는 외부 데이터의 실제 응답만 표시합니다.</p></section>
}
