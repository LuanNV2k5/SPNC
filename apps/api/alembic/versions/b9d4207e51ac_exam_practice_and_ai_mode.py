"""Add practice/exam mode and practice-only AI permission."""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "b9d4207e51ac"
down_revision: Union[str, Sequence[str], None] = "ea62d3f1904b"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("exams", sa.Column("mode", sa.String(length=16), nullable=False, server_default="EXAM"))
    op.add_column("exams", sa.Column("ai_assistance_enabled", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.create_check_constraint("ck_exam_mode_valid", "exams", "mode IN ('PRACTICE', 'EXAM')")
    op.create_check_constraint("ck_exam_ai_practice_only", "exams", "mode = 'PRACTICE' OR ai_assistance_enabled = false")


def downgrade() -> None:
    op.drop_constraint("ck_exam_ai_practice_only", "exams", type_="check")
    op.drop_constraint("ck_exam_mode_valid", "exams", type_="check")
    op.drop_column("exams", "ai_assistance_enabled")
    op.drop_column("exams", "mode")
