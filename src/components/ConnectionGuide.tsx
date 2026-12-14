import { useEffect, useMemo, useState } from 'react'
import { api } from '../lib/api'
type Connection = { id: string; name: string; status: 'ready' | 'missing' | 'example'; message: string; required: string }
type Guide = { title: string; search: string; steps: string[]; required: string }
const portalUrl = 'https://portal.koreaconnect.kr/market/mk/getMkDigitStore'
const guides: Record<string, Guide> = {
  tour: { title: '관광지·축제 정보', search: '관광지 또는 축제', required: 'TOUR_API_KEY', steps: ['데이터·API 마켓에 로그인해 관광지 또는 축제 데이터를 검색해요.', '원하는 서비스를 열어 이용 신청하고, 승인 상태를 확인해요.', '승인 화면에서 인증키를 확인해 실행 환경에 등록해요.'] },
  weather: { title: '여행지 날씨', search: '날씨 또는 기상', required: 'KMA_API_KEY', steps: ['데이터·API 마켓에 로그인해 날씨 또는 기상 데이터를 검색해요.', '여행지 날씨에 맞는 서비스를 선택해 이용 신청해요.', '승인된 서비스의 인증키를 확인해 실행 환경에 등록해요.'] },
  citytour: { title: '시티투어 맛집', search: '한국문화정보원 전국 시티투어 코스와 함께하는 맛집 정보 API', required: 'CITY_TOUR_API_KEY, CITY_TOUR_API_URL', steps: ['데이터·API 마켓에 로그인해 서비스명을 그대로 검색해요.', '서비스 상세 화면에서 이용 신청 후 승인을 기다려요.', '승인 후 인증 정보와 실제 조회 주소를 실행 환경에 등록해요.'] },
  rail: { title: '기차 이동 정보', search: '기차 또는 철도', required: 'KORAIL_API_KEY, KORAIL_API_URL', steps: ['데이터·API 마켓에 로그인해 기차 또는 철도 데이터를 검색해요.', '운행 정보에 맞는 서비스를 선택해 이용 신청해요.', '승인 후 인증 정보와 실제 조회 주소를 실행 환경에 등록해요.'] },
  bus: { title: '고속·시외버스 이동 정보', search: '고속버스 또는 시외버스', required: 'BUS_API_KEY, BUS_API_URL', steps: ['데이터·API 마켓에 로그인해 고속버스 또는 시외버스 데이터를 검색해요.', '운행 정보 서비스를 선택해 이용 신청해요.', '승인 후 인증 정보와 실제 조회 주소를 실행 환경에 등록해요.'] },
  ferry: { title: '여객선 운항 정보', search: '여객선 또는 연안여객', required: 'FERRY_API_KEY, FERRY_API_URL', steps: ['데이터·API 마켓에 로그인해 여객선 또는 연안여객 데이터를 검색해요.', '운항 정보 서비스를 선택해 이용 신청해요.', '승인 후 인증 정보와 실제 조회 주소를 실행 환경에 등록해요.'] },
  tide: { title: '물때·해양 정보', search: '물때 또는 해양', required: 'TIDE_API_KEY, TIDE_API_URL', steps: ['데이터·API 마켓에 로그인해 물때 또는 해양 데이터를 검색해요.', '여행 일정에 필요한 서비스를 선택해 이용 신청해요.', '승인 후 인증 정보와 실제 조회 주소를 실행 환경에 등록해요.'] },
  facilities: { title: '주변 편의시설', search: '편의시설 또는 관광 편의', required: 'FACILITY_API_KEY, FACILITY_API_URL', steps: ['데이터·API 마켓에 로그인해 편의시설 또는 관광 편의 데이터를 검색해요.', '필요한 시설 정보 서비스를 선택해 이용 신청해요.', '승인 후 인증 정보와 실제 조회 주소를 실행 환경에 등록해요.'] },
}
export default function ConnectionGuide() {
  const [items, setItems] = useState<Connection[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const load = async () => { setLoading(true); setError(''); try { const response = await api('data-sources/status'); const data = await response.json(); if (!response.ok) throw new Error(data.detail || '연결 상태를 불러오지 못했어요.'); setItems(data.items || []) } catch (cause) { setError(cause instanceof Error ? cause.message : '연결 상태를 불러오지 못했어요.') } finally { setLoading(false) } }
  useEffect(() => { load() }, [])
  const pending = useMemo(() => items.filter((item) => item.status !== 'ready'), [items])
  const openPortal = () => {
    const opened = window.open(portalUrl, '_blank', 'noopener,noreferrer')
    if (!opened) window.location.assign(portalUrl)
  }
  return <section className="connection-guide" aria-labelledby="connection-guide-title">
    <div className="connection-guide-head"><div><span className="eyebrow">DATA CONNECTION</span><h2 id="connection-guide-title">연결이 필요한 여행 정보</h2><p>데이터·API 마켓에서 신청할 수 있는 여행 정보 연결 상태예요. 인증 정보 값은 화면에 표시하지 않아요.</p></div><button type="button" className="secondary-button" onClick={load} disabled={loading}>{loading ? '확인 중…' : '다시 확인'}</button></div>
    <section className="api-request-list" aria-labelledby="api-request-list-title"><div><span className="eyebrow">APPLICATION CHECKLIST</span><h3 id="api-request-list-title">신청할 데이터 목록</h3><p>마켓에서 아래 검색어로 사용 신청한 뒤, 발급받은 연결 정보를 전달해 주세요.</p></div><ul>{Object.entries(guides).map(([id, guide]) => <li key={id}><div><b>{guide.title}</b><span>검색어: {guide.search}</span></div><code>{guide.required}</code></li>)}</ul></section>
    {loading ? <p className="state">연결 상태를 확인하고 있어요…</p> : error ? <p className="state">{error}</p> : !pending.length ? <p className="connection-all-ready">현재 필요한 여행 데이터 연결이 모두 준비되어 있어요.</p> : <div className="connection-guide-grid">{pending.map((item) => { const guide = guides[item.id]; const steps = guide?.steps || [`실행 환경에 ${item.required} 정보를 등록해 주세요.`, '앱을 다시 시작한 뒤 연결 상태를 다시 확인해 주세요.']; return <article className="connection-guide-card" key={item.id}><div><span className={item.status === 'example' ? 'guide-status example' : 'guide-status'}>{item.status === 'example' ? '예시 데이터 사용 중' : '연결 필요'}</span><h3>{guide?.title || item.name}</h3></div><p>{item.message}</p>{guide && <button type="button" className="connection-apply-link" onClick={openPortal}>데이터·API 마켓에서 신청하기 <b>↗</b></button>}<div className="connection-search"><b>마켓 검색어</b><span>{guide?.search || item.name}</span></div><ol>{steps.map((step, index) => <li key={step}><b>{index + 1}</b>{step}</li>)}</ol><small>등록할 연결 정보: {guide?.required || item.required}</small></article> })}</div>}
  </section>
}
