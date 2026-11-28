import React, { useEffect, useState } from 'react'
import { call } from './eco'
import { getLang, TopRow } from './ui'
import './eco.css'

const WORDS = {
  en: { title: 'What my supervisor can see', only: 'Only when a follow-up is overdue, your supervisor sees:', never: 'Never:', views: (n) => `Opened ${n} time${n === 1 ? '' : 's'} in the last 30 days.`,
    f: { case_code: 'A case code', house_no: 'House number', village: 'Village', level: 'Red or Amber', visit_type: 'Type of visit (new or follow-up)', overdue_hours: 'How many hours overdue', missed_visits: 'How many times you could not go', asha: 'Which ASHA the case is with', asha_id: '(that ASHA\'s account)', pin: 'The house pin, if you set one', last_events: 'Nudges and joint-visit plans' },
    n: { names: 'Names', 'danger signs': 'Danger signs', 'what was said in a visit': 'What was said in a visit' }, mapHead: 'On the coverage map your supervisor also sees, for every house you have:', m: { house_no: 'House number', house_code: 'House code', asha: 'Which ASHA the house is with', asha_id: '(that ASHA\'s account)', pin: 'The house pin, if you set one', status: 'Red alert, Amber alert, needs a visit, visited in the last 30 days, or not visited', last_visit_on: 'The date of the last visit', overdue: 'Whether a visit is late' }, noRank: 'There is no ranking of ASHAs and nothing here is used for incentives.' },
  hi: { title: 'मेरे सुपरवाइज़र क्या देख सकते हैं', only: 'जब कोई फ़ॉलो-अप देर से हो, तब ही आपके सुपरवाइज़र को दिखता है:', never: 'कभी नहीं:', views: (n) => `पिछले 30 दिनों में ${n} बार खोला गया।`,
    f: { case_code: 'केस कोड', house_no: 'घर का नंबर', village: 'गाँव', level: 'लाल या पीला', visit_type: 'विज़िट का प्रकार (नई या फ़ॉलो-अप)', overdue_hours: 'कितने घंटे देर', missed_visits: 'कितनी बार आप जा नहीं सके', asha: 'केस किस आशा के पास है', asha_id: '(उस आशा का खाता)', pin: 'घर का पिन, अगर आपने लगाया हो', last_events: 'याद दिलाना और साथ-विज़िट की योजना' },
    n: { names: 'नाम', 'danger signs': 'ख़तरे के लक्षण', 'what was said in a visit': 'विज़िट में क्या कहा गया' }, mapHead: 'कवरेज मैप पर आपके सुपरवाइज़र आपके हर घर के बारे में यह भी देखते हैं:', m: { house_no: 'घर का नंबर', house_code: 'घर का कोड', asha: 'घर किस आशा के पास है', asha_id: '(उस आशा का खाता)', pin: 'घर का पिन, अगर आपने लगाया हो', status: 'लाल अलर्ट, पीला अलर्ट, विज़िट चाहिए, पिछले 30 दिन में विज़िट हुई, या विज़िट नहीं हुई', last_visit_on: 'आख़िरी विज़िट की तारीख़', overdue: 'कोई विज़िट देर से है या नहीं' }, noRank: 'आशाओं की कोई रैंकिंग नहीं है और यहाँ कुछ भी प्रोत्साहन राशि के लिए इस्तेमाल नहीं होता।' }
}

// Built from the same field list the server checks the supervisor view against, so this screen cannot drift from what is true.
export default function SupView({ goToScreen }) {
  const lang = getLang()
  const w = WORDS[lang]
  const [d, setD] = useState(null)
  const [off, setOff] = useState(false)
  useEffect(() => { call('asha.supervisor_view').then((r) => (r.ok ? setD(r.data) : setOff(true))) }, [])
  return (
    <div className="eco-screen">
      <TopRow label="" onBack={() => goToScreen('houses')} lang={lang} />
      <h1>{w.title}</h1>
      {off && <p className="eco-hint">No signal.</p>}
      {d && (
        <>
          <p>{w.only}</p>
          <ul className="eco-list">{d.fields.map((f) => <li key={f}>{w.f[f] || f}</li>)}</ul>
          <p>{w.mapHead}</p>
          <ul className="eco-list">{(d.map_fields || []).filter((f) => f !== 'asha_id').map((f) => <li key={f}>{w.m[f] || f}</li>)}</ul>
          <p>{w.never}</p>
          <ul className="eco-list">{d.never.map((f) => <li key={f}>{w.n[f] || f}</li>)}</ul>
          <p className="eco-hint">{w.views(d.views_last_30_days)}</p>
          <p className="eco-hint">{w.noRank}</p>
        </>
      )}
    </div>
  )
}
