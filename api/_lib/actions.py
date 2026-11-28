"""All /api/app actions. Pure functions of (db, user, body, now), so tests call them without HTTP.
Roles are checked HERE, on the server, on every call. The phone's screens are not the lock."""
import os, re, secrets, uuid
from datetime import date, timedelta
from . import auth, audit, consent, distance, retention, schedule as sch, rules_cases as rc
from .auth import AuthError

ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
UUID_RE = re.compile(r'^[0-9a-fA-F-]{36}$')
DEFAULTS = {'erase_days': 7, 'card_max_days': 60, 'due_days': rc.DEFAULT_DUE_DAYS, 'min_consent_strength': 'notice_only',
            'distance_provider': 'straight_line'}
# Exactly what a supervisor can see about a case. The ASHA's "what my supervisor can see" screen is built from this list,
# and a test checks the supervisor view never returns anything outside it.
SUPERVISOR_VIEW_FIELDS = ['case_code', 'house_no', 'village', 'level', 'visit_type', 'overdue_hours', 'missed_visits', 'asha', 'asha_id', 'pin', 'last_events']
# What the supervisor's coverage map shows for each house. No names, no danger signs, no ranking of ASHAs.
SUPERVISOR_MAP_FIELDS = ['house_no', 'house_code', 'asha', 'asha_id', 'pin', 'status', 'last_visit_on', 'overdue']
COVERAGE_DAYS = 30   # a house counts as "visited" if it had a visit in the last 30 days. Product choice, not from a guideline.
NUDGES = {'please_visit_today': 'Please visit today', 'need_help': 'Do you need help with this case?'}


class Fail(Exception):
    def __init__(self, msg, code=400):
        super().__init__(msg)
        self.msg, self.code = msg, code


def code_of(n=5): return ''.join(secrets.choice(ALPHABET) for _ in range(n))
def clean_id(v):
    v = str(v or '')
    if not UUID_RE.match(v):
        raise Fail('bad id')
    return v.lower()


def setting(db, key):
    r = db.table('settings').select('value').eq('key', key).execute().data
    return r[0]['value'] if r else DEFAULTS[key]


def event(db, case_id, actor, kind, meta, now):
    db.table('case_events').insert({'case_id': case_id, 'actor_id': actor['id'] if actor else None, 'kind': kind,
                                    'meta': meta or {}, 'at': now.isoformat()}).execute()


def need_role(u, *roles):
    if u['role'] not in roles:
        raise Fail('Not allowed for your role.', 403)


def unique_code(db, table, col, n):
    for _ in range(10):
        c = code_of(n)
        if not db.table(table).select(col).eq(col, c).execute().data:
            return c
    raise Fail('could not make a code', 500)


# ================= auth =================
def a_login(db, u, b, now):
    token, user = auth.login(db, b, now)
    audit.record(db, user, 'auth.login', now=now)
    return {'token': token, 'user': auth.public_user(user)}


def a_me(db, u, b, now):
    return {'user': auth.public_user(u)}


def a_change_password(db, u, b, now):
    if not auth.verify_password(b.get('old_password', ''), u['password_hash']):
        raise Fail('Current password is wrong.', 403)
    err = auth.check_policy(b.get('new_password'), u['username'], second_factor=True)
    if err:
        raise Fail(err)
    nv = (u.get('token_version') or 0) + 1
    db.table('users').update({'password_hash': auth.hash_password(b['new_password']), 'must_change': False, 'token_version': nv}).eq('id', u['id']).execute()
    u = {**u, 'token_version': nv}
    audit.record(db, u, 'auth.change_password', now=now)
    return {'token': auth.make_token(u, now)}


def a_totp_start(db, u, b, now):
    need_role(u, *auth.NEEDS_TOTP)
    if u.get('totp_confirmed'):
        raise Fail('Authenticator already set up.')
    s = auth.new_totp_secret()
    db.table('users').update({'totp_secret': s}).eq('id', u['id']).execute()
    return {'secret': s, 'uri': auth.totp_uri(u['username'], s)}


def a_totp_confirm(db, u, b, now):
    need_role(u, *auth.NEEDS_TOTP)
    if not u.get('totp_secret') or not auth.verify_totp(u['totp_secret'], b.get('code'), now):
        raise Fail('That code is not right.', 403)
    db.table('users').update({'totp_confirmed': True}).eq('id', u['id']).execute()
    audit.record(db, u, 'auth.totp_enrolled', now=now)
    return {'ok': True}


# ================= admin / supervisor: people and settings =================
def a_create_user(db, u, b, now):
    need_role(u, 'admin', 'supervisor')
    role = b.get('role')
    if role not in auth.ROLES:
        raise Fail('bad role')
    if u['role'] == 'supervisor' and role != 'asha':
        raise Fail('A supervisor can only create ASHA accounts.', 403)
    username = str(b.get('username', '')).strip().lower()
    if not re.match(r'^[a-z0-9._-]{3,40}$', username):
        raise Fail('Username: 3-40 letters, digits, dot, dash or underscore.')
    temp = None
    if not b.get('password'):
        temp = auth.generate_temp_password()
        b = {**b, 'password': temp}
    err = auth.check_policy(b.get('password'), username, second_factor=True)
    if err:
        raise Fail(err)
    if db.table('users').select('id').eq('username', username).execute().data:
        raise Fail('That username is taken.')
    row = {'username': username, 'role': role, 'display_name': str(b.get('display_name', ''))[:80] or None,
           'password_hash': auth.hash_password(b['password']), 'totp_confirmed': False, 'must_change': True,
           'active': True, 'token_version': 0, 'failed_attempts': 0, 'place_id': b.get('place_id'),
           'facility_id': b.get('facility_id'), 'phone': str(b.get('phone', ''))[:16] or None,
           'supervisor_id': u['id'] if u['role'] == 'supervisor' else b.get('supervisor_id'),
           'verified': role != 'doctor', 'demo': bool(u.get('demo') or b.get('demo'))}
    if role == 'asha' and not row['facility_id']:
        row['facility_id'] = u.get('facility_id')
    new = db.table('users').insert(row).execute().data[0]
    audit.record(db, u, 'admin.create_user', subject=username, meta={'role': role}, now=now)
    return {'user': auth.public_user(new), **({'temporary_password': temp} if temp else {})}


def a_reset_user(db, u, b, now):
    need_role(u, 'admin', 'supervisor')
    t = db.table('users').select('*').eq('id', b.get('user_id')).execute().data
    if not t:
        raise Fail('No such user.', 404)
    t = t[0]
    if u['role'] == 'supervisor' and not (t['role'] == 'asha' and t.get('supervisor_id') == u['id']):
        raise Fail('You can only reset your own ASHAs.', 403)
    temp = None
    if not b.get('password'):
        temp = auth.generate_temp_password()
        b = {**b, 'password': temp}
    err = auth.check_policy(b.get('password'), t['username'], second_factor=True)
    if err:
        raise Fail(err)
    ch = {'password_hash': auth.hash_password(b['password']), 'must_change': True, 'failed_attempts': 0, 'locked_until': None,
          'token_version': (t.get('token_version') or 0) + 1}
    if t['role'] == 'asha' and b.get('reset_phone'):
        ch['device_hash'] = None
    if t['role'] in auth.NEEDS_TOTP and b.get('reset_authenticator'):
        ch.update({'totp_secret': None, 'totp_confirmed': False})
    db.table('users').update(ch).eq('id', t['id']).execute()
    audit.record(db, u, 'admin.reset_user', subject=t['username'], now=now)
    return {'ok': True, **({'temporary_password': temp} if temp else {})}


