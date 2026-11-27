"""One place that hands out the database. Tests and the dry-run seed script replace it with FakeDB."""
import os

_override = None


def set_db(db):
    global _override
    _override = db


def get_db():
    if _override is not None:
        return _override
    from supabase import create_client
    return create_client(os.environ['SUPABASE_URL'], os.environ['SUPABASE_SERVICE_ROLE_KEY'])
