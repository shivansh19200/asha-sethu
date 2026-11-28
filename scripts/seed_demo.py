"""Demo data that goes through the SAME action layer the API uses (api/_lib/actions.dispatch), so demo rows are processed
exactly like real ones: same checks, same case rules, same consent step, same erase schedule.
Every row it makes carries demo = true, and demo users can be wiped without touching anything else.

  python scripts/seed_demo.py seed       (real database; needs SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, AUTH_SECRET)
  python scripts/seed_demo.py wipe       (deletes ONLY rows where demo is true)
  python scripts/seed_demo.py dry-run    (runs the whole seed on an in-memory fake; touches nothing)

Account passwords are random and written to scripts/.demo_accounts.json (owner-only file, git-ignored). Load each
authenticator secret into an authenticator app to sign in as the doctor, supervisor or admin.
The demo path network used for walking distances is made up (data/demo_paths.json) and is labelled 'demo map' in the app."""
import json, os, secrets, sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'api'))
try:
    from dotenv import load_dotenv
    load_dotenv()
except Exception:
    pass
from _lib import auth, actions as A
from _lib.fakedb import FakeDB
from _lib.store import get_db

NODES = {n['id']: n for n in json.loads((ROOT / 'data' / 'demo_paths.json').read_text())['nodes']}
HOUSES = [  # (house number, node it sits near, walk minutes or None)
    ('12', 'temple', None), ('14', 'well', None), ('9', 'school', 12), ('21', 'ford', None), ('3', 'hill', 25),
    ('17', 'tank', None), ('5', 'centre', None), ('30', None, None)]  # house 30 has no pin on purpose
OUT = ROOT / 'scripts' / '.demo_accounts.json'


