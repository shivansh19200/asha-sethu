"""The access log: who did what, when. Codes only. It never holds a name, a phone number or a sign.
It is kept separate from family data, so 'delete this family' leaves it alone."""
BANNED_KEYS = {'name', 'phone', 'asha_phone', 'house_text', 'signs', 'address', 'lat', 'lon', 'password'}


def record(db, user, action, subject=None, meta=None, now=None):
    meta = meta or {}
    bad = BANNED_KEYS & {str(k).lower() for k in meta}
    if bad:
        raise ValueError(f'access log must not hold: {sorted(bad)}')
    db.table('access_log').insert({
        'at': now.isoformat() if now else None, 'actor_id': user['id'] if user else None,
        'actor_role': user['role'] if user else None, 'action': action, 'subject': subject, 'meta': meta,
        'demo': bool(user and user.get('demo'))}).execute()
