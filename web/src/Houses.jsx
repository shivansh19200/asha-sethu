import React, { useEffect, useMemo, useState } from 'react'
import { isAsha, session, cache, refresh, addHouse, here, distances, flush, queueLength, failedItems } from './eco'
import { getLang, Icon } from './ui'
import { E } from './ecoText'
import Login from './Login'
import './eco.css'

// Houses: opens on the dot map. Each dot is a house; tap it to open the house page. Her own position is used for the "You" dot and
// the distances, and is never saved. Dots only, no roads. A house without a pin is in the list but not on the map.
function DotMap({ pos, houses, onPick, e }) {
  const pts = houses.filter((h) => h.lat != null)
  if (!pts.length) return null
  const R = 6371000, k = (Math.PI / 180) * R
  const mid = pos || { lat: pts.reduce((s, h) => s + h.lat, 0) / pts.length, lon: pts.reduce((s, h) => s + h.lon, 0) / pts.length }
  const xy = (h) => ({ x: (h.lon - mid.lon) * k * Math.cos((mid.lat * Math.PI) / 180), y: -(h.lat - mid.lat) * k })
  const max = Math.max(50, ...pts.map((h) => { const p = xy(h); return Math.hypot(p.x, p.y) })) * 1.2
  const S = 300, c = S / 2, sc = (c - 20) / max
  const ring = max > 600 ? 500 : max > 250 ? 250 : max > 100 ? 100 : 50
  return (
    <svg className="eco-map" viewBox={`0 0 ${S} ${S}`} role="img" aria-label={e.map}>
      {pos && [1, 2, 3].map((i) => ring * i * sc < c && <g key={i}><circle cx={c} cy={c} r={ring * i * sc} className="eco-ring" /><text x={c + 3} y={c - ring * i * sc - 2} className="eco-ringtxt">{ring * i} m</text></g>)}
      <text x={c} y={12} textAnchor="middle" className="eco-ringtxt">N</text>
      {pos && <><circle cx={c} cy={c} r={6} className="eco-you" /><text x={c + 9} y={c + 4} className="eco-ringtxt">{e.youAreHere}</text></>}
      {pts.map((h) => {
        const p = xy(h), cs = (h.open_cases || []).length
        return (
          <g key={h.id} onClick={() => onPick(h.id)} onKeyDown={(ev) => ev.key === 'Enter' && onPick(h.id)} className="eco-dot" tabIndex={0} role="button" aria-label={`${e.houseNo} ${h.house_no}`}>
            <circle cx={c + p.x * sc} cy={c + p.y * sc} r={cs ? 9 : 7} className={cs ? 'eco-dot-open' : ''} />
            <text x={c + p.x * sc + 10} y={c + p.y * sc + 4}>{h.house_no}</text>
          </g>
        )
      })}
    </svg>
  )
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

      {view === 'map' && pinned > 0 && <DotMap pos={pos} houses={houses} e={e} onPick={openHouse} />}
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
