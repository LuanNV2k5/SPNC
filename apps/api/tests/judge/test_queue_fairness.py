import uuid
from unittest.mock import Mock

import pytest

from app import worker
from app.services import queue


def test_worker_alternates_when_both_queues_have_jobs(monkeypatch):
    # A dedicated pair of keys keeps the test independent of other workers.
    suffix = uuid.uuid4().hex
    for module in (queue, worker):
        monkeypatch.setattr(module, "RUN_QUEUE", "test-run-" + suffix)
        monkeypatch.setattr(module, "SUBMIT_QUEUE", "test-submit-" + suffix)
    jobs = queue.JudgeQueue()
    runs = [uuid.uuid4() for _ in range(3)]
    submissions = [uuid.uuid4() for _ in range(2)]
    messages = []

    class Finished(BaseException):
        pass

    def collect(message):
        messages.append(message)
        if len(messages) == 5:
            raise Finished

    monkeypatch.setattr(worker, "handle_message", collect)
    monkeypatch.setattr(worker.metrics, "record_cycle", Mock())
    try:
        for item in runs:
            assert jobs.enqueue_run(item)
        for item in submissions:
            assert jobs.enqueue_submission(item)
        assert jobs.depth() == 5
        with pytest.raises(Finished):
            worker.process_queue()
        assert jobs.depth() == 0
        assert [m.get("submission_id") or m["run_id"] for m in messages] == [
            str(submissions[0]), str(runs[0]), str(submissions[1]), str(runs[1]), str(runs[2])
        ]
    finally:
        jobs.redis_client.delete(queue.RUN_QUEUE, queue.SUBMIT_QUEUE)
