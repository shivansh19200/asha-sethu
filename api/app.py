"""One serverless function for the whole care-team system: /api/app. Body: {"action": "house.save", ...}.
Logins use a signed token sent as 'Authorization: Bearer <token>'. Roles are enforced in _lib/actions.py.
Needs env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, AUTH_SECRET (32+ random characters)."""
import json, sys, os
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler
sys.path.insert(0, os.path.dirname(__file__))
try:
    from dotenv import load_dotenv
    load_dotenv()
except Exception:
    pass
from _lib.actions import dispatch
from _lib.store import get_db


def send(h, code, obj):
    h.send_response(code)
    h.send_header('Content-Type', 'application/json')
    h.send_header('Cache-Control', 'no-store')  # health data must not sit in a cache
    h.end_headers()
    h.wfile.write(json.dumps(obj, default=str).encode())


class handler(BaseHTTPRequestHandler):
    def do_POST(self):
        try:
            n = int(self.headers.get('Content-Length', 0))
            if n > 200_000:
                return send(self, 413, {'error': 'too large'})
            body = json.loads(self.rfile.read(n) or b'{}')
            if not isinstance(body, dict):
                raise ValueError
        except Exception:
            return send(self, 400, {'error': 'bad json'})
        token = (self.headers.get('Authorization') or '').removeprefix('Bearer ').strip() or None
        try:
            code, out = dispatch(get_db(), body, datetime.now(timezone.utc), token)
        except Exception:
            return send(self, 500, {'error': 'server error'})  # no details leaked to the caller
        return send(self, code, out)
