import React, { useEffect, useMemo, useState } from 'react'
import { isAsha, session, cache, refresh, addHouse, here, distances, flush, queueLength, failedItems } from './eco'
import { getLang, Icon } from './ui'
import { E } from './ecoText'
import Login from './Login'
import ZoomMap from './ZoomMap'
import './eco.css'

// Houses: opens on the dot map. Each dot is a house; tap it to open the house page. Her own position is used for the "You" dot and
// the distances, and is never saved. Dots only, no roads. A house without a pin is in the list but not on the map.
// Status of a house for the dot colour: Red/Amber open case, a due or late scheduled visit, or nothing special.
function statusOf(h, cases, slots, today) {
  const cs = cases.filter((c) => c.house_id === h.id)
  if (cs.some((c) => c.level === 'RED')) return { cls: 'd-red', prio: 4, due: true }
  if (cs.length) return { cls: 'd-amber', prio: 3, due: true }
  if (slots.some((x) => x.house_id === h.id && x.due_on <= today)) return { cls: 'd-need', prio: 2, due: true }
  return { cls: 'd-none', prio: 1, due: false }
}

export default function Houses(props) {
  const [, bump] = useState(0)
  return isAsha() ? <HousesInner {...props} /> : <HousesGate onDone={() => bump((n) => n + 1)} />
}

// Not signed in as an ASHA: houses, follow-ups and referrals live on the health centre account, so ask her to sign in.
function HousesGate({ onDone }) {
  const e = E[getLang()]
  const u = session.user()
  return (
    <div className="eco-screen">
      <h1>{e.houses}</h1>
      {u && u.role !== 'asha' ? (
        <div className="eco-card"><p>This account is for the care team, not for an ASHA phone.</p><a className="eco-primary" href="#care">Open the care page</a></div>
      ) : (
        <>
          <p>Sign in with your ASHA account to see your houses, map and follow-ups.</p>
          <Login onDone={onDone} />
        </>
      )}
    </div>
  )
}

