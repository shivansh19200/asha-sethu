import React, { useEffect, useState } from 'react'
import { cache, refresh, addHouse, addPerson, here, call, nick, setNick } from './eco'
import { getLang } from './ui'
import { E } from './ecoText'
import CaseActions from './CaseActions'
import './eco.css'

const LV = { RED: 'red', AMBER: 'amber', GREEN: 'green', UNSURE: 'unsure' }
const day = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

// One house: its open cases first (with the buttons that close the loop), then its people, then every visit that was done here,
// newest first. Setup things (pin, walk minutes, add a person, export, delete) sit under "More".
export default function House({ houseId, startEco, goToScreen }) {
  const e = E[getLang()]
  const [data, setData] = useState(cache())
  const [hist, setHist] = useState(null)
  const [more, setMore] = useState(false)
  const [mode, setMode] = useState(null)   // 'person' | 'delete'
  const [help, setHelp] = useState(false)
  const [kind, setKind] = useState('mother')
  const [age, setAge] = useState({ v: '', u: 'years' })
  const [born, setBorn] = useState({ d: '', place: '' })
  const [walk, setWalk] = useState('')
  const [msg, setMsg] = useState('')
  const [, tick] = useState(0)

  const h = data.houses.find((x) => x.id === houseId)
  const load = async () => {
    setData(await refresh())
    const r = await call('house.history', { house_id: houseId })
    setHist(r.ok ? r.data.visits : [])
  }
  useEffect(() => { setData(cache()); load() }, [houseId])
  useEffect(() => { if (h) setWalk(h.walk_minutes || '') }, [h && h.id])

  if (!h) return <div className="eco-screen"><button className="eco-back" onClick={() => goToScreen('houses')}>‹ {e.houses}</button></div>
  const cases = data.cases.filter((c) => c.house_id === h.id)
  const pOf = (id) => h.people.find((p) => p.id === id)

  const mark = async () => {
    setMsg(e.sorting)
    try { const p = await here(); await addHouse({ id: h.id, house_no: h.house_no, pin: { lat: p.lat, lon: p.lon }, walk_minutes: h.walk_minutes }); setMsg(p.accuracy > 50 ? e.accuracy(Math.round(p.accuracy)) : e.pinned); setData(cache()) }
    catch { setMsg(e.gpsDenied) }
  }
  const saveWalk = async () => { const n = parseInt(walk, 10); await addHouse({ id: h.id, house_no: h.house_no, pin: h.lat != null ? { lat: h.lat, lon: h.lon } : undefined, walk_minutes: n > 0 ? n : undefined }); setData(cache()) }
  const add = async () => {
    if (kind === 'newborn') {
      const days = Math.max(0, Math.round((Date.now() - new Date(born.d).getTime()) / 864e5))
      await addPerson(h.id, kind, days, 'days', born.d, born.place)
    } else await addPerson(h.id, kind, parseInt(age.v, 10) || 0, age.u)
    setMode(null); setAge({ v: '', u: 'years' }); setBorn({ d: '', place: '' }); await refresh(); setData(cache())
  }
  const del = async () => { const r = await call('family.delete', { house_id: h.id, confirm: true }); if (r.ok) { await refresh(); goToScreen('houses') } else setMsg((r.data || {}).error || 'Could not delete') }
  const exp = async () => {
    const r = await call('family.export', { house_id: h.id })
    if (!r.ok) return setMsg((r.data || {}).error || 'Could not export')
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(r.data, null, 2)], { type: 'application/json' })); a.download = `house-${h.house_no}.json`; a.click()
  }
  const startFor = (p) => startEco({ houseId: h.id, personId: p.id, personCode: p.code, kind: p.kind, houseNo: h.house_no, hasCase: cases.some((c) => c.person_id === p.id) })

  return (
    <div className="eco-screen">
      <button className="eco-back" onClick={() => goToScreen('houses')}>‹ {e.houses}</button>
      <h1>{e.houseNo} {h.house_no}</h1>

      {cases.map((c) => pOf(c.person_id) && <CaseActions key={c.id} c={c} house={h} person={pOf(c.person_id)} onVisit={startEco} onChanged={load} />)}

      <div className="eco-section">{e.people}</div>
      {h.people.length === 0 && <div className="eco-hint">{e.nothing}</div>}
      {h.people.map((p) => (
        <div key={p.id} className="eco-pcard">
          <div className="eco-person">
            <b>{p.kind === 'mother' ? e.mother : e.newborn} · {p.code}{p.age_value != null ? ` · ${p.age_value} ${e[p.age_unit] || p.age_unit || ''}` : ''}</b>
            <button className="eco-small" onClick={() => startFor(p)}>{e.visit}</button>
          </div>
          <input className="eco-nick" placeholder={e.nickname} defaultValue={nick(p.id)} onBlur={(ev) => { setNick(p.id, ev.target.value); tick((x) => x + 1) }} />
        </div>
      ))}

      <div className="eco-section">{e.history}</div>
      {hist && hist.length === 0 && <div className="eco-hint">{e.noVisitsYet}</div>}
      <ul className="eco-hist">
        {(hist || []).map((v) => (
          <li key={v.id} className={`h-${LV[v.level] || "unsure"}`}>
            <b>{e[LV[v.level]] || v.level}</b>
            <span>{v.kind === 'mother' ? e.mother : v.kind === 'newborn' ? e.newborn : ''} · {v.person_code}</span>
            <span className="eco-meta">{v.visit_type === 'followup' ? e.followV : e.newV}</span>
            <span className="when">{day(v.at)}</span>
          </li>
        ))}
      </ul>

      <button className="eco-link" onClick={() => setMore(!more)} aria-expanded={more}>{e.more} {more ? '▴' : '▾'}</button>
      {more && (
        <div className="eco-body">
          <div className="eco-row">
            <button className="eco-small" onClick={() => setMode(mode === 'person' ? null : 'person')}>{e.addPerson}</button>
            <button className="eco-small" onClick={mark}>{h.lat != null ? `${e.markHouse} ✓` : e.markHouse}</button>
            <button className="eco-q" aria-label={e.help} onClick={() => setHelp(!help)}>?</button>
          </div>
          {help && <p className="eco-hint">{e.markHint}</p>}
          {mode === 'person' && (
            <div className="eco-form">
              <div className="eco-row">
                {['mother', 'newborn'].map((k) => <button key={k} className={`eco-pill ${kind === k ? 'on' : ''}`} onClick={() => { setKind(k); setAge({ v: age.v, u: k === 'newborn' ? 'days' : 'years' }) }}>{e[k]}</button>)}
              </div>
              {kind === 'mother' ? (
                <div className="eco-row">
                  <input inputMode="numeric" aria-label={e.age} placeholder={e.age} value={age.v} onChange={(ev) => setAge({ ...age, v: ev.target.value })} />
                  <select value={age.u} onChange={(ev) => setAge({ ...age, u: ev.target.value })}>{['days', 'months', 'years'].map((u) => <option key={u} value={u}>{e[u]}</option>)}</select>
                </div>
              ) : (
                <>
                  <label className="eco-walk">{e.birthDate}<input type="date" value={born.d} max={new Date().toISOString().slice(0, 10)} onChange={(ev) => setBorn({ ...born, d: ev.target.value })} /></label>
                  <div className="eco-sub">{e.whereBorn}</div>
                  <div className="eco-row">
                    {[['institution', e.bornHospital], ['home', e.bornHome]].map(([k, t]) => <button key={k} className={`eco-pill ${born.place === k ? 'on' : ''}`} onClick={() => setBorn({ ...born, place: k })}>{t}</button>)}
                  </div>
                  <p className="eco-hint">{e.birthHint}</p>
                </>
              )}
              <button className="eco-primary" disabled={kind === 'mother' ? !age.v : !(born.d && born.place)} onClick={add}>{e.addPerson}</button>
            </div>
          )}
          <label className="eco-walk">{e.walkMin}<input inputMode="numeric" value={walk} onChange={(ev) => setWalk(ev.target.value)} onBlur={saveWalk} /></label>
          <div className="eco-row">
            <button className="eco-small" onClick={exp}>{e.exportData}</button>
            <button className="eco-small danger" onClick={() => setMode(mode === 'delete' ? null : 'delete')}>{e.deleteFamily}</button>
          </div>
          {mode === 'delete' && <div className="eco-warn" role="alert"><p>{e.deleteWarn}</p><div className="eco-row"><button className="eco-small danger" onClick={del}>{e.confirmDelete}</button><button className="eco-small" onClick={() => setMode(null)}>{e.cancel}</button></div></div>}
        </div>
      )}
      {msg && <div role="status" className="eco-hint">{msg}</div>}
    </div>
  )
}