def a_verify_doctor(db, u, b, now):
    """An admin checks the doctor's registration (State Medical Council or the ABDM Healthcare Professional Registry) by hand."""
    need_role(u, 'admin')
    t = db.table('users').select('*').eq('id', b.get('user_id')).execute().data
    if not t or t[0]['role'] != 'doctor':
        raise Fail('No such doctor.', 404)
    reg, council = str(b.get('reg_no', '')).strip()[:40], str(b.get('reg_council', '')).strip()[:80]
    if not reg or not council or not b.get('facility_id'):
        raise Fail('Registration number, council and facility are needed.')
    db.table('users').update({'verified': True, 'reg_no': reg, 'reg_council': council, 'facility_id': b['facility_id'],
                              'verified_by': u['id'], 'verified_at': now.isoformat()}).eq('id', t[0]['id']).execute()
    audit.record(db, u, 'admin.verify_doctor', subject=t[0]['username'], now=now)
    return {'ok': True}


def a_set_setting(db, u, b, now):
    need_role(u, 'admin')
    k, v = b.get('key'), b.get('value')
    ok = {'erase_days': lambda x: isinstance(x, int) and 1 <= x <= 365,
          'card_max_days': lambda x: isinstance(x, int) and 7 <= x <= 365,
          'due_days': lambda x: isinstance(x, dict) and all(isinstance(x.get(l), int) and 1 <= x[l] <= 30 for l in ('RED', 'AMBER')),
          'min_consent_strength': lambda x: x in consent.STRENGTH_ORDER,
          'distance_provider': lambda x: x in distance.PROVIDERS}
    if k not in ok or not ok[k](v):
        raise Fail('That setting or value is not allowed.')
    db.table('settings').delete().eq('key', k).execute()
    db.table('settings').insert({'key': k, 'value': v}).execute()
    audit.record(db, u, 'admin.set_setting', subject=k, now=now)
    return {'ok': True}


def a_create_place(db, u, b, now):
    need_role(u, 'admin')
    if b.get('kind') not in ('village', 'facility'):
        raise Fail('kind must be village or facility')
    row = {'name': str(b.get('name', ''))[:80], 'kind': b['kind'], 'lat': b.get('lat'), 'lon': b.get('lon'), 'demo': bool(u.get('demo') or b.get('demo'))}
    if not row['name']:
        raise Fail('name needed')
    return {'place': db.table('places').insert(row).execute().data[0]}


def a_sweep(db, u, b, now):
    need_role(u, 'admin')
    return {'erased': retention.sweep(db, now, u)}


def a_list_users(db, u, b, now):
    need_role(u, 'admin', 'supervisor')
    q = db.table('users').select('*')
    if u['role'] == 'supervisor':
        q = q.eq('supervisor_id', u['id'])
    return {'users': [auth.public_user(x) | {'device_bound': bool(x.get('device_hash'))} for x in q.execute().data]}


def a_places(db, u, b, now):
    return {'places': [{k: p.get(k) for k in ('id', 'name', 'kind')} for p in db.table('places').select('*').execute().data]}


# ================= ASHA: houses, people, distances =================
def owned_house(db, u, house_id):
    h = db.table('houses').select('*').eq('id', house_id).execute().data
    if not h or h[0]['asha_id'] != u['id']:
        raise Fail('That house is not yours.', 403)
    return h[0]


def a_house_save(db, u, b, now):
    need_role(u, 'asha')
    hid = clean_id(b.get('id'))
    pin = b.get('pin')
    lat = lon = None
    if pin:
        lat, lon = float(pin['lat']), float(pin['lon'])
        if not (-90 <= lat <= 90 and -180 <= lon <= 180):
            raise Fail('bad pin')
    wm = b.get('walk_minutes')
    if wm is not None and not (isinstance(wm, int) and 1 <= wm <= 600):
        raise Fail('walk_minutes must be 1-600')
    fields = {'house_no': str(b.get('house_no', ''))[:20], 'place_id': b.get('place_id') or u.get('place_id'), 'lat': lat, 'lon': lon,
              'walk_minutes': wm}
    if not fields['house_no']:
        raise Fail('house number needed')
    ex = db.table('houses').select('*').eq('id', hid).execute().data
    if ex:
        if ex[0]['asha_id'] != u['id']:
            raise Fail('That house is not yours.', 403)
        db.table('houses').update(fields).eq('id', hid).execute()
        return {'house': {**ex[0], **fields}}
    row = {'id': hid, 'asha_id': u['id'], 'code': unique_code(db, 'houses', 'code', 4), 'demo': bool(u.get('demo')), 'added_by': 'asha', **fields}
    return {'house': db.table('houses').insert(row).execute().data[0]}


def a_person_add(db, u, b, now):
    need_role(u, 'asha')
    h = owned_house(db, u, clean_id(b.get('house_id')))
    pid = clean_id(b.get('id'))
    if b.get('kind') not in ('mother', 'newborn'):
        raise Fail('kind must be mother or newborn')
    ex = db.table('people').select('*').eq('id', pid).execute().data
    if ex:
        if ex[0]['house_id'] != h['id']:
            raise Fail('That person is not in your house.', 403)
        return {'person': ex[0]}
    birth, place = read_birth(b, now)
    row = {'id': pid, 'house_id': h['id'], 'kind': b['kind'], 'code': unique_code(db, 'people', 'code', 4),
           'age_value': b.get('age_value'), 'age_unit': b.get('age_unit') if b.get('age_unit') in ('days', 'months', 'years') else None,
           'birth_date': birth, 'delivery_place': place, 'demo': bool(u.get('demo'))}
    person = db.table('people').insert(row).execute().data[0]
    make_slots(db, u, person, now)
    return {'person': person}


def read_birth(b, now):
    """Birth date (for a newborn) and delivery place, both optional. A date in the future or older than 2 years is refused."""
    birth = place = None
    if b.get('birth_date'):
        try:
            d = date.fromisoformat(str(b['birth_date'])[:10])
        except Exception:
            raise Fail('That birth date is not valid.')
        t = sch.today_ist(now)
        if d > t or d < t - timedelta(days=731):
            raise Fail('Birth date must be within the last 2 years and not in the future.')
        birth = d.isoformat()
    if b.get('delivery_place'):
        if b['delivery_place'] not in sch.PLACES:
            raise Fail('delivery_place must be institution or home')
        place = b['delivery_place']
    return birth, place


