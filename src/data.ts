export type Place = {
  id: string
  title: string
  category: '관광지' | '축제' | '맛집' | '주소'
  region: string
  description: string
  lat: number
  lng: number
  address?: string
  date?: string
}
export type DataSource = { id: string; name: string; description: string; connected: boolean }
export type TransportItem = { name: string; depart: string; arrive: string; mode: 'rail' | 'bus' }
export const regionList = ['서울특별시','부산광역시','대구광역시','인천광역시','광주광역시','대전광역시','울산광역시','세종특별자치시','경기도','강원특별자치도','충청북도','충청남도','전북특별자치도','전라남도','경상북도','경상남도','제주특별자치도']
// 행정안전부가 공개한 2025년 12월 31일 기준 행정구역 현황을 2026년 11월 30일에 확인한 값입니다.
export const regionalUnitSnapshot = {
  value: 17,
  unit: '개 시·도',
  asOf: '2025년 12월 31일 기준',
  checkedAt: '2026-11-30',
  source: {
    name: '행정안전부 · 2026년 지방자치단체 행정구역 및 인구 현황',
    url: 'https://www.mois.go.kr/frt/bbs/type001/commonSelectBoardArticle.do?bbsId=BBSMSTR_000000000055&nttId=128138',
  },
} as const
