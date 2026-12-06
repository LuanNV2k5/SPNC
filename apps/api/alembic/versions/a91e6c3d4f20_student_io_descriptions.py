"""Allow student input/output descriptions before and during coding."""
from alembic import op
import sqlalchemy as sa


revision = "a91e6c3d4f20"
down_revision = "f15a9c1d0701"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "problems",
        sa.Column("require_io_explanation", sa.Boolean(), server_default=sa.false(), nullable=False),
    )
    op.add_column(
        "coding_sessions",
        sa.Column("student_input_description", sa.Text(), server_default="", nullable=False),
    )
    op.add_column(
        "coding_sessions",
        sa.Column("student_output_description", sa.Text(), server_default="", nullable=False),
    )


def downgrade():
    op.drop_column("coding_sessions", "student_output_description")
    op.drop_column("coding_sessions", "student_input_description")
    op.drop_column("problems", "require_io_explanation")