def make_slots(db, u, person, now):
    """(Re)builds the not-yet-done visit slots of a newborn. Done slots stay as they are."""
    db.table('scheduled_visits').delete().eq('person_id', person['id']).eq('status', 'pending').execute()
    if person['kind'] != 'newborn' or not person.get('birth_date'):
        return
    have = {s['label'] for s in db.table('scheduled_visits').select('label').eq('person_id', person['id']).execute().data}
    for s in sch.slots_for(date.fromisoformat(person['birth_date']), person.get('delivery_place'), sch.today_ist(now)):
        if s['label'] in have:
            continue
        db.table('scheduled_visits').insert({'person_id': person['id'], 'house_id': person['house_id'], 'asha_id': u['id'], 'status': 'pending',
                                             'missed': 0, 'demo': bool(person.get('demo')), **s}).execute()


def a_person_update(db, u, b, now):
    need_role(u, 'asha')
    p = db.table('people').select('*').eq('id', clean_id(b.get('person_id'))).execute().data
    if not p:
        raise Fail('Person not found.', 404)
    p = p[0]
    owned_house(db, u, p['house_id'])
    birth, place = read_birth(b, now)
    changes = {k: v for k, v in (('birth_date', birth), ('delivery_place', place)) if v}
    if changes:
        db.table('people').update(changes).eq('id', p['id']).execute()
        p = {**p, **changes}
        make_slots(db, u, p, now)
    return {'person': p}


def slot_public(s, houses, people, today):
    h, p = houses.get(s['house_id'], {}), people.get(s['person_id'], {})
    return {'id': s['id'], 'kind': s['kind'], 'label': s['label'], 'due_on': s['due_on'], 'missed': s.get('missed', 0),
            'late_days': max(0, (today - date.fromisoformat(s['due_on'])).days), 'house_id': s['house_id'], 'house_code': h.get('code'),
            'house_no': h.get('house_no'), 'person_id': s['person_id'], 'person_code': p.get('code')}


def a_schedule_list(db, u, b, now):
    """Pending scheduled visits of this ASHA: overdue, due today, and coming within the next 7 days."""
    need_role(u, 'asha')
    today = sch.today_ist(now)
    rows = db.table('scheduled_visits').select('*').eq('asha_id', u['id']).eq('status', 'pending').lte('due_on', (today + timedelta(days=7)).isoformat()).execute().data
    ids = list({r['house_id'] for r in rows})
    houses = {h['id']: h for h in db.table('houses').select('*').in_('id', ids).execute().data} if ids else {}
    pids = list({r['person_id'] for r in rows})
    people = {p['id']: p for p in db.table('people').select('*').in_('id', pids).execute().data} if pids else {}
    out = sorted((slot_public(r, houses, people, today) for r in rows), key=lambda x: x['due_on'])
    return {'today': today.isoformat(), 'slots': out}


def a_schedule_result(db, u, b, now):
    """Same loop as case.result. reached: the phone starts the visit (saving it marks the slot done).
    could_not_go: needs a reason. First miss moves the date (default tomorrow, within 7 days). Second miss keeps the date, so it stays overdue."""
    need_role(u, 'asha')
    r = db.table('scheduled_visits').select('*').eq('id', clean_id(b.get('slot_id'))).execute().data
    if not r or r[0]['asha_id'] != u['id']:
        raise Fail('Visit not found.', 404)
    s = r[0]
    if s['status'] != 'pending':
        raise Fail('This visit is already done.', 409)
    if b.get('result') == 'reached':
        return {'next': 'visit', 'slot_id': s['id']}
    if b.get('result') != 'could_not_go':
        raise Fail('invalid result')
    if b.get('reason') not in MISSED_REASONS:
        raise Fail('Say why you could not go.')
    today = sch.today_ist(now)
    missed = s.get('missed', 0) + 1
    changes = {'missed': missed, 'last_reason': b['reason']}
    nxt = 'supervisor'
    if missed == 1:
        try:
            new = date.fromisoformat(str(b['new_due'])[:10]) if b.get('new_due') else today + timedelta(days=1)
        except Exception:
            raise Fail('That date is not valid.')
        if new <= today:
            new = today + timedelta(days=1)
        if new > today + timedelta(days=7):
            raise Fail('Pick a date within the next 7 days.')
        changes['due_on'] = new.isoformat()
        nxt = 'rescheduled'
    db.table('scheduled_visits').update(changes).eq('id', s['id']).execute()
    return {'next': nxt, 'missed': missed, 'due_on': changes.get('due_on', s['due_on'])}


def mark_slot_done(db, u, person, cid, schedule_id, now):
    today = sch.today_ist(now)
    pend = db.table('scheduled_visits').select('*').eq('person_id', person['id']).eq('status', 'pending').execute().data
    pick = None
    if schedule_id:
        pick = next((x for x in pend if x['id'] == schedule_id), None)
    else:
        near = sorted((x for x in pend if x['due_on'] <= (today + timedelta(days=sch.SLOT_EARLY_DAYS)).isoformat()), key=lambda x: x['due_on'])
        pick = near[0] if near else None
    if pick and pick['asha_id'] == u['id']:
        db.table('scheduled_visits').update({'status': 'done', 'done_at': now.isoformat(), 'visit_client_id': cid}).eq('id', pick['id']).execute()


def a_house_list(db, u, b, now):
    need_role(u, 'asha')
    houses = db.table('houses').select('*').eq('asha_id', u['id']).execute().data
    ids = [h['id'] for h in houses]
    people = db.table('people').select('*').in_('house_id', ids).execute().data if ids else []
    open_cases = db.table('cases').select('*').eq('asha_id', u['id']).eq('state', 'open').execute().data
    out = []
    for h in houses:
        ps = [p for p in people if p['house_id'] == h['id']]
        out.append({**h, 'people': ps, 'open_cases': [c['code'] for c in open_cases if c['house_id'] == h['id']]})
    return {'houses': out}


MISSED_REASONS = ('not_home', 'too_far', 'other')


def missed_count(db, case_id):
    """'Could not go' attempts since the last visit on this case."""
    evs = db.table('case_events').select('kind,at').eq('case_id', case_id).order('at', desc=True).execute().data
    n = 0
    for e in evs:
        if e['kind'] in ('reached', 'reassessed', 'opened'):
            break
        if e['kind'] == 'could_not_go':
            n += 1
    return n


