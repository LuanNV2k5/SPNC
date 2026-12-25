"""Add exam-level paste restriction."""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "6a2c9e01d7f4"
down_revision: Union[str, Sequence[str], None] = "f45e8c61b902"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("exams", sa.Column("prevent_paste", sa.Boolean(), nullable=False, server_default=sa.false()))


def downgrade() -> None:
    op.drop_column("exams", "prevent_paste")
