# SPDX-License-Identifier: AGPL-3.0-only
"""Machine-wide exclusive access to the GPU for model inference.

MLX and PyTorch/MPS share Apple Silicon unified memory. Two model processes loaded at
once can exhaust it, so every model run holds one exclusive advisory lock. The default
path is shared with the separately maintained ``mlx-speech`` bridge, so Setloom models
and voice models queue behind each other instead of overlapping.

The lock is reentrant within a process: nested model calls on any thread share one
acquisition, and other threads wait for it, so a thread pool cannot run models
concurrently either.
"""

from __future__ import annotations

import fcntl
import functools
import os
import sys
import threading
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import ParamSpec, TypeVar

DEFAULT_LOCK_PATH = Path.home() / ".cache/skiaphon/model.lock"

P = ParamSpec("P")
R = TypeVar("R")

_thread_lock = threading.RLock()
_depth = 0
_handle = None


def lock_path() -> Path:
    """Return the lock file path; ``SETLOOM_GPU_LOCK`` overrides the shared default."""
    override = os.environ.get("SETLOOM_GPU_LOCK")
    return Path(override) if override else DEFAULT_LOCK_PATH


@contextmanager
def exclusive_gpu(owner: str) -> Iterator[None]:
    """Hold the machine-wide model lock for the duration of the block."""
    global _depth, _handle
    with _thread_lock:
        if _depth == 0:
            path = lock_path()
            path.parent.mkdir(parents=True, exist_ok=True)
            handle = open(path, "a+", encoding="utf-8")  # noqa: SIM115 - held across the block
            try:
                try:
                    fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
                except BlockingIOError:
                    handle.seek(0)
                    holder = handle.read().strip() or "another process"
                    print(f"[setloom] waiting for GPU lock held by {holder}", file=sys.stderr, flush=True)
                    fcntl.flock(handle, fcntl.LOCK_EX)
                handle.seek(0)
                handle.truncate()
                handle.write(f"pid {os.getpid()} setloom {owner}\n")
                handle.flush()
            except BaseException:
                handle.close()
                raise
            _handle = handle
        _depth += 1
        try:
            yield
        finally:
            _depth -= 1
            if _depth == 0 and _handle is not None:
                fcntl.flock(_handle, fcntl.LOCK_UN)
                _handle.close()
                _handle = None


def uses_gpu(owner: str) -> Callable[[Callable[P, R]], Callable[P, R]]:
    """Decorate a model-loading or inference function to run under :func:`exclusive_gpu`."""

    def decorate(fn: Callable[P, R]) -> Callable[P, R]:
        @functools.wraps(fn)
        def wrapper(*args: P.args, **kwargs: P.kwargs) -> R:
            with exclusive_gpu(owner):
                return fn(*args, **kwargs)

        return wrapper

    return decorate
