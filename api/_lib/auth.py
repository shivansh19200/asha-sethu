"""Logins. Standard library only.
- Passwords: salted scrypt hashes, never stored or logged in plain text.
- Rules follow NIST SP 800-63B-4 as read from the project copy: 15+ characters when a password is used alone,
  8+ when there is a second factor, no composition rules, no forced rotation, a blocklist, and attempt limits.
- ASHA: password + her registered phone (the phone binds on first login after the supervisor sets her up).
  Whether a registered phone counts as a NIST second factor is UNVERIFIED.
- Doctor, supervisor, admin: password + authenticator-app code (TOTP, RFC 6238).
- Tokens are signed (HMAC-SHA256) and expire. A password change or reset invalidates older tokens."""
import base64, hashlib, hmac, json, os, secrets, struct, time
from datetime import timedelta

ROLES = ('asha', 'doctor', 'supervisor', 'admin')
NEEDS_TOTP = ('doctor', 'supervisor', 'admin')
MIN_LEN_ALONE, MIN_LEN_2FA = 15, 8
MAX_FAILS, LOCK_MINUTES = 5, 15
TOKEN_HOURS = {'asha': 12, 'doctor': 8, 'supervisor': 8, 'admin': 4}
# A tiny blocklist for the prototype. A real deployment must check against a large breached-password list.
BLOCKLIST = {'password', 'password1', '12345678', '123456789', '1234567890', 'qwertyui', 'qwerty123', 'iloveyou',
             'abcd1234', 'asdfghjk', 'welcome1', 'letmein1', 'passw0rd', 'aaaaaaaa', 'asha1234', 'ashasethu',
             '11111111', '00000000', 'admin123', 'changeme'}


class AuthError(Exception):
    def __init__(self, msg, code=401):
        super().__init__(msg)
        self.msg, self.code = msg, code


def _b64(b): return base64.urlsafe_b64encode(b).decode().rstrip('=')
def _unb64(s): return base64.urlsafe_b64decode(s + '=' * (-len(s) % 4))


# ---------- passwords ----------
def check_policy(password, username='', second_factor=True):
    pw = str(password or '')
    need = MIN_LEN_2FA if second_factor else MIN_LEN_ALONE
    if len(pw) < need:
        return f'Password must be at least {need} characters.'
    if len(pw) > 128:
        return 'Password is too long (max 128).'
    low = pw.lower()
    if low in BLOCKLIST or len(set(pw)) < 3:
        return 'That password is too common. Choose another.'
    if username and username.lower() in low:
        return 'Password must not contain the username.'
    return None


def hash_password(password):
    salt = secrets.token_bytes(16)
    n, r, p = 2 ** 14, 8, 1
    h = hashlib.scrypt(password.encode(), salt=salt, n=n, r=r, p=p, dklen=32)
    return f'scrypt${n}${r}${p}${_b64(salt)}${_b64(h)}'


def verify_password(password, stored):
    try:
        _, n, r, p, salt, h = stored.split('$')
        calc = hashlib.scrypt(str(password).encode(), salt=_unb64(salt), n=int(n), r=int(r), p=int(p), dklen=32)
        return hmac.compare_digest(calc, _unb64(h))
    except Exception:
        return False


# ---------- tokens ----------
def secret():
    s = os.environ.get('AUTH_SECRET', '')
    if len(s) < 32:
        raise AuthError('AUTH_SECRET is not set (needs 32+ characters)', 500)
    return s.encode()


def make_token(user, now):
    exp = int((now + timedelta(hours=TOKEN_HOURS.get(user['role'], 8))).timestamp())
    body = _b64(json.dumps({'uid': user['id'], 'role': user['role'], 'tv': user.get('token_version', 0), 'exp': exp}).encode())
    sig = _b64(hmac.new(secret(), body.encode(), hashlib.sha256).digest())
    return f'{body}.{sig}'


def read_token(token, now):
    try:
        body, sig = str(token).split('.')
        want = _b64(hmac.new(secret(), body.encode(), hashlib.sha256).digest())
        if not hmac.compare_digest(sig, want):
            raise ValueError
        data = json.loads(_unb64(body))
    except AuthError:
        raise
    except Exception:
        raise AuthError('Please log in again.')
    if data.get('exp', 0) < int(now.timestamp()):
        raise AuthError('Session expired. Please log in again.')
    return data


