import React, { useEffect, useState } from 'react'
import { cache, refresh, call } from './eco'
import { getLang } from './ui'
import { E } from './ecoText'
import CaseActions from './CaseActions'
import SlotActions from './SlotActions'
import './eco.css'

const LV = { RED: 'red', AMBER: 'amber', GREEN: 'green', UNSURE: 'unsure' }
const day = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

// Visits tab for a signed-in ASHA.
//   Due:      open cases, grouped under their house, each with Reached / Could not go / Went to hospital.
//   By house: every house as a folder; open it to see the visits done there, newest first.
export default function EcoVisits({ startEco, openHouse }) {
  const e = E[getLang()]
  const [data, setData] = useState(cache())
  const [tab, setTab] = useState('due')
  const [open, setOpen] = useState(null)
  const [hist, setHist] = useState({})
  const load = async () => setData(await refresh())
  useEffect(() => { setData(cache()); load() }, [])

  const toggle = async (h) => {
    if (open === h.id) return setOpen(null)
    setOpen(h.id)
    const r = await call('house.history', { house_id: h.id })
    setHist((x) => ({ ...x, [h.id]: r.ok ? r.data.visits : [] }))
  }
  const dueHouses = data.houses.filter((h) => data.cases.some((c) => c.house_id === h.id))
    .sort((a, b) => Math.min(...data.cases.filter((c) => c.house_id === a.id).map((c) => -['GREEN', 'UNSURE', 'AMBER', 'RED'].indexOf(c.level))) - Math.min(...data.cases.filter((c) => c.house_id === b.id).map((c) => -['GREEN', 'UNSURE', 'AMBER', 'RED'].indexOf(c.level))))
  const title = (h) => `${e.houseNo} ${h.house_no}${h.code ? ` · ${h.code}` : ''}`

  return (
    <div className="eco-screen">
      <h1>{e.visitsTitle}</h1>
      <div className="eco-tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'due'} className={tab === 'due' ? 'on' : ''} onClick={() => setTab('due')}>{e.tabDue}{data.cases.length + (data.slots || []).length ? ` (${data.cases.length + (data.slots || []).length})` : ''}</button>
        <button role="tab" aria-selected={tab === 'houses'} className={tab === 'houses' ? 'on' : ''} onClick={() => setTab('houses')}>{e.tabHouses}</button>
      </div>

      {tab === 'due' && dueHouses.length === 0 && (data.slots || []).length === 0 && <div className="eco-empty"><b>{e.nothingDue}</b>{e.allGood}</div>}
      {tab === 'due' && dueHouses.map((h) => (
        <div key={h.id} className="eco-group">
          <button className="eco-grouphead" onClick={() => openHouse(h.id)}><b>{title(h)}</b><span className="eco-meta">›</span></button>
          {data.cases.filter((c) => c.house_id === h.id).map((c) => {
            const p = h.people.find((x) => x.id === c.person_id)
            return p ? <CaseActions key={c.id} c={c} house={h} person={p} onVisit={startEco} onChanged={load} /> : null
          })}
        </div>
      ))}

      {tab === 'due' && (data.slots || []).length > 0 && (
        <div className="eco-group">
          <div className="eco-grouphead"><b>{e.schedTitle}</b></div>
          {(data.slots || []).map((sl) => {
            const h = data.houses.find((x) => x.id === sl.house_id)
            const p = h && h.people.find((x) => x.id === sl.person_id)
            return p ? <SlotActions key={sl.id} s={sl} house={h} person={p} onVisit={startEco} onChanged={load} /> : null
          })}
          <div className="eco-hint">{e.schedBy}</div>
        </div>
      )}

      {tab === 'houses' && data.houses.length === 0 && <div className="eco-empty"><b>{e.nothing}</b></div>}
      {tab === 'houses' && data.houses.map((h) => {
        const n = data.cases.filter((c) => c.house_id === h.id).length
        return (
          <div key={h.id} className="eco-group">
            <button className="eco-grouphead" onClick={() => toggle(h)} aria-expanded={open === h.id}>
              <b>{title(h)}</b>
              <span className="eco-meta">{n > 0 && <span className="eco-badge">{n}</span>}{open === h.id ? '▴' : '▾'}</span>
            </button>
            {open === h.id && (
              <>
                {(hist[h.id] || []).length === 0 && <div className="eco-hint">{e.noVisitsYet}</div>}
                <ul className="eco-hist">
                  {(hist[h.id] || []).map((v) => (
                    <li key={v.id} className={`h-${LV[v.level] || "unsure"}`}>
                      <b>{e[LV[v.level]] || v.level}</b><span>{v.person_code}</span>
                      <span className="eco-meta">{v.visit_type === 'followup' ? e.followV : e.newV}</span><span className="when">{day(v.at)}</span>
                    </li>
                  ))}
                </ul>
                <button className="eco-link" onClick={() => openHouse(h.id)}>{e.houseNo} {h.house_no} ›</button>
              </>
            )}
          </div>
        )
      })}
    </div>
  )
}
