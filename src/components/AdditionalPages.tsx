import type { Place } from '../data'
import CityTourRestaurants from './CityTourRestaurants'
import FacilitiesPanel from './FacilitiesPanel'
import RegionalInfoPanel from './RegionalInfoPanel'
import TourSearchPanel from './TourSearchPanel'
import TransportSearchPanel from './TransportSearchPanel'

type Source = { id: string; name: string; description: string; connected: boolean }
type Page = '여행지 찾기' | '시티투어 맛집' | '지역 정보' | '주변 편의시설' | string

export default function AdditionalPages({ page, sources, onChoose, onPlaceDetail }: {
  page: Page
  sources: Source[]
  onChoose: (place: Partial<Place>) => void
  onPlaceDetail: (place: Place) => void
}) {
  if (page === '여행지 찾기') return <TourSearchPanel onSelect={onPlaceDetail} />
  if (page === '시티투어 맛집') return <CityTourRestaurants onChoose={place => onChoose({ ...place, id: `citytour-${place.title}`, category: '맛집', description: '시티투어 코스와 함께 살펴보는 맛집 정보예요.' })} />
  if (page === '지역 정보') return <><RegionalInfoPanel sources={sources} onChoose={place => onChoose({ ...place, category: '관광지', description: '지역 관광 정보예요.' })} /><TransportSearchPanel /></>
  if (page === '주변 편의시설') return <FacilitiesPanel sources={sources} />
  return null
}
