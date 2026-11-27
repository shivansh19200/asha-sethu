"""Local test server: the real API handlers on http://localhost:3001 backed by a SEEDED IN-MEMORY database (no Supabase).
For development and browser tests only. Accounts are written to the path in $FAKE_ACCOUNTS (default /tmp/fake_accounts.json)."""
import json, os, secrets, sys
from http.server import HTTPServer
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'api'))
os.environ.setdefault('AUTH_SECRET', secrets.token_urlsafe(48))
import seed_demo
from _lib import store
from _lib.fakedb import FakeDB

db = FakeDB()
store.set_db(db)
acc = seed_demo.seed(db)
Path(os.environ.get('FAKE_ACCOUNTS', '/tmp/fake_accounts.json')).write_text(json.dumps(acc))
import dev
print('fake-backed API on http://localhost:3001', flush=True)
HTTPServer(('', 3001), dev.Router).serve_forever()
