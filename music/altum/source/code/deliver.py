# SPDX-License-Identifier: AGPL-3.0-only
"""Render independent instruments under one studio lock, directly to MP3."""

import json
import os
import tempfile
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from master import finish
from room import db, hp, lin, perform_window, rms
from session import FRAMES, ROOT, SR, track_files

from setloom.audition.media import encode_preview_array
from setloom.gpu import exclusive_gpu

OUT = ROOT / "room/audio"


def render():
    print_mix(perform_window(verbose=True))


def print_mix(y):
    mix = hp(sum(y.values()), 21)
    # Warm, low-ratio drive with a parallel transient path.
    mix = (mix * 0.69 + np.tanh(mix * 1.31) * 0.259).astype("f")
    met = finish(mix, OUT / "mix.mp3")

    def stem(item):
        key, x = item
        name = track_files()[key].stem if isinstance(key, int) else "fx_" + key
        assert x.shape == (FRAMES, 2) and np.isfinite(x).all() and abs(x).max() > 1e-6
        gain = min(lin(met["pre_db"]), 0.79 / max(1e-5, float(abs(x).max())))
        encode_preview_array(
            x * gain, SR, OUT / "stems" / (name + ".mp3"), vbr_quality=2, reuse=False
        )
        return name, dict(gain=db(gain), level=db(rms(x)), lr=float(np.corrcoef(x[::8].T)[0, 1]))

    with ThreadPoolExecutor(max_workers=5) as workers:
        met["solos"] = dict(workers.map(stem, y.items()))
    (ROOT / "proof/render.json").write_text(json.dumps(met, indent=2))
    print("Mix and", len(y), "solos complete", flush=True)


if __name__ == "__main__":
    with (
        tempfile.TemporaryDirectory(dir=ROOT) as cache,
        exclusive_gpu("Sounding Line full performance"),
    ):
        os.environ["SETLOOM_CACHE_DIR"] = cache
        render()
