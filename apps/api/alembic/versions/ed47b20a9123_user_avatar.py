"""Add an optional account avatar."""
from alembic import op
import sqlalchemy as sa

revision = "ed47b20a9123"
down_revision = "d4f8b2c6e017"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("users", sa.Column("avatar_data", sa.Text(), nullable=True))


def downgrade():
    op.drop_column("users", "avatar_data")
