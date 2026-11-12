# SPDX-License-Identifier: AGPL-3.0-only
"""Tests for the machine-wide exclusive model lock."""

from __future__ import annotations

import subprocess
import sys
import threading
import time

from setloom.gpu import exclusive_gpu, lock_path, uses_gpu

_TRY_LOCK = """
import fcntl, sys
with open(sys.argv[1], "a+") as handle:
    try:
        fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        sys.exit(3)
"""


def _other_process_can_lock() -> bool:
    result = subprocess.run([sys.executable, "-c", _TRY_LOCK, str(lock_path())])
    return result.returncode == 0


def test_lock_is_exclusive_across_processes_and_reentrant() -> None:
    assert _other_process_can_lock()
    with exclusive_gpu("outer"):
        assert not _other_process_can_lock()
        with exclusive_gpu("nested"):
            assert not _other_process_can_lock()
        assert not _other_process_can_lock()
        assert "setloom outer" in lock_path().read_text()
    assert _other_process_can_lock()


def test_threads_cannot_run_models_concurrently() -> None:
    active = 0
    peak = 0
    guard = threading.Lock()

    @uses_gpu("test model")
    def fake_inference() -> None:
        nonlocal active, peak
        with guard:
            active += 1
            peak = max(peak, active)
        time.sleep(0.02)
        with guard:
            active -= 1

    workers = [threading.Thread(target=fake_inference) for _ in range(4)]
    for worker in workers:
        worker.start()
    for worker in workers:
        worker.join()
    assert peak == 1
