import json
from pathlib import Path
from types import SimpleNamespace

import pytest

from app.core.config import settings
from app.services.judge.sandbox import Sandbox, SandboxExecutionError, validate_container_isolation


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
    assert captured["privileged"] is False
    assert captured["user"] == "1000:1000"
    assert captured["read_only"] is True
    assert captured["cap_drop"] == ["ALL"]
    assert captured["security_opt"] == ["no-new-privileges:true"]
    assert captured["tmpfs"]["/tmp"].startswith("rw,noexec,nosuid,")
    assert captured["volumes"] == {}
    assert captured["mem_limit"] == f"{settings.JUDGE_MEMORY_LIMIT_MB}m"
    assert captured["pids_limit"] == settings.JUDGE_PIDS_LIMIT


def test_grading_container_rejects_privileged_or_host_network_options():
    base = {"network_disabled": True, "privileged": False, "volumes": {}}
    with pytest.raises(SandboxExecutionError, match="Privileged"):
        validate_container_isolation({**base, "privileged": True})
    with pytest.raises(SandboxExecutionError, match="isolated network"):
        validate_container_isolation({**base, "network_disabled": False})
    with pytest.raises(SandboxExecutionError, match="isolated network"):
        validate_container_isolation({**base, "network_mode": "host"})


def test_grading_container_rejects_host_bind_outside_judge_scratch(tmp_path, monkeypatch):
    scratch = tmp_path / "judge-scratch"
    scratch.mkdir()
    outside = tmp_path / "windows-user-data"
    outside.mkdir()
    monkeypatch.setattr(settings, "JUDGE_TEMP_DIR", str(scratch))
    options = {
        "network_disabled": True,
        "privileged": False,
        "volumes": {str(outside): {"bind": "/workspace", "mode": "rw"}},
    }
    with pytest.raises(SandboxExecutionError, match="outside the judge scratch"):
        validate_container_isolation(options)


def test_grading_container_rejects_host_directory_as_build_volume(tmp_path, monkeypatch):
    scratch = tmp_path / "judge-scratch"
    scratch.mkdir()
    outside = tmp_path / "build"
    outside.mkdir()
    monkeypatch.setattr(settings, "JUDGE_TEMP_DIR", str(scratch))
    options = {
        "network_disabled": True,
        "privileged": False,
        "volumes": {str(outside): {"bind": "/build", "mode": "rw"}},
    }
    with pytest.raises(SandboxExecutionError, match="only for a run workspace"):
        validate_container_isolation(options)


def test_student_container_only_receives_the_requested_workspace(monkeypatch, tmp_path):
    captured = {}

    def create(**kwargs):
        captured.update(kwargs)
        return _FakeContainer()

    box = Sandbox.__new__(Sandbox)
    box.client = SimpleNamespace(containers=SimpleNamespace(create=create))
    monkeypatch.setattr(settings, "JUDGE_CONTAINER_RUNTIME", "")
    scratch = tmp_path / "judge-scratch"
    scratch.mkdir()
    monkeypatch.setattr(settings, "JUDGE_TEMP_DIR", str(scratch))
    workspace_path = scratch / "run-123"
    workspace = {str(workspace_path): "/workspace"}

    box.execute(image="python:3.10-slim", command=["true"], workdir="/workspace", mounts=workspace)

    assert captured["volumes"] == {str(workspace_path): {"bind": "/workspace", "mode": "rw"}}
