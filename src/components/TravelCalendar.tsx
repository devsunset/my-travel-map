import { useMemo, useState } from 'react'
import type { Memory } from './KoreaMap'

const weekdays = ['일', '월', '화', '수', '목', '금', '토']

const toKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const mood: Record<string, string> = { 행복: '☺', 설렘: '✦', 힐링: '☘', 감동: '♥', 즐거움: '☀', 아쉬움: '☾', '다시 가고 싶은 곳': '↗' }

export default function TravelCalendar({ memories, loading = false, onSelect }: { memories: Memory[]; loading?: boolean; onSelect: (memory: Memory) => void }) {
  const [cursor, setCursor] = useState(() => new Date())
  const [selectedKey, setSelectedKey] = useState('')
  const year = cursor.getFullYear()
  const month = cursor.getMonth()
  const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}`
  const byDate = useMemo(() => memories.reduce<Record<string, Memory[]>>((all, item) => {
    ;(all[item.visit_date] ||= []).push(item)
    return all
  }, {}), [memories])
  const start = new Date(year, month, 1)
  const end = new Date(year, month + 1, 0)
  const cells = Array.from({ length: start.getDay() + end.getDate() }, (_, index) => index < start.getDay() ? null : new Date(year, month, index - start.getDay() + 1))
  const selected = selectedKey ? byDate[selectedKey] || [] : []
  const changeMonth = (amount: number) => { setCursor(old => new Date(old.getFullYear(), old.getMonth() + amount, 1)); setSelectedKey('') }
  const monthDays = Object.entries(byDate).filter(([key]) => key.startsWith(monthPrefix)).length
  const todayKey = toKey(new Date())

  return <section className="content-panel calendar-panel">
    <div className="page-heading"><div><span className="eyebrow">TRAVEL CALENDAR</span><h1>날짜로 다시 만나는 여행</h1><p>기록한 날을 눌러 그날의 장소와 마음을 다시 꺼내 보세요.</p></div></div>
    <div className="calendar-summary"><span>이번 달 기록</span><b>{monthDays}일</b><i>총 {memories.length}개의 추억</i></div>
    <div className="calendar-head"><button type="button" onClick={() => changeMonth(-1)} aria-label="이전 달">←</button><h2 aria-live="polite">{year}년 {month + 1}월</h2><button type="button" onClick={() => changeMonth(1)} aria-label="다음 달">→</button></div>
    {loading ? <div className="loading-state"><span className="spinner" aria-hidden="true"/><span>달력을 불러오는 중이에요…</span></div> : <div className="calendar-grid" role="grid" aria-label={`${year}년 ${month + 1}월 여행 달력`}>{weekdays.map(day => <b key={day} className="calendar-weekday" role="columnheader">{day}</b>)}{cells.map((date, index) => {
      if (!date) return <span className="calendar-blank" key={`blank-${index}`} aria-hidden="true" />
      const key = toKey(date); const dayMemories = byDate[key] || []; const active = selectedKey === key
      return <button type="button" key={key} role="gridcell" aria-pressed={active} aria-current={key === todayKey ? 'date' : undefined} aria-label={`${month + 1}월 ${date.getDate()}일${dayMemories.length ? `, 기록 ${dayMemories.length}개` : ''}`} onClick={() => setSelectedKey(active ? '' : key)} className={`calendar-day ${dayMemories.length ? 'has-memory' : ''} ${active ? 'active' : ''} ${key === todayKey ? 'is-today' : ''}`}><span>{date.getDate()}</span>{dayMemories.length > 0 && <em aria-hidden="true">{dayMemories.slice(0, 3).map(item => mood[item.emotion] || '•').join(' ')}</em>}</button>
    })}</div>}
    {!loading && <div className="calendar-notes"><div><b>{selectedKey ? `${selectedKey}의 기록` : '날짜를 선택해 주세요'}</b><span>{selected.length ? `${selected.length}개의 여행 장면이 있어요.` : '표시된 날짜에는 여행 기록이 있어요.'}</span></div>{selected.map(item => <button key={item.id} type="button" onClick={() => onSelect(item)}><i aria-hidden="true">{mood[item.emotion] || '•'}</i><span><b>{item.memory_title || item.place_name}</b><small>{item.place_name} · {item.emotion}</small></span><strong>수정하기 →</strong></button>)}</div>}
  </section>
}
