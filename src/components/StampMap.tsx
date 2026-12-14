import { useEffect, useMemo, useState } from 'react'
import { GeoJSON, MapContainer, Popup, TileLayer } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

type GeoFeature = GeoJSON.Feature<GeoJSON.Geometry, { name?: string }>
type GeoData = GeoJSON.FeatureCollection<GeoJSON.Geometry, { name?: string }>

type Props = {
  visitedRegions: string[]
  visitCounts: Record<string, number>
}

const normalizeRegion = (name: string) => name
  .replace('강원도', '강원특별자치도')
  .replace('전라북도', '전북특별자치도')

export default function StampMap({ visitedRegions, visitCounts }: Props) {
  const [boundary, setBoundary] = useState<GeoData | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let active = true
    fetch(`${import.meta.env.BASE_URL}data/korea-provinces.geojson`)
      .then((response) => {
        if (!response.ok) throw new Error('boundary unavailable')
        return response.json() as Promise<GeoData>
      })
      .then((data) => { if (active) setBoundary(data) })
      .catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [])

  const visited = useMemo(() => new Set(visitedRegions), [visitedRegions])
  const styleFor = (feature?: GeoFeature) => {
    const name = normalizeRegion(feature?.properties?.name || '')
    const isVisited = visited.has(name)
    return {
      fillColor: isVisited ? '#3d78b8' : '#dce2e7',
      fillOpacity: isVisited ? 0.72 : 0.52,
      color: isVisited ? '#245b91' : '#aeb9c3',
      weight: isVisited ? 1.6 : 1,
    }
  }

  const eachRegion = (feature: GeoFeature, layer: L.Layer) => {
    const name = normalizeRegion(feature.properties?.name || '알 수 없는 지역')
    const count = visitCounts[name] || 0
    layer.bindPopup(`<div class="stamp-map-popup"><b>${name}</b><span>${count ? `${count}개의 추억 기록` : '아직 기록이 없어요'}</span></div>`)
    layer.on({
      mouseover: () => { if ('setStyle' in layer) (layer as L.Path).setStyle({ weight: 2.5, fillOpacity: visited.has(name) ? 0.86 : 0.68 }) },
      mouseout: () => { if ('setStyle' in layer) (layer as L.Path).setStyle(styleFor(feature)) },
    })
  }

  if (failed) return <div className="stamp-map-empty">지역 경계 정보를 불러오지 못했어요.</div>
  return <div className="stamp-map-wrap">
    <MapContainer center={[36.3, 127.85]} zoom={7} minZoom={6} maxZoom={10} className="stamp-map" scrollWheelZoom>
      <TileLayer attribution="&copy; OpenStreetMap contributors" url="https://tiles.osm.kr/hot/{z}/{x}/{y}.png" />
      {boundary && <GeoJSON data={boundary} style={styleFor} onEachFeature={eachRegion} />}
    </MapContainer>
    {!boundary && <div className="stamp-map-loading">대한민국 지역 지도를 준비하고 있어요…</div>}
    <div className="stamp-map-legend" aria-label="방문 지역 색상 안내"><span><i className="visited" />기록한 지역</span><span><i />아직 기록 없는 지역</span></div>
  </div>
}
