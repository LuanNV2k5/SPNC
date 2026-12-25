"""Exam focus observation log."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql
revision = "b72a4d91c620"
down_revision = "a91e6c3d4f20"
branch_labels = None
depends_on = None
def upgrade():
    op.add_column("exam_participations", sa.Column("focus_events", postgresql.JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")))
def downgrade():
    op.drop_column("exam_participations", "focus_events")