def a_case_result(db, u, b, now):
    """The ASHA closes the loop on a due case. Three results:
    reached: noted; the phone then starts the follow-up visit (the visit itself closes or updates the case).
    could_not_go: needs a reason. First miss moves the date (default tomorrow, at most 7 days away). Second miss does NOT move
      the date, so the supervisor sees it as overdue.
    hospital: the family went to hospital; closes the case."""
    need_role(u, 'asha')
    c = db.table('cases').select('*').eq('id', clean_id(b.get('case_id'))).execute().data
    if not c or c[0]['asha_id'] != u['id']:
        raise Fail('Case not found.', 404)
    c = c[0]
    if c['state'] != 'open':
        raise Fail('This case is already closed.', 409)
    res = b.get('result')
    if res == 'reached':
        event(db, c['id'], u, 'reached', {}, now)
        return {'case': public_case(c, now), 'next': 'visit'}
    if res == 'hospital':
        event(db, c['id'], u, 'hospital_reported', {}, now)
        close_case(db, c, 'went_to_hospital', u, now)
        return {'case': public_case({**c, 'state': 'closed', 'closed_reason': 'went_to_hospital'}, now), 'next': 'done'}
    if res == 'could_not_go':
        reason = b.get('reason')
        if reason not in MISSED_REASONS:
            raise Fail('Say why you could not go.')
        tries = missed_count(db, c['id']) + 1
        event(db, c['id'], u, 'could_not_go', {'reason': reason}, now)
        if tries >= 2:
            event(db, c['id'], u, 'missed_twice', {}, now)
            return {'case': public_case(c, now), 'next': 'supervisor', 'missed': tries}
        try:
            new_due = rc.parse(b['new_due']) if b.get('new_due') else now + timedelta(days=1)
        except Exception:
            raise Fail('That date is not valid.')
        if new_due <= now:  # a queued answer sent late: fall back to tomorrow instead of failing
            new_due = now + timedelta(days=1)
        if new_due > now + timedelta(days=7):
            raise Fail('Pick a time within the next 7 days.')
        db.table('cases').update({'due_at': new_due.isoformat()}).eq('id', c['id']).execute()
        return {'case': public_case({**c, 'due_at': new_due.isoformat()}, now), 'next': 'rescheduled', 'missed': tries}
    raise Fail('invalid result')


def a_house_history(db, u, b, now):
    """Visits of one house, newest first, with the person each one was for."""
    need_role(u, 'asha')
    h = owned_house(db, u, clean_id(b.get('house_id')))
    people = {p['id']: p for p in db.table('people').select('*').eq('house_id', h['id']).execute().data}
    vs = db.table('visits').select('client_id,level,visit_type,person_id,case_id,created_at,signs').eq('house_id', h['id']).order('created_at', desc=True).limit(100).execute().data
    return {'house_id': h['id'], 'visits': [{'id': v['client_id'], 'level': v['level'], 'visit_type': v.get('visit_type'), 'at': v['created_at'],
                                              'person_code': (people.get(v['person_id']) or {}).get('code'), 'kind': (people.get(v['person_id']) or {}).get('kind'),
                                              'signs': v.get('signs') or []} for v in vs]}


def a_distance_list(db, u, b, now):
    """The phone sends where she is NOW. It is used for this one answer and is never saved."""
    need_role(u, 'asha')
    try:
        here = (float(b['here']['lat']), float(b['here']['lon']))
    except Exception:
        raise Fail('Your position is needed.')
    houses = db.table('houses').select('*').eq('asha_id', u['id']).execute().data
    prov = setting(db, 'distance_provider')
    out = distance.sorted_houses(prov, here, [{k: h.get(k) for k in ('id', 'house_no', 'code', 'lat', 'lon', 'walk_minutes')} for h in houses])
    return {'provider': prov, 'label': distance.get(prov).label, 'houses': out}


# ================= ASHA: visits and cases =================
def a_visit_save(db, u, b, now):
    need_role(u, 'asha')
    cid = str(b.get('client_id') or '')[:64]
    if not cid:
        raise Fail('client_id needed')
    ex = db.table('visits').select('*').eq('client_id', cid).execute().data
    if ex:  # same visit sent twice: same answer, nothing duplicated
        c = db.table('cases').select('*').eq('id', ex[0].get('case_id')).execute().data if ex[0].get('case_id') else []
        return {'visit_id': cid, 'level': ex[0]['level'], 'case': public_case(c[0], now) if c else None, 'duplicate': True}
    person = db.table('people').select('*').eq('id', clean_id(b.get('person_id'))).execute().data
    if not person:
        raise Fail('person not saved yet', 404)
    person = person[0]
    house = owned_house(db, u, person['house_id'])
    if b.get('level') not in rc.RANK:
        raise Fail('invalid level')
    from rules import floor_level
    signs = [s for s in (b.get('signs') or []) if isinstance(s, str)][:40]
    floor = floor_level(signs, unclear=bool(b.get('unclear')), checklist_done=bool(b.get('checklist_done')))
    level = max(b['level'], floor, key=rc.RANK.get)  # the server can raise a level, never lower it
    vtype = 'followup' if b.get('visit_type') == 'followup' else 'new'
    open_case = db.table('cases').select('*').eq('person_id', person['id']).eq('state', 'open').execute().data
    open_case = open_case[0] if open_case else None
    if open_case and open_case['asha_id'] != u['id']:
        raise Fail('This case is assigned to another ASHA.', 403)
    row = {'client_id': cid, 'patient_code': person['code'], 'family_code': house['code'], 'patient_type': person['kind'],
           'age_value': person.get('age_value'), 'age_unit': person.get('age_unit'), 'signs': signs, 'answers': b.get('answers') or [],
           'level': level, 'record': b.get('record') or {}, 'asha_name': None, 'village': None, 'person_id': person['id'],
           'house_id': house['id'], 'asha_id': u['id'], 'visit_type': vtype, 'demo': bool(u.get('demo'))}
    visit = db.table('visits').insert(row).execute().data[0]
    what, f = rc.apply_visit(open_case, level, vtype, now, setting(db, 'due_days'))
    case = open_case
    if what == 'open':
        case = db.table('cases').insert({'person_id': person['id'], 'house_id': house['id'], 'asha_id': u['id'], 'code': unique_code(db, 'cases', 'code', 5),
                                         'state': 'open', 'opened_at': now.isoformat(), 'demo': bool(u.get('demo')), **f}).execute().data[0]
        event(db, case['id'], u, 'opened', {'level': level}, now)
    elif what == 'update':
        db.table('cases').update(f).eq('id', case['id']).execute()
        case = {**case, **f}
        event(db, case['id'], u, 'reassessed', {'level': f['level']}, now)
    elif what == 'close':
        close_case(db, case, f['closed_reason'], u, now)
        case = {**case, **f}
    if case:
        db.table('visits').update({'case_id': case['id']}).eq('client_id', cid).execute()
    sid = b.get('schedule_id')
    mark_slot_done(db, u, person, cid, clean_id(sid) if sid else None, now)
    return {'visit_id': cid, 'level': level, 'floor_raised': level != b['level'], 'case': public_case(case, now) if case else None}


def close_case(db, case, reason, actor, now):
    db.table('cases').update({'state': 'closed', 'closed_at': now.isoformat(), 'closed_reason': reason}).eq('id', case['id']).execute()
    event(db, case['id'], actor, 'closed', {'reason': reason}, now)
    retention.schedule_erase(db, case['id'], now.isoformat(), setting(db, 'erase_days'))


