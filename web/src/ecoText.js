// Words for the logged-in ASHA screens. The Hindi lines need a native reader's check before field use.
export const E = {
  en: {
    signIn: 'Sign in', username: 'Username', password: 'Password', code: 'Authenticator code', signedInAs: 'Signed in as', signOut: 'Sign out',
    account: 'Health centre account', accountHint: 'Sign in to keep every follow-up, house and referral safe on the server. Without it, the app works on this phone only.',
    houses: 'Houses', addHouse: 'Add a house', houseNo: 'House number', addPerson: 'Add a person', mother: 'Mother', newborn: 'Newborn',
    age: 'Age', days: 'days', months: 'months', years: 'years', markHouse: 'Mark this house', markHint: 'Stand at the house door, then tap. One pin per house. Never saved for a child, and your own position is never saved.',
    pinned: 'Pinned', noPin: 'No pin', accuracy: (m) => `GPS accuracy about ${m} m. Move to open sky and try again for a better pin.`,
    sortDistance: 'Sort by distance', sorting: 'Finding where you are…', gpsDenied: 'Could not get your position. Allow location, or use the house list.',
    approx: 'approx.', walkMin: 'Walk minutes (optional)', walkHint: 'Your own knowledge of the walk, for example across a stream. It beats the map.',
    map: 'Map', list: 'List', youAreHere: 'You', mapNote: 'Dots only. No roads. Distances are straight line unless the label says otherwise.',
    followups: 'Follow-ups', overdue: 'Overdue', due: 'Due', visit: 'Visit', whoIs: 'Who is this?', pickPerson: 'Pick the person for this visit', newVisit: 'New visit',
    followupVisit: 'Follow-up visit', startVisit: 'Start the visit', exportData: 'Export family data', deleteFamily: 'Delete this family', deleteWarn: 'This deletes the house, people, visits, follow-ups, referrals and consent records. The access log stays, with codes only. It cannot be undone.',
    confirmDelete: 'Yes, delete', cancel: 'Cancel', nickname: 'Nickname (stays on this phone only)', supView: 'What my supervisor can see',
    waiting: (n) => `${n} waiting to send`, sendNow: 'Send now', failedN: (n) => `${n} could not be saved`,
    referTitle: 'Refer to the doctor', withName: 'Send with name', withoutName: 'Send without a name (code only)', withoutHint: 'The doctor sees the code, age, village, signs and level, not the name or house.',
    noticeTitle: 'Read this to the family', whoAgrees: 'Who is agreeing?', adultTick: 'The person agreeing is an adult', nameToSend: 'Name to send to the doctor',
    agree: 'Agree and send', partial: 'Part of consent. This records that the family was told. It does not prove who tapped.', offlineRefer: 'No signal. The referral will be sent without a name when you are back online. Show the QR now.',
    mother_: 'Mother', father: 'Father', guardian: 'Guardian', other: 'Other', sent: 'Referral sent', refCode: 'Referral code', needOnline: 'The notice needs a signal. You can still send without a name.'
  },
  hi: {
    signIn: 'साइन इन', username: 'यूज़रनेम', password: 'पासवर्ड', code: 'ऑथेंटिकेटर कोड', signedInAs: 'साइन इन:', signOut: 'साइन आउट',
    account: 'स्वास्थ्य केंद्र खाता', accountHint: 'हर फ़ॉलो-अप, घर और रेफ़रल को सर्वर पर सुरक्षित रखने के लिए साइन इन करें। इसके बिना ऐप केवल इसी फ़ोन पर चलता है।',
    houses: 'घर', addHouse: 'घर जोड़ें', houseNo: 'घर का नंबर', addPerson: 'व्यक्ति जोड़ें', mother: 'माँ', newborn: 'नवजात',
    age: 'उम्र', days: 'दिन', months: 'महीने', years: 'साल', markHouse: 'इस घर को चिह्नित करें', markHint: 'घर के दरवाज़े पर खड़े होकर दबाएँ। हर घर का एक पिन। किसी बच्चे का नहीं, और आपकी अपनी जगह कभी सेव नहीं होती।',
    pinned: 'पिन लगा', noPin: 'पिन नहीं', accuracy: (m) => `GPS की सटीकता लगभग ${m} मी। खुली जगह में जाकर फिर कोशिश करें।`,
    sortDistance: 'दूरी के क्रम में', sorting: 'आपकी जगह ढूँढ रहे हैं…', gpsDenied: 'आपकी जगह नहीं मिली। लोकेशन की अनुमति दें, या घरों की सूची देखें।',
    approx: 'लगभग', walkMin: 'पैदल मिनट (वैकल्पिक)', walkHint: 'पैदल रास्ते की आपकी अपनी जानकारी, जैसे नदी पार करना। यह नक्शे से बेहतर है।',
    map: 'नक्शा', list: 'सूची', youAreHere: 'आप', mapNote: 'सिर्फ़ बिंदु। सड़कें नहीं। जब तक नाम में न लिखा हो, दूरी सीधी रेखा की है।',
    followups: 'फ़ॉलो-अप', overdue: 'देर', due: 'बाकी', visit: 'विज़िट', whoIs: 'यह कौन है?', pickPerson: 'इस विज़िट के लिए व्यक्ति चुनें', newVisit: 'नई विज़िट',
    followupVisit: 'फ़ॉलो-अप विज़िट', startVisit: 'विज़िट शुरू करें', exportData: 'परिवार का डेटा निकालें', deleteFamily: 'इस परिवार को मिटाएँ', deleteWarn: 'इससे घर, लोग, विज़िट, फ़ॉलो-अप, रेफ़रल और सहमति रिकॉर्ड मिट जाएँगे। एक्सेस लॉग रहेगा, केवल कोड के साथ। इसे वापस नहीं किया जा सकता।',
    confirmDelete: 'हाँ, मिटाएँ', cancel: 'रद्द करें', nickname: 'उपनाम (केवल इसी फ़ोन पर)', supView: 'मेरे सुपरवाइज़र क्या देख सकते हैं',
    waiting: (n) => `${n} भेजने के लिए रुके हैं`, sendNow: 'अभी भेजें', failedN: (n) => `${n} सेव नहीं हो सके`,
    referTitle: 'डॉक्टर को रेफ़र करें', withName: 'नाम के साथ भेजें', withoutName: 'बिना नाम के भेजें (केवल कोड)', withoutHint: 'डॉक्टर को कोड, उम्र, गाँव, लक्षण और स्तर दिखेगा, नाम या घर नहीं।',
    noticeTitle: 'यह परिवार को पढ़कर सुनाएँ', whoAgrees: 'कौन सहमत है?', adultTick: 'सहमत होने वाला व्यक्ति वयस्क है', nameToSend: 'डॉक्टर को भेजा जाने वाला नाम',
    agree: 'सहमत और भेजें', partial: 'सहमति का एक हिस्सा। इससे दर्ज होता है कि परिवार को बताया गया। यह साबित नहीं करता कि किसने दबाया।', offlineRefer: 'सिग्नल नहीं है। सिग्नल आने पर रेफ़रल बिना नाम के भेजा जाएगा। अभी QR दिखाएँ।',
    mother_: 'माँ', father: 'पिता', guardian: 'अभिभावक', other: 'अन्य', sent: 'रेफ़रल भेजा गया', refCode: 'रेफ़रल कोड', needOnline: 'सूचना के लिए सिग्नल चाहिए। आप बिना नाम के भेज सकते हैं।'
  }
}

import { T2 } from './ecoText2'
E.en = { ...E.en, ...T2.en }
E.hi = { ...E.hi, ...T2.hi }

// Short due / overdue text for a case, e.g. "Overdue 2 d", "Due today".
export function dueText(iso, e, now = Date.now()) {
  if (!iso) return ''
  const ms = new Date(iso).getTime() - now
  if (ms < 0) { const h = Math.floor(-ms / 36e5); return h >= 48 ? e.overdueD(Math.floor(h / 24)) : e.overdueH(Math.max(1, h)) }
  if (new Date(iso).toDateString() === new Date(now).toDateString()) return e.dueToday
  if (new Date(iso).toDateString() === new Date(now + 864e5).toDateString()) return e.dueTomorrow
  return e.dueOn(new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))
}
