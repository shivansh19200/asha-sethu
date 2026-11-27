"""Tests for the care system (logins, roles, cases, consent, referrals, erasure, supervisor view).
They run against an in-memory fake database, because the real Supabase is not reachable from the build machine."""
import os
os.environ['AUTH_SECRET'] = 'x' * 48
os.environ['ASHA_DEBUG'] = '1'
from datetime import datetime, timezone, timedelta
import pytest
from _lib import auth, consent, distance, rules_cases as rc, retention, actions as A
from _lib.fakedb import FakeDB

NOW = datetime(2026, 11, 27, 10, 0, tzinfo=timezone.utc)
PW = 'correct horse battery'
DEV = 'device-id-0123456789abcdef'
H1, H2, P1, P2 = ('11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222',
                  '33333333-3333-4333-8333-333333333333', '44444444-4444-4444-8444-444444444444')


class World:
    def __init__(self):
        self.db = FakeDB()
        self.t = NOW
        self.tokens = {}

    def call(self, who, action, **body):
        tok = self.tokens.get(who)
        if tok:  # tests move the clock forward by days: keep the same user logged in at the new time
            uid = auth._unb64(tok.split('.')[0])
            import json
            u = self.db.table('users').select('*').eq('id', json.loads(uid)['uid']).execute().data[0]
            tok = auth.make_token(u, self.t)
        return A.dispatch(self.db, {'action': action, **body}, self.t, tok)

    def ok(self, who, action, **body):
        code, out = self.call(who, action, **body)
        assert code == 200, (action, code, out)
        return out

    def login(self, who, username, **extra):
        code, out = A.dispatch(self.db, {'action': 'auth.login', 'username': username, 'password': PW, **extra}, self.t)
        assert code == 200, out
        self.tokens[who] = out['token']
        return out

    def ready(self, who, username):
        """Takes a freshly created account through the first-login steps (new password, authenticator, login with code)."""
        extra = {'device_id': DEV + username} if who.startswith('asha') else {}
        self.login(who, username, **extra)
        new = PW + '!'
        out = self.ok(who, 'auth.change_password', old_password=PW, new_password=new)
        self.tokens[who] = out['token']
        u = self.db.table('users').select('*').eq('username', username).execute().data[0]
        if u['role'] in auth.NEEDS_TOTP:
            s = self.ok(who, 'auth.totp_start')['secret']
            self.ok(who, 'auth.totp_confirm', code=auth.totp_at(s, self.t.timestamp()))
        return new


@pytest.fixture
def w():
    w = World()
    db = w.db
    db.table('users').insert({'username': 'root', 'role': 'admin', 'password_hash': auth.hash_password(PW), 'active': True, 'verified': True,
                              'must_change': False, 'totp_confirmed': True, 'totp_secret': auth.new_totp_secret(), 'token_version': 0}).execute()
    root = db.table('users').select('*').eq('username', 'root').execute().data[0]
    w.root_secret = root['totp_secret']
    w.login('admin', 'root', code=auth.totp_at(root['totp_secret'], NOW.timestamp()))
    w.vil = w.ok('admin', 'admin.create_place', name='Demo Village A', kind='village')['place']
    w.phc = w.ok('admin', 'admin.create_place', name='Demo PHC', kind='facility')['place']
    w.ok('admin', 'admin.create_user', username='sup1', role='supervisor', password=PW, facility_id=w.phc['id'], place_id=w.vil['id'])
    w.ready('sup', 'sup1')
    for n in ('asha1', 'asha2'):
        w.ok('sup', 'admin.create_user', username=n, role='asha', password=PW, display_name=n.title(), phone='9876543210', place_id=w.vil['id'])
        w.ready(n if n == 'asha1' else 'asha2', n)
    w.ok('admin', 'admin.create_user', username='doc1', role='doctor', password=PW)
    w.ready('doc', 'doc1')
    w.doc_id = db.table('users').select('*').eq('username', 'doc1').execute().data[0]['id']
    return w


def make_case(w, who='asha1', house=H1, person=P1, level='RED', signs=('nb_fever',), vtype='new', cid='v1', **kw):
    if not w.db.table('houses').select('id').eq('id', house).execute().data:
        w.ok(who, 'house.save', id=house, house_no='12', pin={'lat': 15.4905, 'lon': 73.8305})
        w.ok(who, 'person.add', id=person, house_id=house, kind='newborn', age_value=5, age_unit='days')
    return w.ok(who, 'visit.save', client_id=cid, person_id=person, level=level, signs=list(signs), checklist_done=True, visit_type=vtype, **kw)


