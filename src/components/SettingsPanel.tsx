import { useEffect, useState } from 'react'
type Settings = { theme: string; font_scale: string; background: string; sidebar_style: string; density: string; card_style: string }
type Choice = [string, string, string]
const themes: Choice[] = [['sand','따뜻한 모래빛','기본의 포근한 여행 노트'],['forest','숲의 초록빛','차분한 자연의 색감'],['ocean','깊은 바다빛','맑고 시원한 분위기'],['plum','자두빛 저녁','보랏빛으로 깊어진 기록'],['sunset','노을빛 산책','따스한 주황빛 포인트']]
const backgrounds: Choice[] = [['paper','종이 질감','은은한 결이 있는 배경'],['soft','부드러운 빛','빛이 번지는 그라데이션'],['plain','단정한 배경','색을 덜어낸 깔끔한 화면'],['dawn','새벽 안개','차분한 푸른 안개'],['grid','여행 지도','가벼운 지도 선 패턴']]
const sidebars: Choice[] = [['glass','유리 메뉴','밝고 투명한 메뉴'],['midnight','밤 지도 메뉴','짙고 또렷한 메뉴'],['linen','린넨 메뉴','따뜻한 종이 질감 메뉴']]
const densities: Choice[] = [['airy','여유롭게','넓은 여백과 편안한 흐름'],['cozy','아늑하게','카드를 조금 더 가깝게'],['compact','촘촘하게','한 화면에 더 많은 정보']]
const cards: Choice[] = [['rounded','둥근 카드','부드럽고 친근한 모서리'],['soft','겹친 종이','은은한 입체감과 그림자'],['square','정돈된 카드','단정하고 또렷한 모서리']]
export default function SettingsPanel({ settings, onPreview, onSaved }: { settings: Settings; onPreview: (value: Settings) => void; onSaved: (value: Settings) => void | Promise<void> }) {
 const [draft,setDraft] = useState(settings); const [message,setMessage] = useState(''); const [saving,setSaving] = useState(false)
 useEffect(() => { setDraft(settings) }, [settings])
 const change = (next: Settings) => { setDraft(next); onPreview(next); setMessage('') }
 const options = (title: string, key: keyof Settings, items: Choice[]) => <fieldset><legend>{title}</legend><div className="skin-choice-grid">{items.map(([value,label,detail]) => <label className={draft[key] === value ? 'skin-choice selected' : 'skin-choice'} key={value}><input type="radio" name={key} checked={draft[key]===value} onChange={() => change({...draft,[key]:value})}/><span className={`skin-swatch ${key}-${value}`} aria-hidden="true"/><b>{label}</b><small>{detail}</small></label>)}</div></fieldset>
 const save = async () => { setSaving(true); setMessage(''); try { await onSaved(draft); setMessage('꾸미기 설정을 저장했어요.') } catch (error) { setMessage(error instanceof Error ? error.message : '꾸미기 설정을 저장하지 못했어요.') } finally { setSaving(false) } }
 return <section className="content-panel settings"><div className="page-heading"><div><span className="eyebrow">MAKE IT YOURS</span><h1>나만의 여행 공간</h1><p>색감뿐 아니라 배경, 왼쪽 메뉴, 카드 모양과 화면 여백까지 원하는 분위기로 바꿔 보세요.</p></div></div><div className="skin-settings">{options('색상 테마','theme',themes)}{options('배경 분위기','background',backgrounds)}{options('왼쪽 메뉴 스킨','sidebar_style',sidebars)}{options('화면 여백','density',densities)}{options('카드 모양','card_style',cards)}{options('글자 크기','font_scale',[['compact','작게','더 많은 내용을 한눈에'],['normal','기본','편안한 기본 크기'],['large','크게','더 시원한 읽기 경험']])}<button className="primary-button" onClick={save} disabled={saving}>{saving?'저장 중…':'꾸미기 저장하기'} <span>→</span></button>{message && <p className="settings-message" role="status">{message}</p>}</div></section>
}
