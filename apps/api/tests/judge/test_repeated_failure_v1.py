from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from uuid import uuid4

import pytest

from app.services.judge.signals import evaluate_repeated_failure


class RunsDB:
    def __init__(self, runs):
        self.runs = runs  # Newest first, as returned by the query.

    def scalars(self, _statement):
        return iter(self.runs)


def run(verdict, offset, status="COMPLETED"):
    return SimpleNamespace(id=uuid4(), snapshot_id=uuid4(), status=status, verdict=verdict,
                           created_at=datetime(2026, 1, 1, tzinfo=timezone.utc) + timedelta(seconds=offset))


def session():
    return SimpleNamespace(id=uuid4(), student_id=uuid4(), problem_id=uuid4())


def test_counts_entire_streak_of_different_failures_and_deduplicates():
    runs = [run("RUNTIME_ERROR", 4), run("COMPILE_ERROR", 3), run("TIME_LIMIT_EXCEEDED", 2),
            run("RUNTIME_ERROR", 1), run("ACCEPTED", 0)]
    first = evaluate_repeated_failure(session(), RunsDB(runs))
    assert first is not None
    assert first.evidence["failed_count"] == 4
    assert first.evidence["verdicts"] == ["RUNTIME_ERROR", "TIME_LIMIT_EXCEEDED", "COMPILE_ERROR", "RUNTIME_ERROR"]
    assert first.rule_version == "1.2.0"
    assert first.dedup_key.endswith(str(runs[0].id))


@pytest.mark.parametrize("breaker", [run("ACCEPTED", 3), run(None, 3, "PENDING"),
                                      run("INTERNAL_ERROR", 3, "FAILED_INTERNAL"), run("INTERNAL_ERROR", 3)])
def test_success_or_unknown_result_prevents_false_streak(breaker):
    runs = [run("COMPILE_ERROR", 5), run("RUNTIME_ERROR", 4), breaker,
            run("COMPILE_ERROR", 2), run("RUNTIME_ERROR", 1), run("COMPILE_ERROR", 0)]
    assert evaluate_repeated_failure(session(), RunsDB(runs)) is None
