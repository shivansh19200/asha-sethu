import React, { useEffect, useState } from 'react'
import { call, queued, flush } from './eco'
import { getLang, TopRow } from './ui'
import { E } from './ecoText'
import { X } from './i18n'
import { T } from './strings'
import './eco.css'

// Before a family's name goes to a doctor, the family hears the notice and agrees.
// The tap is "part of consent": it records who was told what and when. It does NOT prove who tapped.
// Consent checking is a plug-in on the server (verifiers), so a stronger method can be added later without changing this screen's data.
export default function Refer({ visit, setVisit, goToScreen }) {
  const lang = getLang()
  const e = E[lang]
  const x = X[lang]
  const [mode, setMode] = useState('name')
  const [notice, setNotice] = useState(null)
  const [offline, setOffline] = useState(false)
  const [by, setBy] = useState('mother')
  const [adult, setAdult] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  useEffect(() => { call('consent.notice', { lang }).then((r) => (r.ok ? setNotice(r.data.notice) : setOffline(true))) }, [lang])

  const finish = (short, shared, queuedOnly) => {
    setVisit((v) => ({ ...v, referral: { short_id: short, identity_shared: shared, queued: !!queuedOnly, name: shared ? name.trim() : null },
      sendResult: { sent: true, ok: !queuedOnly }, doneSteps: [...(v.doneSteps || []), { text: queuedOnly ? x.stepWait : x.stepSent, tag: 'done' }] }))
    goToScreen('saved')
  }
  const send = async () => {
    setBusy(true); setErr('')
    await flush() // the visit must reach the server first
    if (mode === 'noname' || offline) {
      const r = await queued('referral.create', { visit_client_id: visit.clientId, share_identity: false })
      setBusy(false)
      if (r.sent) return finish(r.data.short_id, false)
      if (r.queued) return finish(null, false, true)
      return setErr((r.data || {}).error || 'Could not send')
    }
    const r = await call('referral.create', { visit_client_id: visit.clientId, share_identity: true, name: name.trim(),
      consent: { method: 'tap', lang, notice_version: notice.version, notice_hash: notice.hash, evidence: { given_by: by, adult_declared: adult } } })
    setBusy(false)
    if (r.ok) return finish(r.data.short_id, true)
    if (r.offline) return setErr(e.needOnline)
    setErr((r.data || {}).error || 'Could not send')
  }
  const okName = mode === 'noname' || offline || (name.trim() && adult && notice)
  return (
    <div className="eco-screen">
      <TopRow label="" onBack={() => goToScreen('review')} lang={lang} />
      <h1>{e.referTitle}</h1>
      {!offline && (
        <div className="eco-seg wide">
          <button className={mode === 'name' ? 'on' : ''} onClick={() => setMode('name')}>{e.withName}</button>
          <button className={mode === 'noname' ? 'on' : ''} onClick={() => setMode('noname')}>{e.withoutName}</button>
        </div>
      )}
      {offline && <div className="eco-note" role="status">{e.offlineRefer}</div>}
      {mode === 'noname' && !offline && <p className="eco-hint">{e.withoutHint}</p>}
      {mode === 'name' && !offline && notice && (
        <>
          <h2>{e.noticeTitle}</h2>
          <pre className="eco-notice">{notice.text}</pre>
          <fieldset className="eco-fs"><legend>{e.whoAgrees}</legend>
            {['mother_', 'father', 'guardian', 'other'].map((k) => (
              <label key={k} className="eco-radio"><input type="radio" name="by" checked={by === k.replace('_', '')} onChange={() => setBy(k.replace('_', ''))} /> {e[k]}</label>
            ))}
          </fieldset>
          <label className="eco-radio"><input type="checkbox" checked={adult} onChange={(ev) => setAdult(ev.target.checked)} /> {e.adultTick}</label>
          <label>{e.nameToSend}<input autoComplete="off" value={name} onChange={(ev) => setName(ev.target.value)} /></label>
          <p className="eco-hint">{e.partial}</p>
        </>
      )}
      {err && <div role="alert" className="eco-err">{err}</div>}
      <button className="eco-primary" disabled={busy || !okName} onClick={send}>{mode === 'name' && !offline ? e.agree : T[lang].sendBtn}</button>
    </div>
  )
}
