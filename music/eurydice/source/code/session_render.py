import os, sys, importlib, traceback, time
from parts import *
import numpy as np
from concurrent.futures import ProcessPoolExecutor, as_completed
from setloom.gpu import exclusive_gpu
import multiprocessing as mp


def worker(i):
    os.environ["SETLOOM_SURGE_HOME"] = str(ROOT / "cache" / str(os.getpid()))
    from voices import play

    y = play(i)
    if not np.all(np.isfinite(y)) or np.max(abs(y)) < 1e-7:
        raise ValueError((i, y.shape, np.max(abs(y))))
    return y


if __name__ == "__main__":
    dry = {}

    def make(ids):
        with (
            exclusive_gpu(f"{TITLE} · ensemble"),
            ProcessPoolExecutor(4, mp_context=mp.get_context("spawn")) as pool,
        ):
            tasks = {pool.submit(worker, i): i for i in ids}
            for job in as_completed(tasks):
                i = tasks[job]
                try:
                    x = dry[i] = job.result()
                    print("played", i, NAMES[i], round(float(abs(x).max()), 4), flush=True)
                except Exception:
                    traceback.print_exc()

    make(
        [24, 26, 15, 27, 14, 16, 20, 21, 28, 31, 32, 17, 34, 35, 39, 40, 30]
        + [
            i
            for i in range(1, 41)
            if i not in [24, 26, 15, 27, 14, 16, 20, 21, 28, 31, 32, 17, 34, 35, 39, 40, 30]
        ]
    )
    if "--once" in sys.argv:
        if set(dry) != set(range(1, 41)):
            raise RuntimeError("Incomplete session")
        import mix

        mix.main(dry, "print")
        sys.exit()
    while True:
        try:
            print("Ready", sorted(set(range(1, 41)) - dry.keys()), flush=True)
            line = input().strip()
            importlib.invalidate_caches()
            if line.startswith("render"):
                make(list(map(int, line.split()[1:])))
            elif line == "quit":
                break
            else:
                import mix

                importlib.reload(mix).main(dry, line)
        except EOFError:
            break
        except Exception:
            traceback.print_exc()
