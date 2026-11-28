// More words for the ASHA screens (visit result, house page, grouped visits). The Hindi lines need a native reader's check.
export const T2 = {
  en: {
    refStat: { sent: 'Referral sent: waiting for the doctor', viewed: 'Referral viewed by a doctor', completed: 'Referral completed' },
    findHouse: 'Find a house number', go: 'Go', noMatch: 'No house with that number', dueOnly: 'Due', allHouses: 'All houses',
    mapLegend: 'Red or amber: an open case. Purple: a visit is due. Grey: nothing due. Dots only: this is not a road map.',
    markPromptTitle: 'Mark this house on the map', markPromptBody: 'You are at the house now. One tap saves its place, so next time it shows on your map.', markNow: 'Mark this house', markDone: 'House marked', later: 'Not now',
    schedTitle: 'Scheduled visits', schedHbnc: (d) => `Newborn visit, day ${d}`, schedHbyc: (m) => `Child visit, ${m} months`,
    schedNone: 'No scheduled visits in the next 7 days', lateD: (n) => `${n} d late`, birthDate: 'Date of birth', whereBorn: 'Where was the baby born?',
    bornHospital: 'Hospital or clinic', bornHome: 'At home', birthHint: 'The visit dates are worked out from this.', needBirth: 'Add the date of birth and the place of birth.',
    schedBy: 'Visit dates follow the national HBNC and HBYC schedule.',
    visitsTitle: 'Visits', tabDue: 'Due', tabHouses: 'By house', reached: 'Reached', couldNotGo: 'Could not go', wentHospital: 'Went to hospital',
    why: 'Why?', notHome: 'Not at home', tooFar: 'Too far or blocked', otherWhy: 'Other', nextTry: 'Try again', tomorrow: 'Tomorrow', in2: 'In 2 days', in3: 'In 3 days',
    saveIt: 'Save', closeAsk: 'Close this case? The family has gone to hospital.', yesClose: 'Yes, close', back: 'Back',
    movedTo: (d) => `Moved to ${d}`, supSees: 'Second miss. Your supervisor can now see this case.', caseClosed: 'Case closed', missedN: (n) => `Missed ${n}×`,
    history: 'Visit history', noVisitsYet: 'No visits yet', people: 'People', more: 'More', useLocation: 'Use my location', markFirst: 'Mark your first house',
    markFirstSub: 'Stand at the door and tap "Mark this house". It shows here as a dot.', nothingDue: 'Nothing due', allGood: 'Every follow-up is on track.',
    dueToday: 'Due today', dueTomorrow: 'Due tomorrow', dueOn: (d) => `Due ${d}`, overdueD: (n) => `Overdue ${n} d`, overdueH: (n) => `Overdue ${n} h`,
    red: 'Red', amber: 'Amber', green: 'Green', unsure: 'Unsure', newV: 'New', followV: 'Follow-up', help: 'Help', person: 'person', openCase: 'Open case',
    noPinN: (n) => `${n} without a pin: see the list`, walkShort: 'Walk (min)', pin: 'Pin', place: 'This house', placed: 'Pinned', nothing: 'Nothing here yet', housesWord: 'houses', whereYou: 'Where you are'
  },
  hi: {
    refStat: { sent: 'रेफ़रल भेजा गया: डॉक्टर का इंतज़ार', viewed: 'डॉक्टर ने रेफ़रल देखा', completed: 'रेफ़रल पूरा हुआ' },
    findHouse: 'घर का नंबर खोजें', go: 'जाएँ', noMatch: 'इस नंबर का कोई घर नहीं', dueOnly: 'बाकी', allHouses: 'सभी घर',
    mapLegend: 'लाल या पीला: खुला केस। बैंगनी: विज़िट बाकी है। स्लेटी: कुछ बाकी नहीं। सिर्फ़ बिंदु: यह सड़क का नक्शा नहीं है।',
    markPromptTitle: 'इस घर को नक्शे पर लगाएँ', markPromptBody: 'आप अभी घर पर हैं। एक टैप से जगह सेव हो जाती है, अगली बार यह आपके नक्शे पर दिखेगा।', markNow: 'इस घर को लगाएँ', markDone: 'घर लग गया', later: 'अभी नहीं',
    schedTitle: 'तय विज़िट', schedHbnc: (d) => `नवजात की विज़िट, दिन ${d}`, schedHbyc: (m) => `बच्चे की विज़िट, ${m} महीने`,
    schedNone: 'अगले 7 दिन में कोई तय विज़िट नहीं', lateD: (n) => `${n} दिन देर`, birthDate: 'जन्म की तारीख', whereBorn: 'बच्चे का जन्म कहाँ हुआ?',
    bornHospital: 'अस्पताल या क्लिनिक', bornHome: 'घर पर', birthHint: 'विज़िट की तारीखें इसी से बनती हैं।', needBirth: 'जन्म की तारीख और जन्म की जगह भरें।',
    schedBy: 'विज़िट की तारीखें राष्ट्रीय HBNC और HBYC कार्यक्रम के अनुसार हैं।',
    visitsTitle: 'विज़िट', tabDue: 'बाकी', tabHouses: 'घर के अनुसार', reached: 'पहुँचे', couldNotGo: 'जा नहीं सके', wentHospital: 'अस्पताल गए',
    why: 'क्यों?', notHome: 'घर पर नहीं थे', tooFar: 'बहुत दूर या रास्ता बंद', otherWhy: 'अन्य', nextTry: 'फिर कोशिश', tomorrow: 'कल', in2: '2 दिन में', in3: '3 दिन में',
    saveIt: 'सेव करें', closeAsk: 'यह केस बंद करें? परिवार अस्पताल गया है।', yesClose: 'हाँ, बंद करें', back: 'वापस',
    movedTo: (d) => `${d} पर किया गया`, supSees: 'दूसरी बार छूटा। आपके सुपरवाइज़र अब यह केस देख सकते हैं।', caseClosed: 'केस बंद', missedN: (n) => `${n} बार छूटा`,
    history: 'विज़िट का इतिहास', noVisitsYet: 'अभी कोई विज़िट नहीं', people: 'लोग', more: 'और', useLocation: 'मेरी जगह इस्तेमाल करें', markFirst: 'अपना पहला घर चिह्नित करें',
    markFirstSub: 'दरवाज़े पर खड़े होकर "इस घर को चिह्नित करें" दबाएँ। यह यहाँ बिंदु बनकर दिखेगा।', nothingDue: 'कुछ बाकी नहीं', allGood: 'हर फ़ॉलो-अप समय पर है।',
    dueToday: 'आज बाकी', dueTomorrow: 'कल बाकी', dueOn: (d) => `${d} को बाकी`, overdueD: (n) => `${n} दिन देर`, overdueH: (n) => `${n} घंटे देर`,
    red: 'लाल', amber: 'पीला', green: 'हरा', unsure: 'पक्का नहीं', newV: 'नई', followV: 'फ़ॉलो-अप', help: 'मदद', person: 'व्यक्ति', openCase: 'खुला केस',
    noPinN: (n) => `${n} बिना पिन के: सूची देखें`, walkShort: 'पैदल (मिनट)', pin: 'पिन', place: 'यह घर', placed: 'पिन लगा', nothing: 'यहाँ अभी कुछ नहीं', housesWord: 'घर', whereYou: 'आप कहाँ हैं'
  }
}