class Seeder:
    def __init__(self, db, now):
        self.db, self.now, self.tok, self.accounts = db, now, {}, {}

    def call(self, who, action, at=None, **body):
        code, out = A.dispatch(self.db, {'action': action, **body}, at or self.now, self.tok.get(who))
        if code != 200:
            raise SystemExit(f'seed step failed: {action} -> {code} {out}')
        return out

    def user(self, who, creator, role, **kw):
        pw = secrets.token_urlsafe(12)
        self.call(creator, 'admin.create_user', username=who, role=role, password=pw, demo=True, **kw)
        code, out = A.dispatch(self.db, {'action': 'auth.login', 'username': who, 'password': pw, 'device_id': 'seed-device-' + who + '-0123456789'}, self.now)
        self.tok[who] = out['token']
        new = secrets.token_urlsafe(12)
        self.tok[who] = self.call(who, 'auth.change_password', old_password=pw, new_password=new)['token']
        acct = {'username': who, 'role': role, 'password': new}
        if role in auth.NEEDS_TOTP:
            s = self.call(who, 'auth.totp_start')['secret']
            self.call(who, 'auth.totp_confirm', code=auth.totp_at(s, self.now.timestamp()))
            acct['authenticator_secret'] = s
        self.accounts[who] = acct

    def run(self):
        db, now = self.db, self.now
        admin_pw = secrets.token_urlsafe(12)
        db.table('users').insert({'username': 'demo_admin', 'role': 'admin', 'password_hash': auth.hash_password(admin_pw), 'active': True, 'verified': True,
                                  'must_change': False, 'totp_confirmed': True, 'totp_secret': (s := auth.new_totp_secret()), 'token_version': 0, 'demo': True}).execute()
        self.accounts['demo_admin'] = {'username': 'demo_admin', 'role': 'admin', 'password': admin_pw, 'authenticator_secret': s}
        code, out = A.dispatch(db, {'action': 'auth.login', 'username': 'demo_admin', 'password': admin_pw, 'code': auth.totp_at(s, now.timestamp())}, now)
        if code != 200:
            raise SystemExit(f'seed: admin sign-in failed: {code} {out} (is AUTH_SECRET set to 32+ characters?)')
        self.tok['demo_admin'] = out['token']
        va = self.call('demo_admin', 'admin.create_place', name='Demo Village A', kind='village')['place']
        phc = self.call('demo_admin', 'admin.create_place', name='Demo PHC', kind='facility')['place']
        self.call('demo_admin', 'admin.set_setting', key='distance_provider', value='demo_paths')
        self.user('demo_sup', 'demo_admin', 'supervisor', display_name='Demo Supervisor', facility_id=phc['id'], place_id=va['id'])
        for n, ph in (('demo_asha1', '9000000001'), ('demo_asha2', '9000000002')):
            self.user(n, 'demo_sup', 'asha', display_name=n.replace('demo_', 'Demo ').title(), phone=ph, place_id=va['id'])
        self.call('demo_admin', 'admin.create_user', username='demo_doc', role='doctor', password=(dp := secrets.token_urlsafe(12)), display_name='Demo Doctor', demo=True)
        code, o = A.dispatch(db, {'action': 'auth.login', 'username': 'demo_doc', 'password': dp}, now)
        self.tok['demo_doc'] = o['token']
        np_ = secrets.token_urlsafe(12)
        self.tok['demo_doc'] = self.call('demo_doc', 'auth.change_password', old_password=dp, new_password=np_)['token']
        ts = self.call('demo_doc', 'auth.totp_start')['secret']
        self.call('demo_doc', 'auth.totp_confirm', code=auth.totp_at(ts, now.timestamp()))
        self.accounts['demo_doc'] = {'username': 'demo_doc', 'role': 'doctor', 'password': np_, 'authenticator_secret': ts}
        did = db.table('users').select('id').eq('username', 'demo_doc').execute().data[0]['id']
        self.call('demo_admin', 'admin.verify_doctor', user_id=did, reg_no='DEMO-0000', reg_council='Demo council (made up)', facility_id=phc['id'])

        # ---- houses, people, visits for demo_asha1 (through the same actions the phone uses)
        import uuid
        hid = {}
        for no, node, walk in HOUSES:
            hid[no] = str(uuid.uuid4())
            pin = {'lat': NODES[node]['lat'] + 0.0001, 'lon': NODES[node]['lon'] + 0.0001} if node else None
            self.call('demo_asha1', 'house.save', id=hid[no], house_no=no, **({'pin': pin} if pin else {}), **({'walk_minutes': walk} if walk else {}))
        pid = {}

        def person(no, kind, age, unit):
            p = str(uuid.uuid4())
            extra = {}
            if kind == 'newborn' and unit == 'days':   # birth date from the age, so scheduled visits show up in the demo
                extra = {'birth_date': (self.now + timedelta(hours=5, minutes=30) - timedelta(days=age)).date().isoformat(), 'delivery_place': 'institution' if age % 2 else 'home'}
            self.call('demo_asha1', 'person.add', id=p, house_id=hid[no], kind=kind, age_value=age, age_unit=unit, **extra)
            pid[(no, kind)] = p
            return p

        def visit(who, p, cid, level, signs, vtype, ago_h, done=True):
            return self.call(who, 'visit.save', at=now - timedelta(hours=ago_h), client_id=cid, person_id=p, level=level, signs=signs, checklist_done=done, visit_type=vtype)

        def consent_for(who):
            n = self.call(who, 'consent.notice', lang='en')['notice']
            return {'method': 'tap', 'lang': 'en', 'notice_version': n['version'], 'notice_hash': n['hash'], 'evidence': {'given_by': 'mother', 'adult_declared': True}}

        a, a1 = 'demo_asha1', 'demo_asha1'
        # 1. Red newborn, referred with a name, doctor saw and treated, case closed
        p = person('12', 'newborn', 5, 'days'); visit(a, p, 'demo-v1', 'RED', ['nb_fever'], 'new', 110)
        r = self.call(a, 'referral.create', at=now - timedelta(hours=109), visit_client_id='demo-v1', share_identity=True, name='Demo Baby One', consent=consent_for(a))
        self.call('demo_doc', 'doctor.outcome', at=now - timedelta(hours=100), short_id=r['short_id'], status='seen_treated')
        # 2. Red newborn, 3 days ago, no follow-up yet: OVERDUE (supervisor sees it); referral sent without a name
        p = person('14', 'newborn', 9, 'days'); visit(a, p, 'demo-v2', 'RED', ['nb_fever', 'nb_not_feeding'], 'new', 80)
        self.call(a, 'referral.create', at=now - timedelta(hours=79), visit_client_id='demo-v2', share_identity=False)
        # 3. Amber mother, 4 days ago: OVERDUE, with a nudge from the supervisor
        p = person('9', 'mother', 24, 'years'); visit(a, p, 'demo-v3', 'AMBER', ['m_headache'], 'new', 100)
        code = self.db.table('cases').select('code').eq('person_id', p).execute().data[0]['code']
        self.call('demo_sup', 'supervisor.nudge', at=now - timedelta(hours=20), case_code=code, preset='please_visit_today')
        # 4. Red mother today: not yet due, referral waiting for the doctor
        p = person('21', 'mother', 28, 'years'); visit(a, p, 'demo-v4', 'RED', ['m_vision', 'm_headache'], 'new', 3)
        self.call(a, 'referral.create', at=now - timedelta(hours=2), visit_client_id='demo-v4', share_identity=True, name='Demo Mother Four', consent=consent_for(a))
        # 5. Amber newborn, then a Green follow-up: case closed by a real visit
        p = person('3', 'newborn', 12, 'days'); visit(a, p, 'demo-v5', 'AMBER', ['nb_cord'], 'new', 60)
        visit(a, p, 'demo-v6', 'GREEN', [], 'followup', 30)
        # 6. Healthy visits (Green, no case) and a house with no pin
        person('17', 'mother', 22, 'years'); person('5', 'newborn', 40, 'days'); person('30', 'mother', 31, 'years')
        visit(a, pid[('17', 'mother')], 'demo-v7', 'GREEN', [], 'new', 15)
        # A second ASHA with one open Amber case (so reassign has somewhere to go)
        h2 = str(uuid.uuid4()); self.call('demo_asha2', 'house.save', id=h2, house_no='2', pin={'lat': NODES['centre']['lat'] - 0.0004, 'lon': NODES['centre']['lon'] + 0.0004})
        p2 = str(uuid.uuid4()); self.call('demo_asha2', 'person.add', id=p2, house_id=h2, kind='newborn', age_value=20, age_unit='days')
        visit('demo_asha2', p2, 'demo-v8', 'AMBER', ['nb_cord'], 'new', 70)
        # leave ASHA phones unbound so the operator's own phone can register on first sign-in
        db.table('users').update({'device_hash': None}).eq('demo', True).eq('role', 'asha').execute()
        return self.accounts


