"""Case rules in plain code (no database). A case is one person's open problem that needs a follow-up.
States saved in the database: open, closed. 'escalated' is NEVER saved: it is worked out from the due date every time,
so it cannot go stale.
Follow-up due days (Red 1, Amber 2) are a PRODUCT CHOICE with no guideline source, and stricter than the HBYC card.
They live in settings so the state can change them without a code change."""
import re
from datetime import datetime, timedelta

DEFAULT_DUE_DAYS = {'RED': 1, 'AMBER': 2}
CLOSING_OUTCOMES = ('seen_treated', 'admitted', 'no_action_needed')
OPEN_OUTCOMES = ('advised_in_person', 'could_not_reach_family')
OUTCOMES = CLOSING_OUTCOMES + OPEN_OUTCOMES
OUTCOME_TEXT = {'seen_treated': 'Seen and treated', 'admitted': 'Admitted', 'no_action_needed': 'No action needed',
                'advised_in_person': 'Advised an in-person visit', 'could_not_reach_family': 'Could not reach the family'}
RANK = {'GREEN': 0, 'UNSURE': 1, 'AMBER': 2, 'RED': 3}


def parse(ts):
    if isinstance(ts, datetime):
        return ts
    return datetime.fromisoformat(re.sub(r'(\.\d+)', lambda m: m.group(1)[:7], str(ts)).replace('Z', '+00:00'))


def due_at(level, when, due_days=None):
    d = (due_days or DEFAULT_DUE_DAYS).get(level)
    return (when + timedelta(days=d)).isoformat() if d else None


def case_state(case, now):
    """'closed', 'escalated' (open and past its due time) or 'open'."""
    if case.get('state') == 'closed':
        return 'closed'
    if case.get('due_at') and now > parse(case['due_at']):
        return 'escalated'
    return 'open'


def overdue_hours(case, now):
    if case.get('state') == 'closed' or not case.get('due_at'):
        return 0
    return max(0, int((now - parse(case['due_at'])).total_seconds() // 3600))


def apply_visit(open_case, level, visit_type, now, due_days=None):
    """Decides what a saved visit does to the person's case. Returns ('open', fields) | ('update', fields) | ('close', fields) | ('none', {}).
    - Red/Amber visit, no open case: open one. With an open case: new visit never lowers it, a follow-up visit reassesses it.
    - Green follow-up visit on an open case: close it. A Green 'new' visit does not close anything.
    - Unsure never opens or closes a case."""
    if level in ('RED', 'AMBER'):
        if not open_case:
            return 'open', {'level': level, 'due_at': due_at(level, now, due_days)}
        new_level = level if visit_type == 'followup' else max(level, open_case['level'], key=RANK.get)
        return 'update', {'level': new_level, 'due_at': due_at(new_level, now, due_days)}
    if level == 'GREEN' and open_case and visit_type == 'followup':
        return 'close', {'state': 'closed', 'closed_at': now.isoformat(), 'closed_reason': 'green_followup'}
    return 'none', {}
