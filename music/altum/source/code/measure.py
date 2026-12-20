# SPDX-License-Identifier: AGPL-3.0-only
"""Listen to decoded material, outside the instrument sandbox."""

import json

import numpy as np
import soundfile as sf
from master import dbfs, level, truepeak
from scipy.signal import butter, sosfilt
from session import BAR, FRAMES, ROOT, SR


def audit():
    room = ROOT / "room"
    mix, sr = sf.read(room / "audio/mix.mp3", dtype="float32")
    loud = level(mix)
    peak = dbfs(max(truepeak(mix)))
    print("master", loud, peak, len(mix) / sr)
    assert sr == SR and len(mix) == FRAMES and peak <= -1.0 and np.isfinite(mix).all()
    assert abs(loud + 10.9) < 0.05

    def db(z):
        return round(float(10 * np.log10(1e-16 + np.mean(z * z))), 2)

    segs = []
    for b in range(1, 177, 8):
        x = mix[round((b - 1) * BAR * sr) : round((b + 7) * BAR * sr)]
        m = x.mean(1)
        s = (x[:, 0] - x[:, 1]) * 0.5
        bands = [
            db(sosfilt(butter(3, (lo, hi), btype="bandpass", fs=sr, output="sos"), m))
            for lo, hi in [
                (24, 86),
                (90, 260),
                (260, 800),
                (800, 3300),
                (3300, 8000),
                (8000, 16000),
            ]
        ]
        rec = dict(
            bar=b,
            loud=round(level(x), 2),
            lr=round(float(np.corrcoef(x.T)[0, 1]), 3),
            width=round(db(s) - db(m), 2),
            bands=bands,
        )
        print(*rec.values())
        segs.append(rec)
    (ROOT / "proof/sections.json").write_text(
        json.dumps(dict(lufs=loud, dbtp=peak, sections=segs), indent=2)
    )


if __name__ == "__main__":
    audit()