def seed(db, now=None):
    s = Seeder(db, now or datetime.now(timezone.utc))
    return s.run()


def wipe(db):
    """Deletes only demo rows. Order respects links between tables."""
    def ids(t, **flt):
        q = db.table(t).select('id')
        for k, v in flt.items():
            q = q.eq(k, v)
        return [r['id'] for r in q.execute().data]
    refs = ids('referrals', demo=True)
    cases = ids('cases', demo=True)
    n = {}
    for t, col, vals in (('referral_cards', 'referral_id', refs), ('outcomes', 'referral_id', refs), ('consents', 'referral_id', refs)):
        n[t] = sum(len(db.table(t).delete().eq(col, v).execute().data) for v in vals)
    n['referrals'] = len(db.table('referrals').delete().eq('demo', True).execute().data)
    n['case_events'] = sum(len(db.table('case_events').delete().eq('case_id', c).execute().data) for c in cases)
    for t in ('scheduled_visits', 'cases', 'visits', 'people', 'houses', 'access_log', 'users', 'places'):
        n[t] = len(db.table(t).delete().eq('demo', True).execute().data)
    return n


def main(argv):
    if argv == ['dry-run']:
        os.environ.setdefault('AUTH_SECRET', secrets.token_urlsafe(48))  # throwaway, for this dry run only
        db = FakeDB()
        acc = seed(db)
        print('dry run ok on an in-memory fake. rows:', {t: len(r) for t, r in db.tables.items()})
        print('accounts that would be created:', ', '.join(acc))
        print('wipe removes:', wipe(db))
        return
    if argv == ['seed']:
        acc = seed(get_db())
        OUT.write_text(json.dumps(acc, indent=2))
        os.chmod(OUT, 0o600)
        return print(f'seeded. accounts and authenticator secrets are in {OUT} (keep it private)')
    if argv == ['wipe']:
        return print('wiped demo rows:', wipe(get_db()))
    print(__doc__)


if __name__ == '__main__':
    main(sys.argv[1:])
