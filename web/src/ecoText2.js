// More words for the ASHA screens (visit result, house page, grouped visits). The Hindi lines need a native reader's check.
export const T2 = {
  en: {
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
