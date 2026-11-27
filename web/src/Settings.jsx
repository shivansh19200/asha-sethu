import React, { useState, useEffect } from 'react'
import './theme.css'
import './Settings.css'
import { X } from './i18n'
import { announceLang } from './ui'
import { M } from './more'
import { Y, fmtBytes } from './i18n2'
import { storageInfo, validPhone, normPhone } from './family'
import { session, flush, queueLength, wipeLocal } from './eco'
import { E } from './ecoText'
import { setMode } from './mode'
import Login from './Login'
import './eco.css'

export default function Settings({ goToScreen, changeMode }) {
  const [ashaName, setAshaName] = useState('')
  const [village, setVillage] = useState('')
  const [language, setLanguage] = useState('EN')
  const [theme, setTheme] = useState('system')
  const [phone, setPhone] = useState('')
  const [phoneErr, setPhoneErr] = useState(false)
  const [signing, setSigning] = useState(false)
  const [acct, setAcct] = useState(session.user())
  const [outMsg, setOutMsg] = useState('')
  const [confirmOut, setConfirmOut] = useState(false)

  // Load from localStorage on mount
  useEffect(() => {
    const savedAshaName = localStorage.getItem('ashaName') || ''
    const savedVillage = localStorage.getItem('village') || ''
    const savedLanguage = localStorage.getItem('language') || 'EN'
    const savedTheme = localStorage.getItem('theme') || 'system'

    setAshaName(savedAshaName)
    setVillage(savedVillage)
    setLanguage(savedLanguage)
    setTheme(savedTheme)
    setPhone(localStorage.getItem('ashaPhone') || '')

    // Apply theme on load
    applyTheme(savedTheme)
  }, [])

  // Apply theme to document
  const applyTheme = (themeValue) => {
    if (themeValue === 'system') {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches
      document.documentElement.setAttribute('data-theme', prefersDark ? 'dark' : 'light')
    } else {
      document.documentElement.setAttribute('data-theme', themeValue)
    }
  }

  const handleThemeChange = (newTheme) => {
    setTheme(newTheme)
    localStorage.setItem('theme', newTheme)
    applyTheme(newTheme)
  }

  const handleAshaNameChange = (e) => {
    const value = e.target.value
    setAshaName(value)
    localStorage.setItem('ashaName', value)
  }

  const handleVillageChange = (e) => {
    const value = e.target.value
    setVillage(value)
    localStorage.setItem('village', value)
  }

  // Her own number, shown to families so they can call or message her. Saved only when it looks like a phone number.
  const savePhone = () => {
    if (!phone.trim()) { localStorage.removeItem('ashaPhone'); setPhoneErr(false); return }
    if (!validPhone(phone)) { setPhoneErr(true); return }
    localStorage.setItem('ashaPhone', normPhone(phone)); setPhone(normPhone(phone)); setPhoneErr(false)
  }

  const handleLanguageChange = (newLanguage) => {
    setLanguage(newLanguage)
    localStorage.setItem('language', newLanguage)
    announceLang(newLanguage)
  }

  const lang = language === 'EN' ? 'en' : 'hi'
  const x = X[lang]
  const m = M[lang]
  const y = Y[lang]
  const info = storageInfo()
  const ee = E[lang]

  // Sign out wipes this phone's copy of houses, nicknames and the session. Anything not yet sent is only deleted if she says so.
  const signOut = async (force) => {
    if (!force) {
      await flush()
      if (queueLength() > 0) { setConfirmOut(true); setOutMsg(ee.waiting(queueLength())); return }
    }
    wipeLocal()
    setAcct(null); setConfirmOut(false); setOutMsg('')
  }
  const signedIn = (u) => {
    if (u.role !== 'asha') { wipeLocal(); setSigning(false); setOutMsg('Doctors, supervisors and admins sign in at /#care'); return }
    setMode('asha'); setAcct(u); setSigning(false); goToScreen('houses')
  }

  return (
    <div className="settings">
      <button
        className="settings-back"
        onClick={() => goToScreen('home')}
      >
        {x.back}
      </button>

      <h1 className="settings-header">{x.settings}</h1>

      {/* ASHA Name */}
      <div className="settings-field">
        <label className="settings-label">{x.ashaName}</label>
        <input
          type="text"
          className="settings-input"
          value={ashaName}
          onChange={handleAshaNameChange}
          placeholder={x.enterName}
        />
      </div>

      {/* Village */}
      <div className="settings-field">
        <label className="settings-label">{x.village}</label>
        <input
          type="text"
          className="settings-input"
          value={village}
          onChange={handleVillageChange}
          placeholder={x.enterVillage}
        />
      </div>

      {/* ASHA phone number (shown to families) */}
      <div className="settings-field">
        <label className="settings-label" htmlFor="set-phone">{y.setPhone}</label>
        <input
          id="set-phone"
          type="tel"
          inputMode="tel"
          autoComplete="off"
          className="settings-input"
          value={phone}
          aria-invalid={phoneErr}
          onChange={(e) => { setPhone(e.target.value); setPhoneErr(false) }}
          onBlur={savePhone}
        />
        <div className="settings-hint">{y.setPhoneHint}</div>
        {phoneErr && <div role="alert" className="settings-err">{y.setPhoneBad}</div>}
      </div>

      {/* Health centre account (optional: without it the app works on this phone only) */}
      <div className="settings-field">
        <label className="settings-label">{ee.account}</label>
        {acct && session.token() ? (
          <div className="eco-col">
            <div>{ee.signedInAs} <b>{acct.display_name || acct.username}</b></div>
            <button type="button" className="eco-small" onClick={() => goToScreen('supview')}>{ee.supView}</button>
            <button type="button" className="eco-small" onClick={() => signOut(false)}>{ee.signOut}</button>
            {confirmOut && <div className="eco-warn" role="alert">{outMsg}<div className="eco-row"><button type="button" className="eco-small danger" onClick={() => signOut(true)}>{ee.confirmDelete}</button><button type="button" className="eco-small" onClick={() => setConfirmOut(false)}>{ee.cancel}</button></div></div>}
          </div>
        ) : signing ? (
          <Login onDone={signedIn} onCancel={() => setSigning(false)} />
        ) : (
          <>
            <div className="settings-hint">{ee.accountHint}</div>
            <button type="button" className="eco-primary" onClick={() => setSigning(true)}>{ee.signIn}</button>
            {outMsg && <div role="status" className="settings-hint">{outMsg}</div>}
          </>
        )}
      </div>

      {/* Language */}
      <div className="settings-field">
        <label className="settings-label">{x.langLabel}</label>
        <div className="settings-toggle-group">
          <button
            className={`settings-toggle-button ${language === 'EN' ? 'active' : ''}`}
            onClick={() => handleLanguageChange('EN')}
          >
            EN
          </button>
          <button
            className={`settings-toggle-button ${language === 'हि' ? 'active' : ''}`}
            onClick={() => handleLanguageChange('हि')}
          >
            हि
          </button>
        </div>
      </div>

      {/* Dark mode toggle */}
      <div className="settings-field">
        <label className="settings-label">{x.darkMode}</label>
        <div className="settings-toggle-group">
          <button
            className={`settings-toggle-button ${theme === 'system' ? 'active' : ''}`}
            onClick={() => handleThemeChange('system')}
          >
            {x.system}
          </button>
          <button
            className={`settings-toggle-button ${theme === 'light' ? 'active' : ''}`}
            onClick={() => handleThemeChange('light')}
          >
            {x.light}
          </button>
          <button
            className={`settings-toggle-button ${theme === 'dark' ? 'active' : ''}`}
            onClick={() => handleThemeChange('dark')}
          >
            {x.dark}
          </button>
        </div>
      </div>

      <div className="settings-hint" style={{ marginTop: 18 }}>{y.famStored(info.count, fmtBytes(info.bytes))}</div>
      <button className="settings-link" onClick={changeMode}>{y.setMode}</button>
      <button className="settings-link" onClick={() => goToScreen('measure')}>{m.measureLink}</button>
      <button className="settings-link" onClick={() => goToScreen('rules')}>{m.rulesLink}</button>
    </div>
  )
}
