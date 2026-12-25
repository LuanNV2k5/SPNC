"""Add class assignment settings for teacher task view.

Revision ID: c84d2e6f901a
Revises: b72a4d91c620
Create Date: 2026-12-19
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "c84d2e6f901a"
down_revision: Union[str, Sequence[str], None] = "b72a4d91c620"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("problem_class_publications", sa.Column("due_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("problem_class_publications", sa.Column("points_possible", sa.Integer(), server_default="10", nullable=False))
    op.add_column("problem_class_publications", sa.Column("prevent_paste", sa.Boolean(), server_default=sa.false(), nullable=False))
    op.add_column("problem_class_publications", sa.Column("fullscreen_required", sa.Boolean(), server_default=sa.false(), nullable=False))
    op.add_column("problem_class_publications", sa.Column("allow_failed_submission", sa.Boolean(), server_default=sa.true(), nullable=False))
    op.add_column("problem_class_publications", sa.Column("allow_submit_without_run", sa.Boolean(), server_default=sa.true(), nullable=False))
    op.create_check_constraint("ck_problem_class_publications_points_possible", "problem_class_publications", "points_possible >= 1 AND points_possible <= 1000")
    op.add_column("coding_sessions", sa.Column("assignment_class_id", sa.UUID(), nullable=True))
    op.create_foreign_key("fk_coding_sessions_assignment_class_id_classes", "coding_sessions", "classes", ["assignment_class_id"], ["id"], ondelete="SET NULL")
    op.create_index("ix_coding_sessions_assignment_class_id", "coding_sessions", ["assignment_class_id"])


def downgrade() -> None:
    op.drop_index("ix_coding_sessions_assignment_class_id", table_name="coding_sessions")
    op.drop_constraint("fk_coding_sessions_assignment_class_id_classes", "coding_sessions", type_="foreignkey")
    op.drop_column("coding_sessions", "assignment_class_id")
    op.drop_constraint("ck_problem_class_publications_points_possible", "problem_class_publications", type_="check")
    op.drop_column("problem_class_publications", "allow_submit_without_run")
    op.drop_column("problem_class_publications", "allow_failed_submission")
    op.drop_column("problem_class_publications", "fullscreen_required")
    op.drop_column("problem_class_publications", "prevent_paste")
    op.drop_column("problem_class_publications", "points_possible")
    op.drop_column("problem_class_publications", "due_at")