def public_case(c, now):
    return {'id': c['id'], 'code': c['code'], 'level': c['level'], 'state': rc.case_state(c, now), 'due_at': c.get('due_at'),
            'closed_reason': c.get('closed_reason'), 'house_id': c['house_id'], 'person_id': c['person_id']}


def a_case_mine(db, u, b, now):
    need_role(u, 'asha')
    cases = db.table('cases').select('*').eq('asha_id', u['id']).eq('state', 'open').execute().data
    out = []
    for c in cases:
        h = db.table('houses').select('*').eq('id', c['house_id']).execute().data[0]
        p = db.table('people').select('*').eq('id', c['person_id']).execute().data[0]
        ev = db.table('case_events').select('*').eq('case_id', c['id']).order('at', desc=True).limit(5).execute().data
        ref = [{**x, 'label': ref_label(x)} for x in db.table('referrals').select('short_id,status,outcome_status,received_at').eq('case_id', c['id']).execute().data]
        out.append({**public_case(c, now), 'overdue_hours': rc.overdue_hours(c, now), 'missed_visits': missed_count(db, c['id']), 'house_no': h['house_no'], 'pin': {'lat': h['lat'], 'lon': h['lon']} if h.get('lat') is not None else None,
                    'person': {'kind': p['kind'], 'code': p['code'], 'age_value': p.get('age_value'), 'age_unit': p.get('age_unit')},
                    'events': [{'kind': e['kind'], 'meta': e['meta'], 'at': e['at']} for e in ev if e['kind'] in ('nudge', 'joint_visit', 'reassigned', 'outcome')],
                    'referrals': ref})
    out.sort(key=lambda c: (-rc.RANK[c['level']], c['due_at'] or ''))
    return {'cases': out}


# ================= consent + referral =================
def a_notice(db, u, b, now):
    need_role(u, 'asha')
    n = consent.notice(b.get('lang', 'en'), setting(db, 'erase_days'))
    return {'notice': n, 'method': 'tap', 'strength': consent.VERIFIERS['tap'].strength,
            'label': 'Part of consent. This does not verify who tapped.'}


def a_referral_create(db, u, b, now):
    need_role(u, 'asha')
    cid = b.get('case_id')
    if not cid and b.get('visit_client_id'):  # sent from the phone queue before the case id was known
        v = db.table('visits').select('case_id').eq('client_id', str(b['visit_client_id'])[:64]).execute().data
        cid = v[0].get('case_id') if v else None
    case = db.table('cases').select('*').eq('id', clean_id(cid)).execute().data
    if not case or case[0]['asha_id'] != u['id'] or case[0]['state'] != 'open':
        raise Fail('That is not one of your open cases.', 403)
    case = case[0]
    share = bool(b.get('share_identity'))
    if share:
        name = str(b.get('name', '')).strip()[:80]
        if not name:
            raise Fail('Name needed (or send without a name).')
        if not b.get('consent'):
            raise Fail('The family must agree before their details are sent.', 403)
    if not u.get('facility_id'):
        raise Fail('Your account has no health centre set. Ask your admin.')
    house = db.table('houses').select('*').eq('id', case['house_id']).execute().data[0]
    person = db.table('people').select('*').eq('id', case['person_id']).execute().data[0]
    short = unique_code(db, 'referrals', 'short_id', 6)
    ref = db.table('referrals').insert({'case_id': case['id'], 'short_id': short, 'facility_id': u['facility_id'], 'status': 'sent',
                                        'identity_shared': share, 'asha_id': u['id'], 'sent_at': now.isoformat(), 'demo': bool(u.get('demo'))}).execute().data[0]
    erase_days = setting(db, 'erase_days')
    cons = None
    if share:
        try:
            cons = consent.record_consent(db, ref['id'], house['id'], u['id'], b['consent'], erase_days, now)
        except ValueError as e:
            db.table('referrals').delete().eq('id', ref['id']).execute()
            raise Fail(str(e), 400)
        if not consent.strength_at_least(cons['strength'], setting(db, 'min_consent_strength')):
            db.table('referrals').delete().eq('id', ref['id']).execute()
            db.table('consents').delete().eq('id', cons['id']).execute()
            raise Fail('This consent method is not strong enough for sending details.', 403)
        db.table('referrals').update({'consent_id': cons['id']}).eq('id', ref['id']).execute()
    village = None
    if house.get('place_id'):
        pl = db.table('places').select('name').eq('id', house['place_id']).execute().data
        village = pl[0]['name'] if pl else None
    age = f"{person['age_value']} {person['age_unit']}" if person.get('age_value') is not None and person.get('age_unit') else None
    card = {'referral_id': ref['id'], 'age_text': age, 'village': village, 'name': None, 'house_text': None, 'asha_phone': None,
            'hard_erase_at': (now + timedelta(days=setting(db, 'card_max_days'))).isoformat(), 'created_at': now.isoformat()}
    if share:
        card.update({'name': name, 'house_text': house['house_no'], 'asha_phone': u.get('phone')})
    db.table('referral_cards').insert(card).execute()
    event(db, case['id'], u, 'referral_sent', {'short_id': short, 'identity_shared': share}, now)
    audit.record(db, u, 'referral.create', subject=short, meta={'identity_shared': share}, now=now)
    return {'short_id': short, 'identity_shared': share, 'consent_strength': cons['strength'] if cons else None}


def ref_label(r):
    """One plain word for where a referral stands: sent, viewed (a doctor opened it) or completed (a doctor recorded an outcome)."""
    return 'completed' if r.get('status') == 'outcome' else 'viewed' if r.get('received_at') else 'sent'


def a_referral_status(db, u, b, now):
    need_role(u, 'asha')
    r = db.table('referrals').select('*').eq('short_id', str(b.get('short_id', '')).upper()).execute().data
    if not r or r[0]['asha_id'] != u['id']:
        raise Fail('Not found.', 404)
    r = r[0]
    return {'status': r['status'], 'label': ref_label(r), 'viewed_at': r.get('received_at'), 'received': bool(r.get('received_at')), 'outcome': rc.OUTCOME_TEXT.get(r.get('outcome_status')),
            'outcome_status': r.get('outcome_status')}


# ================= doctor =================
def doctor_ok(u):
    need_role(u, 'doctor')
    if not u.get('verified') or not u.get('facility_id'):
        raise Fail('Your doctor account is waiting for verification by an admin.', 403)


