"""Include run-button clicks in the activity outbox."""
from alembic import op

revision = "f15a9c1d0701"
down_revision = "ed47b20a9123"
branch_labels = None
depends_on = None


def _set_trigger(events):
    op.execute(f"""
        CREATE OR REPLACE FUNCTION trg_trace_events_enqueue_outbox()
        RETURNS TRIGGER AS $$
        BEGIN
            IF NEW.event_type IN ({events}) THEN
                INSERT INTO trace_signal_outbox (session_id, event_id, event_type, sequence_number, server_timestamp)
                VALUES (NEW.session_id, NEW.id, NEW.event_type, NEW.sequence_number, NEW.server_timestamp)
                ON CONFLICT (event_id) DO NOTHING;
            END IF;
            RETURN NEW;
        END;
        $$ LANGUAGE plpgsql;
    """)


def upgrade():
    _set_trigger("'EDITOR_CHANGED', 'RUN_CLICKED', 'RUN_REQUESTED', 'SUBMISSION_CREATED'")


def downgrade():
    _set_trigger("'EDITOR_CHANGED', 'RUN_REQUESTED', 'SUBMISSION_CREATED'")
