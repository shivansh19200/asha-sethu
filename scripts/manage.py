"""Server-side admin tool. Run on a trusted machine with SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and AUTH_SECRET set.
  python scripts/manage.py create-admin <username>      (asks for the password; it is not echoed or stored in plain text)
  python scripts/manage.py sweep                        (erase referral cards that are due; run daily from a scheduler)
There is deliberately no public 'create the first admin' endpoint."""
import getpass, os, sys
from datetime import datetime, timezone
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'api'))
try:
    from dotenv import load_dotenv
    load_dotenv()
except Exception:
    pass
from _lib import auth, retention
from _lib.store import get_db


def main(argv):
    db = get_db()
    if argv[:1] == ['create-admin'] and len(argv) == 2:
        name = argv[1].strip().lower()
        pw = getpass.getpass('Password (8+ chars; you will set up an authenticator on first login): ')
        err = auth.check_policy(pw, name, second_factor=True)
        if err:
            return print(err)
        db.table('users').insert({'username': name, 'role': 'admin', 'password_hash': auth.hash_password(pw), 'must_change': False,
                                  'active': True, 'verified': True, 'token_version': 0, 'failed_attempts': 0, 'totp_confirmed': False}).execute()
        return print('admin created')
    if argv == ['sweep']:
        return print('erased cards:', retention.sweep(db, datetime.now(timezone.utc)))
    print(__doc__)


if __name__ == '__main__':
    main(sys.argv[1:])
