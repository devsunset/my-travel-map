import { useEffect, useState } from 'react'
import type { Place } from '../data'
import { api } from '../lib/api'

type Detail = {
  title: string
  address: string
  phone: string
  overview: string
  homepage: string
  use_time: string
  rest_date: string
  fee: string
  parking: string
  image_url: string
}

export default function PlaceDetail({ place, onClose, onRecord, onFavorite, favorite }: {
  place: Place | null
  onClose: () => void
  onRecord: (place: Place) => void
  onFavorite: (place: Place) => void
  favorite: boolean
}) {
  const [detail, setDetail] = useState<Detail | null>(null)
  const [message, setMessage] = useState('')
  useEffect(() => {
    if (!place) return
    setDetail(null)
    if (!place.id.startsWith('tour-')) { setMessage(''); return }
    setMessage('상세 정보를 불러오는 중이에요.')
    let active = true
    const contentId = place.id.replace(/^tour-/, '')
    api(`tour/details?content_id=${encodeURIComponent(contentId)}`)
      .then(async (response) => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.detail || '상세 정보를 불러오지 못했어요.')
        if (active) { setDetail(data); setMessage('') }
      })
      .catch((error: unknown) => { if (active) setMessage(error instanceof Error ? error.message : '상세 정보를 불러오지 못했어요.') })
    return () => { active = false }
  }, [place])
  if (!place) return null
  const info = detail || { title: place.title, address: place.address || '정보 없음', phone: '정보 없음', overview: place.description || '정보 없음', homepage: '', use_time: '정보 없음', rest_date: '정보 없음', fee: '정보 없음', parking: '정보 없음', image_url: '' }
  return <div className="detail-backdrop" role="presentation"><section className="place-detail" role="dialog" aria-modal="true" aria-labelledby="place-detail-title">
    <button className="icon-button" onClick={onClose} aria-label="상세 정보 닫기">×</button>
    {info.image_url ? <img src={info.image_url} alt={`${info.title} 대표 이미지`} className="detail-image" /> : <div className="detail-image-placeholder" aria-hidden="true">⌖</div>}
    <span className="eyebrow">{place.category}</span><h2 id="place-detail-title">{info.title}</h2>
    <p className="detail-address">{info.address || '정보 없음'}</p>
    {message ? <p className="state">{message}</p> : <><p className="detail-overview">{info.overview || '정보 없음'}</p><dl className="detail-list"><div><dt>전화번호</dt><dd>{info.phone || '정보 없음'}</dd></div><div><dt>이용시간</dt><dd>{info.use_time || '정보 없음'}</dd></div><div><dt>휴무일</dt><dd>{info.rest_date || '정보 없음'}</dd></div><div><dt>이용요금</dt><dd>{info.fee || '정보 없음'}</dd></div><div><dt>주차</dt><dd>{info.parking || '정보 없음'}</dd></div></dl></>}
    <div className="detail-actions"><button className="primary-button" onClick={() => onRecord(place)}>이곳 기록하기 <span>→</span></button><button className="secondary-button" onClick={() => onFavorite(place)}>{favorite ? '저장 해제' : '즐겨찾기'}</button></div>
  </section></div>
}
