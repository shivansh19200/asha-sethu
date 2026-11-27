import React, { useEffect, useMemo, useState } from 'react'
import { cache, refresh, addHouse, addPerson, here, distances, call, flush, queueLength, failedItems, nick, setNick, haversine } from './eco'
import { getLang, Icon } from './ui'
import { E } from './ecoText'
import './eco.css'

// Houses: every house and person this ASHA looks after, nearest first when she asks. No names on the server;
// a nickname (if she uses one) stays on this phone only. One optional pin per house. Her own position is never saved.
function DotMap({ pos, houses, onPick, e }) {
  const pts = houses.filter((h) => h.lat != null)
  if (!pos || !pts.length) return null
  const R = 6371000, k = (Math.PI / 180) * R
  const xy = (h) => ({ x: (h.lon - pos.lon) * k * Math.cos((pos.lat * Math.PI) / 180), y: -(h.lat - pos.lat) * k })
  const rs = pts.map((h) => { const p = xy(h); return Math.hypot(p.x, p.y) })
  const max = Math.max(50, ...rs) * 1.15
  const S = 300, c = S / 2, sc = (c - 18) / max
  const ring = max > 600 ? 500 : max > 250 ? 250 : max > 100 ? 100 : 50
  return (
    <div>
      <svg className="eco-map" viewBox={`0 0 ${S} ${S}`} role="img" aria-label={e.map}>
        {[1, 2, 3].map((i) => ring * i * sc < c && <g key={i}><circle cx={c} cy={c} r={ring * i * sc} className="eco-ring" /><text x={c + 3} y={c - ring * i * sc - 2} className="eco-ringtxt">{ring * i} m</text></g>)}
        <text x={c} y={12} textAnchor="middle" className="eco-ringtxt">N</text>
        <circle cx={c} cy={c} r={6} className="eco-you" /><text x={c + 9} y={c + 4} className="eco-ringtxt">{e.youAreHere}</text>
        {pts.map((h) => { const p = xy(h); return (
          <g key={h.id} onClick={() => onPick(h.id)} className="eco-dot" tabIndex={0} role="button" aria-label={`${e.houseNo} ${h.house_no}`}>
            <circle cx={c + p.x * sc} cy={c + p.y * sc} r={h.open_cases && h.open_cases.length ? 8 : 6} className={h.open_cases && h.open_cases.length ? 'eco-dot-open' : ''} />
            <text x={c + p.x * sc + 9} y={c + p.y * sc + 4}>{h.house_no}</text>
          </g>) })}
      </svg>
      <p className="eco-hint">{e.mapNote}</p>
    </div>
  )
}

