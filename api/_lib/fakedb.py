"""A small in-memory stand-in for the Supabase client. Used by tests and the dry-run seed script.
It supports only the calls the app makes: select, insert, update, delete, eq, neq, in_, lt, lte, gt, gte, is_, order, limit.
It is NOT a model of Postgres. Constraints that matter (unique columns) are declared per table."""
import copy, json, uuid
from datetime import datetime, timezone

UNIQUE = {
    'users': [['username']],
    'referrals': [['short_id']],
    'visits': [['client_id']],
    'places': [],
}
HAS_ID = {'users', 'places', 'houses', 'people', 'cases', 'referrals', 'referral_cards', 'outcomes', 'consents',
          'access_log', 'case_events', 'scheduled_visits'}


class Result:
    def __init__(self, data):
        self.data = data


class Query:
    def __init__(self, db, table):
        self.db, self.table = db, table
        self.op, self.payload, self.cols = 'select', None, '*'
        self.filters, self._order, self._limit = [], None, None

    # --- verbs
    def select(self, cols='*'):
        self.op, self.cols = 'select', cols
        return self

    def insert(self, rows):
        self.op, self.payload = 'insert', rows
        return self

    def update(self, changes):
        self.op, self.payload = 'update', changes
        return self

    def delete(self):
        self.op = 'delete'
        return self

    # --- filters
    def _f(self, col, test):
        self.filters.append((col, test))
        return self

    def eq(self, col, v): return self._f(col, lambda x: x == v)
    def neq(self, col, v): return self._f(col, lambda x: x != v)
    def in_(self, col, vs): return self._f(col, lambda x: x in list(vs))
    def lt(self, col, v): return self._f(col, lambda x: x is not None and str(x) < str(v))
    def lte(self, col, v): return self._f(col, lambda x: x is not None and str(x) <= str(v))
    def gt(self, col, v): return self._f(col, lambda x: x is not None and str(x) > str(v))
    def gte(self, col, v): return self._f(col, lambda x: x is not None and str(x) >= str(v))

    def is_(self, col, v):
        return self._f(col, (lambda x: x is None) if v == 'null' else (lambda x: x is v))

    def order(self, col, desc=False):
        self._order = (col, desc)
        return self

    def limit(self, n):
        self._limit = n
        return self

    def _match(self, row):
        return all(t(row.get(c)) for c, t in self.filters)

    def execute(self):
        rows = self.db.tables.setdefault(self.table, [])
        if self.op == 'insert':
            new = self.payload if isinstance(self.payload, list) else [self.payload]
            out = []
            for r in new:
                r = json.loads(json.dumps(r))  # must be plain JSON, like a real request
                if self.table in HAS_ID and 'id' not in r:
                    r['id'] = str(uuid.uuid4())
                if 'created_at' not in r:
                    r['created_at'] = datetime.now(timezone.utc).isoformat()
                for cols in UNIQUE.get(self.table, []):
                    key = [r.get(c) for c in cols]
                    if all(k is not None for k in key) and any([x.get(c) for c in cols] == key for x in rows):
                        raise Exception('23505 duplicate key value violates unique constraint')
                rows.append(r)
                out.append(copy.deepcopy(r))
            return Result(out)
        hit = [r for r in rows if self._match(r)]
        if self.op == 'update':
            for r in hit:
                r.update(json.loads(json.dumps(self.payload)))
            return Result(copy.deepcopy(hit))
        if self.op == 'delete':
            gone = [r for r in hit]
            self.db.tables[self.table] = [r for r in rows if r not in gone]
            return Result(copy.deepcopy(gone))
        out = copy.deepcopy(hit)
        if self._order:
            col, desc = self._order
            out.sort(key=lambda r: (r.get(col) is None, str(r.get(col))), reverse=desc)
        if self._limit is not None:
            out = out[: self._limit]
        return Result(out)


class FakeDB:
    def __init__(self):
        self.tables = {}

    def table(self, name):
        return Query(self, name)
