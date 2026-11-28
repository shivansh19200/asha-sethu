// eco.js: the logged-in side of the app (houses, cases, referrals with consent). One endpoint: /api/app.
// Works offline for the ASHA: house, person, visit and (name-free) referral actions are queued on the phone and replayed in order.
// Family names are never stored here. Nicknames, if used, stay on this phone only and are wiped on logout.
const K = { token: 'ecoToken', user: 'ecoUser', device: 'ecoDevice', queue: 'ecoQueue', cache: 'ecoCache', failed: 'ecoFailed', nick: 'ecoNick' }
const rd = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v } catch { return d } }
const wr = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* storage full or blocked */ } }
export const uuid = () => crypto.randomUUID()

// ---------- session ----------
export const session = {
  token: () => localStorage.getItem(K.token),
  user: () => rd(K.user, null),
  set(token, user) { localStorage.setItem(K.token, token); wr(K.user, user); window.dispatchEvent(new Event('eco-session')) },
  // a random id kept on this phone; the server remembers only its hash, so a login from another phone is refused
  deviceId() { let d = localStorage.getItem(K.device); if (!d) { d = uuid() + uuid(); localStorage.setItem(K.device, d) } return d }
}
export const isAsha = () => !!session.token() && (session.user() || {}).role === 'asha'
export const queueLength = () => rd(K.queue, []).length
export const failedItems = () => rd(K.failed, [])

// ---------- calls ----------
export async function call(action, body = {}) {
  try {
    const r = await fetch('/api/app', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(session.token() ? { Authorization: 'Bearer ' + session.token() } : {}) }, body: JSON.stringify({ action, ...body }) })
    let data = null
    try { data = await r.json() } catch { /* empty */ }
    // The session ran out (or was ended on the server): clear what is on the phone but keep unsent work, and the app asks for sign-in.
    if (r.status === 401 && session.token() && action !== 'auth.login') wipeLocal({ keepQueue: true })
    return { ok: r.ok, status: r.status, data: data || {}, offline: false }
  } catch { return { ok: false, status: 0, data: {}, offline: true } }
}

export async function login(username, password, code) {
  const r = await call('auth.login', { username, password, code: code || undefined, device_id: session.deviceId() })
  if (r.ok) session.set(r.data.token, r.data.user)
  return r
}

// Wipes everything personal from this phone. Pending items are kept only if the caller says so.
export function wipeLocal({ keepQueue = false } = {}) {
  // Family copies and recent visits are personal data too: they go when the ASHA signs out or her session ends.
  const keys = [K.token, K.user, K.cache, K.nick, K.failed, 'famRecords', 'recentVisits']
  if (!keepQueue) keys.push(K.queue)
  keys.forEach((k) => localStorage.removeItem(k))
  window.dispatchEvent(new Event('eco-session'))
}

// ---------- offline queue ----------
const QUEUEABLE = ['case.result', 'schedule.result', 'person.update', 'house.save', 'person.add', 'visit.save', 'referral.create']

export async function queued(action, body) {
  if (!QUEUEABLE.includes(action)) throw new Error('not queueable')
  const r = await call(action, body)
  if (r.ok) return { ...r, sent: true }
  if (r.offline) { wr(K.queue, [...rd(K.queue, []), { action, body }]); return { ...r, sent: false, queued: true } }
  return { ...r, sent: false, queued: false }
}

let flushing = false
// Sends everything waiting, in order. Stops at the first network failure. A login problem keeps the items.
// A refused item (bad data, not yours) is moved to the "failed" list so it is not retried forever.
export async function flush() {
  if (flushing || !session.token()) return { left: queueLength() }
  flushing = true
  try {
    const q = rd(K.queue, [])
    const keep = []
    let stop = false
    for (const item of q) {
      if (stop) { keep.push(item); continue }
      const r = await call(item.action, item.body)
      if (r.ok) continue
      if (r.offline || r.status === 401 || r.status === 429 || r.status >= 500) { keep.push(item); stop = true; continue }
      wr(K.failed, [...rd(K.failed, []), { action: item.action, status: r.status, error: (r.data || {}).error || 'refused' }])
    }
    wr(K.queue, keep)
    return { left: keep.length }
  } finally { flushing = false }
}