function HousesInner({ goToScreen, openHouse }) {
  const e = E[getLang()]
  const [data, setData] = useState(cache())
  const [view, setView] = useState('map')
  const [pos, setPos] = useState(null)
  const [dist, setDist] = useState(null)
  const [label, setLabel] = useState('')
  const [msg, setMsg] = useState('')
  const [no, setNo] = useState('')
  const [adding, setAdding] = useState(false)
  const [dueOnly, setDueOnly] = useState(null)   // null = automatic: due only once she has more than 20 houses
  const [q, setQ] = useState('')
  const [focus, setFocus] = useState(null)
  const reload = async () => setData(await refresh())
  useEffect(() => { setData(cache()); reload() }, [])

  const locate = async () => {
    setMsg(e.sorting)
    try { const p = await here(); setPos(p); const d = await distances(p); setDist(Object.fromEntries(d.houses.map((h) => [h.id, h.distance]))); setLabel(d.label); setMsg('') }
    catch { setMsg(e.gpsDenied) }
  }
  const add = async () => { if (!no.trim()) return; await addHouse({ house_no: no.trim() }); setNo(''); setAdding(false); setData(cache()) }
  const houses = useMemo(() => {
    const hs = [...data.houses]
    if (dist) hs.sort((a, b) => (dist[a.id] ? dist[a.id].metres : 1e12) - (dist[b.id] ? dist[b.id].metres : 1e12))
    else hs.sort((a, b) => String(a.house_no).localeCompare(String(b.house_no), undefined, { numeric: true }))
    return hs
  }, [data, dist])
  const pinned = houses.filter((h) => h.lat != null).length
  const today = data.today || new Date().toISOString().slice(0, 10)
  const st = useMemo(() => Object.fromEntries(houses.map((h) => [h.id, statusOf(h, data.cases || [], data.slots || [], today)])), [houses, data, today])
  const dueCount = houses.filter((h) => st[h.id].due).length
  const onlyDue = dueOnly === null ? houses.length > 20 && dueCount > 0 : dueOnly
  const mapped = houses.filter((h) => h.lat != null && (!onlyDue || st[h.id].due))
  const points = mapped.map((h) => ({ id: h.id, lat: h.lat, lon: h.lon, cls: st[h.id].cls, prio: st[h.id].prio, label: h.house_no }))
  const find = () => {
    const t = q.trim().toLowerCase(); if (!t) return
    const h = houses.find((x) => String(x.house_no).toLowerCase() === t) || houses.find((x) => String(x.house_no).toLowerCase().startsWith(t)) || houses.find((x) => String(x.code || '').toLowerCase() === t)
    if (!h) return setMsg(e.noMatch)
    setMsg(''); if (h.lat != null) { setView('map'); setDueOnly(false); setFocus(h.id + ':' + Date.now()) } else openHouse(h.id)
  }
  const waiting = queueLength(), failed = failedItems().length
  const km = (d) => (d.metres < 1000 ? `${d.metres} m` : `${(d.metres / 1000).toFixed(1)} km`) + ` · ${d.minutes} min`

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
        <div className="eco-seg"><button className={view === 'map' ? 'on' : ''} onClick={() => setView('map')}>{e.map}</button><button className={view === 'list' ? 'on' : ''} onClick={() => setView('list')}>{e.list}</button></div>
        <button className="eco-small" onClick={locate}><Icon name="sort" size={16} /> {pos ? e.sortDistance : e.useLocation}</button>
        <button className="eco-small" onClick={() => setAdding(!adding)}>+ {e.addHouse}</button>
      </div>
      {msg && <div role="status" className="eco-hint">{msg}</div>}
      {label && <div className="eco-hint">{label}{pos && pos.accuracy > 50 ? ` · ${e.accuracy(Math.round(pos.accuracy))}` : ''}</div>}
      {adding && (
        <div className="eco-row">
          <input autoFocus aria-label={e.houseNo} value={no} placeholder={e.houseNo} onChange={(ev) => setNo(ev.target.value)} onKeyDown={(ev) => ev.key === 'Enter' && add()} />
          <button className="eco-primary" disabled={!no.trim()} onClick={add}>{e.addHouse}</button>
        </div>
      )}

      {houses.length > 6 && (
        <div className="eco-row">
          <input aria-label={e.findHouse} placeholder={e.findHouse} value={q} onChange={(ev) => setQ(ev.target.value)} onKeyDown={(ev) => ev.key === 'Enter' && find()} />
          <button className="eco-small" onClick={find}>{e.go}</button>
        </div>
      )}
      {view === 'map' && pinned > 0 && houses.length > 6 && (
        <div className="eco-row">
          <div className="eco-seg"><button className={onlyDue ? 'on' : ''} onClick={() => setDueOnly(true)}>{e.dueOnly} ({dueCount})</button><button className={!onlyDue ? 'on' : ''} onClick={() => setDueOnly(false)}>{e.allHouses} ({houses.length})</button></div>
        </div>
      )}
      {view === 'map' && pinned > 0 && points.length > 0 && <ZoomMap points={points} you={pos ? { lat: pos.lat, lon: pos.lon } : null} focusId={focus} selected={focus ? focus.split(':')[0] : null} key={onlyDue ? 'd' : 'a'} onPick={openHouse} ariaLabel={e.map} />}
      {view === 'map' && pinned > 0 && points.length === 0 && <div className="eco-empty"><b>{e.nothingDue}</b>{e.allGood}</div>}
      {view === 'map' && pinned > 0 && <div className="eco-hint">{e.mapLegend}</div>}
      {view === 'map' && pinned === 0 && <div className="eco-empty"><b>{e.markFirst}</b>{e.markFirstSub}</div>}
      {view === 'map' && pinned > 0 && pinned < houses.length && <div className="eco-hint">{e.noPinN(houses.length - pinned)}</div>}

      {(view === 'list' || (view === 'map' && false)) && houses.map((h) => {
        const cs = (h.open_cases || []).length
        return (
          <button key={h.id} className="eco-house eco-tap" onClick={() => openHouse(h.id)}>
            <span className="eco-househead"><b>{e.houseNo} {h.house_no}{h.code ? ` · ${h.code}` : ''}</b><span className="eco-meta">{dist && dist[h.id] ? km(dist[h.id]) : h.lat != null ? e.placed : e.noPin}{cs > 0 && <span className="eco-badge">{cs}</span>}</span></span>
          </button>
        )
      })}
      {view === 'list' && houses.length === 0 && <div className="eco-empty"><b>{e.nothing}</b></div>}
      <button className="eco-link" onClick={() => goToScreen('supview')}>{e.supView}</button>
    </div>
  )
}
