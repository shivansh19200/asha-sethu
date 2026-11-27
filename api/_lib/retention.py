"""Erasing referral cards (name, age, house, village, ASHA phone). The visit and case records have no names and stay.
When a case closes, its cards are set to be erased N days later (N is a setting, default 7).
A hard limit (default 60 days from creation) stops a card living forever if a case is never closed. 60 is my own number.
The access log is not touched."""
from datetime import timedelta
from . import audit
from .rules_cases import parse

CARD_FIELDS_ERASED = {'name': None, 'age_text': None, 'house_text': None, 'village': None, 'asha_phone': None}


def schedule_erase(db, case_id, closed_at, erase_days):
    refs = db.table('referrals').select('id').eq('case_id', case_id).execute().data
    when = (parse(closed_at) + timedelta(days=erase_days)).isoformat()
    for r in refs:
        for c in db.table('referral_cards').select('*').eq('referral_id', r['id']).execute().data:
            if c.get('erased_at'):
                continue
            hard = c.get('hard_erase_at')
            db.table('referral_cards').update({'erase_after': min(when, str(hard)) if hard else when}).eq('id', c['id']).execute()


def sweep(db, now, actor=None):
    cards = db.table('referral_cards').select('*').is_('erased_at', 'null').execute().data
    n = 0
    for c in cards:
        due = [x for x in (c.get('erase_after'), c.get('hard_erase_at')) if x]
        if due and min(parse(x) for x in due) <= now:
            db.table('referral_cards').update({**CARD_FIELDS_ERASED, 'erased_at': now.isoformat()}).eq('id', c['id']).execute()
            n += 1
    if n:
        audit.record(db, actor, 'retention.erase', meta={'cards': n}, now=now)
    return n
