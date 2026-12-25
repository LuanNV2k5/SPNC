"""Persist student AI tutor chat exchanges per coding session."""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "a17c6f0b3d42"
down_revision: Union[str, Sequence[str], None] = "6a2c9e01d7f4"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "ai_chat_exchanges",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("session_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("student_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("question", sa.Text(), nullable=False),
        sa.Column("answer", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["session_id"], ["coding_sessions.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["student_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_ai_chat_exchanges_session_created", "ai_chat_exchanges", ["session_id", "created_at"])


def downgrade() -> None:
    op.drop_index("ix_ai_chat_exchanges_session_created", table_name="ai_chat_exchanges")
    op.drop_table("ai_chat_exchanges")
