import React, { useState, useEffect, useRef } from 'react'
import { syncPending } from './api'
import Home from './Home'
import Settings from './Settings'
import Describe from './Describe'
import Confirm from './Confirm'
import Question from './Question'
import Result from './Result'
import NoteRecord from './NoteRecord'
import Saved from './Saved'
import ReviewSend from './ReviewSend'
import HowWeMeasured from './HowWeMeasured'
import Rules from './Rules'
import Family from './Family'
import Entry from './Entry'
import FamilyHome from './FamilyHome'
import FamilyCard from './FamilyCard'
import Scan from './Scan'
import Visits from './Visits'
import BottomNav from './Nav'
import { getMode, setMode } from './mode'
import Care from './Care'
import CareHome from './CareHome'
import Houses from './Houses'
import AshaGate from './AshaGate'
import House from './House'
import Who from './Who'
import Refer from './Refer'
import SupView from './SupView'
import { flush, isAsha } from './eco'
import DemoPanel from './Demo'
import { M } from './more'
import { TopRow, getLang } from './ui'

// A blank visit. Every new visit starts from a copy of this.
const emptyVisit = {
  patient: null,            // 'mother' or 'newborn'
  text: '',                 // what the worker typed or said
  signs: [],                // ids of danger signs found
  checklistDone: false,     // true once the worker checked the whole list
  unclear: false,
  confirmed: false,
  answers: [],              // answers to follow-up questions
  skipped: false,
  saveResult: null,
  understoodText: null,
  negated: [],
  suggested: [],
  agent: null,              // result of the optional AI step
  clientId: null,
  noteInput: null,
  doneSteps: [],
  sendResult: null,
  noteText: null,
  eco: null,                // set when the visit is for a person in a house (logged-in ASHA)
  referral: null            // set after a referral is created on the server
}

// Screens that belong to the family side of the app.
const FAMILY_SIDE = ['entry', 'fhome', 'fcard', 'receive']

// Which screen to open first, based on the mode remembered on this phone.
function firstScreen() {
  const mode = getMode()
  if (mode === 'family') {
    return 'fhome'
  }
  if (mode === 'asha') {
    return 'home'
  }
  return 'entry'
}

// The four main screens share a bottom bar. Keeping it in one wrapper means it stays put while the screen above it changes.
function WithNav({ current, goToScreen, children }) {
  return (
    <div className="shell">
      {children}
      <BottomNav current={current} goToScreen={goToScreen} />
    </div>
  )
}

