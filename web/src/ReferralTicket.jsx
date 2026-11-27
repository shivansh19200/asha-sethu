import React, { useEffect, useMemo } from 'react'
import { createPortal } from 'react-dom'
import rules from '../../data/rules.json'
import { Logo } from './Side'
import { makeQr } from './Ticket'
import { T } from './strings'
import { getLang } from './ui'
import { session } from './eco'
import './ticket.css'

const WORDS = {
  en: { title: 'Referral ticket', sub: 'Danger-sign triage', no: 'Ticket no.', when: 'Date and time', patient: 'Patient', code: 'Patient code', age: 'Age', village: 'Village', name: 'Name', house: 'House', asha: 'ASHA',
        signs: 'Danger signs found', none: 'None recorded', action: 'Advised action', scan: 'Scan to read the referral note. Works with no signal.', note: 'Decision support, not a diagnosis. The doctor decides.',
        mother: 'Mother', newborn: 'Newborn', RED: 'RED', AMBER: 'AMBER', GREEN: 'GREEN', UNSURE: 'UNSURE', demo: 'DEMO', print: 'Print or save as PDF', close: 'Close', share: 'Share', rules: 'Rules', anon: 'Name and house not shared' },
  hi: { title: 'रेफ़रल टिकट', sub: 'ख़तरे के लक्षणों की जाँच', no: 'टिकट नं.', when: 'तारीख़ और समय', patient: 'मरीज़', code: 'मरीज़ कोड', age: 'उम्र', village: 'गाँव', name: 'नाम', house: 'घर',
        asha: 'आशा', signs: 'मिले ख़तरे के लक्षण', none: 'कोई दर्ज नहीं', action: 'सलाह', scan: 'रेफ़रल नोट पढ़ने के लिए स्कैन करें। बिना सिग्नल भी चलता है।', note: 'निर्णय में सहायता, निदान नहीं। फ़ैसला डॉक्टर करते हैं।',
        mother: 'माँ', newborn: 'नवजात', RED: 'लाल', AMBER: 'पीला', GREEN: 'हरा', UNSURE: 'पक्का नहीं', demo: 'डेमो', print: 'प्रिंट करें या PDF सेव करें', close: 'बंद करें', share: 'साझा करें', rules: 'नियम', anon: 'नाम और घर साझा नहीं' }
}

// A standard-looking triage ticket: header with the logo, a level band, a boxed grid of fields, the danger signs, the advised action and a QR.
// The name and house are printed only when the family agreed to share them. Always light (paper), also in dark mode, so it prints cleanly.
export default function ReferralTicket({ visit, level, qrText, onClose, onShare }) {
  const lang = getLang()
  const w = WORDS[lang]
  const t = T[lang]
  const qr = useMemo(() => makeQr(qrText), [qrText])
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  const user = session.user() || {}
  const ref = visit.referral || {}
  const ni = visit.noteInput || {}
  const ageText = ni.age ? [['years', 'y'], ['months', 'mo'], ['weeks', 'wk'], ['days', 'd']].map(([k, u]) => (parseInt(ni.age[k], 10) ? `${parseInt(ni.age[k], 10)} ${u}` : null)).filter(Boolean).join(' ') : ''
  const sname = Object.fromEntries(rules.signs.map((s) => [s.id, lang === 'hi' ? s.name_hi : s.name_en]))
  const yes = (visit.answers || []).filter((a) => a.answer === 'yes').map((a) => a.sign)
  const signs = [...new Set([...(visit.signs || []), ...yes])].map((id) => sname[id] || id)
  const patient = visit.patient === 'mother' ? w.mother : w.newborn
  const demo = !!user.demo || !!localStorage.getItem('demoMode')
  const rows = [
    [w.no, ref.short_id || '—', true], [w.when, ni.when || ''],
    [w.patient, patient], [w.code, (visit.saveResult && visit.saveResult.code) || '—', true],
    ageText && [w.age, ageText], ni.village && [w.village, ni.village],
    ref.identity_shared && ref.name && [w.name, ref.name], ref.identity_shared && visit.eco && visit.eco.houseNo && [w.house, visit.eco.houseNo],
    (user.display_name || ni.asha) && [w.asha, user.display_name || ni.asha]
  ].filter(Boolean)

  return createPortal(
    <div className="rt-back" onClick={onClose}>
      <div className="rt-wrap" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={w.title}>
        <div className="rt-sheet">
          {demo && <div className="rt-demo" aria-hidden="true">{w.demo}</div>}
          <div className="rt-head">
            <Logo size={34} />
            <div><div className="rt-brand">Asha Sethu</div><div className="rt-sub">{w.title} · {w.sub}</div></div>
          </div>
          <div className={`rt-band rt-${level.toLowerCase()}`}><b>{w[level] || level}</b><span>{t['act' + level] || ''}</span></div>
          <dl className="rt-grid">
            {rows.map(([k, v, mono]) => <div key={k}><dt>{k}</dt><dd className={mono ? 'mono' : ''}>{v}</dd></div>)}
          </dl>
          <div className="rt-sec">{w.signs}</div>
          <ul className="rt-signs">
            {signs.length === 0 && <li className="none">{w.none}</li>}
            {signs.map((s) => <li key={s}>{s}</li>)}
          </ul>
          <div className="rt-foot">
            <div className="rt-qrbox">
              {qr && <svg viewBox={`0 0 ${qr.n + 8} ${qr.n + 8}`} role="img" aria-label="QR" shapeRendering="crispEdges"><rect width="100%" height="100%" fill="#fff" /><path d={qr.d} fill="#000" /></svg>}
            </div>
            <div className="rt-small">
              <p>{w.scan}</p>
              {!ref.identity_shared && <p>{w.anon}</p>}
              <p>{w.note}</p>
              <p className="mono">{w.rules} v{rules.version}</p>
            </div>
          </div>
        </div>
        <div className="rt-actions">
          <button type="button" className="sx-fill" onClick={() => window.print()}>{w.print}</button>
          {onShare && <button type="button" className="sx-btn" onClick={onShare}>{w.share}</button>}
          <button type="button" className="sx-btn" onClick={onClose}>{w.close}</button>
        </div>
      </div>
    </div>,
    document.body
  )
}
