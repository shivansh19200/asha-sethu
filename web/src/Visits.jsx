import React, { useState, useEffect } from 'react'
import rules from '../../data/rules.json'
import { careCall } from './api'
import './theme.css'
import './Home.css'
import './result.css'
import { M } from './more'
import { X } from './i18n'
import LevelPill from './Pill'
import { Icon, getLang } from './ui'
import { RANK } from './floor'
import { getRecent, followups, patchRecent, ago, dueAt } from './recent'
import { HOME_TEXT } from './homeText'
import { isAsha } from './eco'
import EcoVisits from './EcoVisits'

// Visits screen: follow-ups that are still open, and every recent visit, with a way to sort them.
// All data comes from this phone (recent.js). Visits from other phones are found with the patient code.

const nameMap = (lang) => Object.fromEntries(rules.signs.map((s) => [s.id, lang === 'hi' ? s.name_hi : s.name_en]))

function isOpenVisit(visit) {
  return visit.level === 'RED' || visit.level === 'AMBER'
}

function isOverdue(visit) {
  return isOpenVisit(visit) && !visit.reached && Date.now() > dueAt(visit)
}

// "Most urgent": overdue follow-ups first, then Red before Amber before the rest, then newest first.
// "Latest": newest first.
function sortVisits(visits, mode) {
  const sorted = [...visits]
  if (mode === 'latest') {
    sorted.sort((a, b) => b.ts - a.ts)
    return sorted
  }
  sorted.sort((a, b) => {
    const overdueA = isOverdue(a) ? 1 : 0
    const overdueB = isOverdue(b) ? 1 : 0
    if (overdueA !== overdueB) {
      return overdueB - overdueA
    }
    if (RANK[a.level] !== RANK[b.level]) {
      return RANK[b.level] - RANK[a.level]
    }
    return b.ts - a.ts
  })
  return sorted
}

// One visit in the list. The follow-up buttons only show for Red and Amber visits.
function VisitCard({ visit, lang, onFollowup }) {
  const m = M[lang]
  const x = X[lang]
  const open = isOpenVisit(visit)
  const overdue = isOverdue(visit)

  return (
    <div className="sx-rowcard">
      <div className="sx-rowtop">
        <span style={{ fontWeight: 500 }}>{m.patient[visit.patient]} · {visit.code ? `${m.code} ${visit.code}` : m.onPhone}</span>
        <LevelPill level={visit.level} lang={lang} />
      </div>
      <div className="sx-small" style={{ textTransform: 'none', letterSpacing: 0, fontSize: 14 }}>
        {ago(visit.ts, lang)}{visit.sent ? ` · ${m.referralSent}` : ''}
      </div>
      {open && (
        <div className="sx-rowmeta">
          {visit.received && <span className="sx-chip">{x.docReceived}</span>}
          {visit.reached ? (
            <span className="sx-chip">{m.reachedDone}</span>
          ) : (
            <>
              {overdue && <span className="home-overdue-pill">{m.overdueN(1)}</span>}
              {visit.followup === 'could_not_go' && <span className="sx-chip">{x.couldNotGo}</span>}
              {visit.followup === 'not_yet' && <span className="sx-chip">{x.notYet}</span>}
              <button type="button" className="sx-btn sm line" onClick={() => onFollowup(visit, 'reached')}>{x.reachedBtn}</button>
              <button type="button" className="sx-btn sm line" onClick={() => onFollowup(visit, 'not_yet')}>{x.notYet}</button>
              <button type="button" className="sx-btn sm line" onClick={() => onFollowup(visit, 'could_not_go')}>{x.couldNotGo}</button>
            </>
          )}
        </div>
      )}
    </div>
  )
}


export default function Visits(props) {
  return isAsha() ? <EcoVisits startEco={props.startEco} openHouse={props.openHouse} /> : <LegacyVisits {...props} />
}

