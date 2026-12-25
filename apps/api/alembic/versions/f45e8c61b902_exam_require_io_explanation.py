"""Add exam-level required student I/O explanation setting."""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "f45e8c61b902"
down_revision: Union[str, Sequence[str], None] = "b9d4207e51ac"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("exams", sa.Column("require_io_explanation", sa.Boolean(), nullable=False, server_default=sa.false()))


def downgrade() -> None:
    op.drop_column("exams", "require_io_explanation")
