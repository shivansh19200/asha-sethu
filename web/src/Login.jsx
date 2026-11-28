import React, { useState } from 'react'
import { login, call, session } from './eco'
import { makeQr } from './Ticket'
import { getLang } from './ui'
import { E } from './ecoText'
import './eco.css'

// One sign-in flow for everyone. After the password it asks for the three things a new account must do:
// 1) set your own password, 2) (doctor, supervisor, admin) set up an authenticator app, 3) continue.
export default function Login({ onDone, onCancel }) {
  const e = E[getLang()]
  const [step, setStep] = useState('login')
  const [f, setF] = useState({ username: '', password: '', code: '' })
  const [needCode, setNeedCode] = useState(false)
  const [pw, setPw] = useState({ old: '', next: '' })
  const [totp, setTotp] = useState(null)
  const [code, setCode] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k) => (ev) => setF({ ...f, [k]: ev.target.value })

  const next = (user) => {
    if (user.must_change) { setPw({ old: f.password, next: '' }); return setStep('change') }
    if (user.totp_needed) return startTotp()
    onDone(user)
  }
  const startTotp = async () => {
    const r = await call('auth.totp_start')
    if (!r.ok) return setErr((r.data || {}).error || 'Could not start setup')
    setTotp(r.data); setStep('totp')
  }
  const submit = async () => {
    setBusy(true); setErr('')
    const r = await login(f.username.trim(), f.password, f.code.trim())
    setBusy(false)
    if (r.offline) return setErr('No signal. Signing in needs a connection.')
    if (!r.ok) return setErr((r.data || {}).error || 'Could not sign in')
    next(r.data.user)
  }
  const change = async () => {
    setBusy(true); setErr('')
    const r = await call('auth.change_password', { old_password: pw.old, new_password: pw.next })
    setBusy(false)
    if (!r.ok) return setErr((r.data || {}).error || 'Could not change the password')
    session.set(r.data.token, { ...session.user(), must_change: false })
    const u = session.user()
    if (u.totp_needed) return startTotp()
    onDone(u)
  }
  const confirm = async () => {
    setBusy(true); setErr('')
    const r = await call('auth.totp_confirm', { code: code.trim() })
    setBusy(false)
    if (!r.ok) return setErr((r.data || {}).error || 'That code is not right')
    const u = { ...session.user(), totp_needed: false }
    session.set(session.token(), u)
    onDone(u)
  }

  const qr = totp ? makeQr(totp.uri, 'M') : null
  return (
    <div className="eco-card">
      {step === 'login' && (
        <>
          <h2>{e.signIn}</h2>
          <label>{e.username}<input autoComplete="username" autoCapitalize="none" value={f.username} onChange={set('username')} /></label>
          <label>{e.password}<input type="password" autoComplete="current-password" value={f.password} onChange={set('password')} /></label>
          {needCode ? (<label>6-digit code from your authenticator app <span className="eco-hint">Not your password</span><input inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="123456" value={f.code} onChange={(ev) => setF({ ...f, code: ev.target.value.replace(/\D/g, '').slice(0, 6) })} /></label>) : <button type="button" className="eco-link" onClick={() => setNeedCode(true)}>Doctor, supervisor or admin? Add your 6-digit code</button>}
          <button className="eco-primary" disabled={busy || !f.username || !f.password} onClick={submit}>{e.signIn}</button>
        </>
      )}
      {step === 'change' && (
        <>
          <h2>Choose your own password</h2>
          <p className="eco-hint">At least 8 characters (15 if you ever have no authenticator). No special characters needed. Do not reuse another password.</p>
          <label>New password<input type="password" autoComplete="new-password" value={pw.next} onChange={(ev) => setPw({ ...pw, next: ev.target.value })} /></label>
          <button className="eco-primary" disabled={busy || pw.next.length < 8} onClick={change}>Save password</button>
        </>
      )}
      {step === 'totp' && totp && (
        <>
          <h2>Set up your authenticator app</h2>
          <p className="eco-hint">Scan this with an authenticator app, or type the long key into the app. Then type the 6-digit number the app shows below. The long key is only for the app, not for this box.</p>
          {qr && <svg className="eco-qr" viewBox={`0 0 ${qr.n + 8} ${qr.n + 8}`} shapeRendering="crispEdges" role="img" aria-label="Authenticator setup code"><rect width="100%" height="100%" fill="#fff" /><path d={qr.d} fill="#000" /></svg>}
          <code className="eco-key">{totp.secret}</code>
          <label>6-digit code from the app<input inputMode="numeric" maxLength={6} placeholder="123456" value={code} onChange={(ev) => setCode(ev.target.value.replace(/\D/g, '').slice(0, 6))} /></label>
          <button className="eco-primary" disabled={busy || code.length < 6} onClick={confirm}>Confirm</button>
        </>
      )}
      {err && <div role="alert" className="eco-err">{err}</div>}
      {onCancel && step === 'login' && <button className="eco-link" onClick={onCancel}>{e.cancel}</button>}
    </div>
  )
}
