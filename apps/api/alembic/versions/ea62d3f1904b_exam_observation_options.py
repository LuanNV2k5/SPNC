"""Allow teachers to configure exam fullscreen and focus observation."""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "ea62d3f1904b"
down_revision: Union[str, Sequence[str], None] = "d923a2f14c5b"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("exams", sa.Column("fullscreen_required", sa.Boolean(), nullable=False, server_default=sa.true()))
    op.add_column("exams", sa.Column("observe_focus_events", sa.Boolean(), nullable=False, server_default=sa.true()))


def downgrade() -> None:
    op.drop_column("exams", "observe_focus_events")
    op.drop_column("exams", "fullscreen_required")