// ---------- local copy of houses, people and cases (no names) ----------
export const cache = () => rd(K.cache, { houses: [], cases: [], slots: [] })
const save = (c) => wr(K.cache, c)
export async function refresh() {
  await flush()
  const [h, c, sl] = await Promise.all([call('house.list'), call('case.mine'), call('schedule.list')])
  if (h.ok && c.ok) save({ houses: h.data.houses, cases: c.data.cases, slots: sl.ok ? sl.data.slots : (cache().slots || []), today: sl.ok ? sl.data.today : undefined, at: Date.now() })
  return cache()
}
export async function addHouse({ house_no, pin, walk_minutes, id }) {
  const hid = id || uuid()
  const body = { id: hid, house_no, ...(pin ? { pin } : {}), ...(walk_minutes ? { walk_minutes } : {}) }
  const c = cache()
  const old = c.houses.find((h) => h.id === hid) || { people: [], open_cases: [] }
  const next = { ...old, id: hid, house_no, lat: pin ? pin.lat : null, lon: pin ? pin.lon : null, walk_minutes: walk_minutes || null }
  save({ ...c, houses: [...c.houses.filter((h) => h.id !== hid), next] })
  const r = await queued('house.save', body)
  return { ...r, id: hid }
}
export async function addPerson(house_id, kind, age_value, age_unit, birth_date, delivery_place) {
  const id = uuid()
  const c = cache()
  save({ ...c, houses: c.houses.map((h) => (h.id === house_id ? { ...h, people: [...h.people, { id, house_id, kind, age_value, age_unit, birth_date, delivery_place, code: '····' }] } : h)) })
  const r = await queued('person.add', { id, house_id, kind, age_value, age_unit, ...(birth_date ? { birth_date } : {}), ...(delivery_place ? { delivery_place } : {}) })
  return { ...r, id }
}

// ---------- nicknames: this phone only ----------
export const nick = (personId) => (rd(K.nick, {})[personId] || '')
export const setNick = (personId, v) => { const n = rd(K.nick, {}); if (v) n[personId] = String(v).slice(0, 30); else delete n[personId]; wr(K.nick, n) }

// ---------- distance on the phone (works with no signal) ----------
export function haversine(a, b) {
  const R = 6371000, rad = (x) => (x * Math.PI) / 180
  const dp = rad(b.lat - a.lat), dl = rad(b.lon - a.lon)
  const h = Math.sin(dp / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dl / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}
// Her position is used for this one calculation only. It is never sent or stored by this function.
export const here = () => new Promise((res, rej) => {
  if (!navigator.geolocation) return rej(new Error('no gps'))
  navigator.geolocation.getCurrentPosition((p) => res({ lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy }), rej, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 })
})
// Asks the server first (it may use a better distance provider); falls back to straight line on the phone.
export async function distances(pos) {
  const r = await call('distance.list', { here: { lat: pos.lat, lon: pos.lon } })
  if (r.ok) return { label: r.data.label, houses: r.data.houses }
  const houses = cache().houses.map((h) => {
    if (h.lat == null) return { ...h, distance: null }
    const m = haversine(pos, { lat: h.lat, lon: h.lon })
    return { ...h, distance: { metres: Math.round(m), minutes: h.walk_minutes || Math.max(1, Math.round(m / 75)), method: 'straight_line' } }
  }).sort((a, b) => (a.distance === null) - (b.distance === null) || (a.distance ? a.distance.metres - b.distance.metres : 0))
  return { label: 'approx. straight line', houses }
}

// Follow-ups for a signed-in ASHA come from the server's cases (kept on the phone), not from the old on-phone list.
export function ecoFollowups() {
  const c = cache()
  const cs = c.cases || []
  const due = (c.slots || []).filter((x) => x.due_on <= (c.today || '9999'))   // scheduled visits due today or late
  return { open: [...cs, ...due], overdue: [...cs.filter((x) => x.state === 'escalated'), ...due.filter((x) => x.late_days > 0)] }
}
