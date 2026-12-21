import { useEffect, useState } from 'react'
import { api, setSessionToken } from '../lib/api'
type Account = { name: string; email: string }
export default function AuthScreen({ onSignedIn, onClose, notice }: { onSignedIn: (account: Account) => void; onClose: () => void; notice?: string }) {
  const [mode, setMode] = useState<'login' | 'signup'>('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [emailStatus, setEmailStatus] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const passwordHint = password ? `${password.length >= 8 ? '✓ 8자 이상' : '8자 이상'} · ${/[A-Za-z]/.test(password) && /\d/.test(password) ? '✓ 영문과 숫자 포함' : '영문과 숫자 포함'}` : '영문과 숫자를 포함해 8자 이상 입력해 주세요.'
  const validPassword = password.length >= 8 && /[A-Za-z]/.test(password) && /\d/.test(password)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  const checkEmail = async () => {
    const value = email.trim().toLowerCase()
    if (!/^\S+@\S+\.\S+$/.test(value)) return setMessage('이메일 주소를 확인해 주세요.')
    setEmailStatus('checking'); setMessage('')
    try {
      const response = await api(`auth/email-available?email=${encodeURIComponent(value)}`)
      const data = await response.json()
      if (!response.ok) throw new Error(data.detail || '이메일을 확인하지 못했어요.')
      setEmailStatus(data.available ? 'available' : 'taken')
      if (!data.available) setMessage('이미 사용 중인 이메일이에요.')
    } catch (error) { setEmailStatus('idle'); setMessage(error instanceof Error ? error.message : '이메일을 확인하지 못했어요.') }
  }
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setMessage('')
    if (mode === 'signup' && name.trim().length < 2) return setMessage('이름은 두 글자 이상 입력해 주세요.')
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setMessage('이메일 주소를 확인해 주세요.')
    if (mode === 'signup' && emailStatus !== 'available') return setMessage('이메일 중복 확인을 먼저 해주세요.')
    if (!validPassword) return setMessage('비밀번호는 영문과 숫자를 포함해 8자 이상 입력해 주세요.')
    if (mode === 'signup' && password !== confirmPassword) return setMessage('비밀번호 확인이 서로 다릅니다.')
    setBusy(true)
    try {
      const response = await api(`auth/${mode === 'login' ? 'login' : 'signup'}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: name.trim(), email: email.trim(), password }) })
      const data = await response.json().catch(() => null)
      if (!response.ok) throw new Error(data?.detail || '계정을 확인하지 못했어요.')
      setSessionToken(data.token); onSignedIn(data.user)
    } catch (error) { setMessage(error instanceof Error ? error.message : '잠시 후 다시 시도해 주세요.') }
    finally { setBusy(false) }
  }
  const changeMode = (next: 'login' | 'signup') => { setMode(next); setMessage(''); setEmailStatus('idle'); setConfirmPassword('') }
  return <div className="auth-backdrop" role="presentation" onClick={event => { if (event.target === event.currentTarget) onClose() }}><section className="auth-dialog" role="dialog" aria-modal="true" aria-labelledby="auth-title"><button className="icon-button auth-close" type="button" onClick={onClose} aria-label="로그인 창 닫기">×</button><div className="auth-heading"><span className="eyebrow">PERSONAL TRAVEL SPACE</span><h2 id="auth-title">{mode === 'login' ? '다시 만나 반가워요' : '나만의 여행 지도를 시작해요'}</h2><p>{mode === 'login' ? '내 기록과 저장한 장소를 이어서 살펴보세요.' : '개인 기록은 계정별로 안전하게 분리되어 저장돼요.'}</p></div><div className="auth-tabs"><button type="button" className={mode === 'login' ? 'active' : ''} onClick={() => changeMode('login')}>로그인</button><button type="button" className={mode === 'signup' ? 'active' : ''} onClick={() => changeMode('signup')}>회원가입</button></div>{notice && <p className="auth-notice" role="status">{notice}</p>}<form onSubmit={submit} className="auth-form">{mode === 'signup' && <label>이름<input value={name} onChange={e => setName(e.target.value)} placeholder="표시할 이름" maxLength={40} autoComplete="name" /></label>}<label>이메일<div className="email-row"><input type="email" value={email} onChange={e => { setEmail(e.target.value); setEmailStatus('idle') }} placeholder="name@example.com" autoComplete="email" required />{mode === 'signup' && <button type="button" className="check-button" onClick={checkEmail} disabled={emailStatus === 'checking'}>{emailStatus === 'checking' ? '확인 중' : '중복 확인'}</button>}</div>{mode === 'signup' && emailStatus === 'available' && <small className="success-message">사용 가능한 이메일이에요.</small>}</label><label>비밀번호<input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="영문과 숫자 포함, 8자 이상" minLength={8} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required />{mode === 'signup' && <small className={validPassword ? 'success-message' : 'field-hint'}>{passwordHint}</small>}</label>{mode === 'signup' && <label>비밀번호 확인<input type="password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} placeholder="비밀번호를 한 번 더 입력해 주세요" autoComplete="new-password" required />{confirmPassword && <small className={password === confirmPassword ? 'success-message' : 'form-error'}>{password === confirmPassword ? '비밀번호가 일치해요.' : '비밀번호가 일치하지 않아요.'}</small>}</label>}{message && <p className="form-error" role="alert">{message}</p>}<button className="primary-button" disabled={busy}>{busy ? '확인하고 있어요…' : mode === 'login' ? '로그인하고 내 기록 보기' : '회원가입하고 시작하기'} <span>→</span></button></form></section></div>
}
