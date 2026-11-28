import React, { useState } from 'react'
import { queued, refresh } from './eco'
import { getLang } from './ui'
import { E, dueText } from './ecoText'
import './eco.css'

const LV = { RED: 'red', AMBER: 'amber', GREEN: 'green', UNSURE: 'unsure' }

// One open case, with the three ways the ASHA closes the loop on it:
//   Reached         -> starts the follow-up visit (the visit itself closes or updates the case)
//   Could not go    -> a reason, and a new day. The second miss tells the supervisor.
//   Went to hospital -> closes the case
export default function CaseActions({ c, house, person, onVisit, onChanged }) {
  const e = E[getLang()]
  const [mode, setMode] = useState(null)   // null | 'miss' | 'hospital'
  const [why, setWhy] = useState('')
  const [days, setDays] = useState(1)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const second = (c.missed_visits || 0) >= 1

  const finish = async (text) => { await refresh(); setMode(null); setMsg(text || ''); onChanged && onChanged() }
  const reached = async () => {
    setBusy(true)
    const r = await queued('case.result', { case_id: c.id, result: 'reached' })
    setBusy(false)
    if (r.ok || r.queued) onVisit({ houseId: house.id, personId: person.id, personCode: person.code, kind: person.kind, houseNo: house.house_no, vtype: 'followup', hasCase: true })
    else setMsg((r.data || {}).error || 'Could not save')
  }
  const miss = async () => {
    setBusy(true)
    const body = { case_id: c.id, result: 'could_not_go', reason: why }
    if (!second) body.new_due = new Date(Date.now() + days * 864e5).toISOString()
    const r = await queued('case.result', body)
    setBusy(false)
    if (!(r.ok || r.queued)) return setMsg((r.data || {}).error || 'Could not save')
    await finish(r.data && r.data.next === 'supervisor' ? e.supSees : e.movedTo(days === 1 ? e.tomorrow : days === 2 ? e.in2 : e.in3))
  }
  const hospital = async () => {
    setBusy(true)
    const r = await queued('case.result', { case_id: c.id, result: 'hospital' })
    setBusy(false)
    if (!(r.ok || r.queued)) return setMsg((r.data || {}).error || 'Could not save')
    await finish(e.caseClosed)
  }
  const lv = c.level.toLowerCase()
  return (
    <div className="eco-case">
      <div className="eco-casehead">
        <span className={`eco-badge lv-${lv}`}>{e[LV[c.level]]}</span>
        <b>{person.kind === 'mother' ? e.mother : e.newborn} · {person.code}</b>
        <span className={`eco-due ${c.state === 'escalated' ? 'late' : ''}`}>{dueText(c.due_at, e)}</span>
        {(c.missed_visits || 0) > 0 && <span className="eco-missed">{e.missedN(c.missed_visits)}</span>}
      </div>
      {(c.referrals || []).slice(-1).map((r) => <div key={r.short_id} className="eco-hint">{e.refStat[r.label] || r.label} · {r.short_id}</div>)}
      {msg && <div role="status" className="eco-ok">{msg}</div>}
      {!mode && (
        <div className="eco-row">
          <button className="eco-primary" disabled={busy} onClick={reached}>{e.reached}</button>
          <button className="eco-small" onClick={() => { setMode('miss'); setMsg('') }}>{e.couldNotGo}</button>
          <button className="eco-small" onClick={() => { setMode('hospital'); setMsg('') }}>{e.wentHospital}</button>
        </div>
      )}
      {mode === 'miss' && (
        <div className="eco-form">
          <div className="eco-sub">{e.why}</div>
          <div className="eco-row">
            {[['not_home', e.notHome], ['too_far', e.tooFar], ['other', e.otherWhy]].map(([k, t]) => <button key={k} className={`eco-pill ${why === k ? 'on' : ''}`} onClick={() => setWhy(k)}>{t}</button>)}
          </div>
          {!second && (
            <>
              <div className="eco-sub">{e.nextTry}</div>
              <div className="eco-row">
                {[[1, e.tomorrow], [2, e.in2], [3, e.in3]].map(([d, t]) => <button key={d} className={`eco-pill ${days === d ? 'on' : ''}`} onClick={() => setDays(d)}>{t}</button>)}
              </div>
            </>
          )}
          {second && <div className="eco-note">{e.supSees}</div>}
          <div className="eco-row">
            <button className="eco-primary" disabled={!why || busy} onClick={miss}>{e.saveIt}</button>
            <button className="eco-small" onClick={() => setMode(null)}>{e.back}</button>
          </div>
        </div>
      )}
      {mode === 'hospital' && (
        <div className="eco-warn" role="alert">
          <p>{e.closeAsk}</p>
          <div className="eco-row">
            <button className="eco-small danger" disabled={busy} onClick={hospital}>{e.yesClose}</button>
            <button className="eco-small" onClick={() => setMode(null)}>{e.back}</button>
          </div>
        </div>
      )}
    </div>
  )
}
