import { useEffect, useMemo, useRef, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import KoreaMap, { type Memory } from './components/KoreaMap'
import MemoryForm from './components/MemoryForm'
import StampMap from './components/StampMap'
import SettingsPanel from './components/SettingsPanel'
import TripPlanner, { type Trip, type TripDraft } from './components/TripPlanner'
import TravelCalendar from './components/TravelCalendar'
import AuthScreen from './components/AuthScreen'
import AdditionalPages from './components/AdditionalPages'
import { apiJson, clearSessionToken, getSessionToken, setUnauthorizedHandler } from './lib/api'
import { regionList, regionalUnitSnapshot, type Place } from './data'

type Page = '홈'|'여행 지도'|'주소 찾기'|'나의 추억'|'여행 달력'|'여행 도장 깨기'|'즐겨찾기'|'여행 동선'|'여행 통계'|'설정'
type Settings = { theme:string; font_scale:string; background:string; sidebar_style:string; density:string; card_style:string }
type Favorite = { id:number; title:string; category:string; region:string; description:string; lat:number; lng:number }
type PendingIntent = { type:'page'; page:Page } | { type:'memory'; place?:Partial<Place> } | { type:'map'; lat:number; lng:number }

const DEFAULT_SETTINGS: Settings = { theme:'sand', font_scale:'normal', background:'paper', sidebar_style:'glass', density:'airy', card_style:'rounded' }
const nav:Array<{label:Page;icon:string}>=[{label:'홈',icon:'⌂'},{label:'여행 지도',icon:'◌'},{label:'주소 찾기',icon:'⌕'},{label:'나의 추억',icon:'✦'},{label:'여행 달력',icon:'▦'},{label:'여행 도장 깨기',icon:'□'},{label:'즐겨찾기',icon:'♡'},{label:'여행 동선',icon:'⌁'},{label:'여행 통계',icon:'↗'},{label:'설정',icon:'⚙'}]
const emotionIcon:Record<string,string>={행복:'☺',설렘:'✦',힐링:'☘',감동:'♥',즐거움:'☀',아쉬움:'☾','다시 가고 싶은 곳':'↗'}
const chartColors=['#c96d45','#536d68','#d9a05b','#7a8f68','#8c6f9c','#5b88a5','#b86b77']
const regionAliases:Record<string,string[]>={'서울특별시':['서울'],'부산광역시':['부산'],'대구광역시':['대구'],'인천광역시':['인천'],'광주광역시':['광주'],'대전광역시':['대전'],'울산광역시':['울산'],'세종특별자치시':['세종'],'경기도':['경기'],'강원특별자치도':['강원'],'충청북도':['충북'],'충청남도':['충남'],'전북특별자치도':['전북','전라북도'],'전라남도':['전남'],'경상북도':['경북'],'경상남도':['경남'],'제주특별자치도':['제주']}
const localToday=()=>{const now=new Date();return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`}
const regionName=(value:string)=>{if(!value)return '';for(const r of regionList){if(value.includes(r))return r}for(const [r,aliases] of Object.entries(regionAliases)){if(aliases.some(alias=>value.includes(alias)))return r}return ''}

export default function App(){
 const [account,setAccount]=useState<{name:string;email:string}|null>(null); const [authLoading,setAuthLoading]=useState(true); const [showAuth,setShowAuth]=useState(false); const [authNotice,setAuthNotice]=useState('')
 const [page,setPage]=useState<Page>('홈'); const [showMobileNav,setShowMobileNav]=useState(false)
 const [memories,setMemories]=useState<Memory[]>([]); const [favorites,setFavorites]=useState<Favorite[]>([]); const [trips,setTrips]=useState<Trip[]>([])
 const [settings,setSettings]=useState<Settings>(DEFAULT_SETTINGS); const [loading,setLoading]=useState(true); const [error,setError]=useState('')
 const [point,setPoint]=useState<{lat:number;lng:number}|null>(null); const [draftPlace,setDraftPlace]=useState<Place|null>(null); const [editing,setEditing]=useState<Memory|null>(null)
 const [memoryFilter,setMemoryFilter]=useState('전체'); const [memoryOrder,setMemoryOrder]=useState<'latest'|'oldest'>('latest')
 const mapLookupId=useRef(0)
 const pendingIntent=useRef<PendingIntent|null>(null)

 const loadPersonalData=async()=>{
   setLoading(true)
   const jobs=await Promise.allSettled([apiJson<Memory[]>('memories'),apiJson<Favorite[]>('favorites'),apiJson<Trip[]>('trips'),apiJson<Settings>('settings')])
   if(jobs[0].status==='fulfilled')setMemories(jobs[0].value)
   if(jobs[1].status==='fulfilled')setFavorites(jobs[1].value)
   if(jobs[2].status==='fulfilled')setTrips(jobs[2].value)
   if(jobs[3].status==='fulfilled')setSettings(jobs[3].value)
   const failed=jobs.find(x=>x.status==='rejected')
   if(failed?.status==='rejected'){
     if(getSessionToken())setError(failed.reason instanceof Error?failed.reason.message:'여행 정보를 불러오지 못했어요.')
   }else setError('')
   setLoading(false)
 }

 useEffect(()=>{
   let active=true
   const boot=async()=>{
     const token=getSessionToken()
     if(token){
       try{
         const user=await apiJson<{name:string;email:string}>('auth/me')
         if(!active)return
         setAccount(user)
         await loadPersonalData()
       }catch(cause){
         if(!active)return
         if(getSessionToken())setError(cause instanceof Error?cause.message:'로그인 정보를 확인하지 못했어요.')
       }
     }
     if(active){setLoading(false);setAuthLoading(false)}
   }
   void boot()
   return()=>{active=false}
 },[])

 useEffect(()=>{
   setUnauthorizedHandler(()=>{
     pendingIntent.current={type:'page',page}
     setAccount(null); setMemories([]); setFavorites([]); setTrips([]); setSettings(DEFAULT_SETTINGS); setLoading(false); setError('')
     setAuthNotice('로그인 시간이 만료되었어요. 다시 로그인해 주세요.')
     setShowAuth(true)
   })
   return()=>setUnauthorizedHandler(null)
 },[page])

 useEffect(()=>{
   document.documentElement.dataset.theme=settings.theme
   document.documentElement.dataset.background=settings.background
   document.documentElement.dataset.fontScale=settings.font_scale
   document.documentElement.dataset.sidebar=settings.sidebar_style||'glass'
   document.documentElement.dataset.density=settings.density||'airy'
   document.documentElement.dataset.cards=settings.card_style||'rounded'
 },[settings])

 const prepareMemoryForm=(place?:Partial<Place>)=>{mapLookupId.current+=1;setEditing(null);setDraftPlace(place?{id:place.id||'regional',title:place.title||'선택한 지도 위치',category:place.category||'주소',region:place.region||'지도 위치',address:place.address||'',description:place.description||'선택한 장소예요.',lat:place.lat??37.5665,lng:place.lng??126.978}:null);setPoint(place?.lat!=null&&place?.lng!=null?{lat:place.lat,lng:place.lng}:{lat:37.5665,lng:126.978})}
 const openNewMemory=(place?:Partial<Place>)=>{if(!account){pendingIntent.current={type:'memory',place};setAuthNotice('');setShowAuth(true);setError('여행 기록을 저장하려면 로그인해 주세요.');return}prepareMemoryForm(place)}
 const selectPlace=(place:Place)=>{openNewMemory(place)}
 const lookupMapLocation=async(lat:number,lng:number)=>{const lookup=++mapLookupId.current;setEditing(null);setPoint(null);setDraftPlace(null);setError('선택한 위치 주소를 확인하고 있어요…');try{const place=await apiJson<Place>(`places/reverse?lat=${lat}&lng=${lng}`);if(lookup===mapLookupId.current){setPoint({lat,lng});setDraftPlace(place);setError('')}}catch{if(lookup===mapLookupId.current){setPoint({lat,lng});setDraftPlace({id:`map-${lat}-${lng}`,title:'선택한 지도 위치',category:'주소',region:'지도 위치',address:`지도 좌표 ${lat.toFixed(5)}, ${lng.toFixed(5)}`,description:'주소 정보를 찾지 못해 지도 좌표를 표시해요.',lat,lng});setError('')}}}
 const pickMapLocation=(lat:number,lng:number)=>{if(!account){pendingIntent.current={type:'map',lat,lng};setAuthNotice('');setShowAuth(true);setError('지도에서 여행 기록을 남기려면 로그인해 주세요.');return}void lookupMapLocation(lat,lng)}
 const closeSheet=()=>{mapLookupId.current+=1;setPoint(null);setDraftPlace(null);setEditing(null)}
 const saveMemory=async(item:Omit<Memory,'id'>,id?:number)=>{
   const saved=await apiJson<Memory>(id?`memories/${id}`:'memories',{method:id?'PUT':'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(item)})
   setMemories(old=>id?old.map(memory=>memory.id===id?saved:memory):[saved,...old])
   closeSheet()
   try{setTrips(await apiJson<Trip[]>('trips'))}catch{}
 }
 const deleteFavorite=async(id:number)=>{try{await apiJson(`favorites/${id}`,{method:'DELETE'});setFavorites(old=>old.filter(item=>item.id!==id))}catch(cause){setError(cause instanceof Error?cause.message:'즐겨찾기를 삭제하지 못했어요.')}}
 const addFavorite=async(place:Partial<Place>):Promise<boolean>=>{
   if(!account){pendingIntent.current={type:'page',page:'주소 찾기'};setAuthNotice('');setShowAuth(true);setError('즐겨찾기를 저장하려면 로그인해 주세요.');return false}
   if(!place.title||place.lat==null||place.lng==null){setError('저장할 장소 정보를 확인하지 못했어요.');return false}
   try{
     const saved=await apiJson<Favorite>('favorites',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title:place.title,category:place.category||'주소',region:place.region||'주소 검색',description:place.description||'',lat:place.lat,lng:place.lng})})
     setFavorites(old=>[saved,...old.filter(item=>item.id!==saved.id)])
     return true
   }catch(cause){setError(cause instanceof Error?cause.message:'즐겨찾기를 저장하지 못했어요.');return false}
 }
 const deleteMemory=async(id:number)=>{if(!confirm('이 추억을 지울까요?'))return;try{await apiJson(`memories/${id}`,{method:'DELETE'});setMemories(old=>old.filter(memory=>memory.id!==id));try{setTrips(await apiJson<Trip[]>('trips'))}catch{}}catch(cause){setError(cause instanceof Error?cause.message:'추억을 삭제하지 못했어요.')}}
 const saveTrip=async(trip:TripDraft,memoryIds:number[],id?:number)=>{
   const saved=await apiJson<Trip>(id?`trips/${id}`:'trips',{method:id?'PUT':'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...trip,memory_ids:memoryIds})})
   setTrips(old=>id?old.map(item=>item.id===id?saved:item):[saved,...old])
   return saved
 }
 const deleteTrip=async(id:number)=>{try{await apiJson(`trips/${id}`,{method:'DELETE'});setTrips(old=>old.filter(trip=>trip.id!==id))}catch(cause){setError(cause instanceof Error?cause.message:'여행 일정을 삭제하지 못했어요.');throw cause}}
 const saveSettings=async(value:Settings)=>{const saved=await apiJson<Settings>('settings',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(value)});setSettings(saved)}

 const regionCounts=useMemo(()=>memories.reduce<Record<string,number>>((all,m)=>{const r=regionName(m.address);if(r)all[r]=(all[r]||0)+1;return all},{}),[memories])
 const regions=new Set(Object.keys(regionCounts))
 const latest=memories[0]
 const counts=Object.entries(memories.reduce<Record<string,number>>((a,m)=>{const y=m.visit_date.slice(0,4);a[y]=(a[y]||0)+1;return a},{})).map(([name,value])=>({name,value})).sort((a,b)=>a.name.localeCompare(b.name))
 const emotionCounts=Object.entries(memories.reduce<Record<string,number>>((a,m)=>{a[m.emotion]=(a[m.emotion]||0)+1;return a},{})).map(([name,value])=>({name,value})).sort((a,b)=>b.value-a.value)
 const displayedMemories=useMemo(()=>[...memories].filter(m=>memoryFilter==='전체'||m.emotion===memoryFilter).sort((a,b)=>memoryOrder==='latest'?b.visit_date.localeCompare(a.visit_date):a.visit_date.localeCompare(b.visit_date)),[memories,memoryFilter,memoryOrder])
 const todayMemories=useMemo(()=>memories.filter(m=>m.visit_date.slice(5)===localToday().slice(5)),[memories])

 const switchPage=(x:Page)=>{const personal:Page[]=['나의 추억','여행 달력','여행 도장 깨기','즐겨찾기','여행 동선','여행 통계','설정'];if(personal.includes(x)&&!account){pendingIntent.current={type:'page',page:x};setAuthNotice('');setShowAuth(true);setError('이 메뉴는 로그인 후 나만의 여행 정보로 이용할 수 있어요.');return}setPage(x);setError('');setShowMobileNav(false);window.scrollTo({top:0,behavior:'smooth'})}
 const map=(klass='',visited=false)=><KoreaMap className={klass} places={[]} memories={memories} showPlaces={false} showFestivals={false} showVisitRegions={visited} onPick={pickMapLocation} onPlaceClick={selectPlace} onMemoryClick={m=>{setDraftPlace(null);setEditing(m)}}/>

 if(authLoading) return <main className="auth-loading" role="status">여행 지도를 준비하고 있어요…</main>

 const signOut=async()=>{try{await apiJson('auth/logout',{method:'POST'})}catch{}finally{clearSessionToken();setAccount(null);setMemories([]);setFavorites([]);setTrips([]);setSettings(DEFAULT_SETTINGS);setPage('홈');setError('');setAuthNotice('')}}
 const accountName=account?.name||'여행자'
 const openAuth=()=>{setAuthNotice('');setShowAuth(true)}

 return <div className="app-shell">
   <aside className="sidebar">
     <div className="brand"><span>⌖</span><div><b>구석구석</b><em>TRAVEL JOURNAL</em></div></div>
     <div className="account-summary"><span>{account?`${accountName} 님`:'기록을 시작해 보세요'}</span><button type="button" onClick={()=>account?signOut():openAuth()}>{account?'로그아웃':'로그인'}</button></div>
     <p className="sidebar-label">나의 여행</p>
     <nav aria-label="주요 메뉴">{nav.map(x=><button type="button" className={page===x.label?'nav-item selected':'nav-item'} onClick={()=>switchPage(x.label)} key={x.label} aria-current={page===x.label?'page':undefined}><i aria-hidden="true">{x.icon}</i>{x.label}</button>)}</nav>
     <div className="side-note"><span>이번 계절의 지도</span><strong>{memories.length?`${memories.length}개의 장면을 기록했어요`:'첫 번째 장소를 기록해 보세요'}</strong><button type="button" onClick={()=>openNewMemory()}>새로운 기록 <b>+</b></button></div>
   </aside>
   <main>
     <header className="mobile-head"><div className="brand"><span>⌖</span><div><b>구석구석</b><em>TRAVEL JOURNAL</em></div></div><button type="button" onClick={()=>openNewMemory()} aria-label="새 여행 기록 남기기">+</button></header>
     {error&&<div className="error-banner" role="alert"><span>{error}</span><button type="button" onClick={()=>setError('')} aria-label="오류 메시지 닫기">닫기</button></div>}

     {page==='홈'&&<>
       <section className="hero"><div className="hero-copy"><span className="eyebrow">PERSONAL TRAVEL ATLAS</span><h1>여행의 순간을<br/> <i>나만의 풍경</i>으로.</h1><p>다녀온 곳과 그날의 마음을 한곳에 차분히 기록해 보세요.</p><button type="button" className="hero-action" onClick={()=>openNewMemory()}>오늘의 추억 남기기 <b>→</b></button></div><div className="hero-orbit" aria-hidden="true"><span>대한민국</span><b>✦</b><i>기록한 여정</i></div></section>
       <section className="stats" aria-label="여행 요약">
         <div><span>총 방문 장소</span><b>{memories.length}<small>곳</small></b><i>기록한 발자국</i></div>
         <div><span>방문 지역 수</span><b>{regions.size}<small>곳</small></b><i>새롭게 만난 도시</i></div>
         <div className="latest-stat"><span>최근 방문 장소</span><b>{latest?.place_name||'아직 없어요'}</b><i>{latest?latest.visit_date:'첫 여행을 기다리고 있어요'}</i></div>
         <div><span>작성한 추억 수</span><b>{memories.length}<small>개</small></b><i>다시 꺼내 볼 이야기</i></div>
       </section>
       <section className="map-section"><div className="map-toolbar"><div className="map-toolbar-head"><div><span className="eyebrow">MY TRAVEL MAP</span><h2>나의 여행 지도</h2></div><button type="button" className="primary-button map-add-button" onClick={()=>openNewMemory()}>기록 추가 <span>+</span></button></div><p className="map-toolbar-desc">지도를 눌러 나만의 여행 기록을 남겨 보세요.</p></div>{map()}</section>
       {todayMemories.length>0&&<section className="anniversary-card"><span>ON THIS DAY</span><h2>오늘의 지난 여행</h2>{todayMemories.map(m=><button type="button" key={m.id} onClick={()=>{setDraftPlace(null);setEditing(m)}}>{m.visit_date.slice(0,4)}년 오늘 · <b>{m.place_name}</b>에서 남긴 {m.emotion}의 기억</button>)}</section>}
       <section className="recent"><div className="section-title"><div><span className="eyebrow">RECENT NOTES</span><h2>최근 기록</h2></div><button type="button" className="text-button" onClick={()=>switchPage('나의 추억')}>모두 보기 <b>→</b></button></div>{loading?<div className="loading-state"><span className="spinner" aria-hidden="true"/><span>기록을 불러오는 중이에요…</span></div>:memories.slice(0,3).map(m=><div className="recent-row" key={m.id}><span aria-hidden="true">{emotionIcon[m.emotion]}</span><div><b>{m.memory_title||m.place_name}</b><small>{m.visit_date} · {m.emotion}</small></div></div>)}{!loading&&!memories.length&&<p className="state">첫 기록을 남겨 보세요.</p>}</section>
     </>}

     {page==='여행 지도'&&<section className="content-panel full-map"><div className="page-heading"><div><span className="eyebrow">YOUR ATLAS</span><h1>기억이 머문 지도</h1><p>지도를 눌러 내 여행의 장소와 순간을 직접 기록해 보세요.</p></div><button type="button" className="primary-button" onClick={()=>openNewMemory()}>기록 추가 <span>+</span></button></div>{map('wide-map',true)}<p className="visit-map-note"><i/>저장한 기록은 지도 위 파란 핀으로 표시돼요.</p></section>}

     {page==='나의 추억'&&<section className="content-panel memories-panel"><div className="page-heading"><div><span className="eyebrow">JOURNAL ARCHIVE</span><h1>내가 남긴 장면들</h1><p>날짜와 감정으로 다시 꺼내 보는 여행의 조각이에요.</p></div><button type="button" className="primary-button" onClick={()=>openNewMemory()}>새 기록 남기기 <span>→</span></button></div><div className="memory-controls"><select value={memoryFilter} onChange={e=>setMemoryFilter(e.target.value)} aria-label="감정으로 거르기"><option>전체</option>{Object.keys(emotionIcon).map(x=><option key={x}>{x}</option>)}</select><button type="button" onClick={()=>setMemoryOrder(memoryOrder==='latest'?'oldest':'latest')} aria-label={`정렬 순서: ${memoryOrder==='latest'?'최신순':'오래된순'}`}>{memoryOrder==='latest'?'최신순':'오래된순'}</button></div>{loading?<div className="loading-state"><span className="spinner" aria-hidden="true"/><span>추억을 불러오는 중이에요…</span></div>:!displayedMemories.length?<p className="empty">{memories.length?'조건에 맞는 기록이 없어요.':'아직 남긴 추억이 없어요. 첫 기록을 남겨 보세요.'}</p>:<div className="memory-list">{displayedMemories.map(m=><article className="memory-card" key={m.id}><div className="memory-art">{m.image_url?<img src={m.image_url} alt={`${m.place_name} 대표 이미지`} loading="lazy"/>:<strong aria-hidden="true">{emotionIcon[m.emotion]}</strong>}</div><div className="memory-copy"><span>{m.visit_date} · {m.place_category||'여행지'} · {m.is_private?'비공개':'공개'}</span><h3>{m.memory_title||m.place_name}</h3><p>{m.note||'남겨 둔 메모가 없어요.'}</p><small>{m.place_name} · {m.address||'선택한 지도 위치'}{m.rating?` · 만족도 ${m.rating}점`:''}{m.companion?` · ${m.companion}`:''}</small></div><div className="card-actions"><button type="button" onClick={()=>{setDraftPlace(null);setEditing(m)}}>수정</button><button type="button" onClick={()=>deleteMemory(m.id)}>삭제</button></div></article>)}</div>}</section>}

     {page==='여행 달력'&&<TravelCalendar memories={memories} loading={loading} onSelect={m=>{setDraftPlace(null);setEditing(m)}}/>}

     {page==='여행 도장 깨기'&&<section className="content-panel stamp-panel"><div className="page-heading"><div><span className="eyebrow">KOREA CHECKLIST</span><h1>조금씩 채워 가는 대한민국</h1><p>방문 기록의 주소를 바탕으로 시·도를 색상으로 표시해요.</p></div><div className="stamp-total"><b>{regions.size}</b><span>/ {regionalUnitSnapshot.value} 지역</span></div></div><p className="data-source-note">행정구역 {regionalUnitSnapshot.value}{regionalUnitSnapshot.unit} · {regionalUnitSnapshot.asOf} · 출처 {regionalUnitSnapshot.source.name}</p><p className="personal-data-note">방문 장소·추억·연도별 여행 횟수는 내 기록을 바탕으로 계산됩니다.</p><StampMap visitedRegions={Array.from(regions)} visitCounts={regionCounts}/><div className="stamp-grid">{regionList.map(r=><div className={regions.has(r)?'stamp visited':'stamp'} key={r}><span aria-hidden="true">{regions.has(r)?'✓':'○'}</span><b>{r}</b><small>{regions.has(r)?`${regionCounts[r]}개 기록 완료`:'다음 여행지'}</small></div>)}</div></section>}

     {page==='즐겨찾기'&&<section className="content-panel favorite-panel"><div className="page-heading"><div><span className="eyebrow">SAVED PLACES</span><h1>다음 여행을 위한 저장</h1><p>기록해 둔 장소를 모아 두었어요.</p></div></div>{loading?<div className="loading-state"><span className="spinner" aria-hidden="true"/><span>즐겨찾기를 불러오는 중이에요…</span></div>:favorites.length?<div className="place-grid">{favorites.map(p=><article className="place-card" key={p.id}><div className="place-symbol" aria-hidden="true">♡</div><div><span>{p.region} · {p.category}</span><h3>{p.title}</h3><p>{p.description||'남겨 둔 장소예요.'}</p><button type="button" className="text-button" onClick={()=>selectPlace({...p,id:`favorite-${p.id}`,category:p.category as Place['category']})}>기록하기</button></div><button type="button" className="heart" aria-label={`${p.title} 즐겨찾기 삭제`} onClick={()=>deleteFavorite(p.id)}>♥</button></article>)}</div>:<p className="empty">아직 저장한 장소가 없어요. '주소 찾기'에서 마음에 드는 장소를 즐겨찾기에 저장해 보세요.</p>}</section>}

     {page==='여행 동선'&&<section className="content-panel"><TripPlanner memories={memories} trips={trips} loading={loading} onAdd={saveTrip} onRemove={deleteTrip}/></section>}

     {page==='여행 통계'&&<section className="content-panel insights-panel"><div className="page-heading"><div><span className="eyebrow">TRAVEL RHYTHM</span><h1>숫자로 보는 여행</h1><p>기록을 쌓을수록 나만의 여행 리듬이 선명해져요.</p></div></div><p className="personal-data-note">총 방문 수와 차트는 내 기록을 바탕으로 계산됩니다.</p><div className="stat-summary"><span>가장 많이 간 지역 <b>{Object.entries(regionCounts).sort((a,b)=>b[1]-a[1])[0]?.[0]||'아직 없어요'}</b></span><span>가장 자주 남긴 감정 <b>{emotionCounts[0]?.name||'아직 없어요'}</b></span><span>기록한 추억 <b>{memories.length}개</b></span></div>{loading?<div className="loading-state"><span className="spinner" aria-hidden="true"/><span>통계를 계산하고 있어요…</span></div>:<div className="chart-grid"><div className="chart-box">{counts.length?<ResponsiveContainer width="100%" height="100%"><BarChart data={counts}><CartesianGrid strokeDasharray="3 3" vertical={false}/><XAxis dataKey="name"/><YAxis allowDecimals={false}/><Tooltip/><Bar dataKey="value" fill="var(--color-primary)" radius={[7,7,0,0]}/></BarChart></ResponsiveContainer>:<p className="empty">아직 통계가 없어요.</p>}</div><div className="chart-box">{emotionCounts.length?<ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={emotionCounts} dataKey="value" nameKey="name" outerRadius={86}>{emotionCounts.map((entry,index)=><Cell key={entry.name} fill={chartColors[index%chartColors.length]}/>)}</Pie><Legend iconType="circle" wrapperStyle={{fontSize:12}}/><Tooltip/></PieChart></ResponsiveContainer>:<p className="empty">아직 감정 기록이 없어요.</p>}</div></div>}</section>}

     {page==='설정'&&account&&<SettingsPanel settings={settings} onPreview={setSettings} onSaved={saveSettings}/>}
     {page==='설정'&&!account&&<p className="state">설정을 저장하려면 로그인해 주세요.</p>}

     <AdditionalPages page={page} onChoose={openNewMemory} onFavorite={addFavorite}/>

     <nav className="bottom-nav" aria-label="빠른 메뉴">
       {nav.slice(0,5).map(x=><button type="button" className={page===x.label?'selected active':''} onClick={()=>switchPage(x.label)} key={x.label} aria-current={page===x.label?'page':undefined}><span aria-hidden="true">{x.icon}</span>{x.label}</button>)}
       <button type="button" className={showMobileNav?'selected active':''} onClick={()=>setShowMobileNav(value=>!value)} aria-expanded={showMobileNav} aria-controls="mobile-nav-menu"><span aria-hidden="true">•••</span>전체</button>
     </nav>
     {showMobileNav&&<nav className="mobile-nav-menu" id="mobile-nav-menu" aria-label="전체 메뉴">{nav.map(x=><button type="button" className={page===x.label?'selected':''} onClick={()=>{switchPage(x.label);setShowMobileNav(false)}} key={x.label}><span aria-hidden="true">{x.icon}</span>{x.label}</button>)}</nav>}
   </main>

   <MemoryForm point={point} selected={editing} selectedPlace={draftPlace} onClose={closeSheet} onSave={saveMemory}/>
   {showAuth&&<AuthScreen notice={authNotice} onClose={()=>{pendingIntent.current=null;setShowAuth(false);setAuthNotice('')}} onSignedIn={async user=>{setAccount(user);setShowAuth(false);setAuthNotice('');setError('');const intent=pendingIntent.current;pendingIntent.current=null;if(intent?.type==='page')setPage(intent.page);else if(intent?.type==='memory')prepareMemoryForm(intent.place);else if(intent?.type==='map')void lookupMapLocation(intent.lat,intent.lng);await loadPersonalData()}}/>}
 </div>
}
