import React, { useState, useEffect } from 'react'
import { Logo } from './Side'
import './theme.css'
import './Home.css'
import './result.css'
import { M } from './more'
import { T } from './strings'
import { X } from './i18n'
import { announceLang, Icon } from './ui'
import { followups } from './recent'
import { HOME_TEXT } from './homeText'
import { isAsha, ecoFollowups, refresh } from './eco'

function startVisit(goToScreen, type) {
  if (isAsha()) { goToScreen('who', type); return }
  localStorage.removeItem('priorCode')
  localStorage.removeItem('demoMode')
  document.body.classList.remove('demo-on')
  goToScreen('describe', type)
}

// Home: start a visit, see what needs attention, try the demo. Visits, Family and Settings are in the bottom bar.
export default function Home({ goToScreen }) {
  const [language, setLanguage] = useState(localStorage.getItem('language') || 'EN')
  const lang = language === 'EN' ? 'en' : 'hi'
  const m = M[lang]
  const x = X[lang]
  const h = HOME_TEXT[lang]
  const asha = isAsha()
  const [, bump] = useState(0)
  useEffect(() => { if (asha) refresh().then(() => bump((n) => n + 1)) }, [asha])
  const fu = asha ? ecoFollowups() : followups()

  const [online, setOnline] = useState(typeof navigator === 'undefined' || navigator.onLine !== false)

  useEffect(() => {
    const goOnline = () => setOnline(true)
    const goOffline = () => setOnline(false)
    window.addEventListener('online', goOnline)
    window.addEventListener('offline', goOffline)
    return () => {
      window.removeEventListener('online', goOnline)
      window.removeEventListener('offline', goOffline)
    }
  }, [])

  function setLang(next) {
    setLanguage(next)
    localStorage.setItem('language', next)
    announceLang(next)
  }

  return (
    <div className="home">
      <div className="home-top">
        <div className="home-brand"><Logo size={28} /> Asha Sethu</div>
        <div className="seg-lang" role="group" aria-label={x.langLabel}>
          <button type="button" className={language === 'EN' ? 'on' : ''} onClick={() => setLang('EN')}>EN</button>
          <button type="button" className={language !== 'EN' ? 'on' : ''} onClick={() => setLang('हि')}>हि</button>
        </div>
      </div>

      {!online && <div className="home-offline" role="status">{x.offlineNote}</div>}

      {/* The mother and baby drawings are defined once here and reused by the tiles and the empty state. */}
      <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
        <symbol id="baby" viewBox="0 0 64 64">
          <path d="M8 64c0-14 10-22 24-22s24 8 24 22z" fill="var(--pri)" />
          <circle cx="32" cy="30" r="17" fill="#E0AE86" />
          <path d="M16 27c2-11 10-15 17-14 8 1 13 7 14 14-5-4-10-6-15-6-6 0-11 2-16 6z" fill="#2B2118" />
          <circle cx="26" cy="33" r="1.8" fill="#2B2118" />
          <circle cx="38" cy="33" r="1.8" fill="#2B2118" />
          <path d="M28 40q4 3 8 0" stroke="#8A4B2F" strokeWidth="1.8" fill="none" strokeLinecap="round" />
          <circle cx="22" cy="38" r="3" fill="#E58E7A" opacity="0.5" />
          <circle cx="42" cy="38" r="3" fill="#E58E7A" opacity="0.5" />
        </symbol>
        <symbol id="mom" viewBox="0 0 64 64">
          <path d="M6 64c0-15 11-23 26-23s26 8 26 23z" fill="var(--pri)" />
          <rect x="27" y="38" width="10" height="9" rx="4" fill="#D9A57A" />
          <circle cx="32" cy="9" r="7" fill="#2B2118" />
          <circle cx="32" cy="26" r="17" fill="#2B2118" />
          <circle cx="32" cy="30" r="14" fill="#D9A57A" />
          <circle cx="26" cy="30" r="1.7" fill="#2B2118" />
          <circle cx="38" cy="30" r="1.7" fill="#2B2118" />
          <path d="M27 37q5 4 10 0" stroke="#8A4B2F" strokeWidth="1.8" fill="none" strokeLinecap="round" />
        </symbol>
      </svg>

      {/* Section 1: start a visit */}
      <section className="home-sec" style={{ '--i': 0 }}>
        <h1 className="home-header">{x.startVisit}</h1>
        <div className="home-label">{x.whoFor}</div>
        <div className="home-tiles">
          <button type="button" className="tile" onClick={() => startVisit(goToScreen, 'mother')}>
            <div className="tile-illustration"><svg viewBox="0 0 64 64"><use href="#mom" /></svg></div>
            <div className="tile-label">{T[lang].mother}</div>
            <div className="tile-sub">{x.motherSub}</div>
          </button>
          <button type="button" className="tile" onClick={() => startVisit(goToScreen, 'newborn')}>
            <div className="tile-illustration"><svg viewBox="0 0 64 64"><use href="#baby" /></svg></div>
            <div className="tile-label">{T[lang].newborn}</div>
            <div className="tile-sub">{x.newbornSub}</div>
          </button>
        </div>
      </section>

      {/* What needs attention: one line that opens the Visits screen */}
      <section className="home-sec" style={{ '--i': 1 }}>
        <button type="button" className="home-summary" onClick={() => goToScreen('visits')}>
          <span className="tool-icon"><Icon name={fu.overdue.length ? 'alert-circle' : 'check-circle'} size={24} /></span>
          <span className="tool-text">
            <span className="tool-label">{fu.open.length ? h.summaryOpen(fu.open.length) : m.allGood}</span>
            {fu.overdue.length > 0 && <span className="tool-sub">{m.overdueN(fu.overdue.length)}</span>}
          </span>
          <Icon name="chevron" size={20} />
        </button>
      </section>

      {/* Practice with made-up data */}
      <section className="home-sec" style={{ '--i': 2 }}>
        <div className="home-label">{h.practiceTitle}</div>
        <button type="button" className="home-summary" onClick={() => goToScreen('demo')}>
          <span className="tool-icon"><Icon name="play" size={24} /></span>
          <span className="tool-text">
            <span className="tool-label">{m.demoLink}</span>
            <span className="tool-sub">{h.demoSub}</span>
          </span>
          <Icon name="chevron" size={20} />
        </button>
      </section>
    </div>
  )
}
