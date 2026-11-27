import React, { useEffect, useState } from 'react'
import { cache, refresh, nick } from './eco'
import { getLang, TopRow } from './ui'
import { E } from './ecoText'
import './eco.css'

// "Who is this?" Every visit is for a person who is already in a house, so a follow-up is never lost or double-counted.
// A person with an open case is offered a follow-up visit first.
export default function Who({ kind, startEco, goToScreen }) {
  const lang = getLang()
  const e = E[lang]
  const [data, setData] = useState(cache())
  useEffect(() => { refresh().then(setData) }, [])
  const caseOf = (pid) => data.cases.find((c) => c.person_id === pid)
  const people = data.houses.flatMap((h) => h.people.filter((p) => p.kind === kind).map((p) => ({ h, p, c: caseOf(p.id) })))
  people.sort((a, b) => (b.c ? 1 : 0) - (a.c ? 1 : 0) || (b.c && a.c ? (a.c.due_at || '').localeCompare(b.c.due_at || '') : 0) || String(a.h.house_no).localeCompare(String(b.h.house_no), undefined, { numeric: true }))
  const go = ({ h, p }, vtype) => startEco({ houseId: h.id, personId: p.id, personCode: p.code, kind: p.kind, houseNo: h.house_no, vtype })
  return (
    <div className="eco-screen">
      <TopRow label={kind === 'mother' ? e.mother : e.newborn} onBack={() => goToScreen('home')} lang={lang} />
      <h1>{e.whoIs}</h1>
      <p className="eco-hint">{e.pickPerson}</p>
      {people.map((x) => (
        <div key={x.p.id} className="eco-house">
          <div className="eco-person">
            <span><b>{e.houseNo} {x.h.house_no}</b> · {x.p.code}{nick(x.p.id) ? ` · ${nick(x.p.id)}` : ''}{x.p.age_value != null ? ` · ${x.p.age_value} ${x.p.age_unit || ''}` : ''}</span>
            {x.c && <span className={`eco-badge lv-${x.c.level.toLowerCase()}`}>{x.c.state === 'escalated' ? e.overdue : e.due}</span>}
          </div>
          <div className="eco-row">
            {x.c && <button className="eco-primary" onClick={() => go(x, 'followup')}>{e.followupVisit}</button>}
            <button className={x.c ? 'eco-small' : 'eco-primary'} onClick={() => go(x, 'new')}>{e.newVisit}</button>
          </div>
        </div>
      ))}
      {people.length === 0 && <p className="eco-hint">{e.addPerson}</p>}
      <button className="eco-small" onClick={() => goToScreen('houses')}>{e.addHouse} / {e.addPerson}</button>
    </div>
  )
}
