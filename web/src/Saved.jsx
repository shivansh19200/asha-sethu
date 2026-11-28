import React, { useState } from 'react'
import './theme.css'
import './screens.css'
import './result.css'
import { T } from './strings'
import { Icon, getLang } from './ui'
import { StepList } from './Steps'
import { X } from './i18n'
import { levelOf } from './floor'
import Ticket, { ticketText } from './Ticket'
import ReferralTicket from './ReferralTicket'
import { getFam } from './family'
import { Y } from './i18n2'
import { E } from './ecoText'
import './eco.css'
import { cache, addHouse, here } from './eco'

export default function Saved({ visit, goToScreen, openCard }) {
  const lang = getLang()
  const t = T[lang]
  const x = X[lang]
  const y = Y[lang]
  const [qr, setQr] = useState(false)
  const [mark, setMark] = useState(visit.eco && (cache().houses.find((h) => h.id === visit.eco.houseId) || { lat: 0 }).lat == null ? 'ask' : null)   // house has no pin yet
  const sr = visit.saveResult
  const send = visit.sendResult || {}
  if (!sr) return null

  const ok = send.sent ? send.ok : sr.ok
  const title = send.sent ? (send.ok ? t.sentTitle : t.waitTitle) : sr.ok ? t.savedTitle : t.waitTitle
  const text = visit.noteText ? (lang === 'hi' && visit.noteText.hi ? visit.noteText.hi : visit.noteText.en) : ''

  const level = levelOf(visit)
  const ref = visit.referral && visit.referral.short_id ? visit.referral.short_id : null
  const qrText = (n) => (ref ? `REFERRAL ${ref}\n${ticketText(n)}` : ticketText(n))
  const rec = getFam().find((r) => r.record_id === visit.clientId)
  const share = async () => {
    try { navigator.share ? await navigator.share({ text }) : await navigator.clipboard.writeText(text) } catch { /* cancelled */ }
  }

  const markIt = async () => {
    setMark('busy')
    try {
      const p = await here(); const h = cache().houses.find((x) => x.id === visit.eco.houseId)
      await addHouse({ id: h.id, house_no: h.house_no, pin: { lat: p.lat, lon: p.lon }, walk_minutes: h.walk_minutes || undefined }); setMark('done')
    } catch { setMark('ask') }
  }
  return (
    <div className="sx-screen sx-center">
      <span className={`sx-seal${ok ? '' : ' wait'}`}><Icon name={ok ? 'check' : 'clock'} size={44} /></span>
      <h1 className="sx-header sx-in" style={{ '--i': 1 }}>{title}</h1>
      <div className="sx-label sx-in" style={{ '--i': 2 }}>{sr.code ? `${t.codeLbl}: ${sr.code}` : t.savedPhone}</div>
      {ref && <div className="sx-label sx-in" style={{ '--i': 3 }}>{E[lang].refCode}: {ref}</div>}
      {(mark === 'ask' || mark === 'busy') && (
        <div className="eco-card" style={{ textAlign: 'left' }}>
          <b>{E[lang].markPromptTitle}</b>
          <p className="eco-hint">{E[lang].markPromptBody}</p>
          <div className="eco-row"><button type="button" className="eco-primary" disabled={mark === 'busy'} onClick={markIt}>{E[lang].markNow}</button><button type="button" className="eco-small" onClick={() => setMark(null)}>{E[lang].later}</button></div>
        </div>
      )}
      {mark === 'done' && <div className="eco-note" role="status">{E[lang].markDone}</div>}
      <div style={{ textAlign: 'left' }}>
        <StepList steps={(visit.doneSteps || []).map((x) => [x.text, 'done'])} t={t} />
      </div>
      {level !== 'GREEN' && visit.noteText && <button type="button" className="sx-btn" onClick={() => setQr(true)}>{lang === 'hi' ? 'रेफ़रल टिकट' : 'Referral ticket'}</button>}
      {rec && <button type="button" className="sx-btn" onClick={() => openCard(rec.record_id, 'saved')}>{y.hoShow}</button>}
      <button type="button" className="sx-btn" onClick={share}>{t.share}</button>
      <button type="button" className="sx-btn" onClick={() => window.print()}>{t.print}</button>
      <button type="button" className="sx-fill" onClick={() => goToScreen('home')}>{t.done}</button>
      {qr && <ReferralTicket visit={visit} level={level} qrText={qrText(visit.noteText.en)} onClose={() => setQr(false)} onShare={share} />}
    </div>
  )
}