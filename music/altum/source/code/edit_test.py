# SPDX-License-Identifier: AGPL-3.0-only
from __future__ import annotations

import json
import tempfile
from pathlib import Path

import mido
import numpy as np
from play import load_midi, perform_instrument
from session import ROOT, SR, track_files

from setloom.gpu import exclusive_gpu


def rms(x: np.ndarray) -> float:
    return float(np.sqrt(np.mean(x * x)))


def check_breath(path):
    """Hold one A, move the wheel a semitone each way, then close the expression pedal."""
    test = mido.MidiFile(type=0, ticks_per_beat=1000)
    test.tracks.append(
        mido.MidiTrack(
            [
                mido.MetaMessage("set_tempo", tempo=1000000),
                mido.Message("control_change", control=11, value=112),
                mido.Message("pitchwheel", pitch=-4096),
                mido.Message("note_on", note=69, velocity=106, time=100),
                mido.Message("pitchwheel", pitch=4096, time=740),
                mido.Message("control_change", control=11, value=112, time=720),
                mido.Message("control_change", control=11, value=0, time=100),
                mido.Message("note_off", note=69, time=440),
            ]
        )
    )
    test.save(path)
    y = perform_instrument(19, path, duration_s=2.3)
    found = []
    for t in (0.32, 1.08):
        seg = y[round(t * SR) : round((t + 0.38) * SR)]
        z = abs(np.fft.rfft(seg * np.hanning(len(seg))[:, None], n=131072, axis=0)).mean(1)
        hz = np.fft.rfftfreq(131072, 1 / SR)
        found.append(float(hz[np.argmax(z * ((hz > 385) & (hz < 510)))]))
    actual = 12 * np.log2(np.asarray(found) / 440.0)
    print("Copper Line wheel test", found, "Hz", actual, "semitones")
    assert max(abs(actual - [-1, 1])) < 0.28
    assert np.max(abs(y[round(1.75 * SR) : round(2.04 * SR)])) == 0


def run_edit_test() -> None:
    report = {}
    with tempfile.TemporaryDirectory(dir=ROOT) as tmpdir:
        tmp = Path(tmpdir)
        for tid, src in track_files().items():
            orig = load_midi(src)
            med_note = int(np.median([p for _, _, p, _ in orig]))

            # 1. Empty MIDI must render exact digital silence
            empty_mf = mido.MidiFile(ticks_per_beat=480)
            tr = mido.MidiTrack([mido.MetaMessage("set_tempo", tempo=483871, time=0)])
            empty_mf.tracks.append(tr)
            test_path = tmp / src.name
            empty_mf.save(test_path)
            silent = perform_instrument(tid, test_path, start_s=0.0, duration_s=0.30)
            assert not np.any(silent), f"Track {tid} emitted audio on empty MIDI!"

            # 2. Brand-new 2-note MIDI transposed +7 semitones must render cleanly & pitch-shift
            long_voice = tid in (14, 15, 17, 18, 19, 20, 25, 26, 28, 29, 32)
            dur_tk = 1200 if long_voice else 140
            tr.append(mido.Message("note_on", note=med_note, velocity=102, time=320))
            tr.append(mido.Message("note_off", note=med_note, velocity=0, time=dur_tk))
            tr.append(mido.Message("note_on", note=min(108, med_note + 7), velocity=110, time=1600))
            tr.append(
                mido.Message("note_off", note=min(108, med_note + 7), velocity=0, time=dur_tk)
            )
            empty_mf.save(test_path)

            evs = load_midi(test_path)
            y = perform_instrument(tid, test_path, start_s=0.0, duration_s=evs[-1][1] + 0.45)
            assert np.isfinite(y).all() and rms(y[: int(0.25 * SR)]) < 1e-6, (
                f"Track {tid} pre-note leak!"
            )

            levels, peaks_hz = [], []
            for a, b, _, _ in evs:
                seg = y[round(a * SR) : round(b * SR)]
                lvl = rms(seg)
                assert lvl > 1e-6, (tid, lvl)
                levels.append(round(20.0 * np.log10(lvl), 2))
                spec = np.abs(np.fft.rfft(seg.mean(1) * np.hanning(len(seg)), n=65536))
                f_pk = (int(np.argmax(spec[20:])) + 20) * SR / 65536.0
                peaks_hz.append(round(f_pk, 1))

            error = None
            if tid not in set(range(1, 12)) | {25, 26}:
                # The largest partial may move between the lower and upper oscillators.
                # Estimate the fundamental by the spacing of the harmonic series.
                roots = []
                for a, b, pitch, v in evs:
                    seg = y[round(a * SR) : round(b * SR)]
                    spec = np.abs(
                        np.fft.rfft(seg * np.hanning(len(seg))[:, None], n=131072, axis=0)
                    ).mean(1)
                    from scipy.signal import find_peaks

                    peaks = find_peaks(spec, distance=38)[0]
                    lead = sorted(
                        (j for j in peaks if j > 46 and spec[j] > 0.18 * spec.max()),
                        key=lambda j: -spec[j],
                    )[:7]
                    freq = np.array(lead) * SR / 131072
                    # Check the tonal energy against the unrelated test key, including sub oscillators.
                    fundamental = 440 * 2 ** ((pitch - 69) / 12)
                    ratio = freq / fundamental
                    partials = np.array([0.5, 1, 1.5, 2, 3, 4, 5, 6, 7, 8])
                    cents = 12 * np.log2(ratio[:, None] / partials)
                    fits = cents[np.arange(len(freq)), np.argmin(abs(cents), axis=1)]
                    assert len(fits) and abs(fits[0]) < 0.9, (tid, pitch, freq, fits)
                    roots.append(fundamental * 2 ** (fits[0] / 12))
                error = 12 * np.log2(roots[1] / roots[0]) - 7
                assert abs(error) < 0.8, (tid, error)
            if tid == 19:
                check_breath(test_path)
            report[tid] = dict(
                fifth_error_semitones=error,
                stem=src.stem,
                empty_silent=True,
                test_notes=[med_note, min(108, med_note + 7)],
                rms_db=levels,
                peak_hz=peaks_hz,
            )
            print(f"{tid:02d} {src.stem:22s} OK | rms={levels} dB | peak_hz={peaks_hz}", flush=True)

    (ROOT / "proof/editability.json").write_text(json.dumps(report, indent=2))
    print(f"ALL {len(report)} instruments passed standalone MIDI editability & silence tests!")


if __name__ == "__main__":
    with exclusive_gpu("Sounding Line editability test"):
        run_edit_test()
