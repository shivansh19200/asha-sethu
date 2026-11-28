"""Scheduled home visits for a newborn. Pure logic, no database.
From the project documents (Revised HBNC Operational Guidelines 2014; HBYC Operational Guidelines 2018):
  HBNC, institutional delivery: days 3, 7, 14, 21, 28, 42.   HBNC, home delivery: days 1, 3, 7, 14, 21, 28, 42.
  HBYC: months 3, 6, 9, 12, 15.
NOT from a guideline (product choices): SLOT_EARLY_DAYS, the 7-day limit on moving a missed visit, and the rule that a
second miss does not move the date."""
from datetime import date, timedelta, timezone

IST = timedelta(hours=5, minutes=30)
HBNC_INSTITUTION = (3, 7, 14, 21, 28, 42)
HBNC_HOME = (1, 3, 7, 14, 21, 28, 42)
HBYC_MONTHS = (3, 6, 9, 12, 15)
SLOT_EARLY_DAYS = 2   # a visit up to 2 days before the due date still counts for that slot (product choice)
PLACES = ('institution', 'home')


def today_ist(now):
    return (now.astimezone(timezone.utc) + IST).date()


def add_months(d, n):
    y, m = divmod(d.month - 1 + n, 12)
    y += d.year
    m += 1
    last = [31, 29 if y % 4 == 0 and (y % 100 or y % 400 == 0) else 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]
    return date(y, m, min(d.day, last))


def slots_for(birth, place, today):
    """Slots not yet in the past. Visits already past at the time of adding are not invented as 'overdue'."""
    days = HBNC_HOME if place == 'home' else HBNC_INSTITUTION
    out = [{'kind': 'hbnc', 'label': f'hbnc_d{d}', 'due_on': (birth + timedelta(days=d)).isoformat()} for d in days]
    out += [{'kind': 'hbyc', 'label': f'hbyc_m{m}', 'due_on': add_months(birth, m).isoformat()} for m in HBYC_MONTHS]
    return [s for s in out if s['due_on'] >= today.isoformat()]
