import { useEffect, useState } from 'react'
import type { Memory } from './KoreaMap'
import type { Place } from '../data'
type Form = Omit<Memory, 'id'>
const emotions = ['행복','설렘','힐링','감동','즐거움','아쉬움','다시 가고 싶은 곳']
const categories = ['여행지','관광지','음식점','숙소','문화시설','개인 장소']
const localToday = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}` }
const freshForm = (selectedPlace: Place | null, point: { lat: number; lng: number } | null): Form => ({
  place_name: selectedPlace?.title || '', address: selectedPlace?.address || selectedPlace?.region || '',
  visit_date: localToday(), note: '', emotion: '행복', image_url: '', lat: point?.lat ?? 0, lng: point?.lng ?? 0,
  memory_title: '', place_category: '여행지', companion: '', rating: 0, is_private: true,
})
export default function MemoryForm({ point, selected, selectedPlace, onClose, onSave }: { point:{lat:number;lng:number}|null; selected:Memory|null; selectedPlace:Place|null; onClose:()=>void; onSave:(form:Form,id?:number)=>Promise<void> }) {
 const [form,setForm]=useState<Form>(() => freshForm(selectedPlace, point)); const [error,setError]=useState(''); const [imageError,setImageError]=useState(''); const [saving,setSaving]=useState(false)
 const open = !!point || !!selected
 useEffect(()=>{ setForm(selected ?? freshForm(selectedPlace, point)); setError(''); setImageError(''); setSaving(false) },[point,selected,selectedPlace])
 useEffect(()=>{ if(!open) return; const onKey = (event: KeyboardEvent) => { if(event.key === 'Escape') onClose() }; window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey) },[open,onClose])
 if(!open) return null
 const update=(key:keyof Form,value:string|number|boolean)=>setForm(old=>({...old,[key]:value}))
 const submit=async(e:React.FormEvent)=>{
   e.preventDefault()
   const imageUrl = form.image_url.trim()
   if(!form.place_name.trim())return setError('장소명을 입력해 주세요.')
   if(!form.visit_date)return setError('방문일을 선택해 주세요.')
   if(!form.emotion)return setError('오늘의 감정을 선택해 주세요.')
   if(imageUrl && !/^https?:\/\/[^\s]+$/i.test(imageUrl))return setImageError('대표 이미지 URL은 http:// 또는 https:// 주소만 입력할 수 있어요.')
   setSaving(true); setError(''); setImageError('')
   try{ await onSave({...form, image_url: imageUrl, place_name: form.place_name.trim(), note: form.note.trim(), memory_title: form.memory_title.trim(), address: form.address.trim(), companion: form.companion.trim()}, selected?.id) }
   catch(cause){ setError(cause instanceof Error?cause.message:'여행 기록을 저장하지 못했어요.') }
   finally{ setSaving(false) }
 }
 return <div className="sheet-backdrop" role="presentation" onClick={event => { if(event.target === event.currentTarget) onClose() }}><form className="memory-sheet" role="dialog" aria-modal="true" aria-labelledby="memory-sheet-title" onSubmit={submit}><div className="sheet-head"><div><span className="eyebrow">{selected?'MEMORY EDIT':'NEW PIN'}</span><h2 id="memory-sheet-title">{selected?'기록을 다듬어 볼까요?':'어떤 순간을 남길까요?'}</h2><p>{selected?'나만 볼 수 있는 여행 장면을 차분히 정리해 보세요.':'선택한 위치와 장소 정보가 미리 채워졌어요. 장소명과 감정을 확인해 주세요.'}</p></div><button className="icon-button" type="button" onClick={onClose} aria-label="닫기">×</button></div><label>추억 제목<input value={form.memory_title} onChange={e=>update('memory_title',e.target.value)} placeholder="예: 비가 그친 뒤의 바다" maxLength={120}/></label><label>장소명<input value={form.place_name} onChange={e=>update('place_name',e.target.value)} placeholder="방문한 장소명을 입력하세요" maxLength={120} autoFocus required/></label><label>주소 또는 위치 설명<input value={form.address} onChange={e=>update('address',e.target.value)} placeholder="주소나 위치 설명을 입력하세요" maxLength={300}/></label><div className="two-fields"><label>방문일<input type="date" value={form.visit_date} onChange={e=>update('visit_date',e.target.value)} required/></label><label>장소 분류<select value={form.place_category} onChange={e=>update('place_category',e.target.value)}>{categories.map(x=><option key={x}>{x}</option>)}</select></label></div><div><span className="label-title">오늘의 감정</span><div className="emotion-grid" role="group" aria-label="오늘의 감정 선택">{emotions.map(x=><button type="button" aria-pressed={form.emotion===x} className={form.emotion===x?'emotion active':'emotion'} onClick={()=>update('emotion',x)} key={x}>{x}</button>)}</div></div><div className="two-fields"><label>함께한 사람<input value={form.companion} onChange={e=>update('companion',e.target.value)} placeholder="예: 가족, 친구, 혼자" maxLength={50}/></label><label>개인 만족도<select value={form.rating} onChange={e=>update('rating',Number(e.target.value))}><option value={0}>선택 안 함</option>{[1,2,3,4,5].map(x=><option value={x} key={x}>{x}점</option>)}</select></label></div><label>기억하고 싶은 한마디<textarea value={form.note} onChange={e=>update('note',e.target.value)} placeholder="그날의 풍경과 마음을 남겨 보세요." rows={4} maxLength={2000}/></label><label>대표 이미지 URL (선택)<input type="url" value={form.image_url} onChange={e=>{update('image_url',e.target.value); setImageError('')}} placeholder="https://... 이미지 주소" inputMode="url" maxLength={2048} aria-invalid={!!imageError}/>{imageError?<small className="form-error">{imageError}</small>:<small className="field-hint">비워 두어도 괜찮아요. http:// 또는 https:// 이미지 주소만 연결할 수 있어요.</small>}</label><label className="private-choice"><input type="checkbox" checked={!!form.is_private} onChange={e=>update('is_private',e.target.checked)}/><span><b>비공개 기록</b><small>내 여행 기록은 기본적으로 나만 볼 수 있어요.</small></span></label>{error&&<p className="form-error" role="alert">{error}</p>}<button className="primary-button sheet-submit" type="submit" disabled={saving}>{saving?'저장하고 있어요…':selected?'수정 내용 저장하기':'나의 추억으로 저장하기'} <span>→</span></button><p className="form-hint">사진 파일 업로드는 지원하지 않아요. 이미지 주소(URL)를 입력하면 대표 이미지로 연결됩니다.</p></form></div>
}
