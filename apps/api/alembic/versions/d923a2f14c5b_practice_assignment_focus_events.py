"""Store fullscreen and window focus events for class practice assignments.

Revision ID: d923a2f14c5b
Revises: c84d2e6f901a
Create Date: 2026-12-19
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "d923a2f14c5b"
down_revision: Union[str, Sequence[str], None] = "c84d2e6f901a"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("coding_sessions", sa.Column("focus_events", postgresql.JSONB(), server_default=sa.text("'[]'::jsonb"), nullable=False))


def downgrade() -> None:
    op.drop_column("coding_sessions", "focus_events")
