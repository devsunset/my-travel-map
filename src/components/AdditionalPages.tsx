import type { Place } from '../data'
import AddressSearchPanel from './AddressSearchPanel'

type Page = '주소 찾기' | string

export default function AdditionalPages({ page, onChoose, onFavorite }: {
  page: Page
  onChoose: (place: Partial<Place>) => void
  onFavorite: (place: Partial<Place>) => void
}) {
  if (page === '주소 찾기') return <AddressSearchPanel onSelect={onChoose} onFavorite={onFavorite} />
  return null
}