def a_doctor_inbox(db, u, b, now):
    doctor_ok(u)
    refs = db.table('referrals').select('*').eq('facility_id', u['facility_id']).execute().data
    out = []
    done = bool(b.get('done'))   # done=true lists completed referrals of the last 30 days instead of the open ones
    since = (now - timedelta(days=30)).isoformat()
    for r in refs:
        if (r['status'] == 'outcome') != done:
            continue
        if done and str(r.get('sent_at')) < since:
            continue
        c = db.table('cases').select('*').eq('id', r['case_id']).execute().data[0]
        card = db.table('referral_cards').select('age_text,village').eq('referral_id', r['id']).execute().data
        p = db.table('people').select('kind').eq('id', c['person_id']).execute().data[0]
        out.append({'short_id': r['short_id'], 'level': c['level'], 'kind': p['kind'], 'sent_at': r['sent_at'], 'received': bool(r.get('received_at')), 'label': ref_label(r), 'viewed_at': r.get('received_at'),
                    'outcome': rc.OUTCOME_TEXT.get(r.get('outcome_status')),
                    'age_text': card[0]['age_text'] if card else None, 'village': card[0]['village'] if card else None,
                    'identity_shared': r['identity_shared'], 'demo': bool(r.get('demo'))})
    rank = {'RED': 0, 'AMBER': 1}
    out.sort(key=lambda x: str(x['sent_at']), reverse=True)
    out.sort(key=lambda x: rank.get(x['level'], 9))
    return {'items': out}


def a_doctor_open(db, u, b, now):
    doctor_ok(u)
    r = db.table('referrals').select('*').eq('short_id', str(b.get('short_id', '')).upper()).execute().data
    if not r or r[0]['facility_id'] != u['facility_id']:
        raise Fail('Not found at your health centre.', 404)
    r = r[0]
    if not r.get('received_at'):
        db.table('referrals').update({'received_at': now.isoformat(), 'status': 'received' if r['status'] == 'sent' else r['status']}).eq('id', r['id']).execute()
    c = db.table('cases').select('*').eq('id', r['case_id']).execute().data[0]
    card = db.table('referral_cards').select('*').eq('referral_id', r['id']).execute().data[0]
    visits = db.table('visits').select('signs,level,created_at,visit_type').eq('case_id', c['id']).order('created_at', desc=True).limit(5).execute().data
    audit.record(db, u, 'doctor.open', subject=r['short_id'], now=now)
    return {'view_only': True, 'short_id': r['short_id'], 'level': c['level'], 'status': r['status'] if r.get('received_at') else 'received',
            'label': ref_label({**r, 'received_at': r.get('received_at') or now.isoformat()}), 'viewed_at': r.get('received_at') or now.isoformat(),
            'card': {'name': card.get('name'), 'age_text': card.get('age_text'), 'house': card.get('house_text'), 'village': card.get('village'),
                     'asha_phone': card.get('asha_phone'), 'erased': bool(card.get('erased_at'))},
            'visits': visits, 'outcomes': list(rc.OUTCOME_TEXT.items())}


def a_doctor_outcome(db, u, b, now):
    """Status only. No prescribing, no free text diagnosis."""
    doctor_ok(u)
    st = b.get('status')
    if st not in rc.OUTCOMES:
        raise Fail('Pick one of the listed outcomes.')
    r = db.table('referrals').select('*').eq('short_id', str(b.get('short_id', '')).upper()).execute().data
    if not r or r[0]['facility_id'] != u['facility_id']:
        raise Fail('Not found at your health centre.', 404)
    r = r[0]
    db.table('outcomes').insert({'referral_id': r['id'], 'doctor_id': u['id'], 'status': st, 'at': now.isoformat(), 'demo': bool(u.get('demo'))}).execute()
    db.table('referrals').update({'status': 'outcome', 'outcome_status': st}).eq('id', r['id']).execute()
    c = db.table('cases').select('*').eq('id', r['case_id']).execute().data[0]
    event(db, c['id'], u, 'outcome', {'status': st}, now)
    if st in rc.CLOSING_OUTCOMES and c['state'] == 'open':
        close_case(db, c, f'doctor_outcome:{st}', u, now)
    audit.record(db, u, 'doctor.outcome', subject=r['short_id'], meta={'status': st}, now=now)
    return {'ok': True, 'case_closed': st in rc.CLOSING_OUTCOMES}


# ================= supervisor =================
def my_ashas(db, u):
    return db.table('users').select('*').eq('supervisor_id', u['id']).eq('role', 'asha').execute().data


def a_sup_exceptions(db, u, b, now):
    need_role(u, 'supervisor')
    ashas = {a['id']: a for a in my_ashas(db, u)}
    out = []
    if ashas:
        for c in db.table('cases').select('*').in_('asha_id', list(ashas)).eq('state', 'open').execute().data:
            if rc.case_state(c, now) != 'escalated':
                continue
            h = db.table('houses').select('*').eq('id', c['house_id']).execute().data[0]
            pl = db.table('places').select('name').eq('id', h['place_id']).execute().data if h.get('place_id') else []
            last = db.table('visits').select('visit_type').eq('case_id', c['id']).order('created_at', desc=True).limit(1).execute().data
            ev = db.table('case_events').select('kind,meta,at').eq('case_id', c['id']).order('at', desc=True).limit(3).execute().data
            out.append({'case_code': c['code'], 'house_no': h['house_no'], 'village': pl[0]['name'] if pl else None, 'level': c['level'],
                        'visit_type': last[0]['visit_type'] if last else None, 'overdue_hours': rc.overdue_hours(c, now), 'missed_visits': missed_count(db, c['id']),
                        'asha': ashas[c['asha_id']].get('display_name') or ashas[c['asha_id']]['username'], 'asha_id': c['asha_id'],
                        'pin': {'lat': h['lat'], 'lon': h['lon']} if h.get('lat') is not None else None,
                        'last_events': [{'kind': e['kind'], 'at': e['at']} for e in ev if e['kind'] in ('nudge', 'joint_visit', 'reassigned')]})
            audit.record(db, u, 'supervisor.view_exception', subject=c['code'], meta={'asha_id': c['asha_id']}, now=now)
    out.sort(key=lambda x: (-rc.RANK[x['level']], -x['overdue_hours']))
    return {'items': out, 'fields': SUPERVISOR_VIEW_FIELDS}


def sup_case(db, u, code):
    c = db.table('cases').select('*').eq('code', str(code or '').upper()).execute().data
    if not c or c[0]['asha_id'] not in {a['id'] for a in my_ashas(db, u)}:
        raise Fail('Not one of your ASHAs\' cases.', 404)
    return c[0]


def a_sup_nudge(db, u, b, now):
    need_role(u, 'supervisor')
    c = sup_case(db, u, b.get('case_code'))
    if b.get('preset') not in NUDGES:
        raise Fail('Pick one of the listed messages.')
    event(db, c['id'], u, 'nudge', {'preset': b['preset'], 'text': NUDGES[b['preset']]}, now)
    audit.record(db, u, 'supervisor.nudge', subject=c['code'], now=now)
    return {'ok': True}


def a_sup_joint_visit(db, u, b, now):
    need_role(u, 'supervisor')
    c = sup_case(db, u, b.get('case_code'))
    event(db, c['id'], u, 'joint_visit', {'when': str(b.get('when', ''))[:32]}, now)
    audit.record(db, u, 'supervisor.joint_visit', subject=c['code'], now=now)
    return {'ok': True}