# ---------- TOTP (RFC 6238, SHA-1, 6 digits, 30 s) ----------
def new_totp_secret():
    return base64.b32encode(secrets.token_bytes(20)).decode().rstrip('=')


def totp_at(secret_b32, t):
    key = base64.b32decode(secret_b32 + '=' * (-len(secret_b32) % 8))
    mac = hmac.new(key, struct.pack('>Q', int(t // 30)), hashlib.sha1).digest()
    o = mac[-1] & 15
    return f'{(struct.unpack(">I", mac[o:o + 4])[0] & 0x7fffffff) % 10 ** 6:06d}'


def verify_totp(secret_b32, code, now):
    code = str(code or '').strip().replace(' ', '')
    t = now.timestamp()
    return any(hmac.compare_digest(totp_at(secret_b32, t + d * 30), code) for d in (-1, 0, 1))


def totp_uri(username, secret_b32):
    return f'otpauth://totp/AshaSethu:{username}?secret={secret_b32}&issuer=AshaSethu'


def device_hash(device_id):
    return hashlib.sha256(str(device_id).encode()).hexdigest()


# ---------- login ----------
def login(db, body, now):
    """Returns (token, user). Wrong details always give the same message, so it does not reveal which part was wrong."""
    bad = AuthError('Wrong username, password or code.')
    username = str(body.get('username', '')).strip().lower()[:64]
    rows = db.table('users').select('*').eq('username', username).execute().data
    if not rows or not rows[0].get('active', True):
        hash_password('x')  # similar time either way
        raise bad
    u = rows[0]
    if u.get('locked_until') and str(u['locked_until']) > now.isoformat():
        raise AuthError('Too many tries. Try again in a few minutes.', 429)

    def fail():
        n = (u.get('failed_attempts') or 0) + 1
        ch = {'failed_attempts': n}
        if n >= MAX_FAILS:
            ch = {'failed_attempts': 0, 'locked_until': (now + timedelta(minutes=LOCK_MINUTES)).isoformat()}
        db.table('users').update(ch).eq('id', u['id']).execute()
        raise bad

    if not verify_password(body.get('password', ''), u['password_hash']):
        fail()
    if u['role'] in NEEDS_TOTP:
        if not u.get('totp_confirmed'):
            pass  # first login: the user must enrol an authenticator before anything else (see me/enrol flow)
        elif not verify_totp(u['totp_secret'], body.get('code'), now):
            fail()
    if u['role'] == 'asha':
        dev = body.get('device_id')
        if not dev or len(str(dev)) < 16:
            raise AuthError('This phone is not recognised. Open the app on your registered phone.')
        dh = device_hash(dev)
        if u.get('device_hash') is None:
            db.table('users').update({'device_hash': dh}).eq('id', u['id']).execute()
            u['device_hash'] = dh
        elif not hmac.compare_digest(u['device_hash'], dh):
            raise AuthError('This is not your registered phone. Ask your supervisor to reset it.', 403)
    db.table('users').update({'failed_attempts': 0, 'locked_until': None}).eq('id', u['id']).execute()
    return make_token(u, now), u


def user_from_token(db, token, now):
    data = read_token(token, now)
    rows = db.table('users').select('*').eq('id', data['uid']).execute().data
    if not rows or not rows[0].get('active', True) or rows[0].get('token_version', 0) != data.get('tv'):
        raise AuthError('Please log in again.')
    return rows[0]


def public_user(u):
    return {k: u.get(k) for k in ('id', 'username', 'role', 'display_name', 'place_id', 'facility_id', 'verified', 'demo')} | {
        'must_change': bool(u.get('must_change')), 'totp_needed': u['role'] in NEEDS_TOTP and not u.get('totp_confirmed')}


TEMP_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'   # no look-alike characters (l, 1, i, o, 0)


def generate_temp_password(n=12):
    """A random one-time password for a new or reset account. Shown once to whoever creates it; the person must change it at first login."""
    while True:
        pw = ''.join(secrets.choice(TEMP_ALPHABET) for _ in range(n))
        if check_policy(pw, second_factor=True) is None:
            return pw
