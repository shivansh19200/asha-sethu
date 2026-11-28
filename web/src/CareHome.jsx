import ZoomMap from './ZoomMap'
import ReferralScan from './ReferralScan'
import React, { useCallback, useEffect, useState } from 'react'
import rules from '../../data/rules.json'
import { call, session, wipeLocal } from './eco'
import Login from './Login'
import './eco.css'

// Staff area at /#care: doctor, supervisor, admin. Real logins; the role decides what loads, and the server checks it again on every call.
// (The old shared-code prototype page is still at /#care-legacy until it is removed.)
const SIGN = Object.fromEntries(rules.signs.map((s) => [s.id, s.name_en]))
const ago = (t) => { const m = Math.max(1, Math.round((Date.now() - new Date(t)) / 60000)); return m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago` }
const msgOf = (r, d = 'Something went wrong') => (r.offline ? 'No signal.' : (r.data || {}).error || d)

function useLoad(action, body, deps = []) {
  const [state, set] = useState({ data: null, err: '' })
  const load = useCallback(async () => { const r = await call(action, body); set(r.ok ? { data: r.data, err: '' } : { data: null, err: msgOf(r) }) }, deps) // eslint-disable-line
  useEffect(() => { load() }, [load])
  return [state, load]
}

function PinMap({ items, pick, onPick }) {
  const pts = items.filter((i) => i.pin)
  if (!pts.length) return <p className="eco-hint">No house pins on these cases.</p>
  const lat0 = pts.reduce((a, i) => a + i.pin.lat, 0) / pts.length, lon0 = pts.reduce((a, i) => a + i.pin.lon, 0) / pts.length
  const k = (Math.PI / 180) * 6371000
  const xy = (i) => ({ x: (i.pin.lon - lon0) * k * Math.cos((lat0 * Math.PI) / 180), y: -(i.pin.lat - lat0) * k })
  const max = Math.max(50, ...pts.map((i) => Math.hypot(xy(i).x, xy(i).y))) * 1.2
  const S = 300, c = S / 2, sc = (c - 20) / max
  return (
    <svg className="eco-map" viewBox={`0 0 ${S} ${S}`} role="img" aria-label="Overdue cases by house pin. Dots only, no roads.">
      <text x={c} y={12} textAnchor="middle" className="eco-ringtxt">N</text>
      {pts.map((i) => { const p = xy(i); return (
        <g key={i.case_code} className="eco-dot" role="button" tabIndex={0} onClick={() => onPick(i.case_code)} onKeyDown={(ev) => ev.key === 'Enter' && onPick(i.case_code)} aria-label={`House ${i.house_no}`}>
          <circle cx={c + p.x * sc} cy={c + p.y * sc} r={pick === i.case_code ? 10 : 7} className={i.level === 'RED' ? 'eco-dot-red' : 'eco-dot-open'} />
          <text x={c + p.x * sc + 11} y={c + p.y * sc + 4}>{i.house_no}</text>
        </g>) })}
    </svg>
  )
}

// ================= doctor =================
const STAT = { sent: 'Sent', viewed: 'Viewed', completed: 'Completed' }
function Doctor() {
  const [tab, setTab] = useState('open')
  const [{ data, err }, load] = useLoad('doctor.inbox', { done: tab === 'done' }, [tab])
  const [scan, setScan] = useState(false)
  const [open, setOpen] = useState(null)
  const [msg, setMsg] = useState('')
  const show = async (short) => { setScan(false); const r = await call('doctor.open', { short_id: short }); if (r.ok) { setMsg(''); setOpen(r.data) } else setMsg(msgOf(r)); load() }
  const outcome = async (status) => { const r = await call('doctor.outcome', { short_id: open.short_id, status }); if (r.ok) { setOpen(null); setMsg(r.data.case_closed ? 'Saved. The case is closed.' : 'Saved. The case stays open.'); load() } else setMsg(msgOf(r)) }
  return (
    <>
      <h1>Referrals to your health centre</h1>
      {err && <div role="alert" className="eco-err">{err}</div>}
      {msg && <div role="status" className="eco-note">{msg}</div>}
      {open ? (
        <div className="eco-card viewonly">
          <button className="eco-link" onClick={() => setOpen(null)}>Back to the list</button>
          <h2><span className={`eco-badge lv-${open.level.toLowerCase()}`}>{open.level}</span> Referral {open.short_id}</h2>
          <p><span className={`eco-stat ${open.label}`}>{STAT[open.label]}</span> {open.viewed_at ? `opened ${ago(open.viewed_at)}` : ''}</p>
          <p className="eco-hint">View only. Do not copy or photograph this screen. It is erased after the case closes.</p>
          {open.card.erased ? <p>The family's details have been erased.</p> : (
            <dl className="eco-dl">
              <dt>Name</dt><dd>{open.card.name || 'Not shared (sent without a name)'}</dd>
              <dt>Age</dt><dd>{open.card.age_text || '-'}</dd>
              <dt>House</dt><dd>{open.card.house || '-'}</dd>
              <dt>Village</dt><dd>{open.card.village || '-'}</dd>
              <dt>ASHA phone</dt><dd>{open.card.asha_phone || '-'}</dd>
            </dl>
          )}
          <h3>Recent visits</h3>
          {open.visits.map((v, i) => <div key={i} className="eco-person"><span>{v.level} · {v.visit_type} · {ago(v.created_at)}</span><span className="eco-hint">{(v.signs || []).map((s) => SIGN[s] || s).join(', ') || 'no signs'}</span></div>)}
          <h3>Record the outcome</h3>
          <p className="eco-hint">Status only. Prescribing and notes stay in your own records.</p>
          <div className="eco-col">{open.outcomes.map(([k, t]) => <button key={k} className="eco-small" onClick={() => outcome(k)}>{t}</button>)}</div>
        </div>
      ) : (
        <>
          <div className="eco-row">
            <div className="eco-seg"><button className={tab === 'open' ? 'on' : ''} onClick={() => setTab('open')}>Open</button><button className={tab === 'done' ? 'on' : ''} onClick={() => setTab('done')}>Completed</button></div>
            <button className="eco-small" onClick={() => setScan(true)}>Scan a ticket</button>
          </div>
          {scan && <ReferralScan onCode={show} onClose={() => setScan(false)} />}
          {data && data.items.length === 0 && <p className="eco-hint">{tab === 'open' ? 'Nothing waiting.' : 'No completed referrals in the last 30 days.'}</p>}
          {data && data.items.map((i) => (
            <button key={i.short_id} className="eco-house eco-tap" onClick={() => show(i.short_id)}>
              <span><span className={`eco-badge lv-${i.level.toLowerCase()}`}>{i.level}</span> {i.kind === 'mother' ? 'Mother' : 'Newborn'} · {i.age_text || '-'} · {i.village || '-'}</span>
              <span className="eco-meta"><span className={`eco-stat ${i.label}`}>{STAT[i.label]}</span> {i.short_id} · {ago(i.sent_at)}{i.outcome ? ` · ${i.outcome}` : ''}{i.identity_shared ? '' : ' · no name'}{i.demo ? ' · DEMO' : ''}</span>
            </button>
          ))}
        </>
      )}
    </>
  )
}

// ================= supervisor =================
function Supervisor() {
  const [{ data, err }, load] = useLoad('supervisor.exceptions')
  const [ashas] = useLoad('supervisor.ashas')
  const [pick, setPick] = useState(null)
  const [msg, setMsg] = useState('')
  const [when, setWhen] = useState('')
  const act = async (action, body) => { const r = await call(action, body); setMsg(r.ok ? 'Done.' : msgOf(r)); load() }
  const items = data ? data.items : []
  return (
    <>
      <h1>Overdue follow-ups</h1>
      <p className="eco-hint">Only overdue Red and Amber cases of your own ASHAs. No names, no danger signs. Each look is recorded in the access log, and your ASHAs can see what you can see.</p>
      {err && <div role="alert" className="eco-err">{err}</div>}
      {msg && <div role="status" className="eco-note">{msg}</div>}
      {data && items.length === 0 && <p>Nothing is overdue.</p>}
      <PinMap items={items} pick={pick} onPick={setPick} />
      {items.map((i) => (
        <div key={i.case_code} className={`eco-house ${pick === i.case_code ? 'sel' : ''}`}>
          <div className="eco-person"><span><span className={`eco-badge lv-${i.level.toLowerCase()}`}>{i.level}</span> House {i.house_no} · {i.village || '-'} · {i.case_code}</span><span className="eco-meta">{i.overdue_hours} h overdue · {i.visit_type || '-'} · {i.asha}</span></div>
          <div className="eco-row">
            <button className="eco-small" onClick={() => act('supervisor.nudge', { case_code: i.case_code, preset: 'please_visit_today' })}>Nudge: visit today</button>
            <button className="eco-small" onClick={() => act('supervisor.nudge', { case_code: i.case_code, preset: 'need_help' })}>Nudge: need help?</button>
          </div>
          <div className="eco-row">
            <input type="date" value={when} onChange={(ev) => setWhen(ev.target.value)} aria-label="Joint visit date" />
            <button className="eco-small" disabled={!when} onClick={() => act('supervisor.joint_visit', { case_code: i.case_code, when })}>Plan joint visit</button>
          </div>
          <label>Reassign to<select defaultValue="" onChange={(ev) => ev.target.value && act('supervisor.reassign', { case_code: i.case_code, to_asha_id: ev.target.value })}>
            <option value="">Choose an ASHA</option>{(ashas.data ? ashas.data.ashas : []).filter((a) => a.id !== i.asha_id).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select></label>
          {i.missed_visits > 0 && <p className="eco-hint">Could not go {i.missed_visits}×</p>}
          {i.last_events.length > 0 && <p className="eco-hint">{i.last_events.map((e) => `${e.kind} ${ago(e.at)}`).join(' · ')}</p>}
        </div>
      ))}
      <Coverage />
      <Households ashas={ashas.data ? ashas.data.ashas : []} />
      <Users role="supervisor" />
    </>
  )
}

// Coverage: every household of my ASHAs, coloured by status. House numbers and codes only: no names, no danger signs, no ranking.
const ST = { red: ['Red alert', 'd-red', 5], amber: ['Amber alert', 'd-amber', 4], needs_visit: ['Needs a visit', 'd-need', 3], visited: ['Visited', 'd-ok', 2], not_visited: ['Not visited', 'd-none', 1] }
function Coverage() {
  const [{ data, err }, load] = useLoad('supervisor.coverage')
  const [f, setF] = useState('all')
  const [pick, setPick] = useState(null)
  const hs = data ? data.houses : []
  const shown = hs.filter((h) => f === 'all' || h.status === f)
  const pts = shown.filter((h) => h.pin).map((h) => ({ id: h.id, lat: h.pin.lat, lon: h.pin.lon, cls: ST[h.status][1], prio: ST[h.status][2], label: h.house_no }))
  const sum = data ? data.summary : {}
  const one = hs.find((h) => h.id === pick)
  return (
    <div className="eco-card">
      <h2>Coverage</h2>
      <p className="eco-hint">Every household of your ASHAs. House number and status only: no names, no danger signs. Each look is recorded in the access log, and your ASHAs can see what you can see. There is no ranking of ASHAs.</p>
      {err && <div role="alert" className="eco-err">{err}</div>}
      {data && (
        <>
          <div className="cov-chips" role="group" aria-label="Filter houses">
            <button className={`cov-chip ${f === 'all' ? 'on' : ''}`} onClick={() => setF('all')}>All {sum.total || 0}</button>
            {Object.entries(ST).map(([k, [t, c]]) => <button key={k} className={`cov-chip ${f === k ? 'on' : ''}`} onClick={() => setF(k)}><span className={`cov-sw ${c}`} style={{ background: { 'd-red': '#b3261e', 'd-amber': '#d98a00', 'd-need': '#7a4fb5', 'd-ok': '#2e7d32', 'd-none': '#8a8f98' }[c] }} />{t} {sum[k] || 0}</button>)}
          </div>
          <p className="eco-hint">Visited = a visit in the last {data.visited_days} days. {hs.filter((h) => !h.pin).length > 0 ? `${hs.filter((h) => !h.pin).length} houses have no pin yet and are only in the list.` : ''}</p>
          <ZoomMap points={pts} selected={pick} onPick={setPick} ariaLabel="Coverage map: one dot per house with a pin. Dots only, no roads." />
          {one && <div className="eco-note" role="status">House {one.house_no} · {one.house_code} · {one.asha} · {ST[one.status][0]}{one.overdue ? ' · overdue' : ''}{one.last_visit_on ? ` · last visit ${one.last_visit_on}` : ''}</div>}
          {shown.length === 0 && <p className="eco-hint">No houses in this group.</p>}
          {shown.map((h) => (
            <button key={h.id} className={`eco-house eco-tap ${pick === h.id ? 'sel' : ''}`} onClick={() => setPick(h.id)}>
              <span><b>House {h.house_no}</b> · {h.house_code} · {h.asha}</span>
              <span className="eco-meta"><span className={`cov-sw`} style={{ background: { 'd-red': '#b3261e', 'd-amber': '#d98a00', 'd-need': '#7a4fb5', 'd-ok': '#2e7d32', 'd-none': '#8a8f98' }[ST[h.status][1]] }} />{ST[h.status][0]}{h.overdue ? ' · overdue' : ''}</span>
            </button>
          ))}
          <button className="eco-small" onClick={load}>Refresh</button>
        </>
      )}
    </div>
  )
}

// Households of my ASHAs: add one for an ASHA, or move one to another of my ASHAs. House numbers and codes only: no people, no names.
function Households({ ashas }) {
  const [{ data }, load] = useLoad('supervisor.houses')
  const [f, setF] = useState({ asha_id: '', house_no: '' })
  const [msg, setMsg] = useState('')
  const add = async () => { const r = await call('supervisor.house_add', f); setMsg(r.ok ? 'House added. The ASHA sees it on her next refresh.' : msgOf(r)); if (r.ok) { setF({ ...f, house_no: '' }); load() } }
  const move = async (h, to) => { const r = await call('supervisor.house_assign', { house_id: h.id, to_asha_id: to }); setMsg(r.ok ? `Moved house ${h.house_no}${r.data.cases_moved ? ` with ${r.data.cases_moved} open case(s)` : ''}.` : msgOf(r)); load() }
  const hs = data ? data.houses : []
  return (
    <div className="eco-card">
      <h2>Households</h2>
      <p className="eco-hint">Give each ASHA her houses. She adds new mothers and babies herself, and marks each house on the map when she first goes there.</p>
      {msg && <div role="status" className="eco-note">{msg}</div>}
      <div className="eco-row">
        <select value={f.asha_id} onChange={(ev) => setF({ ...f, asha_id: ev.target.value })} aria-label="ASHA"><option value="">Choose an ASHA</option>{ashas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
        <input aria-label="House number" placeholder="House number" value={f.house_no} onChange={(ev) => setF({ ...f, house_no: ev.target.value })} />
        <button className="eco-primary" disabled={!f.asha_id || !f.house_no.trim()} onClick={add}>Add house</button>
      </div>
      {hs.length === 0 && <p className="eco-hint">No houses yet.</p>}
      {hs.map((h) => (
        <div key={h.id} className="eco-person">
          <span>House {h.house_no} · {h.code}{h.pinned ? '' : ' · not on the map yet'}</span>
          <span className="eco-meta">{h.asha}</span>
          <select defaultValue="" aria-label={`Move house ${h.house_no}`} onChange={(ev) => { if (ev.target.value) { move(h, ev.target.value); ev.target.value = '' } }}>
            <option value="">Move to…</option>{ashas.filter((a) => a.id !== h.asha_id).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </div>
      ))}
    </div>
  )
}

// ================= users (supervisor: own ASHAs, admin: everyone) =================
function Users({ role }) {
  const [{ data }, load] = useLoad('admin.list_users')
  const [places] = useLoad('places.list')
  const [f, setF] = useState({ username: '', display_name: '', phone: '', password: '', role: 'asha', place_id: '', facility_id: '' })
  const [msg, setMsg] = useState('')
  const set = (k) => (ev) => setF({ ...f, [k]: ev.target.value })
  const pl = places.data ? places.data.places : []
  const [temp, setTemp] = useState(null) // { who, pw }: shown once, never stored
  const create = async () => { const r = await call('admin.create_user', { ...f, password: undefined, role: role === 'supervisor' ? 'asha' : f.role, place_id: f.place_id || undefined, facility_id: f.facility_id || undefined }); if (r.ok) { setMsg(''); setTemp({ who: f.username, pw: r.data.temporary_password }); setF({ ...f, username: '', display_name: '', phone: '' }); load() } else setMsg(msgOf(r)) }
  const reset = async (u, phoneToo) => { const r = await call('admin.reset_user', { user_id: u.id, reset_phone: phoneToo, reset_authenticator: u.role !== 'asha' && phoneToo }); if (r.ok) { setMsg(''); setTemp({ who: u.username, pw: r.data.temporary_password }) } else setMsg(msgOf(r)) }
  return (
    <div className="eco-card">
      <h2>{role === 'supervisor' ? 'My ASHAs' : 'Accounts'}</h2>
      {msg && <div role="status" className="eco-note">{msg}</div>}
      {temp && (
        <div className="eco-warn" role="alert">
          <p><b>Temporary password for {temp.who}</b>. Shown once. Give it to them in person. They must choose their own on first sign-in.</p>
          <code className="eco-key" style={{ fontSize: 22, textAlign: 'center' }}>{temp.pw}</code>
          <div className="eco-row"><button className="eco-small" onClick={() => navigator.clipboard && navigator.clipboard.writeText(temp.pw)}>Copy</button><button className="eco-small" onClick={() => setTemp(null)}>Done, hide it</button></div>
        </div>
      )}
      {data && data.users.map((u) => (
        <div key={u.id} className="eco-person"><span>{u.display_name || u.username} · {u.role}{u.role === 'doctor' ? (u.verified ? ' · verified' : ' · NOT verified') : ''}{u.role === 'asha' ? (u.device_bound ? ' · phone registered' : ' · phone not yet registered') : ''}</span>
          <span className="eco-row"><button className="eco-small" onClick={() => reset(u, false)}>Reset password</button>{(u.role === 'asha' || role === 'admin') && <button className="eco-small" onClick={() => reset(u, true)}>{u.role === 'asha' ? 'Reset password and phone' : 'Reset password and authenticator'}</button>}</span></div>
      ))}
      <h3>Add {role === 'supervisor' ? 'an ASHA' : 'an account'}</h3>
      {role === 'admin' && <label>Role<select value={f.role} onChange={set('role')}>{['asha', 'supervisor', 'doctor', 'admin'].map((r) => <option key={r}>{r}</option>)}</select></label>}
      <label>Username<input autoCapitalize="none" value={f.username} onChange={set('username')} /></label>
      <label>Name shown to colleagues<input value={f.display_name} onChange={set('display_name')} /></label>
      {(role === 'supervisor' || f.role === 'asha') && <label>ASHA's own phone number (shown on a referral card)<input inputMode="tel" value={f.phone} onChange={set('phone')} /></label>}
      <label>Village<select value={f.place_id} onChange={set('place_id')}><option value="">-</option>{pl.filter((p) => p.kind === 'village').map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      {(role === 'admin') && <label>Health centre<select value={f.facility_id} onChange={set('facility_id')}><option value="">-</option>{pl.filter((p) => p.kind === 'facility').map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
      <button className="eco-primary" disabled={!f.username} onClick={create}>Create account</button>
    </div>
  )
}

// ================= admin =================
function Admin() {
  const [places, loadP] = useLoad('places.list')
  const [users] = useLoad('admin.list_users')
  const [msg, setMsg] = useState('')
  const [np, setNp] = useState({ name: '', kind: 'village' })
  const [v, setV] = useState({ user_id: '', reg_no: '', reg_council: '', facility_id: '' })
  const [s, setS] = useState({ erase_days: 7, card_max_days: 60, distance_provider: 'straight_line', min_consent_strength: 'notice_only' })
  const pl = places.data ? places.data.places : []
  const docs = users.data ? users.data.users.filter((u) => u.role === 'doctor' && !u.verified) : []
  const run = async (action, body, ok) => { const r = await call(action, body); setMsg(r.ok ? ok : msgOf(r)); return r }
  return (
    <>
      <h1>Admin</h1>
      {msg && <div role="status" className="eco-note">{msg}</div>}
      <div className="eco-card"><h2>Places</h2>
        {pl.map((p) => <div key={p.id} className="eco-person"><span>{p.name}</span><span className="eco-meta">{p.kind}</span></div>)}
        <div className="eco-row"><input placeholder="Name" value={np.name} onChange={(ev) => setNp({ ...np, name: ev.target.value })} /><select value={np.kind} onChange={(ev) => setNp({ ...np, kind: ev.target.value })}><option>village</option><option>facility</option></select></div>
        <button className="eco-small" disabled={!np.name} onClick={async () => { await run('admin.create_place', np, 'Place added.'); setNp({ ...np, name: '' }); loadP() }}>Add place</button>
      </div>
      <div className="eco-card"><h2>Verify a doctor</h2>
        <p className="eco-hint">Check the registration number with the State Medical Council or the ABDM Healthcare Professional Registry before you tick this. Nothing here is checked automatically.</p>
        {docs.length === 0 ? <p className="eco-hint">No doctors waiting.</p> : (
          <>
            <label>Doctor<select value={v.user_id} onChange={(ev) => setV({ ...v, user_id: ev.target.value })}><option value="">Choose</option>{docs.map((d) => <option key={d.id} value={d.id}>{d.display_name || d.username}</option>)}</select></label>
            <label>Registration number<input value={v.reg_no} onChange={(ev) => setV({ ...v, reg_no: ev.target.value })} /></label>
            <label>Council<input value={v.reg_council} onChange={(ev) => setV({ ...v, reg_council: ev.target.value })} /></label>
            <label>Health centre<select value={v.facility_id} onChange={(ev) => setV({ ...v, facility_id: ev.target.value })}><option value="">Choose</option>{pl.filter((p) => p.kind === 'facility').map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            <button className="eco-primary" disabled={!v.user_id || !v.reg_no || !v.reg_council || !v.facility_id} onClick={() => run('admin.verify_doctor', v, 'Doctor verified.')}>I checked the registration. Verify.</button>
          </>
        )}
      </div>
      <div className="eco-card"><h2>Settings</h2>
        <label>Erase a referral card this many days after the case closes<input inputMode="numeric" value={s.erase_days} onChange={(ev) => setS({ ...s, erase_days: ev.target.value })} /></label>
        <button className="eco-small" onClick={() => run('admin.set_setting', { key: 'erase_days', value: parseInt(s.erase_days, 10) }, 'Saved.')}>Save</button>
        <label>Erase cards of cases that never close after this many days<input inputMode="numeric" value={s.card_max_days} onChange={(ev) => setS({ ...s, card_max_days: ev.target.value })} /></label>
        <button className="eco-small" onClick={() => run('admin.set_setting', { key: 'card_max_days', value: parseInt(s.card_max_days, 10) }, 'Saved.')}>Save</button>
        <label>Distance method<select value={s.distance_provider} onChange={(ev) => setS({ ...s, distance_provider: ev.target.value })}><option value="straight_line">Straight line (approx.)</option><option value="demo_paths">Demo map (made-up paths)</option></select></label>
        <button className="eco-small" onClick={() => run('admin.set_setting', { key: 'distance_provider', value: s.distance_provider }, 'Saved.')}>Save</button>
        <label>Smallest consent strength allowed for sending a name<select value={s.min_consent_strength} onChange={(ev) => setS({ ...s, min_consent_strength: ev.target.value })}><option value="notice_only">Notice only (the tap)</option><option value="verified_token">Verified token</option></select></label>
        <button className="eco-small" onClick={() => run('admin.set_setting', { key: 'min_consent_strength', value: s.min_consent_strength }, 'Saved.')}>Save</button>
        <button className="eco-small" onClick={async () => { const r = await run('admin.sweep', {}, ''); if (r.ok) setMsg(`${r.data.erased} card(s) erased.`) }}>Erase due cards now</button>
      </div>
      <Users role="admin" />
    </>
  )
}

export default function CareHome() {
  const [user, setUser] = useState(() => { const u = session.user(); return session.token() && u && u.role !== 'asha' ? u : null })
  const out = () => { wipeLocal(); setUser(null) }
  if (!user) return <div className="eco-shell"><div className="eco-brand">Asha Sethu · Care team</div><Login onDone={setUser} /><a className="eco-link" href="#">Back to the app</a></div>
  return (
    <div className="eco-shell">
      <header className="eco-head"><div className="eco-brand">Asha Sethu · {user.role}</div><span>{user.display_name || user.username}{user.demo ? ' · DEMO DATA' : ''}</span><button className="eco-small" onClick={out}>Sign out</button></header>
      {user.role === 'doctor' && <Doctor />}
      {user.role === 'supervisor' && <Supervisor />}
      {user.role === 'admin' && <Admin />}
    </div>
  )
}