def a_sup_reassign(db, u, b, now):
    need_role(u, 'supervisor')
    c = sup_case(db, u, b.get('case_code'))
    to = {a['id'] for a in my_ashas(db, u)}
    if b.get('to_asha_id') not in to or b['to_asha_id'] == c['asha_id']:
        raise Fail('Pick another of your own ASHAs.')
    db.table('cases').update({'asha_id': b['to_asha_id']}).eq('id', c['id']).execute()
    event(db, c['id'], u, 'reassigned', {'from': c['asha_id'], 'to': b['to_asha_id']}, now)
    audit.record(db, u, 'supervisor.reassign', subject=c['code'], meta={'asha_id': b['to_asha_id']}, now=now)
    return {'ok': True}


def a_sup_houses(db, u, b, now):
    """Households of my ASHAs: house number, code, which ASHA, and counts. No people, no names, no signs."""
    need_role(u, 'supervisor')
    ashas = {a['id']: a for a in my_ashas(db, u)}
    if not ashas:
        return {'houses': []}
    hs = db.table('houses').select('*').in_('asha_id', list(ashas)).execute().data
    out = []
    for h in sorted(hs, key=lambda x: (x['asha_id'], str(x.get('house_no')))):
        out.append({'id': h['id'], 'code': h['code'], 'house_no': h['house_no'], 'asha_id': h['asha_id'],
                    'asha': ashas[h['asha_id']].get('display_name') or ashas[h['asha_id']]['username'], 'pinned': h.get('lat') is not None,
                    'added_by': h.get('added_by')})
    return {'houses': out}


def a_sup_coverage(db, u, b, now):
    """One row per household of my ASHAs, for the coverage map. Status, most urgent first:
    red / amber = an open case at that level; needs_visit = a follow-up or scheduled visit is late or due today;
    visited = a visit in the last 30 days; not_visited otherwise. Each look is logged once per ASHA."""
    need_role(u, 'supervisor')
    ashas = {a['id']: a for a in my_ashas(db, u)}
    if not ashas:
        return {'houses': [], 'summary': {}, 'fields': SUPERVISOR_MAP_FIELDS, 'visited_days': COVERAGE_DAYS}
    ids = list(ashas)
    hs = db.table('houses').select('*').in_('asha_id', ids).execute().data
    cases = db.table('cases').select('*').in_('asha_id', ids).eq('state', 'open').execute().data
    since = (now - timedelta(days=COVERAGE_DAYS)).isoformat()
    vis = db.table('visits').select('house_id,created_at').in_('asha_id', ids).gte('created_at', since).execute().data
    today = sch.today_ist(now).isoformat()
    slots = db.table('scheduled_visits').select('house_id,due_on').in_('asha_id', ids).eq('status', 'pending').lte('due_on', today).execute().data
    last = {}
    for v in vis:
        last[v['house_id']] = max(last.get(v['house_id'], ''), str(v['created_at']))
    out, count = [], {'red': 0, 'amber': 0, 'needs_visit': 0, 'visited': 0, 'not_visited': 0}
    for h in sorted(hs, key=lambda x: (str(ashas[x['asha_id']].get('display_name') or ''), str(x.get('house_no')))):
        cs = [c for c in cases if c['house_id'] == h['id']]
        late = any(rc.case_state(c, now) == 'escalated' for c in cs) or any(x['house_id'] == h['id'] and x['due_on'] < today for x in slots)
        due = late or any(x['house_id'] == h['id'] for x in slots)
        level = max((c['level'] for c in cs), key=rc.RANK.get) if cs else None
        status = 'red' if level == 'RED' else 'amber' if level == 'AMBER' else 'needs_visit' if due else 'visited' if h['id'] in last else 'not_visited'
        count[status] += 1
        out.append({'id': h['id'], 'house_no': h['house_no'], 'house_code': h['code'], 'asha': ashas[h['asha_id']].get('display_name') or ashas[h['asha_id']]['username'],
                    'asha_id': h['asha_id'], 'pin': {'lat': h['lat'], 'lon': h['lon']} if h.get('lat') is not None else None, 'status': status,
                    'last_visit_on': last[h['id']][:10] if h['id'] in last else None, 'overdue': late})
    for aid in {h['asha_id'] for h in hs}:
        audit.record(db, u, 'supervisor.view_map', subject=None, meta={'asha_id': aid}, now=now)
    return {'houses': out, 'summary': {**count, 'total': len(out), 'overdue': sum(1 for x in out if x['overdue'])}, 'fields': SUPERVISOR_MAP_FIELDS, 'visited_days': COVERAGE_DAYS}


def a_sup_house_add(db, u, b, now):
    """The supervisor adds a household to one of her own ASHAs. The ASHA marks its place on the map when she first goes there."""
    need_role(u, 'supervisor')
    asha = next((a for a in my_ashas(db, u) if a['id'] == b.get('asha_id')), None)
    if not asha:
        raise Fail('Pick one of your own ASHAs.', 403)
    no = str(b.get('house_no', '')).strip()[:20]
    if not no:
        raise Fail('house number needed')
    mine = db.table('houses').select('house_no').eq('asha_id', asha['id']).execute().data
    if any(str(x['house_no']).strip().lower() == no.lower() for x in mine):
        raise Fail('This ASHA already has a house with that number.', 409)
    row = {'id': str(uuid.uuid4()), 'asha_id': asha['id'], 'code': unique_code(db, 'houses', 'code', 4), 'house_no': no, 'place_id': asha.get('place_id'),
           'lat': None, 'lon': None, 'walk_minutes': None, 'added_by': 'supervisor', 'demo': bool(u.get('demo'))}
    h = db.table('houses').insert(row).execute().data[0]
    audit.record(db, u, 'supervisor.house_add', subject=h['code'], meta={'asha_id': asha['id']}, now=now)
    return {'house': {'id': h['id'], 'code': h['code'], 'house_no': h['house_no'], 'asha_id': asha['id']}}


def a_sup_house_assign(db, u, b, now):
    """Moves a household, with its people, open cases and pending scheduled visits, to another of my own ASHAs."""
    need_role(u, 'supervisor')
    mine = {a['id']: a for a in my_ashas(db, u)}
    h = db.table('houses').select('*').eq('id', clean_id(b.get('house_id'))).execute().data
    if not h or h[0]['asha_id'] not in mine:
        raise Fail('House not found.', 404)
    h = h[0]
    to = b.get('to_asha_id')
    if to not in mine or to == h['asha_id']:
        raise Fail('Pick another of your own ASHAs.')
    if any(str(x['house_no']).strip().lower() == str(h['house_no']).strip().lower()
           for x in db.table('houses').select('house_no').eq('asha_id', to).execute().data):
        raise Fail('That ASHA already has a house with this number.', 409)
    db.table('houses').update({'asha_id': to}).eq('id', h['id']).execute()
    cases = db.table('cases').select('*').eq('house_id', h['id']).eq('state', 'open').execute().data
    for c in cases:
        db.table('cases').update({'asha_id': to}).eq('id', c['id']).execute()
        event(db, c['id'], u, 'reassigned', {'from': h['asha_id'], 'to': to}, now)
    for sv in db.table('scheduled_visits').select('*').eq('house_id', h['id']).eq('status', 'pending').execute().data:
        db.table('scheduled_visits').update({'asha_id': to}).eq('id', sv['id']).execute()
    audit.record(db, u, 'supervisor.house_assign', subject=h['code'], meta={'from': h['asha_id'], 'to': to, 'cases': len(cases)}, now=now)
    return {'ok': True, 'cases_moved': len(cases)}


