import React, { useEffect, useRef, useState } from 'react'
import { decodeCanvas } from './Scan'
import './eco.css'

// Care page: the doctor scans the QR on the ASHA's referral ticket (or types the code) and the referral opens.
// The camera image is read on this device and is not stored or sent. Only the referral code is used.
export const parseReferral = (text) => { const m = /REFERRAL\s+([A-Za-z0-9]{4,12})/i.exec(String(text || '')); return m ? m[1].toUpperCase() : null }

export default function ReferralScan({ onCode, onClose }) {
  const video = useRef(null), cv = useRef(null), stream = useRef(null), timer = useRef(0), alive = useRef(true), busy = useRef(false)
  const [phase, setPhase] = useState('starting')
  const [typed, setTyped] = useState('')
  const [err, setErr] = useState('')
  const stop = () => { clearTimeout(timer.current); if (stream.current) stream.current.getTracks().forEach((t) => t.stop()); stream.current = null }
  const done = (code) => { stop(); onCode(code) }
  useEffect(() => {
    alive.current = true
    ;(async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return setPhase('denied')
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false })
        if (!alive.current) return s.getTracks().forEach((t) => t.stop())
        stream.current = s; video.current.srcObject = s; await video.current.play().catch(() => {}); setPhase('scanning')
        const tick = () => {
          if (!alive.current || !stream.current) return
          const v = video.current
          if (!busy.current && v && v.readyState >= 2 && v.videoWidth) {
            busy.current = true
            try {
              const text = decodeCanvas(cv.current, cv.current.getContext('2d', { willReadFrequently: true }), v, v.videoWidth, v.videoHeight, 1080, true)
              const code = parseReferral(text)
              if (code) return done(code)
              if (text) setErr('This is not a referral ticket.')
            } finally { busy.current = false }
          }
          timer.current = setTimeout(tick, 150)
        }
        tick()
      } catch { if (alive.current) setPhase('denied') }
    })()
    return () => { alive.current = false; stop() }
  }, []) // eslint-disable-line
  return (
    <div className="eco-card">
      <h2>Scan the referral ticket</h2>
      {phase !== 'denied' && <video ref={video} playsInline muted className="eco-video" aria-label="Camera view" />}
      <canvas ref={cv} hidden />
      {phase === 'denied' && <p className="eco-hint">The camera could not be opened. Type the referral code from the ticket instead.</p>}
      {err && <div role="alert" className="eco-err">{err}</div>}
      <div className="eco-row">
        <input aria-label="Referral code" placeholder="Referral code" value={typed} onChange={(ev) => setTyped(ev.target.value.toUpperCase())} />
        <button className="eco-primary" disabled={typed.trim().length < 4} onClick={() => done(typed.trim())}>Open</button>
        <button className="eco-small" onClick={() => { stop(); onClose() }}>Cancel</button>
      </div>
    </div>
  )
}