function LegacyVisits({ goToScreen }) {
  const lang = getLang()
  const m = M[lang]
  const x = X[lang]
  const h = HOME_TEXT[lang]
  const NAME = nameMap(lang)

  const [tick, setTick] = useState(0) // bumped to re-read visits from localStorage after a change
  const recent = getRecent()
  const fu = followups()

  // Open on Follow-ups when there is something to follow up, otherwise on Recent visits.
  const [tab, setTab] = useState(fu.open.length ? 'followups' : 'past')
  const [sortMode, setSortMode] = useState({ followups: 'urgent', past: 'latest' })

  const [code, setCode] = useState('')
  const [found, setFound] = useState(null)

  // Ask the server which referrals the doctor has received.
  useEffect(() => {
    const codes = getRecent().filter((v) => v.code && v.sent && !v.received).map((v) => v.code)
    if (!codes.length) {
      return
    }
    careCall({ action: 'status', codes }).then((d) => {
      if (!d) {
        return
      }
      getRecent().forEach((v) => {
        if (d.received[v.code] && !v.received) {
          patchRecent(v.id, { received: true })
        }
      })
      setTick((t) => t + 1)
    })
  }, [])

  function setFollowup(visit, status) {
    if (status === 'reached') {
      patchRecent(visit.id, { reached: true, followup: status })
    } else {
      patchRecent(visit.id, { followup: status })
    }
    if (visit.code) {
      careCall({ action: 'followup', code: visit.code, status })
    }
    setTick(tick + 1)
  }

  async function lookup() {
    const typed = code.trim().toUpperCase()
    if (!typed) {
      return
    }
    const d = await careCall({ action: 'history', code: typed })
    setFound({ code: typed, visits: d ? d.visits : null })
  }

  function beginFromLookup() {
    localStorage.setItem('priorCode', found.code)
    goToScreen('describe', found.visits[0].patient_type)
  }

  function chooseSort(mode) {
    setSortMode({ ...sortMode, [tab]: mode })
  }

  const listSource = tab === 'followups' ? fu.open : recent
  const shown = sortVisits(listSource, sortMode[tab]).slice(0, 20)

  return (
    <div className="home visits">
      <h1 className="home-header">{h.visits}</h1>

    <div className={`home-tabs on-${tab}`} role="tablist">
      <span className="home-tab-thumb" aria-hidden="true" />
      <button type="button" role="tab" aria-selected={tab === 'followups'} className={tab === 'followups' ? 'on' : ''} onClick={() => setTab('followups')}>
        {m.followups(fu.open.length)}
        {fu.overdue.length > 0 && <span className="home-dot" aria-label={m.overdueN(fu.overdue.length)} />}
      </button>
      <button type="button" role="tab" aria-selected={tab === 'past'} className={tab === 'past' ? 'on' : ''} onClick={() => setTab('past')}>
        {m.recent}
      </button>
    </div>

    <div className="home-sort" role="group" aria-label={h.sortLabel}>
      <Icon name="sort" size={16} />
      <button type="button" className={sortMode[tab] === 'latest' ? 'on' : ''} aria-pressed={sortMode[tab] === 'latest'} onClick={() => chooseSort('latest')}>{h.sortLatest}</button>
      <button type="button" className={sortMode[tab] === 'urgent' ? 'on' : ''} aria-pressed={sortMode[tab] === 'urgent'} onClick={() => chooseSort('urgent')}>{h.sortUrgent}</button>
    </div>

    {shown.length === 0 && tab === 'followups' && (
      <div className="home-empty">
        <Icon name="check-circle" size={28} />
        <span>{m.allGood}</span>
      </div>
    )}
    {shown.length === 0 && tab === 'past' && (
      <div className="sx-empty">
        <svg viewBox="0 0 64 64" aria-hidden="true"><use href="#mom" /></svg>
        <svg viewBox="0 0 64 64" aria-hidden="true" style={{ width: 56, height: 56 }}><use href="#baby" /></svg>
        <div style={{ fontWeight: 500 }}>{m.noVisits}</div>
        <div className="sx-small" style={{ textTransform: 'none', letterSpacing: 0, fontSize: 14 }}>{m.noVisitsHint}</div>
      </div>
    )}

    {/* The key makes the list fade in again whenever the tab or the sort changes. */}
    <div className="sx-list home-list" key={`${tab}-${sortMode[tab]}`}>
      {shown.map((visit) => (
        <VisitCard key={visit.id} visit={visit} lang={lang} onFollowup={setFollowup} />
      ))}
    </div>

    {/* Visits from other phones are found with the patient code. */}
    {tab === 'past' && (
      <div className="home-lookup">
        <div className="home-label">{x.lookupTitle}</div>
        <div className="sx-rowcard">
          <div className="home-lookup-row">
            <input className="home-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder={x.codePh} maxLength={8} aria-label={x.lookupTitle} />
            <button type="button" className="sx-btn sm line" onClick={lookup}><Icon name="search" size={18} />{x.lookup}</button>
          </div>
          {found && found.visits === null && <div className="sx-small" style={{ marginTop: 8 }}>{x.noServer}</div>}
          {found && found.visits && found.visits.length === 0 && <div className="sx-small" style={{ marginTop: 8 }}>{x.noneFound(found.code)}</div>}
          {found && found.visits && found.visits.length > 0 && (
            <div style={{ marginTop: 10 }}>
              {found.visits.map((v, i) => (
                <div key={i} className="sx-rowtop" style={{ marginBottom: 6 }}>
                  <span className="sx-small" style={{ textTransform: 'none', letterSpacing: 0, fontSize: 14 }}>
                    {v.days_ago === 0 ? x.today : x.dAgo(v.days_ago)}: {v.signs.map((id) => NAME[id] || id).join(', ') || x.noSigns}
                  </span>
                  <LevelPill level={v.level} lang={lang} />
                </div>
              ))}
              <button type="button" className="sx-btn" onClick={beginFromLookup}>{x.startFor}</button>
            </div>
          )}
        </div>
      </div>
    )}
    </div>
  )
}