def a_sup_ashas(db, u, b, now):
    need_role(u, 'supervisor')
    return {'ashas': [{'id': a['id'], 'name': a.get('display_name') or a['username']} for a in my_ashas(db, u)]}


def a_asha_supervisor_view(db, u, b, now):
    """What my supervisor can see, built from the same list the supervisor view is checked against."""
    need_role(u, 'asha')
    since = (now - timedelta(days=30)).isoformat()
    logs = [l for l in db.table('access_log').select('*').in_('action', ['supervisor.view_exception', 'supervisor.view_map']).execute().data
            if (l.get('meta') or {}).get('asha_id') == u['id'] and str(l.get('at')) >= since]
    return {'fields': SUPERVISOR_VIEW_FIELDS, 'map_fields': SUPERVISOR_MAP_FIELDS, 'only_when': 'a follow-up is overdue',
            'never': ['names', 'danger signs', 'what was said in a visit'], 'views_last_30_days': len(logs)}


# ================= family data: export and delete =================
def a_family_export(db, u, b, now):
    need_role(u, 'asha')
    h = owned_house(db, u, clean_id(b.get('house_id')))
    people = db.table('people').select('*').eq('house_id', h['id']).execute().data
    cases = db.table('cases').select('*').eq('house_id', h['id']).execute().data
    visits = db.table('visits').select('signs,level,created_at,visit_type,patient_code').eq('house_id', h['id']).execute().data
    refs, cons = [], []
    for c in cases:
        for r in db.table('referrals').select('*').eq('case_id', c['id']).execute().data:
            refs.append({'short_id': r['short_id'], 'status': r['status'], 'outcome': r.get('outcome_status')})
            if r.get('consent_id'):
                for k in db.table('consents').select('*').eq('id', r['consent_id']).execute().data:
                    cons.append({'method': k['method'], 'strength': k['strength'], 'notice_version': k['notice_version'], 'given_at': k['given_at']})
    audit.record(db, u, 'family.export', subject=h['code'], now=now)
    return {'house': {'house_no': h['house_no'], 'code': h['code']}, 'people': [{k: p.get(k) for k in ('kind', 'code', 'age_value', 'age_unit')} for p in people],
            'cases': [public_case(c, now) for c in cases], 'visits': visits, 'referrals': refs, 'consents': cons}


def a_family_delete(db, u, b, now):
    """Clears the family's data (people, visits, cases, referrals, cards, outcomes, consents). The access log stays, with codes only."""
    need_role(u, 'asha')
    if b.get('confirm') is not True:
        raise Fail('Confirm the deletion.')
    h = owned_house(db, u, clean_id(b.get('house_id')))
    cases = db.table('cases').select('*').eq('house_id', h['id']).execute().data
    n = {'cases': len(cases), 'referrals': 0}
    for c in cases:
        for r in db.table('referrals').select('*').eq('case_id', c['id']).execute().data:
            for t in ('referral_cards', 'outcomes', 'consents'):
                db.table(t).delete().eq('referral_id', r['id']).execute()
            db.table('referrals').delete().eq('id', r['id']).execute()
            n['referrals'] += 1
        db.table('case_events').delete().eq('case_id', c['id']).execute()
        db.table('cases').delete().eq('id', c['id']).execute()
    n['visits'] = len(db.table('visits').delete().eq('house_id', h['id']).execute().data)
    n['people'] = len(db.table('people').delete().eq('house_id', h['id']).execute().data)
    db.table('houses').delete().eq('id', h['id']).execute()
    audit.record(db, u, 'family.delete', subject=h['code'], meta=n, now=now)
    return {'deleted': n}


# ================= dispatch =================
PUBLIC = {'auth.login': a_login}
ANY = {'auth.me': a_me, 'auth.change_password': a_change_password, 'auth.totp_start': a_totp_start, 'auth.totp_confirm': a_totp_confirm}
GATED = {
    'admin.create_user': a_create_user, 'admin.reset_user': a_reset_user, 'admin.verify_doctor': a_verify_doctor,
    'admin.set_setting': a_set_setting, 'admin.create_place': a_create_place, 'admin.sweep': a_sweep, 'admin.list_users': a_list_users,
    'places.list': a_places,
    'house.save': a_house_save, 'house.list': a_house_list, 'person.add': a_person_add, 'person.update': a_person_update, 'schedule.list': a_schedule_list, 'schedule.result': a_schedule_result, 'distance.list': a_distance_list,
    'visit.save': a_visit_save, 'case.mine': a_case_mine, 'case.result': a_case_result, 'house.history': a_house_history, 'consent.notice': a_notice,
    'referral.create': a_referral_create, 'referral.status': a_referral_status,
    'doctor.inbox': a_doctor_inbox, 'doctor.open': a_doctor_open, 'doctor.outcome': a_doctor_outcome,
    'supervisor.exceptions': a_sup_exceptions, 'supervisor.nudge': a_sup_nudge, 'supervisor.joint_visit': a_sup_joint_visit,
    'supervisor.reassign': a_sup_reassign, 'supervisor.houses': a_sup_houses, 'supervisor.coverage': a_sup_coverage, 'supervisor.house_add': a_sup_house_add, 'supervisor.house_assign': a_sup_house_assign, 'supervisor.ashas': a_sup_ashas, 'asha.supervisor_view': a_asha_supervisor_view,
    'family.export': a_family_export, 'family.delete': a_family_delete,
}


def dispatch(db, body, now, token=None):
    """Returns (http_code, json_object)."""
    act = body.get('action')
    try:
        if act in PUBLIC:
            return 200, PUBLIC[act](db, None, body, now)
        if act not in ANY and act not in GATED:
            return 400, {'error': 'unknown action'}
        u = auth.user_from_token(db, token or body.get('token'), now)
        if act in ANY:
            return 200, ANY[act](db, u, body, now)
        # Until the password is changed and (for doctors, supervisors, admins) the authenticator is set up, nothing else works.
        if u.get('must_change'):
            return 403, {'error': 'Change your password first.', 'need': 'change_password'}
        if u['role'] in auth.NEEDS_TOTP and not u.get('totp_confirmed'):
            return 403, {'error': 'Set up your authenticator app first.', 'need': 'totp'}
        return 200, GATED[act](db, u, body, now)
    except AuthError as e:
        return e.code, {'error': e.msg}
    except Fail as e:
        return e.code, {'error': e.msg}
    except (KeyError, ValueError, TypeError):
        if os.environ.get('ASHA_DEBUG'):
            raise
        return 400, {'error': 'bad request'}