function HouseCard({ h, e, onVisit, onChanged, dist, openRef }) {
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState(null) // 'person' | 'delete'
  const [kind, setKind] = useState('mother')
  const [age, setAge] = useState({ v: '', u: 'years' })
  const [walk, setWalk] = useState(h.walk_minutes || '')
  const [msg, setMsg] = useState('')
  const [, tick] = useState(0)
  useEffect(() => { if (openRef) setOpen(true) }, [openRef])

  const mark = async () => {
    setMsg(e.sorting)
    try {
      const p = await here()
      await addHouse({ id: h.id, house_no: h.house_no, pin: { lat: p.lat, lon: p.lon }, walk_minutes: h.walk_minutes })
      setMsg(p.accuracy > 50 ? e.accuracy(Math.round(p.accuracy)) : e.pinned)
      onChanged()
    } catch { setMsg(e.gpsDenied) }
  }
  const saveWalk = async () => { const n = parseInt(walk, 10); await addHouse({ id: h.id, house_no: h.house_no, pin: h.lat != null ? { lat: h.lat, lon: h.lon } : undefined, walk_minutes: n > 0 ? n : undefined }); onChanged() }
  const add = async () => { await addPerson(h.id, kind, parseInt(age.v, 10) || 0, age.u); setMode(null); setAge({ v: '', u: 'years' }); onChanged() }
  const del = async () => { const r = await call('family.delete', { house_id: h.id, confirm: true }); if (r.ok) onChanged(true); else setMsg((r.data || {}).error || 'Could not delete') }
  const exp = async () => {
    const r = await call('family.export', { house_id: h.id })
    if (!r.ok) return setMsg((r.data || {}).error || 'Could not export')
    const blob = new Blob([JSON.stringify(r.data, null, 2)], { type: 'application/json' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `house-${h.house_no}.json`; a.click()
  }
  const cases = h.open_cases || []
  return (
    <div className="eco-house">
      <button className="eco-househead" onClick={() => setOpen(!open)} aria-expanded={open}>
        <b>{e.houseNo} {h.house_no}</b>
        <span className="eco-meta">
          {dist ? `${dist.metres < 1000 ? dist.metres + ' m' : (dist.metres / 1000).toFixed(1) + ' km'} · ${dist.minutes} min` : h.lat != null ? e.pinned : e.noPin}
          {cases.length > 0 && <span className="eco-badge">{cases.length}</span>}
        </span>
      </button>
      {open && (
        <div className="eco-body">
          {h.people.map((p) => (
            <div key={p.id} className="eco-person">
              <span>{p.kind === 'mother' ? e.mother : e.newborn} · {p.code}{p.age_value != null ? ` · ${p.age_value} ${p.age_unit || ''}` : ''}</span>
              <input className="eco-nick" placeholder={e.nickname} defaultValue={nick(p.id)} onBlur={(ev) => { setNick(p.id, ev.target.value); tick((x) => x + 1) }} />
              <button className="eco-small" onClick={() => onVisit(h, p)}>{e.visit}</button>
            </div>
          ))}
          <div className="eco-row">
            <button className="eco-small" onClick={() => setMode(mode === 'person' ? null : 'person')}>{e.addPerson}</button>
            <button className="eco-small" onClick={mark}>{e.markHouse}</button>
          </div>
          <p className="eco-hint">{e.markHint}</p>
          {mode === 'person' && (
            <div className="eco-form">
              <div className="eco-row">
                {['mother', 'newborn'].map((k) => <button key={k} className={`eco-pill ${kind === k ? 'on' : ''}`} onClick={() => { setKind(k); setAge({ v: age.v, u: k === 'newborn' ? 'days' : 'years' }) }}>{e[k]}</button>)}
              </div>
              <div className="eco-row">
                <input inputMode="numeric" aria-label={e.age} placeholder={e.age} value={age.v} onChange={(ev) => setAge({ ...age, v: ev.target.value })} />
                <select value={age.u} onChange={(ev) => setAge({ ...age, u: ev.target.value })}>{['days', 'months', 'years'].map((u) => <option key={u} value={u}>{e[u]}</option>)}</select>
              </div>
              <button className="eco-primary" disabled={!age.v} onClick={add}>{e.addPerson}</button>
            </div>
          )}
          <label className="eco-walk">{e.walkMin}<input inputMode="numeric" value={walk} onChange={(ev) => setWalk(ev.target.value)} onBlur={saveWalk} /></label>
          <p className="eco-hint">{e.walkHint}</p>
          <div className="eco-row">
            <button className="eco-small" onClick={exp}>{e.exportData}</button>
            <button className="eco-small danger" onClick={() => setMode(mode === 'delete' ? null : 'delete')}>{e.deleteFamily}</button>
          </div>
          {mode === 'delete' && <div className="eco-warn" role="alert"><p>{e.deleteWarn}</p><div className="eco-row"><button className="eco-small danger" onClick={del}>{e.confirmDelete}</button><button className="eco-small" onClick={() => setMode(null)}>{e.cancel}</button></div></div>}
          {msg && <div role="status" className="eco-hint">{msg}</div>}
        </div>
      )}
    </div>
  )
}

export default function Houses({ startEco, goToScreen }) {
  const e = E[getLang()]
  const [data, setData] = useState(cache())
  const [view, setView] = useState('list')
  const [pos, setPos] = useState(null)
  const [dist, setDist] = useState(null)
  const [label, setLabel] = useState('')
  const [msg, setMsg] = useState('')
  const [no, setNo] = useState('')
  const [pick, setPick] = useState(null)
  const reload = async () => { setData(await refresh()) }
  useEffect(() => { setData(cache()); reload() }, [])

  const sort = async () => {
    setMsg(e.sorting)
    try { const p = await here(); setPos(p); const d = await distances(p); setDist(Object.fromEntries(d.houses.map((h) => [h.id, h.distance]))); setLabel(d.label); setMsg('') }
    catch { setMsg(e.gpsDenied) }
  }
  const add = async () => { if (!no.trim()) return; await addHouse({ house_no: no.trim() }); setNo(''); setData(cache()) }
  const houses = useMemo(() => {
    const hs = [...data.houses]
    if (dist) hs.sort((a, b) => (dist[a.id] ? dist[a.id].metres : 1e12) - (dist[b.id] ? dist[b.id].metres : 1e12))
    else hs.sort((a, b) => String(a.house_no).localeCompare(String(b.house_no), undefined, { numeric: true }))
    return hs
  }, [data, dist])
  const waiting = queueLength(), failed = failedItems().length

  return (
    <div className="eco-screen">
      <h1>{e.houses}</h1>
      {(waiting > 0 || failed > 0) && (
        <div className="eco-note" role="status">
          {waiting > 0 && <span>{e.waiting(waiting)} <button className="eco-small" onClick={async () => { await flush(); reload() }}>{e.sendNow}</button></span>}
          {failed > 0 && <span> {e.failedN(failed)}</span>}
        </div>
      )}
      <div className="eco-row">
        <button className="eco-primary" onClick={sort}><Icon name="sort" size={18} /> {e.sortDistance}</button>
        {pos && <div className="eco-seg"><button className={view === 'list' ? 'on' : ''} onClick={() => setView('list')}>{e.list}</button><button className={view === 'map' ? 'on' : ''} onClick={() => setView('map')}>{e.map}</button></div>}
      </div>
      {msg && <div role="status" className="eco-hint">{msg}</div>}
      {label && <div className="eco-hint">{label}{pos && pos.accuracy > 50 ? ` · ${e.accuracy(Math.round(pos.accuracy))}` : ''}</div>}
      {view === 'map' && <DotMap pos={pos} houses={houses} e={e} onPick={(id) => { setPick(id); setView('list') }} />}
      {view === 'list' && houses.map((h) => <HouseCard key={h.id} h={h} e={e} dist={dist && dist[h.id]} openRef={pick === h.id} onChanged={(deleted) => { if (deleted) setPick(null); reload() }} onVisit={(house, person) => startEco({ houseId: house.id, personId: person.id, personCode: person.code, kind: person.kind, houseNo: house.house_no, hasCase: data.cases.some((c) => c.person_id === person.id) })} />)}
      {view === 'list' && houses.length === 0 && <p className="eco-hint">{e.addHouse}</p>}
      <div className="eco-form">
        <label>{e.addHouse}<input value={no} placeholder={e.houseNo} onChange={(ev) => setNo(ev.target.value)} onKeyDown={(ev) => ev.key === 'Enter' && add()} /></label>
        <button className="eco-primary" disabled={!no.trim()} onClick={add}>{e.addHouse}</button>
      </div>
      <button className="eco-link" onClick={() => goToScreen('supview')}>{e.supView}</button>
    </div>
  )
}
