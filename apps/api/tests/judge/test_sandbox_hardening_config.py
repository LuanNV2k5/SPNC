import json
from types import SimpleNamespace

from app.core.config import settings
from app.services.judge.sandbox import Sandbox


class _FakeContainer:
    def start(self):
        pass

    def wait(self, timeout=None):
        return {"StatusCode": 0}

    def reload(self):
        pass

    attrs = {"State": {"OOMKilled": False}}

    def logs(self, **kwargs):
        return [json.dumps({"stdout": "", "stderr": ""}).encode()]

    def kill(self):
        pass

    def remove(self, force=True):
        pass


def test_student_container_is_networkless_and_least_privileged(monkeypatch):
    captured = {}

    def create(**kwargs):
        captured.update(kwargs)
        return _FakeContainer()

    box = Sandbox.__new__(Sandbox)
    box.client = SimpleNamespace(containers=SimpleNamespace(create=create))
    monkeypatch.setattr(settings, "JUDGE_CONTAINER_RUNTIME", "")

    box.execute(image="python:3.10-slim", command=["true"], workdir="/workspace", mounts={})

    assert captured["network_disabled"] is True
    assert captured["user"] == "1000:1000"
    assert captured["read_only"] is True
    assert captured["cap_drop"] == ["ALL"]
    assert captured["security_opt"] == ["no-new-privileges:true"]
    assert captured["tmpfs"]["/tmp"].startswith("rw,noexec,nosuid,")
    assert captured["volumes"] == {}
    assert captured["mem_limit"] == f"{settings.JUDGE_MEMORY_LIMIT_MB}m"
    assert captured["pids_limit"] == settings.JUDGE_PIDS_LIMIT


def test_student_container_only_receives_the_requested_workspace(monkeypatch):
    captured = {}

    def create(**kwargs):
        captured.update(kwargs)
        return _FakeContainer()

    box = Sandbox.__new__(Sandbox)
    box.client = SimpleNamespace(containers=SimpleNamespace(create=create))
    monkeypatch.setattr(settings, "JUDGE_CONTAINER_RUNTIME", "")
    workspace = {"/tmp/spnc_judge/run-123": "/workspace"}

    box.execute(image="python:3.10-slim", command=["true"], workdir="/workspace", mounts=workspace)

    assert captured["volumes"] == {"/tmp/spnc_judge/run-123": {"bind": "/workspace", "mode": "rw"}}
