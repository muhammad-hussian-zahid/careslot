"""Turn on row level security so Supabase's public API roles cannot read or change any table.

There are deliberately no policies: only the API uses this database, and it connects as the table owner,
which row level security does not restrict. Every new table needs the same statement in its own migration.
"""
from alembic import op

revision = "0003_row_level_security"
down_revision = "0002_hardening"
branch_labels = None
depends_on = None

TABLES = (
    "alembic_version",
    "appointment_events",
    "appointments",
    "doctor_profiles",
    "idempotency_records",
    "refresh_tokens",
    "specialties",
    "time_off",
    "users",
    "weekly_availability_rules",
)


def upgrade() -> None:
    # Fail quickly instead of queueing behind a long transaction and blocking the site.
    op.execute("SET LOCAL lock_timeout = '5s'")
    for table in TABLES:
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    for table in TABLES:
        op.execute(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY")
