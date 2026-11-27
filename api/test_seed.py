"""The demo seed must produce data that behaves like real data, and the wipe must remove only demo rows."""
import os, sys
os.environ['AUTH_SECRET'] = 'y' * 48
from datetime import datetime, timezone, timedelta
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'scripts'))
import seed_demo
from _lib import auth, actions as A
from _lib.fakedb import FakeDB

NOW = datetime(2026, 11, 27, 10, 0, tzinfo=timezone.utc)


def seeded():
    db = FakeDB()
    acc = seed_demo.seed(db, NOW)
    return db, acc


def login(db, acc, who):
    a = acc[who]
    body = {'action': 'auth.login', 'username': who, 'password': a['password']}
    if 'authenticator_secret' in a:
        body['code'] = auth.totp_at(a['authenticator_secret'], NOW.timestamp())
    if a['role'] == 'asha':
        body['device_id'] = 'operator-phone-0123456789abcdef'
    code, out = A.dispatch(db, body, NOW)
    assert code == 200, out
    return out['token']


def test_every_row_is_flagged_demo_and_wipe_removes_all_of_it():
    db, acc = seeded()
    for t in ('users', 'houses', 'people', 'cases', 'visits', 'referrals', 'access_log', 'places'):
        assert db.tables[t] and all(r.get('demo') for r in db.tables[t]), t
    seed_demo.wipe(db)
    for t, rows in db.tables.items():
        if t != 'settings':
            assert rows == [], t


def test_wipe_leaves_real_rows_alone():
    db, acc = seeded()
    db.table('places').insert({'name': 'Real Village', 'kind': 'village', 'demo': False}).execute()
    db.table('houses').insert({'id': 'h-real', 'code': 'REAL', 'asha_id': 'x', 'house_no': '1', 'demo': False}).execute()
    seed_demo.wipe(db)
    assert [p['name'] for p in db.tables['places']] == ['Real Village'] and len(db.tables['houses']) == 1


def test_seeded_supervisor_sees_overdue_cases_and_doctor_sees_referrals():
    db, acc = seeded()
    sup = A.dispatch(db, {'action': 'supervisor.exceptions'}, NOW, login(db, acc, 'demo_sup'))[1]
    assert len(sup['items']) == 3 and {i['level'] for i in sup['items']} == {'RED', 'AMBER'}   # asha1: two overdue, asha2: one
    doc = A.dispatch(db, {'action': 'doctor.inbox'}, NOW, login(db, acc, 'demo_doc'))[1]
    assert [i['level'] for i in doc['items']][:1] == ['RED'] and len(doc['items']) == 2   # the treated one is closed out of the inbox


def test_seeded_asha_has_houses_distance_list_and_a_house_without_pin():
    db, acc = seeded()
    t = login(db, acc, 'demo_asha1')
    d = A.dispatch(db, {'action': 'distance.list', 'here': {'lat': 15.49, 'lon': 73.83}}, NOW, t)[1]
    assert d['label'] == 'demo map' and d['houses'][-1]['house_no'] == '30' and d['houses'][-1]['distance'] is None
    cases = A.dispatch(db, {'action': 'case.mine'}, NOW, t)[1]['cases']
    assert [c['level'] for c in cases][0] == 'RED' and any(c['state'] == 'escalated' for c in cases)
    assert any(e['kind'] == 'nudge' for c in cases for e in c['events'])


def test_seed_names_only_in_demo_cards_and_nothing_else():
    db, acc = seeded()
    for t, rows in db.tables.items():
        if t not in ('referral_cards', 'consents'):
            assert 'Demo Baby One' not in str(rows) and 'Demo Mother Four' not in str(rows), t
    assert any(c['name'] == 'Demo Mother Four' for c in db.tables['referral_cards'])


def test_seeded_asha_phones_are_unbound_so_the_operators_phone_can_register():
    db, acc = seeded()
    assert all(u.get('device_hash') is None for u in db.tables['users'] if u['role'] == 'asha')
    login(db, acc, 'demo_asha1')
