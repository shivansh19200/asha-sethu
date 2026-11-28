import React, { useState } from 'react'
import { queued, refresh, cache } from './eco'
import { getLang } from './ui'
import { E } from './ecoText'
import './eco.css'

// One scheduled HBNC / HBYC visit. Reached starts the visit (saving it ticks the slot off). Could not go: a reason, and a new day once.
export default function SlotActions({ s, house, person, onVisit, onChanged }) {
  const e = E[getLang()]
  const [mode, setMode] = useState(null)
  const [why, setWhy] = useState('')
  const [days, setDays] = useState(1)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const second = (s.missed || 0) >= 1
  const label = s.kind === 'hbnc' ? e.schedHbnc(s.label.split('_d')[1]) : e.schedHbyc(s.label.split('_m')[1])
  const when = s.late_days > 0 ? e.lateD(s.late_days) : s.due_on <= (cache().today || '') ? e.dueToday : e.dueOn(new Date(s.due_on).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))

  const reached = async () => {
    setBusy(true)
    const r = await queued('schedule.result', { slot_id: s.id, result: 'reached' })
    setBusy(false)
    if (r.ok || r.queued) onVisit({ houseId: house.id, personId: person.id, personCode: person.code, kind: person.kind, houseNo: house.house_no, vtype: 'new', scheduleId: s.id })
    else setMsg((r.data || {}).error || 'Could not save')
  }
  const miss = async () => {
    setBusy(true)
    const body = { slot_id: s.id, result: 'could_not_go', reason: why }
    if (!second) body.new_due = new Date(Date.now() + days * 864e5).toISOString().slice(0, 10)
    const r = await queued('schedule.result', body)
    setBusy(false)
    if (!(r.ok || r.queued)) return setMsg((r.data || {}).error || 'Could not save')
    await refresh(); setMode(null); setMsg(r.data && r.data.next === 'supervisor' ? e.supSees : e.movedTo(days === 1 ? e.tomorrow : days === 2 ? e.in2 : e.in3)); onChanged && onChanged()
  }
  return (
    <div className="eco-case">
      <div className="eco-casehead">
        <span className="eco-badge">{s.kind.toUpperCase()}</span>
        <b>{label} · {person.code}</b>
        <span className={`eco-due ${s.late_days > 0 ? 'late' : ''}`}>{when}</span>
        {(s.missed || 0) > 0 && <span className="eco-missed">{e.missedN(s.missed)}</span>}
      </div>
      {msg && <div role="status" className="eco-ok">{msg}</div>}
      {!mode && (
        <div className="eco-row">
          <button className="eco-primary" disabled={busy} onClick={reached}>{e.reached}</button>
          <button className="eco-small" onClick={() => { setMode('miss'); setMsg('') }}>{e.couldNotGo}</button>
        </div>
      )}
      {mode === 'miss' && (
        <div className="eco-form">
          <div className="eco-sub">{e.why}</div>
          <div className="eco-row">{[['not_home', e.notHome], ['too_far', e.tooFar], ['other', e.otherWhy]].map(([k, t]) => <button key={k} className={`eco-pill ${why === k ? 'on' : ''}`} onClick={() => setWhy(k)}>{t}</button>)}</div>
          {!second && (<><div className="eco-sub">{e.nextTry}</div><div className="eco-row">{[[1, e.tomorrow], [2, e.in2], [3, e.in3]].map(([d, t]) => <button key={d} className={`eco-pill ${days === d ? 'on' : ''}`} onClick={() => setDays(d)}>{t}</button>)}</div></>)}
          {second && <div className="eco-note">{e.supSees}</div>}
          <div className="eco-row"><button className="eco-primary" disabled={!why || busy} onClick={miss}>{e.saveIt}</button><button className="eco-small" onClick={() => setMode(null)}>{e.back}</button></div>
        </div>
      )}
    </div>
  )
}
