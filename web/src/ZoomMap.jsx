import React, { useMemo, useRef, useState } from 'react'
import './eco.css'

// A plain dot map for 10 to 500 houses. No tiles, no roads, no internet needed: positions are the pins the ASHA set.
// Drag to move, pinch or wheel or the +/- buttons to zoom. Far out, close dots are grouped into one numbered dot (tap it to zoom in).
// points: [{ id, lat, lon, cls, prio, label }]  cls = css class of the dot, prio = how urgent (higher wins in a group)
// you: optional { lat, lon } drawn as a ring (her position, used only on screen).
const S = 320
export default function ZoomMap({ points, selected, onPick, you, ariaLabel, focusId }) {
  const [v, setV] = useState({ k: 1, x: 0, y: 0 })
  const drag = useRef(null)
  const geo = useMemo(() => {
    const all = [...points, ...(you ? [{ ...you, id: '__you' }] : [])]
    if (!all.length) return null
    const lat0 = all.reduce((a, p) => a + p.lat, 0) / all.length, lon0 = all.reduce((a, p) => a + p.lon, 0) / all.length
    const m = (Math.PI / 180) * 6371000, cl = Math.cos((lat0 * Math.PI) / 180)
    const xy = (p) => ({ x: (p.lon - lon0) * m * cl, y: -(p.lat - lat0) * m })
    const max = Math.max(60, ...all.map((p) => Math.hypot(xy(p).x, xy(p).y))) * 1.15
    const sc = (S / 2 - 16) / max
    const to = (p) => { const q = xy(p); return { x: S / 2 + q.x * sc, y: S / 2 + q.y * sc } }
    return { to }
  }, [points, you])

  const pos = useMemo(() => (geo ? points.map((p) => ({ ...p, ...geo.to(p) })) : []), [geo, points])
  const zoom = (f, cx = S / 2, cy = S / 2) => setV((o) => { const k = Math.min(40, Math.max(1, o.k * f)); const r = k / o.k; return { k, x: cx - (cx - o.x) * r, y: cy - (cy - o.y) * r } })
  const focus = (p) => setV(() => { const k = 6; return { k, x: S / 2 - p.x * k, y: S / 2 - p.y * k } })
  React.useEffect(() => { const id = String(focusId || '').split(':')[0]; const p = pos.find((q) => q.id === id); if (p) focus(p) }, [focusId]) // eslint-disable-line

  // group close dots (in screen space) when there are many
  const groups = useMemo(() => {
    const cell = pos.length > 60 ? 26 : 0
    if (!cell) return pos.map((p) => ({ ...p, n: 1, ids: [p.id] }))
    const g = new Map()
    pos.forEach((p) => {
      const key = `${Math.floor((p.x * v.k + v.x) / cell)}:${Math.floor((p.y * v.k + v.y) / cell)}`
      const o = g.get(key)
      if (!o) g.set(key, { ...p, n: 1, ids: [p.id], sx: p.x, sy: p.y })
      else { o.n += 1; o.ids.push(p.id); o.sx += p.x; o.sy += p.y; if ((p.prio || 0) > (o.prio || 0)) { o.cls = p.cls; o.prio = p.prio } }
    })
    const all = [...g.values()].map((o) => (o.n > 1 ? { ...o, x: o.sx / o.n, y: o.sy / o.n, label: '' } : o))
    return all.filter((o) => { const sx = o.x * v.k + v.x, sy = o.y * v.k + v.y; return sx > -20 && sx < S + 20 && sy > -20 && sy < S + 20 })   // only what is on screen
  }, [pos, v.k, v.x, v.y])

  if (!geo || !points.length) return null
  const down = (ev) => { drag.current = { x: ev.clientX, y: ev.clientY, moved: false } }
  const move = (ev) => {
    const d = drag.current; if (!d) return
    const dx = ev.clientX - d.x, dy = ev.clientY - d.y
    if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true
    if (d.moved && !d.cap) { d.cap = true; ev.currentTarget.setPointerCapture && ev.currentTarget.setPointerCapture(ev.pointerId) }   // capture only once it is a drag, so taps still reach the dots
    if (d.moved) { const w = ev.currentTarget.getBoundingClientRect().width / S; d.x = ev.clientX; d.y = ev.clientY; setV((o) => ({ ...o, x: o.x + dx / w, y: o.y + dy / w })) }
  }
  const up = () => { setTimeout(() => { drag.current = null }, 0) }
  const click = (g) => { if (drag.current && drag.current.moved) return; if (g.n > 1) zoom(3, g.x * v.k + v.x, g.y * v.k + v.y); else onPick && onPick(g.id) }
  const showLabels = v.k >= 2.5 || points.length <= 25
  return (
    <div className="zm">
      <svg className="eco-map zm-svg" viewBox={`0 0 ${S} ${S}`} role="group" aria-label={ariaLabel || 'Map of houses. Dots only, no roads.'}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onWheel={(ev) => { ev.preventDefault && ev.preventDefault(); const r = ev.currentTarget.getBoundingClientRect(); zoom(ev.deltaY < 0 ? 1.25 : 0.8, ((ev.clientX - r.left) / r.width) * S, ((ev.clientY - r.top) / r.height) * S) }}>
        <text x={S / 2} y={12} textAnchor="middle" className="eco-ringtxt">N</text>
        <g transform={`translate(${v.x} ${v.y}) scale(${v.k})`}>
          {you && (() => { const q = geo.to(you); return <circle cx={q.x} cy={q.y} r={6 / v.k} className="zm-you" /> })()}
          {groups.map((g) => (
            <g key={g.ids.join(',')} className="eco-dot" role="button" tabIndex={0} aria-label={g.n > 1 ? `${g.n} houses` : `House ${g.label}`}
              onClick={() => click(g)} onKeyDown={(ev) => ev.key === 'Enter' && click(g)}>
              <circle cx={g.x} cy={g.y} r={(g.n > 1 ? 11 : selected === g.id ? 10 : 7) / v.k} className={g.cls} />
              {g.n > 1 && <text x={g.x} y={g.y + 3.5 / v.k} textAnchor="middle" className="zm-n" style={{ fontSize: 10 / v.k }}>{g.n}</text>}
              {g.n === 1 && showLabels && <text x={g.x + 11 / v.k} y={g.y + 4 / v.k} style={{ fontSize: 11 / v.k }}>{g.label}</text>}
            </g>
          ))}
        </g>
      </svg>
      <div className="zm-ctl">
        <button type="button" className="eco-small" aria-label="Zoom in" onClick={() => zoom(1.6)}>+</button>
        <button type="button" className="eco-small" aria-label="Zoom out" onClick={() => zoom(1 / 1.6)}>−</button>
        <button type="button" className="eco-small" aria-label="Show all" onClick={() => setV({ k: 1, x: 0, y: 0 })}>⟲</button>
      </div>
    </div>
  )
}
