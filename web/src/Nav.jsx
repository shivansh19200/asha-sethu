import React from 'react'
import { Icon, getLang } from './ui'
import { followups } from './recent'
import { HOME_TEXT } from './homeText'
import { isAsha, ecoFollowups } from './eco'
import { E } from './ecoText'

const TABS = [
  { screen: 'home', icon: 'home', label: 'home' },
  { screen: 'visits', icon: 'clipboard', label: 'visits' },
  { screen: 'family', icon: 'family', label: 'family' },
  { screen: 'settings', icon: 'settings', label: 'settings' }
]

// The bar at the bottom of the four main screens. The open tab is marked with a bar on top and a bold label,
// so it does not rely on colour alone. The Visits tab shows how many follow-ups are overdue.
export default function BottomNav({ current, goToScreen }) {
  const h = HOME_TEXT[getLang()]
  const asha = isAsha()
  const overdue = (asha ? ecoFollowups() : followups()).overdue.length
  const tabs = asha ? [TABS[0], TABS[1], { screen: 'houses', icon: 'map', label: 'houses' }, TABS[2], TABS[3]] : TABS

  return (
    <nav className="bottom-nav" aria-label={h.navLabel} style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }}>
      {tabs.map((tab) => {
        const isCurrent = tab.screen === current
        return (
          <button
            key={tab.screen}
            type="button"
            className={isCurrent ? 'on' : ''}
            aria-current={isCurrent ? 'page' : undefined}
            onClick={() => { if (!isCurrent) goToScreen(tab.screen) }}
          >
            <span className="nav-icon">
              <Icon name={tab.icon} size={24} />
              {tab.screen === 'visits' && overdue > 0 && <span className="nav-badge">{overdue}</span>}
            </span>
            <span className="nav-label">{tab.label === 'houses' ? E[getLang()].houses : h[tab.label]}</span>
          </button>
        )
      })}
    </nav>
  )
}