# ---------------- passwords, tokens, TOTP ----------------
def test_password_policy_follows_nist_shape():
    assert auth.check_policy('short', second_factor=True)
    assert auth.check_policy('1234567890123', second_factor=False)       # under 15 alone
    assert auth.check_policy('abcdefghijklmno', second_factor=False) is None   # 15 characters alone is accepted
    assert auth.check_policy('Tr0ub4dor&3', second_factor=True) is None   # no composition rules, 8+ is enough with a second factor
    assert auth.check_policy('password', second_factor=True)              # blocklist
    assert auth.check_policy('aaaaaaaaaaaa', second_factor=True)          # one repeated character


def test_hash_is_salted_and_verifies():
    a, b = auth.hash_password(PW), auth.hash_password(PW)
    assert a != b and auth.verify_password(PW, a) and not auth.verify_password(PW + 'x', a)
    assert PW not in a


def test_token_signed_expires_and_tamper_fails():
    u = {'id': 'u1', 'role': 'asha', 'token_version': 0}
    t = auth.make_token(u, NOW)
    assert auth.read_token(t, NOW)['uid'] == 'u1'
    with pytest.raises(auth.AuthError):
        auth.read_token(t, NOW + timedelta(hours=13))
    body, sig = t.split('.')
    with pytest.raises(auth.AuthError):
        auth.read_token(body + '.' + sig[:-2] + 'AA', NOW)


