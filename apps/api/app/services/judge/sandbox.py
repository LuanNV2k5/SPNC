import docker
import os
import base64
import json
from pathlib import Path

import requests
from typing import Dict, Any, Optional
from app.core.config import settings

class SandboxOutputLimitExceeded(Exception):
    pass

class SandboxExecutionError(Exception):
    pass

# Unprivileged identity of every sandbox container
SANDBOX_UID = 1000
SANDBOX_GID = 1000


def prepare_workspace(path: str) -> None:
    """
    Hands a per-run workspace to the sandbox user: mkdtemp creates 0700 dirs owned by the
    worker, which the sandbox user (uid 1000) could neither read nor write. A root worker
    chowns them (docs/37 D3); a non-root Linux worker opens their modes (docs/42).
    """
    geteuid = getattr(os, "geteuid", None)
    if geteuid is None:
        return   # Windows host: Docker Desktop shares files with permissive modes
    if geteuid() == 0:
        for root, dirs, files in os.walk(path):
            os.chown(root, SANDBOX_UID, SANDBOX_GID)
            for name in files:
                os.chown(os.path.join(root, name), SANDBOX_UID, SANDBOX_GID)
        return
    # Non-root worker on Linux (docs/42): it cannot chown, so open this per-run directory to the
    # sandbox user instead. The directory is random, short-lived and removed after the run.
    for root, dirs, files in os.walk(path):
        os.chmod(root, 0o777)
        for name in files:
            os.chmod(os.path.join(root, name), 0o666)

MONITOR = Path(__file__).with_name("monitor.py").read_text(encoding="utf-8-sig")


