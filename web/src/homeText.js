// Labels used on Home, Visits and the bottom bar. The Hindi lines need a native reader's check before release.
export const HOME_TEXT = {
  en: {
    settings: 'Settings',
    home: 'Home',
    visits: 'Visits',
    family: 'Family',
    navLabel: 'Main menu',
    practiceTitle: 'Practice',
    demoSub: 'Learn with made-up data',
    summaryOpen: (n) => `${n} follow-up${n === 1 ? '' : 's'} open`,
    sortLabel: 'Sort by',
    sortLatest: 'Latest',
    sortUrgent: 'Most urgent'
  },
  hi: {
    settings: 'सेटिंग',
    home: 'होम',
    visits: 'विज़िट',
    family: 'परिवार',
    navLabel: 'मुख्य मेनू',
    practiceTitle: 'अभ्यास',
    demoSub: 'बनावटी डेटा से सीखें',
    summaryOpen: (n) => `${n} फ़ॉलो-अप बाकी`,
    sortLabel: 'क्रम',
    sortLatest: 'नई पहले',
    sortUrgent: 'सबसे ज़रूरी'
  }
}
