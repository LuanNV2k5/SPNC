"""Executed inside the language image as PID 1 with Python isolated mode."""
import base64
import ctypes
import json
import os
import selectors
import subprocess
import sys
import time


def main():
    budget_ms, capacity = map(int, sys.argv[1:3])
    # Keep the monitor's result channel private from same-uid child processes.
    if ctypes.CDLL(None).prctl(4, 0, 0, 0, 0) != 0:
        raise RuntimeError("Cannot protect judge monitor")
    started = time.monotonic()
    child = subprocess.Popen(sys.argv[3:], stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                             stderr=subprocess.PIPE, close_fds=True)
    streams = [bytearray(), bytearray()]
    status = "finished"
    usage = exit_code = None
    with selectors.DefaultSelector() as selector:
        selector.register(child.stdout, selectors.EVENT_READ, 0)
        selector.register(child.stderr, selectors.EVENT_READ, 1)
        while selector.get_map() or exit_code is None:
            remaining = budget_ms / 1000 - (time.monotonic() - started)
            if remaining <= 0:
                status = "timeout"
                break
            if selector.get_map():
                for key, _ in selector.select(remaining):
                    block = os.read(key.fd, 32768)
                    if not block:
                        selector.unregister(key.fd)
                    elif len(block) > capacity:
                        status = "output_limit"
                        break
                    else:
                        capacity -= len(block)
                        streams[key.data].extend(block)
            elif exit_code is None:
                time.sleep(min(remaining, 0.001))
            if status == "output_limit":
                break
            if exit_code is None:
                pid, code, measured = os.wait4(child.pid, os.WNOHANG)
                if pid:
                    exit_code = os.waitstatus_to_exitcode(code)
                    child.returncode = exit_code
                    usage = measured.ru_maxrss
    elapsed = int((time.monotonic() - started) * 1000)
    if status == "finished" and elapsed > budget_ms:
        status = "timeout"
    encoded = [base64.b64encode(s).decode("ascii") if status == "finished" else "" for s in streams]
    print(json.dumps(dict(status=status, exit_code=exit_code, time_ms=elapsed, memory_kb=usage,
                          stdout=encoded[0], stderr=encoded[1])), flush=True)
    # Exiting PID 1 also terminates any remaining processes in this container.
    os._exit(0)


if __name__ == "__main__":
    main()