class Sandbox:
    def __init__(self):
        try:
            self.client = docker.from_env()
        except docker.errors.DockerException:
            self.client = None

    def execute(self, image: str, command: list[str], workdir: str, mounts: Dict[str, str],
                memory_limit_mb: Optional[int] = None, named_volumes: Optional[Dict[str, str]] = None,
                writable_build: bool = False, time_limit_ms: Optional[int] = None) -> Dict[str, Any]:
        if not self.client:
            raise SandboxExecutionError("Docker daemon is not available")

        volumes = {path: {"bind": dest, "mode": "rw"} for path, dest in mounts.items()}
        for volume, dest in (named_volumes or {}).items():
            volumes[volume] = {"bind": dest, "mode": "rw" if writable_build else "ro"}
        budget = time_limit_ms or settings.JUDGE_WALL_TIME_LIMIT_SECONDS * 1000
        capacity = settings.JUDGE_OUTPUT_LIMIT_BYTES
        # Per-call memory limit (docs/36 D12), never above the global maximum
        memory_mb = min(memory_limit_mb or settings.JUDGE_MEMORY_LIMIT_MB, settings.JUDGE_MEMORY_LIMIT_MB)
        container = None
        # docs/40 Q4 (OQ-26): production judge hosts run sandboxes under gVisor ("runsc"); empty = daemon default
        runtime_opts = {"runtime": settings.JUDGE_CONTAINER_RUNTIME} if settings.JUDGE_CONTAINER_RUNTIME else {}
        try:
            # Create container explicitly to control limits and networking
            container = self.client.containers.create(
                **runtime_opts,
                image=image,
                command=["python3", "-I", "-c", MONITOR, str(budget), str(capacity), *command],
                log_config=docker.types.LogConfig(type="json-file", config={
                    "max-size": str(4 * capacity + 65536), "max-file": "1",
                }),
                working_dir=workdir,
                volumes=volumes,
                network_disabled=True,
                # Defense in depth for untrusted student code: only the per-run workspace /
                # build volume is writable; no capabilities or privilege escalation.
                read_only=True,
                cap_drop=["ALL"],
                security_opt=["no-new-privileges:true"],
                tmpfs={"/tmp": "rw,noexec,nosuid,size=64m,uid=1000,gid=1000"},
                mem_limit=f"{memory_mb}m",
                memswap_limit=f"{memory_mb}m",
                cpu_quota=settings.JUDGE_CPU_QUOTA,
                cpu_period=100000,
                pids_limit=settings.JUDGE_PIDS_LIMIT,
                user=f"{SANDBOX_UID}:{SANDBOX_GID}",
                detach=True,
            )
            container.start()
            try:
                # The monitor enforces the problem limit. Allow Docker time to report completion.
                result = container.wait(timeout=budget / 1000 + 10)
            except requests.exceptions.ReadTimeout as error:
                raise SandboxExecutionError("Judge monitor did not finish") from error
            container.reload()
            oom = container.attrs["State"]["OOMKilled"]
            payload = bytearray()
            for chunk in container.logs(stdout=True, stderr=False, stream=True):
                if len(payload) + len(chunk) > 2 * capacity + 4096:
                    raise SandboxOutputLimitExceeded()
                payload.extend(chunk)
            if result["StatusCode"] or not payload:
                if oom:
                    return {"status": "memory_limit", "stdout": "", "stderr": "",
                            "time_ms": None, "memory_kb": None, "exit_code": None}
                raise SandboxExecutionError("Judge monitor failed")
            report = json.loads(payload)
            if oom:
                report["status"] = "memory_limit"
            for key in ("stdout", "stderr"):
                report[key] = base64.b64decode(report[key], validate=True).decode("utf-8", errors="replace")
            return report
        except (docker.errors.DockerException, requests.exceptions.RequestException, ValueError) as error:
            raise SandboxExecutionError(str(error)) from error
        finally:
            if container:
                try:
                    container.kill()
                except Exception:
                    pass
                try:
                    container.remove(force=True)
                except Exception:
                    pass

    def create_volume(self):
        """Creates an isolated daemon-managed volume for transient judge artifacts."""
        if not self.client:
            raise SandboxExecutionError("Docker daemon is not available")
        try:
            return self.client.volumes.create()
        except docker.errors.APIError as e:
            raise SandboxExecutionError(f"Docker volume API error: {e}") from e

    def prepare_volume(self, volume) -> None:
        """Make a fresh volume writable by the unprivileged sandbox uid."""
        container = None
        try:
            runtime_opts = {"runtime": settings.JUDGE_CONTAINER_RUNTIME} if settings.JUDGE_CONTAINER_RUNTIME else {}
            container = self.client.containers.create(
                **runtime_opts,
                image="gcc:12",
                command=["sh", "-c", "chmod 0777 /build"],
                volumes={volume.name: {"bind": "/build", "mode": "rw"}},
                working_dir="/",
                network_disabled=True,
                mem_limit=f"{settings.JUDGE_MEMORY_LIMIT_MB}m",
                memswap_limit=f"{settings.JUDGE_MEMORY_LIMIT_MB}m",
                cpu_quota=settings.JUDGE_CPU_QUOTA,
                cpu_period=100000,
                pids_limit=settings.JUDGE_PIDS_LIMIT,
                user="0:0",
                detach=True,
            )
            container.start()
            result = container.wait(timeout=settings.JUDGE_WALL_TIME_LIMIT_SECONDS)
            if result.get("StatusCode") != 0:
                message = container.logs(stdout=True, stderr=True, stream=False).decode("utf-8", errors="replace")
                raise SandboxExecutionError(f"Cannot prepare C++ build volume: {message or result.get('StatusCode')}")
        except docker.errors.APIError as e:
            raise SandboxExecutionError(f"Docker volume initialization error: {e}") from e
        finally:
            if container:
                try:
                    container.remove(force=True)
                except Exception:
                    pass

    @staticmethod
    def remove_volume(volume) -> None:
        if volume is None:
            return
        try:
            volume.remove(force=True)
        except Exception:
            # Cleanup is best-effort; the verdict from compile/run remains authoritative.
            pass

sandbox = Sandbox()