def test_totp_matches_rfc6238_vector():
    assert auth.totp_at('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 59) == '287082'
    s = auth.new_totp_secret()
    assert auth.verify_totp(s, auth.totp_at(s, NOW.timestamp()), NOW)
    assert not auth.verify_totp(s, '1234567', NOW)                          # wrong length can never match
    assert not auth.verify_totp(s, auth.totp_at(s, NOW.timestamp() + 300), NOW)  # a code from 5 minutes later is outside the window


# ---------------- login rules ----------------
def test_wrong_password_locks_after_five_tries(w):
    for _ in range(5):
        code, _ = A.dispatch(w.db, {'action': 'auth.login', 'username': 'asha1', 'password': 'nope nope nope', 'device_id': DEV + 'asha1'}, NOW)
        assert code == 401
    code, out = A.dispatch(w.db, {'action': 'auth.login', 'username': 'asha1', 'password': PW + '!', 'device_id': DEV + 'asha1'}, NOW)
    assert code == 429
    code, _ = A.dispatch(w.db, {'action': 'auth.login', 'username': 'asha1', 'password': PW + '!', 'device_id': DEV + 'asha1'}, NOW + timedelta(minutes=16))
    assert code == 200


def test_unknown_user_and_wrong_password_look_the_same(w):
    c1, o1 = A.dispatch(w.db, {'action': 'auth.login', 'username': 'nobody', 'password': 'whatever whatever'}, NOW)
    c2, o2 = A.dispatch(w.db, {'action': 'auth.login', 'username': 'asha1', 'password': 'whatever whatever', 'device_id': DEV}, NOW)
    assert (c1, o1) == (c2, o2)


def test_asha_is_bound_to_her_phone(w):
    code, out = A.dispatch(w.db, {'action': 'auth.login', 'username': 'asha1', 'password': PW + '!', 'device_id': 'another-phone-0123456789abc'}, NOW)
    assert code == 403 and 'registered phone' in out['error']
    # supervisor resets the phone; the next login binds the new one
    uid = w.db.table('users').select('*').eq('username', 'asha1').execute().data[0]['id']
    w.ok('sup', 'admin.reset_user', user_id=uid, password=PW + '?', reset_phone=True)
    code, _ = A.dispatch(w.db, {'action': 'auth.login', 'username': 'asha1', 'password': PW + '?', 'device_id': 'another-phone-0123456789abc'}, NOW)
    assert code == 200


def test_doctor_needs_authenticator_code_once_enrolled(w):
    code, _ = A.dispatch(w.db, {'action': 'auth.login', 'username': 'doc1', 'password': PW + '!'}, NOW)
    assert code == 401   # no code
    u = w.db.table('users').select('*').eq('username', 'doc1').execute().data[0]
    code, _ = A.dispatch(w.db, {'action': 'auth.login', 'username': 'doc1', 'password': PW + '!', 'code': auth.totp_at(u['totp_secret'], NOW.timestamp())}, NOW)
    assert code == 200


def test_new_account_must_change_password_and_enrol_before_anything_else(w):
    w.ok('admin', 'admin.create_user', username='doc9', role='doctor', password=PW)
    w.login('d9', 'doc9')
    code, out = w.call('d9', 'doctor.inbox')
    assert code == 403 and out['need'] == 'change_password'
    w.tokens['d9'] = w.ok('d9', 'auth.change_password', old_password=PW, new_password=PW + '!')['token']
    code, out = w.call('d9', 'doctor.inbox')
    assert code == 403 and out['need'] == 'totp'


def test_password_change_ends_old_sessions(w):
    old = w.tokens['asha1']
    w.ok('asha1', 'auth.change_password', old_password=PW + '!', new_password=PW + '#')
    code, _ = A.dispatch(w.db, {'action': 'auth.me'}, NOW, old)
    assert code == 401


def test_no_token_no_access(w):
    code, _ = A.dispatch(w.db, {'action': 'house.list'}, NOW)
    assert code == 401


# ---------------- roles are enforced on the server ----------------
@pytest.mark.parametrize('who,action', [
    ('asha1', 'doctor.inbox'), ('asha1', 'supervisor.exceptions'), ('asha1', 'admin.set_setting'), ('asha1', 'admin.create_user'),
    ('sup', 'house.list'), ('sup', 'doctor.inbox'), ('sup', 'admin.set_setting'), ('doc', 'house.list'), ('doc', 'supervisor.exceptions'),
    ('doc', 'visit.save'), ('admin', 'house.list'), ('admin', 'doctor.inbox')])
def test_wrong_role_is_refused(w, who, action):
    code, out = w.call(who, action)
    assert code == 403, (who, action, out)


def test_supervisor_can_only_create_ashas(w):
    code, _ = w.call('sup', 'admin.create_user', username='docx', role='doctor', password=PW)
    assert code == 403


def test_supervisor_cannot_reset_someone_elses_asha(w):
    w.ok('admin', 'admin.create_user', username='sup2', role='supervisor', password=PW)
    w.ready('sup2', 'sup2')
    uid = w.db.table('users').select('*').eq('username', 'asha1').execute().data[0]['id']
    code, _ = w.call('sup2', 'admin.reset_user', user_id=uid, password=PW + '?')
    assert code == 403


def test_asha_cannot_touch_another_ashas_house(w):
    w.ok('asha1', 'house.save', id=H1, house_no='5')
    code, _ = w.call('asha2', 'house.save', id=H1, house_no='hijack')
    assert code == 403
    code, _ = w.call('asha2', 'person.add', id=P1, house_id=H1, kind='mother')
    assert code == 403
    code, _ = w.call('asha2', 'family.export', house_id=H1)
    assert code == 403


# ---------------- visits and cases ----------------
def test_server_can_raise_but_never_lower_a_level(w):
    r = make_case(w, level='GREEN', signs=('nb_fever',))
    assert r['level'] in ('RED', 'AMBER') and r['floor_raised'] is True
    assert r['case'] is not None


def test_red_visit_opens_case_due_in_one_day_and_amber_two(w):
    r = make_case(w)
    due = rc.parse(w.db.table('cases').select('*').execute().data[0]['due_at'])
    assert due == NOW + timedelta(days=1) and r['case']['state'] == 'open'


def test_same_visit_sent_twice_changes_nothing(w):
    make_case(w)
    r = w.ok('asha1', 'visit.save', client_id='v1', person_id=P1, level='RED', signs=['nb_fever'], checklist_done=True)
    assert r['duplicate'] and len(w.db.table('visits').select('id').execute().data) == 1 and len(w.db.table('cases').select('id').execute().data) == 1


def test_green_followup_closes_case_but_green_new_visit_does_not(w):
    make_case(w)
    r = w.ok('asha1', 'visit.save', client_id='v2', person_id=P1, level='GREEN', signs=[], checklist_done=True, visit_type='new')
    assert r['case']['state'] != 'closed'
    r = w.ok('asha1', 'visit.save', client_id='v3', person_id=P1, level='GREEN', signs=[], checklist_done=True, visit_type='followup')
    assert r['case']['closed_reason'] == 'green_followup'
    assert w.db.table('cases').select('*').execute().data[0]['state'] == 'closed'


def test_unsure_never_closes_a_case(w):
    make_case(w)
    w.ok('asha1', 'visit.save', client_id='v2', person_id=P1, level='UNSURE', signs=[], visit_type='followup')
    assert w.db.table('cases').select('*').execute().data[0]['state'] == 'open'


def test_escalated_is_worked_out_not_stored(w):
    make_case(w)
    c = w.db.table('cases').select('*').execute().data[0]
    assert rc.case_state(c, NOW) == 'open'
    assert rc.case_state(c, NOW + timedelta(days=2)) == 'escalated'
    assert c['state'] == 'open'


def test_case_rules_pure():
    assert rc.apply_visit(None, 'AMBER', 'new', NOW)[0] == 'open'
    assert rc.apply_visit({'level': 'RED'}, 'AMBER', 'new', NOW)[1]['level'] == 'RED'      # a new visit never lowers
    assert rc.apply_visit({'level': 'RED'}, 'AMBER', 'followup', NOW)[1]['level'] == 'AMBER'  # a follow-up reassesses
    assert rc.apply_visit(None, 'GREEN', 'followup', NOW)[0] == 'none'


# ---------------- consent and referrals ----------------
def consent_body(w, who='asha1', **over):
    n = w.ok(who, 'consent.notice', lang='en')['notice']
    b = {'method': 'tap', 'lang': 'en', 'notice_version': n['version'], 'notice_hash': n['hash'], 'evidence': {'given_by': 'mother', 'adult_declared': True}}
    b.update(over)
    return b


def case_id(w):
    return w.db.table('cases').select('*').execute().data[0]['id']


def test_notice_is_itemised_and_labelled_partial(w):
    r = w.ok('asha1', 'consent.notice', lang='en')
    assert 'erased 7 days' in r['notice']['text'] and 'ASHA' in r['notice']['text'] and 'not verify' in r['label']
    hi = w.ok('asha1', 'consent.notice', lang='hi')
    assert hi['notice']['lang'] == 'hi' and '7' in hi['notice']['text']


def test_cannot_share_identity_without_consent(w):
    make_case(w)
    code, _ = w.call('asha1', 'referral.create', case_id=case_id(w), share_identity=True, name='Meena')
    assert code == 403
    assert w.db.table('referrals').select('id').execute().data == []


def test_consent_stores_method_strength_and_exact_words(w):
    make_case(w)
    r = w.ok('asha1', 'referral.create', case_id=case_id(w), share_identity=True, name='Meena', consent=consent_body(w))
    c = w.db.table('consents').select('*').execute().data[0]
    assert c['method'] == 'tap' and c['strength'] == 'notice_only' and 'erased 7 days' in c['notice_text'] and c['facts']['given_by'] == 'mother'
    assert r['consent_strength'] == 'notice_only'


def test_tap_needs_an_adult_declaration(w):
    make_case(w)
    code, out = w.call('asha1', 'referral.create', case_id=case_id(w), share_identity=True, name='Meena',
                       consent=consent_body(w, evidence={'given_by': 'mother', 'adult_declared': False}))
    assert code == 400 and 'adult' in out['error'] and w.db.table('referrals').select('id').execute().data == []


def test_stale_notice_is_rejected(w):
    make_case(w)
    code, _ = w.call('asha1', 'referral.create', case_id=case_id(w), share_identity=True, name='Meena', consent=consent_body(w, notice_hash='old'))
    assert code == 400


def test_new_verifier_can_be_added_without_editing_consent_module(w):
    """Open for extension, closed for modification: a DigiLocker-like verifier is a new class and one register() call."""
    @consent.register
    class FakeToken(consent.Verifier):
        method, strength = 'fake_token', 'verified_token'
        def check(self, evidence):
            if evidence.get('token') != 'ok':
                raise ValueError('token not valid')
            return {'token_checked': True}
    try:
        make_case(w)
        w.ok('admin', 'admin.set_setting', key='min_consent_strength', value='verified_token')
        code, out = w.call('asha1', 'referral.create', case_id=case_id(w), share_identity=True, name='Meena', consent=consent_body(w))
        assert code == 403 and 'not strong enough' in out['error']     # tap no longer enough once the state asks for more
        assert w.db.table('referrals').select('id').execute().data == [] and w.db.table('consents').select('id').execute().data == []
        r = w.ok('asha1', 'referral.create', case_id=case_id(w), share_identity=True, name='Meena', consent=consent_body(w, method='fake_token', evidence={'token': 'ok'}))
        assert r['consent_strength'] == 'verified_token'
    finally:
        consent.VERIFIERS.pop('fake_token', None)


def test_referral_without_name_needs_no_consent_and_holds_no_identity(w):
    make_case(w)
    r = w.ok('asha1', 'referral.create', case_id=case_id(w), share_identity=False)
    card = w.db.table('referral_cards').select('*').execute().data[0]
    assert r['identity_shared'] is False and card['name'] is None and card['house_text'] is None and card['asha_phone'] is None and card['age_text'] == '5 days'


def test_only_the_owning_asha_can_refer_an_open_case(w):
    make_case(w)
    code, _ = w.call('asha2', 'referral.create', case_id=case_id(w), share_identity=False)
    assert code == 403


# ---------------- doctor ----------------
def refer(w, share=True):
    make_case(w)
    body = dict(case_id=case_id(w), share_identity=share)
    if share:
        body.update(name='Meena', consent=consent_body(w))
    return w.ok('asha1', 'referral.create', **body)['short_id']


def verify_doc(w):
    w.ok('admin', 'admin.verify_doctor', user_id=w.doc_id, reg_no='GMC-1234', reg_council='Goa Medical Council', facility_id=w.phc['id'])
    # Facility on ASHA: she was created before facility set on supervisor? make sure she has one.
    w.db.table('users').update({'facility_id': w.phc['id']}).eq('role', 'asha').execute()


def test_unverified_doctor_is_blocked(w):
    code, out = w.call('doc', 'doctor.inbox')
    assert code == 403 and 'verification' in out['error']


def test_doctor_sees_only_their_facility_and_marks_received(w):
    verify_doc(w)
    w.db.table('users').update({'facility_id': w.phc['id']}).eq('role', 'asha').execute()
    sid = refer(w)
    items = w.ok('doc', 'doctor.inbox')['items']
    assert items[0]['short_id'] == sid and not items[0]['received']
    o = w.ok('doc', 'doctor.open', short_id=sid)
    assert o['card']['name'] == 'Meena' and o['view_only'] is True and o['card']['asha_phone'] == '9876543210'
    assert w.ok('asha1', 'referral.status', short_id=sid)['received'] is True
    other = w.ok('admin', 'admin.create_place', name='Other PHC', kind='facility')['place']
    w.db.table('users').update({'facility_id': other['id']}).eq('id', w.doc_id).execute()
    assert w.ok('doc', 'doctor.inbox')['items'] == []
    assert w.call('doc', 'doctor.open', short_id=sid)[0] == 404


def test_outcome_is_status_only_and_closing_outcome_closes_case_and_schedules_erase(w):
    verify_doc(w)
    sid = refer(w)
    assert w.call('doc', 'doctor.outcome', short_id=sid, status='Prescribed paracetamol 500mg')[0] == 400   # no free text or prescribing
    r = w.ok('doc', 'doctor.outcome', short_id=sid, status='seen_treated')
    assert r['case_closed'] is True
    assert w.db.table('cases').select('*').execute().data[0]['closed_reason'] == 'doctor_outcome:seen_treated'
    card = w.db.table('referral_cards').select('*').execute().data[0]
    assert rc.parse(card['erase_after']) == NOW + timedelta(days=7)
    assert w.ok('asha1', 'referral.status', short_id=sid)['outcome'] == 'Seen and treated'


def test_non_closing_outcome_keeps_case_open(w):
    verify_doc(w)
    sid = refer(w)
    r = w.ok('doc', 'doctor.outcome', short_id=sid, status='advised_in_person')
    assert r['case_closed'] is False and w.db.table('cases').select('*').execute().data[0]['state'] == 'open'


# ---------------- erasing ----------------
def test_card_erased_after_n_days_and_n_is_a_setting(w):
    verify_doc(w)
    sid = refer(w)
    w.ok('admin', 'admin.set_setting', key='erase_days', value=3)
    w.ok('doc', 'doctor.outcome', short_id=sid, status='no_action_needed')
    assert w.ok('admin', 'admin.sweep')['erased'] == 0
    w.t = NOW + timedelta(days=2)
    assert w.ok('admin', 'admin.sweep')['erased'] == 0
    w.t = NOW + timedelta(days=3, minutes=1)
    assert w.ok('admin', 'admin.sweep')['erased'] == 1
    card = w.db.table('referral_cards').select('*').execute().data[0]
    assert card['name'] is None and card['house_text'] is None and card['asha_phone'] is None and card['village'] is None and card['erased_at']
    assert w.ok('doc', 'doctor.open', short_id=sid)['card']['erased'] is True
    assert w.db.table('visits').select('id').execute().data   # the clinical record (no names) stays


def test_hard_limit_erases_card_of_a_case_never_closed(w):
    refer(w)
    w.t = NOW + timedelta(days=59)
    assert w.ok('admin', 'admin.sweep')['erased'] == 0
    w.t = NOW + timedelta(days=61)
    assert w.ok('admin', 'admin.sweep')['erased'] == 1


def test_only_an_admin_can_change_settings_and_values_are_checked(w):
    assert w.call('admin', 'admin.set_setting', key='erase_days', value=0)[0] == 400
    assert w.call('admin', 'admin.set_setting', key='erase_days', value='7')[0] == 400
    assert w.call('admin', 'admin.set_setting', key='nope', value=1)[0] == 400
    assert w.call('admin', 'admin.set_setting', key='distance_provider', value='made_up')[0] == 400


def test_delete_family_clears_everything_but_keeps_the_log_without_names(w):
    verify_doc(w)
    sid = refer(w)
    w.ok('doc', 'doctor.outcome', short_id=sid, status='seen_treated')
    n = w.ok('asha1', 'family.delete', house_id=H1, confirm=True)['deleted']
    assert n['cases'] == 1 and n['referrals'] == 1 and n['people'] == 1 and n['visits'] == 1
    for t in ('houses', 'people', 'visits', 'cases', 'case_events', 'referrals', 'referral_cards', 'outcomes', 'consents'):
        assert w.db.table(t).select('*').execute().data == [], t
    log = w.db.table('access_log').select('*').execute().data
    assert any(l['action'] == 'family.delete' for l in log) and any(l['action'] == 'doctor.outcome' for l in log)
    assert 'Meena' not in str(log)


def test_delete_needs_confirmation_and_ownership(w):
    make_case(w)
    assert w.call('asha1', 'family.delete', house_id=H1)[0] == 400
    assert w.call('asha2', 'family.delete', house_id=H1, confirm=True)[0] == 403


def test_export_has_no_names(w):
    refer(w)
    ex = w.ok('asha1', 'family.export', house_id=H1)
    assert 'Meena' not in str(ex) and ex['consents'][0]['method'] == 'tap' and ex['people'][0]['kind'] == 'newborn'


def test_access_log_refuses_names_phones_and_signs(w):
    from _lib import audit
    for k in ('name', 'phone', 'signs', 'lat'):
        with pytest.raises(ValueError):
            audit.record(w.db, None, 'x', meta={k: 'v'})
    refer(w)
    assert 'Meena' not in str(w.db.table('access_log').select('*').execute().data) and '9876543210' not in str(w.db.table('access_log').select('*').execute().data)


# ---------------- supervisor ----------------
def test_supervisor_sees_only_overdue_cases_of_own_ashas_with_allowed_fields(w):
    make_case(w)                                         # asha1, RED, due in 1 day
    make_case(w, who='asha2', house=H2, person=P2, cid='v9')
    w.db.table('users').update({'supervisor_id': 'someone-else'}).eq('username', 'asha2').execute()
    assert w.ok('sup', 'supervisor.exceptions')['items'] == []          # nothing overdue yet
    w.t = NOW + timedelta(days=2)
    out = w.ok('sup', 'supervisor.exceptions')
    assert len(out['items']) == 1
    it = out['items'][0]
    assert set(it) <= set(A.SUPERVISOR_VIEW_FIELDS), set(it) - set(A.SUPERVISOR_VIEW_FIELDS)
    assert it['house_no'] == '12' and it['pin']['lat'] == 15.4905 and it['level'] == 'RED' and it['overdue_hours'] == 24 and it['visit_type'] == 'new'
    assert 'name' not in str(it) and 'nb_fever' not in str(it)


def test_supervisor_view_is_logged_and_shown_to_the_asha(w):
    make_case(w)
    w.t = NOW + timedelta(days=2)
    w.ok('sup', 'supervisor.exceptions')
    w.ok('sup', 'supervisor.exceptions')
    v = w.ok('asha1', 'asha.supervisor_view')
    assert v['views_last_30_days'] == 2 and v['fields'] == A.SUPERVISOR_VIEW_FIELDS and 'names' in v['never']


def test_nudge_reassign_joint_visit(w):
    make_case(w)
    w.t = NOW + timedelta(days=2)
    code = w.db.table('cases').select('*').execute().data[0]['code']
    w.ok('sup', 'supervisor.nudge', case_code=code, preset='please_visit_today')
    assert w.call('sup', 'supervisor.nudge', case_code=code, preset='free text insult')[0] == 400
    w.ok('sup', 'supervisor.joint_visit', case_code=code, when='2026-11-30')
    mine = w.ok('asha1', 'case.mine')['cases'][0]
    assert {e['kind'] for e in mine['events']} >= {'nudge', 'joint_visit'} and mine['state'] == 'escalated'
    a2 = w.db.table('users').select('*').eq('username', 'asha2').execute().data[0]['id']
    w.ok('sup', 'supervisor.reassign', case_code=code, to_asha_id=a2)
    assert w.ok('asha1', 'case.mine')['cases'] == [] and w.ok('asha2', 'case.mine')['cases'][0]['code'] == code
    assert w.call('sup', 'supervisor.reassign', case_code=code, to_asha_id='not-mine')[0] == 400


def test_supervisor_cannot_act_on_cases_outside_their_cluster(w):
    make_case(w)
    code = w.db.table('cases').select('*').execute().data[0]['code']
    w.ok('admin', 'admin.create_user', username='sup2', role='supervisor', password=PW)
    w.ready('sup2', 'sup2')
    assert w.call('sup2', 'supervisor.nudge', case_code=code, preset='need_help')[0] == 404


def test_no_ranking_or_per_asha_counts_exist():
    assert not [a for a in A.GATED if 'rank' in a or 'score' in a or 'performance' in a]


# ---------------- distance ----------------
def test_demo_paths_are_never_shorter_than_straight_line_and_are_labelled():
    a, b = (15.4925, 73.8290), (15.4870, 73.8335)    # school -> tank, only reachable through the centre
    s, d = distance.get('straight_line').between(a, b), distance.get('demo_paths').between(a, b)
    assert d['metres'] >= s['metres'] and d['label'] == 'demo map' and s['label'] == 'approx. straight line'


def test_houses_without_pin_go_last_and_asha_minutes_win(w):
    w.ok('asha1', 'house.save', id=H1, house_no='1', pin={'lat': 15.4905, 'lon': 73.8305}, walk_minutes=20)
    w.ok('asha1', 'house.save', id=H2, house_no='2')
    out = w.ok('asha1', 'distance.list', here={'lat': 15.4900, 'lon': 73.8300})
    assert [h['house_no'] for h in out['houses']] == ['1', '2'] and out['houses'][0]['distance']['minutes'] == 20 and out['houses'][1]['distance'] is None
    assert out['label'] == 'approx. straight line'
    w.ok('admin', 'admin.set_setting', key='distance_provider', value='demo_paths')
    assert w.ok('asha1', 'distance.list', here={'lat': 15.4900, 'lon': 73.8300})['label'] == 'demo map'


def test_current_position_is_not_saved_anywhere(w):
    w.ok('asha1', 'house.save', id=H1, house_no='1', pin={'lat': 15.4905, 'lon': 73.8305})
    w.ok('asha1', 'distance.list', here={'lat': 11.1111, 'lon': 22.2222})
    assert '11.1111' not in str(w.db.tables) and '22.2222' not in str(w.db.tables)


def test_pin_is_per_house_and_people_have_no_location(w):
    make_case(w)
    assert 'lat' not in w.db.table('people').select('*').execute().data[0]


def test_bad_pin_is_rejected(w):
    assert w.call('asha1', 'house.save', id=H1, house_no='1', pin={'lat': 123, 'lon': 0})[0] == 400


def test_houses_work_offline_with_phone_made_ids_and_resend_is_harmless(w):
    for _ in range(2):
        w.ok('asha1', 'house.save', id=H1, house_no='1')
        w.ok('asha1', 'person.add', id=P1, house_id=H1, kind='mother')
    assert len(w.db.table('houses').select('id').execute().data) == 1 and len(w.db.table('people').select('id').execute().data) == 1
    assert w.call('asha1', 'house.save', id='not-a-uuid', house_no='1')[0] == 400


def test_no_names_in_server_tables_except_referral_cards(w):
    verify_doc(w)
    refer(w)
    for t, rows in w.db.tables.items():
        if t in ('referral_cards', 'consents'):
            continue
        assert 'Meena' not in str(rows), t


def test_referral_can_name_the_visit_instead_of_the_case_id(w):
    """The phone queue sends visit.save then referral.create; the case id is not known to the phone when offline."""
    make_case(w)
    r = w.ok('asha1', 'referral.create', visit_client_id='v1', share_identity=False)
    assert len(r['short_id']) == 6
    assert w.call('asha2', 'referral.create', visit_client_id='v1', share_identity=False)[0] == 403
    assert w.call('asha1', 'referral.create', visit_client_id='nope', share_identity=False)[0] == 400


# ---------------- closing the loop on a due case (case.result) and house history ----------------
def cid_of(w):
    return w.db.table('cases').select('*').execute().data[0]['id']


def test_could_not_go_needs_a_reason_and_moves_the_date_once(w):
    make_case(w)
    c = cid_of(w)
    w.t = NOW + timedelta(days=2)       # overdue
    code, _ = w.call('asha1', 'case.result', case_id=c, result='could_not_go')
    assert code == 400
    r = w.ok('asha1', 'case.result', case_id=c, result='could_not_go', reason='not_home')
    assert r['next'] == 'rescheduled' and r['missed'] == 1
    assert rc.case_state(w.db.table('cases').select('*').execute().data[0], w.t) == 'open'   # no longer overdue


def test_second_miss_does_not_move_the_date_and_supervisor_sees_it(w):
    make_case(w)
    c = cid_of(w)
    w.t = NOW + timedelta(days=2)
    w.ok('asha1', 'case.result', case_id=c, result='could_not_go', reason='too_far')
    w.t = w.t + timedelta(days=2)
    r = w.ok('asha1', 'case.result', case_id=c, result='could_not_go', reason='other')
    assert r['next'] == 'supervisor' and r['missed'] == 2
    items = w.ok('sup', 'supervisor.exceptions')['items']
    assert len(items) == 1 and items[0]['missed_visits'] == 2
    assert set(items[0]) <= set(A.SUPERVISOR_VIEW_FIELDS)


def test_a_visit_resets_the_missed_count(w):
    make_case(w)
    c = cid_of(w)
    w.t = NOW + timedelta(days=2)
    w.ok('asha1', 'case.result', case_id=c, result='could_not_go', reason='other')
    w.t = w.t + timedelta(minutes=5)
    w.ok('asha1', 'case.result', case_id=c, result='reached')
    assert A.missed_count(w.db, c) == 0


def test_hospital_closes_the_case_and_schedules_erasure(w):
    make_case(w)
    c = cid_of(w)
    r = w.ok('asha1', 'case.result', case_id=c, result='hospital')
    assert r['next'] == 'done'
    row = w.db.table('cases').select('*').execute().data[0]
    assert row['state'] == 'closed' and row['closed_reason'] == 'went_to_hospital'
    code, _ = w.call('asha1', 'case.result', case_id=c, result='reached')
    assert code == 409


def test_case_result_is_only_for_the_owning_asha(w):
    make_case(w)
    c = cid_of(w)
    code, _ = w.call('asha2', 'case.result', case_id=c, result='hospital')
    assert code == 404
    code, _ = w.call('doc', 'case.result', case_id=c, result='hospital')
    assert code == 403
    code, _ = w.call('asha1', 'case.result', case_id=c, result='teleport')
    assert code == 400


def test_new_due_is_limited_to_a_week(w):
    make_case(w)
    c = cid_of(w)
    code, _ = w.call('asha1', 'case.result', case_id=c, result='could_not_go', reason='other', new_due=(w.t + timedelta(days=9)).isoformat())
    assert code == 400
    r = w.ok('asha1', 'case.result', case_id=c, result='could_not_go', reason='other', new_due=(w.t + timedelta(days=3)).isoformat())
    assert rc.parse(r['case']['due_at']) == w.t + timedelta(days=3)


def test_house_history_lists_visits_newest_first_for_that_house_only(w):
    make_case(w)
    w.ok('asha1', 'visit.save', client_id='v2', person_id=P1, level='AMBER', signs=['nb_fever'], checklist_done=True, visit_type='followup')
    w.ok('asha1', 'house.save', id=H2, house_no='7')
    w.ok('asha1', 'person.add', id=P2, house_id=H2, kind='mother', age_value=25, age_unit='years')
    w.ok('asha1', 'visit.save', client_id='v9', person_id=P2, level='GREEN', signs=[], checklist_done=True)
    h = w.ok('asha1', 'house.history', house_id=H1)
    assert [v['id'] for v in h['visits']] == ['v2', 'v1'] and all(v['person_code'] for v in h['visits'])
    code, _ = w.call('asha2', 'house.history', house_id=H1)
    assert code in (403, 404)
