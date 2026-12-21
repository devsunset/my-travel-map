import { useEffect, useMemo, useState } from 'react'
import { MapContainer, Marker, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { Place } from '../data'
export type Memory = { id: number; place_name: string; address: string; visit_date: string; note: string; emotion: string; image_url: string; lat: number; lng: number; memory_title?: string; place_category?: string; companion?: string; rating?: number; is_private?: boolean | number }
type PinKind = 'memory' | 'festival' | 'food' | 'place'
const icon = (kind: PinKind) => {
  const labels: Record<PinKind, string> = { memory: '최근 기록', festival: '축제', food: '맛집', place: '관광지' }
  const symbols: Record<PinKind, string> = { memory: '●', festival: '✦', food: '●', place: '●' }
  return L.divIcon({
    className: 'map-pin-wrap',
    html: `<span class="map-pin map-pin-${kind}" role="img" aria-label="${labels[kind]}"><i>${symbols[kind]}</i></span>`,
    iconSize: [42, 52], iconAnchor: [21, 49], popupAnchor: [0, -43],
  })
}
function MapReady() {
  const map = useMap()
  useEffect(() => {
    const refresh = () => map.invalidateSize({ animate: false, pan: false })
    const frame = window.requestAnimationFrame(refresh)
    const timer = window.setTimeout(refresh, 220)
    const observer = new ResizeObserver(refresh)
    observer.observe(map.getContainer())
    map.whenReady(refresh)
    window.addEventListener('resize', refresh)
    return () => { window.cancelAnimationFrame(frame); window.clearTimeout(timer); observer.disconnect(); window.removeEventListener('resize', refresh) }
  }, [map])
  return null
}
function MapClick({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (event) => onPick(event.latlng.lat, event.latlng.lng) })
  return null
}
type Props = { className?: string; places: Place[]; memories: Memory[]; showPlaces: boolean; showFestivals: boolean; showVisitRegions?: boolean; onPick: (lat: number, lng: number) => void; onPlaceClick: (place: Place) => void; onMemoryClick: (memory: Memory) => void }
export default function KoreaMap({ className = '', places, memories, showPlaces, showFestivals, showVisitRegions = false, onPick, onPlaceClick, onMemoryClick }: Props) {
  const filtered = useMemo(() => places.filter((item) => item.category === '관광지' || item.category === '맛집' ? showPlaces : showFestivals), [places, showPlaces, showFestivals])
  return <MapContainer center={[36.35, 127.85]} zoom={7} className={`map-view ${className}`} scrollWheelZoom>
    <TileLayer attribution="&copy; OpenStreetMap contributors" url="https://tiles.osm.kr/hot/{z}/{x}/{y}.png" />
    <MapReady /><MapClick onPick={onPick} />
    {filtered.map((place) => <Marker key={place.id} position={[place.lat, place.lng]} icon={icon(place.category === '축제' ? 'festival' : place.category === '맛집' ? 'food' : 'place')} eventHandlers={{ click: () => onPlaceClick(place) }}><Popup><div className="popup-card"><b>{place.title}</b><span>{place.region} · {place.category}</span><p>{place.description}</p><button type="button" className="popup-action" onClick={() => onPlaceClick(place)}>이곳 기록하기</button></div></Popup></Marker>)}
    {memories.map((memory) => <Marker key={`memory-${memory.id}`} position={[memory.lat, memory.lng]} icon={icon('memory')}><Popup><div className="popup-card">{memory.image_url ? <img className="popup-image" src={memory.image_url} alt={`${memory.place_name} 대표 이미지`} /> : <div className="popup-memory-art" aria-hidden="true">{memory.emotion}</div>}<b>{memory.place_name}</b><span>{memory.visit_date} · {memory.emotion}</span><p>{memory.note || '남긴 메모가 없어요.'}</p><button type="button" className="popup-action" onClick={() => onMemoryClick(memory)}>이 기록 수정하기</button></div></Popup></Marker>)}
  </MapContainer>
}
