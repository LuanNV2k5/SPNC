from contextlib import contextmanager
from pathlib import Path
from tempfile import TemporaryDirectory

from app.core.config import settings
from app.models.run_submit import RunVerdict
from app.services.judge.sandbox import (
    SandboxExecutionError, SandboxOutputLimitExceeded, prepare_workspace, sandbox,
)


def result(verdict, **values):
    return {
        "verdict": verdict, "stdout": "", "stderr": "", "time_ms": None, "memory_kb": None,
        "compile_error_message": None, "runtime_error_message": None, **values,
    }


def execute_case(image, executable, source, input_data, limits, volumes=None):
    with TemporaryDirectory(dir=settings.JUDGE_TEMP_DIR) as directory:
        workspace = Path(directory)
        if source is not None:
            (workspace / "main.py").write_text(source, encoding="utf-8")
        (workspace / "input.txt").write_bytes((input_data or "").encode())
        prepare_workspace(directory)
        try:
            out = sandbox.execute(image, ["sh", "-c", f"exec {executable} < input.txt"],
                                  "/workspace", {directory: "/workspace"}, named_volumes=volumes, **limits)
        except SandboxOutputLimitExceeded:
            return result(RunVerdict.OUTPUT_LIMIT_EXCEEDED)
        except SandboxExecutionError as error:
            return result(RunVerdict.INTERNAL_ERROR, stderr=str(error))

    metrics = {key: out[key] for key in ("stdout", "stderr", "time_ms", "memory_kb")}
    verdicts = {"timeout": RunVerdict.TIME_LIMIT_EXCEEDED, "memory_limit": RunVerdict.MEMORY_LIMIT_EXCEEDED,
                "output_limit": RunVerdict.OUTPUT_LIMIT_EXCEEDED}
    if out["status"] in verdicts:
        return result(verdicts[out["status"]], **metrics)
    if out["exit_code"] == 0:
        return result(RunVerdict.ACCEPTED, **metrics)
    if source is not None and "SyntaxError" in out["stderr"]:
        return result(RunVerdict.COMPILE_ERROR, compile_error_message="Python syntax error", **metrics)
    return result(RunVerdict.RUNTIME_ERROR, runtime_error_message=f"Exited with code {out['exit_code']}", **metrics)


class BaseAdapter:
    def execute(self, source_code, input_data, memory_limit_mb=None, time_limit_ms=None):
        with self.prepare(source_code, memory_limit_mb, time_limit_ms) as run:
            return run(input_data)


class Python3Adapter(BaseAdapter):
    @contextmanager
    def prepare(self, source_code, memory_limit_mb, time_limit_ms):
        Path(settings.JUDGE_TEMP_DIR).mkdir(parents=True, exist_ok=True)
        limits = dict(memory_limit_mb=memory_limit_mb, time_limit_ms=time_limit_ms)
        yield lambda data: execute_case("python:3.10-slim", "python3 main.py", source_code, data, limits)


class Cpp17Adapter(BaseAdapter):
    @contextmanager
    def prepare(self, source_code, memory_limit_mb, time_limit_ms):
        Path(settings.JUDGE_TEMP_DIR).mkdir(parents=True, exist_ok=True)
        volume = None
        try:
            failure = None
            try:
                volume = sandbox.create_volume()
                sandbox.prepare_volume(volume)
                volumes = {volume.name: "/build"}
                with TemporaryDirectory(dir=settings.JUDGE_TEMP_DIR) as directory:
                    (Path(directory) / "main.cpp").write_text(source_code, encoding="utf-8")
                    prepare_workspace(directory)
                    out = sandbox.execute(
                        "gcc:12", ["g++", "-std=c++17", "-O2", "main.cpp", "-o", "/build/main"],
                        "/workspace", {directory: "/workspace"}, named_volumes=volumes, writable_build=True,
                        time_limit_ms=settings.JUDGE_COMPILE_TIME_LIMIT_SECONDS * 1000,
                    )
                if out["status"] != "finished" or out["exit_code"] != 0:
                    failure = result(RunVerdict.COMPILE_ERROR,
                                     compile_error_message=out["stderr"] or f"Compilation: {out['status']}")
            except SandboxOutputLimitExceeded:
                failure = result(RunVerdict.COMPILE_ERROR, compile_error_message="Compiler output limit exceeded")
            except SandboxExecutionError as error:
                failure = result(RunVerdict.INTERNAL_ERROR, stderr=str(error))
            if failure is not None:
                yield lambda _: failure
            else:
                limits = dict(memory_limit_mb=memory_limit_mb, time_limit_ms=time_limit_ms)
                yield lambda data: execute_case("gcc:12", "/build/main", None, data, limits, volumes)
        finally:
            sandbox.remove_volume(volume)


ADAPTERS = {"PYTHON3": Python3Adapter(), "CPP17": Cpp17Adapter()}