export default function App() {
  // First launch asks who is using the phone (ASHA or family). The choice is remembered on this phone.
  const [screen, setScreen] = useState(firstScreen)
  const [visit, setVisit] = useState(emptyVisit)
  const [card, setCard] = useState({ id: null, from: 'fhome' })
  const [whoKind, setWhoKind] = useState('mother')
  const [houseId, setHouseId] = useState(null)
  const [, bumpSession] = useState(0)
  useEffect(() => { const f = () => bumpSession((n) => n + 1); window.addEventListener('eco-session', f); return () => window.removeEventListener('eco-session', f) }, [])
  const screenRef = useRef(screen)
  screenRef.current = screen

  function choose(mode) {
    setMode(mode)
    if (mode === 'family') {
      setScreen('fhome')
    } else {
      setScreen('home')
    }
  }

  function changeMode() {
    setMode(null)
    setScreen('entry')
  }

  function openCard(id, from) {
    setCard({ id, from })
    setScreen('fcard')
  }

  useEffect(() => {
    const sync = () => { syncPending(); flush() }
    sync()
    window.addEventListener('online', sync)
    return () => window.removeEventListener('online', sync)
  }, [])

  // scenario cards on the landing page start a prefilled visit
  useEffect(() => {
    const run = (e) => {
      setMode('asha')
      setVisit({ ...emptyVisit, patient: e.detail.patient, text: e.detail.text, checklistDone: !!e.detail.checklistDone, demoRun: true })
      setScreen('describe')
    }
    window.addEventListener('asha-demo', run)
    return () => window.removeEventListener('asha-demo', run)
  }, [])

  // The tour and the landing page's scenarios only make sense on the ASHA side: switch to it.
  useEffect(() => {
    const toAsha = () => {
      if (FAMILY_SIDE.includes(screenRef.current)) {
        setMode('asha')
        setScreen('home')
      }
    }
    window.addEventListener('asha-tour', toAsha)
    return () => window.removeEventListener('asha-tour', toAsha)
  }, [])

  // goToScreen('describe', 'mother') starts a fresh visit for that patient type.
  const goToScreen = (screenName, patient) => {
    if (screenName === 'who') setWhoKind(patient || 'mother')
    else if (patient) setVisit({ ...emptyVisit, patient })
    setScreen(screenName)
  }

  const openHouse = (id) => { setHouseId(id); setScreen('house') }

  // A visit for a person who is already in a house (logged-in ASHA). eco = { houseId, personId, personCode, kind, vtype }.
  const startEco = (eco) => {
    localStorage.removeItem('priorCode')
    localStorage.removeItem('demoMode')
    document.body.classList.remove('demo-on')
    setVisit({ ...emptyVisit, patient: eco.kind, eco: { ...eco, vtype: eco.vtype || (eco.hasCase ? 'followup' : 'new') } })
    setScreen('describe')
  }

  // Locked: everything on the ASHA side needs a signed-in ASHA account. The family side, the first choice screen, the practice demo
  // (made-up data) and the landing page's scenario runs stay open.
  const DEMO_FLOW = ['describe', 'confirm', 'question', 'result', 'note', 'saved', 'review']
  const open = FAMILY_SIDE.includes(screen) || screen === 'demo' || (visit.demoRun && DEMO_FLOW.includes(screen))
  if (window.location.hash !== '#care' && window.location.hash !== '#care-legacy' && !open && !isAsha()) return <AshaGate onBack={changeMode} />
  if (window.location.hash === '#care') return <CareHome />
  if (window.location.hash === '#care-legacy') return <Care />
  if (screen === 'entry') return <Entry choose={choose} />
  if (screen === 'fhome') return <FamilyHome goToScreen={goToScreen} openCard={openCard} changeMode={changeMode} />
  if (screen === 'fcard') return <FamilyCard id={card.id} from={card.from} asha={card.from !== 'fhome' && card.from !== 'receive'} goToScreen={goToScreen} />
  if (screen === 'receive') return <Scan goToScreen={goToScreen} openCard={openCard} />
  if (screen === 'home') return <WithNav current="home" goToScreen={goToScreen}><Home goToScreen={goToScreen} /></WithNav>
  if (screen === 'visits') return <WithNav current="visits" goToScreen={goToScreen}><Visits goToScreen={goToScreen} startEco={startEco} openHouse={openHouse} /></WithNav>
  if (screen === 'houses') return <WithNav current="houses" goToScreen={goToScreen}><Houses startEco={startEco} goToScreen={goToScreen} openHouse={openHouse} /></WithNav>
  if (screen === 'house') return <WithNav current="houses" goToScreen={goToScreen}><House houseId={houseId} startEco={startEco} goToScreen={goToScreen} /></WithNav>
  if (screen === 'who') return <Who kind={whoKind} startEco={startEco} goToScreen={goToScreen} />
  if (screen === 'refer') return <Refer visit={visit} setVisit={setVisit} goToScreen={goToScreen} />
  if (screen === 'supview') return <SupView goToScreen={goToScreen} />
  if (screen === 'settings') return <WithNav current="settings" goToScreen={goToScreen}><Settings goToScreen={goToScreen} changeMode={changeMode} /></WithNav>
  if (screen === 'describe') return <Describe visit={visit} setVisit={setVisit} goToScreen={goToScreen} />
  if (screen === 'confirm') return <Confirm visit={visit} setVisit={setVisit} goToScreen={goToScreen} />
  if (screen === 'question') return <Question visit={visit} setVisit={setVisit} goToScreen={goToScreen} />
  if (screen === 'result') return <Result visit={visit} setVisit={setVisit} goToScreen={goToScreen} />
  if (screen === 'note') return <NoteRecord visit={visit} setVisit={setVisit} goToScreen={goToScreen} />
  if (screen === 'saved') return <Saved visit={visit} goToScreen={goToScreen} openCard={openCard} />
  if (screen === 'review') return <ReviewSend visit={visit} setVisit={setVisit} goToScreen={goToScreen} />
  if (screen === 'measure') return <HowWeMeasured goToScreen={goToScreen} />
  if (screen === 'rules') return <Rules goToScreen={goToScreen} />
  if (screen === 'family') return <WithNav current="family" goToScreen={goToScreen}><Family goToScreen={goToScreen} openCard={openCard} /></WithNav>
  if (screen === 'demo') {
    const lang = getLang()
    return (
      <div className="sx-screen">
        <TopRow label="" onBack={() => goToScreen('home')} lang={lang} />
        <h1 className="sx-header sx-in" style={{ '--i': 1 }}>{M[lang].demoHeader}</h1>
        <button type="button" className="home-demo" style={{ marginTop: 0, marginBottom: 12 }} onClick={() => window.dispatchEvent(new Event('asha-tour'))}>{M[lang].playLink}</button>
        <div className="demo-mobile"><DemoPanel /></div>
      </div>
    )
  }

  // Placeholder screens for question, result, note, send (pieces 3 and 4)
  const placeholderScreens = {
    question: 'Question',
    result: 'Result',
    note: 'Note and Record',
    send: 'Review and send'
  }

  return (
    <div style={{ padding: '20px' }}>
      <button
        onClick={() => goToScreen('confirm')}
        style={{ marginBottom: '20px', padding: '10px 15px', backgroundColor: 'transparent', border: 'none', color: 'var(--acc)', cursor: 'pointer', fontSize: '16px' }}
      >
        ← Back
      </button>
      <h1>{placeholderScreens[screen]}</h1>
      <p>Screen placeholder for {screen}</p>
      <p>Signs: {visit.signs.join(', ') || 'none'} | checklist done: {String(visit.checklistDone)} | unclear: {String(visit.unclear)}</p>
    </div>
  )
}
