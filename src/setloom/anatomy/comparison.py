# SPDX-License-Identifier: AGPL-3.0-only
"""Find passages worth listening to in aligned source estimates and replays."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from contextlib import ExitStack
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy import ndimage, signal
from scipy.fft import rfft


def _to_frames_by_channels(arr: np.ndarray) -> np.ndarray:
    x = np.asarray(arr, dtype=np.float32)
    if x.ndim == 1:
        return x[:, None]
    if x.ndim != 2 or not 1 <= x.shape[1] <= 8:
        raise ValueError("Expected frames by channels")
    return x


def stem_overlaps(
    files: Mapping[str, Path | str | np.ndarray],
    *,
    sample_rate: int | None = None,
    window_s: float = 0.5,
    floor_dbfs: float = -52.0,
    min_similarity: float = 0.86,
) -> dict[str, list[dict]]:
    """Compare synchronized estimates in bounded stereo blocks, without modifying audio.

    Accepts either file paths or in-memory ``(frames, channels)`` arrays (which
    require ``sample_rate``). Each direction reports the share of that stem's
    active windows that also contain a matching waveform, its strongest match
    and its loudest exception. Opposite polarity is still a match. Use the gain
    difference to check bleed.
    """
    if not (
        0 < min_similarity <= 1
        and np.isfinite(window_s)
        and window_s > 0
        and np.isfinite(floor_dbfs)
    ):
        raise ValueError("Invalid overlap settings")
    names = list(files)
    results = {name: [] for name in names}
    if len(names) < 2:
        return results
    levels, scores = [], []
    is_array = [isinstance(files[k], np.ndarray) for k in names]
    if any(is_array) and not all(is_array):
        raise ValueError("Pass either all audio paths or all arrays to stem_overlaps")
    if all(is_array):
        if sample_rate is None or sample_rate <= 0:
            raise ValueError("sample_rate is required when comparing in-memory arrays")
        arrays = [_to_frames_by_channels(files[k]) for k in names]  # type: ignore[arg-type]
        if len({a.shape for a in arrays}) != 1:
            raise ValueError("Use aligned estimates of the same rate, channels and length")
        sr = int(sample_rate)
        total = arrays[0].shape[0]
        step = max(1, round(window_s * sr))
        for start in range(0, total, step):
            x = np.stack([a[start : start + step].reshape(-1) for a in arrays])
            gram = x @ x.T / x.shape[1]
            rms = np.sqrt(np.maximum(gram.diagonal(), 1e-20))
            levels.append(20 * np.log10(rms))
            scores.append(np.clip(gram / np.outer(rms, rms), -1, 1))
    else:
        with ExitStack() as stack:
            streams = [stack.enter_context(sf.SoundFile(files[k])) for k in names]
            if len({(s.samplerate, s.channels, len(s)) for s in streams}) != 1:
                raise ValueError("Use aligned estimates of the same rate, channels and length")
            sr = streams[0].samplerate
            step = max(1, round(window_s * sr))
            for _ in range(0, len(streams[0]), step):
                x = np.stack([s.read(step, dtype="float32").reshape(-1) for s in streams])
                gram = x @ x.T / x.shape[1]
                rms = np.sqrt(np.maximum(gram.diagonal(), 1e-20))
                levels.append(20 * np.log10(rms))
                scores.append(np.clip(gram / np.outer(rms, rms), -1, 1))
    if not levels:
        return results
    db = np.array(levels)
    similarity = np.array(scores)
    for i, name in enumerate(names):
        active = db[:, i] >= floor_dbfs
        for j, other in enumerate(names):
            if i == j:
                continue
            cos = similarity[:, i, j]
            shared = active & (db[:, j] >= floor_dbfs) & (abs(cos) >= min_similarity)
            if not shared.any():
                continue
            strongest = int(np.where(shared, db[:, i], -np.inf).argmax())
            unique = active & ~shared
            exception = int(np.where(unique, db[:, i], -np.inf).argmax()) if unique.any() else None
            results[name].append(
                dict(
                    other=other,
                    matched=int(shared.sum()),
                    active=int(active.sum()),
                    start_s=strongest * step / sr,
                    similarity=round(float(cos[strongest]), 4),
                    relative_db=round(float(np.median(db[shared, i] - db[shared, j])), 2),
                    unmatched_s=None if exception is None else exception * step / sr,
                )
            )
        results[name].sort(key=lambda r: (-r["matched"], -abs(r["similarity"])))
    return results


def unmapped_estimates(
    report: Mapping, routes: Mapping[str, Sequence[str]], available_parts: Sequence[str]
) -> list[str]:
    """Flag retained estimates without a route to any existing performance part.

    A shared part or missing route warrants review. Neither implies that a new
    instrument should be added. Read the report rather than globbing old files.
    """
    available = set(available_parts)
    return [k for k in report["kept_stems"] if not available.intersection(routes.get(k, ()))]


def spectral_gaps(
    reference: np.ndarray,
    replay: np.ndarray,
    sample_rate: int,
    *,
    frame_s: float = 0.125,
    start_s: float = 0,
    floor_dbfs: float = -42,
    gap_db: float = 10,
    min_hz: float = 90,
    max_hz: float = 2400,
    tolerance_cents: float = 40,
) -> list[dict]:
    """Find prominent peaks missing from the same time and pitch neighborhood.

    Pass aligned, level-matched frames or frames by channels. Compare magnitude
    across channels, not signed samples. Each result points to a partial, which
    could be a harmonic, a different instrument response or an unplayed note.
    A non-null nearby_s means the preceding or following half-frame passes
    the level check. Inspect articulation and timing before adding a note.
    """
    if (
        sample_rate <= 0
        or frame_s <= 0
        or not 0 < min_hz < max_hz
        or tolerance_cents < 0
        or gap_db <= 0
    ):
        raise ValueError("Invalid comparison settings")

    def audio(x):
        x = np.asarray(x)
        if x.ndim == 1:
            return x[:, None]
        if x.ndim != 2 or not 1 <= x.shape[1] <= 8:
            raise ValueError("Expected frames by channels")
        return x

    a, b = audio(reference), audio(replay)
    if len(a) != len(b):
        raise ValueError("Align comparison windows first")
    size = round(frame_s * sample_rate)
    if size < 16:
        raise ValueError("Analysis frame too short")
    hop = size // 2
    fft = 2 ** (size - 1).bit_length() * 2
    window = signal.windows.hann(size, sym=False).astype("f")
    freq = np.fft.rfftfreq(fft, 1 / sample_rate)
    # Use at least one natural resolution bin. A fixed Hz neighborhood
    # alone would cover a different pitch interval in every register.
    radius = np.maximum(1 / frame_s, freq * np.expm1(np.log(2) * tolerance_cents / 1200))

    def spectrum(x):
        frames = np.lib.stride_tricks.sliding_window_view(x, size, axis=0)[::hop]
        power = abs(rfft(frames * window, n=fft, axis=-1)) ** 2
        return 10 * np.log10(np.maximum(power.mean(axis=1) * (2 / window.sum()) ** 2, 1.0e-14))

    out = []
    for pos in range(0, len(a), hop * 64):
        # Include a neighbor on either side, including across block boundaries.
        first = pos - 2 * hop
        end = pos + 64 * hop + size - hop

        def block(x):
            return np.pad(x[max(0, first) : end], ((max(0, -first), max(0, end - len(x))), (0, 0)))

        ref, played = spectrum(block(a))[1:-1], spectrum(block(b))
        ridges = (ref == ndimage.maximum_filter1d(ref, 5, axis=1)) & (ref >= floor_dbfs)
        ridges[:, (freq < min_hz) | (freq > max_hz)] = False
        for t, k in zip(*np.nonzero(ridges)):
            centre = pos + int(t) * hop
            if centre >= len(a):
                break
            left, right = np.searchsorted(freq, [freq[k] - radius[k], freq[k] + radius[k]])
            level = float(ref[t, k])
            local = played[t : t + 3, left:right].max(axis=1)
            delta = level - float(local[1])
            if delta >= gap_db:
                nearby = None
                for offset in (-1, 1):
                    sample = centre + offset * hop
                    if 0 <= sample < len(a) and level - local[1 + offset] < gap_db:
                        nearby = round(start_s + sample / sample_rate, 5)
                        break
                out.append(
                    dict(
                        time_s=round(start_s + centre / sample_rate, 5),
                        hz=round(float(freq[k]), 2),
                        ref_dbfs=round(level, 2),
                        gap_db=round(delta, 2),
                        nearby_s=nearby,
                    )
                )
    return out


def groove_grid(
    reference: np.ndarray,
    replay: np.ndarray,
    sample_rate: int,
    *,
    bpm: float,
    grid_origin_s: float = 0.0,
    start_s: float = 0.0,
    beats_per_bar: int = 4,
    subdivisions: int = 4,
    bands: Sequence | None = None,
) -> dict[str, object]:
    """Compare bar-folded band energy across subdivisions for groove and texture balance.

    Pass aligned arrays representing the same timeline starting at ``start_s``.
    Each band averages power across complete bars into ``beats_per_bar * subdivisions``
    slots, reporting both absolute RMS dBFS and levels relative to each band's
    strongest slot. Use it alongside ``spectral_gaps`` when percussion accents,
    low-end decay clearance or low-level texture floors diverge despite matching notes.
    """
    from setloom.rhythm import default_bands

    if sample_rate <= 0 or not np.isfinite(bpm) or bpm <= 0:
        raise ValueError("Require positive sample_rate and finite bpm")
    if not (np.isfinite(grid_origin_s) and np.isfinite(start_s)):
        raise ValueError("grid_origin_s and start_s must be finite")
    if (
        not isinstance(beats_per_bar, int)
        or beats_per_bar < 1
        or not isinstance(subdivisions, int)
        or subdivisions < 1
    ):
        raise ValueError("beats_per_bar and subdivisions must be positive integers")

    ref_a = _to_frames_by_channels(reference)
    rep_a = _to_frames_by_channels(replay)
    if len(ref_a) != len(rep_a):
        raise ValueError("Align comparison windows first")

    obs_bands = tuple(default_bands(sample_rate)) if bands is None else tuple(bands)
    if not obs_bands:
        raise ValueError("Require at least one frequency band")

    slots_per_bar = beats_per_bar * subdivisions
    bar_s = beats_per_bar * 60.0 / bpm
    slot_s = bar_s / slots_per_bar
    end_s = start_s + len(ref_a) / sample_rate
    first_bar = int(np.ceil((start_s - grid_origin_s) / bar_s - 1e-9))
    last_bar = int(np.floor((end_s - grid_origin_s) / bar_s + 1e-9))
    n_bars = last_bar - first_bar
    if n_bars < 1:
        raise ValueError("Window must span at least one complete bar on the supplied grid")

    band_reports: dict[str, dict[str, object]] = {}
    for band in obs_bands:
        if not (0 < band.low_hz < band.high_hz < sample_rate / 2):
            raise ValueError(f"Invalid band bounds for {band.name}: {band.low_hz}-{band.high_hz}")
        sos = signal.butter(
            4, [band.low_hz, band.high_hz], btype="bandpass", fs=sample_rate, output="sos"
        )

        def _slot_rms_db(arr: np.ndarray) -> np.ndarray:
            # Zero-phase filtering keeps attack energy centered on its true bar slot.
            filtered = signal.sosfiltfilt(sos, arr, axis=0)
            pwr = np.mean(filtered * filtered, axis=1)
            accum = np.zeros(slots_per_bar, dtype=np.float64)
            for bar_idx in range(first_bar, last_bar):
                bar_start = grid_origin_s + bar_idx * bar_s
                for s_idx in range(slots_per_bar):
                    i0 = max(0, round((bar_start + s_idx * slot_s - start_s) * sample_rate))
                    i1 = min(
                        len(pwr), round((bar_start + (s_idx + 1) * slot_s - start_s) * sample_rate)
                    )
                    if i1 > i0:
                        accum[s_idx] += float(np.mean(pwr[i0:i1]))
            return 10.0 * np.log10(np.maximum(accum / n_bars, 1e-16))

        ref_db = _slot_rms_db(ref_a)
        rep_db = _slot_rms_db(rep_a)
        ref_rel = ref_db - float(np.max(ref_db))
        rep_rel = rep_db - float(np.max(rep_db))
        rel_diff = rep_rel - ref_rel
        band_reports[band.name] = {
            "low_hz": float(band.low_hz),
            "high_hz": float(band.high_hz),
            "ref_dbfs": [round(float(v), 2) for v in ref_db],
            "replay_dbfs": [round(float(v), 2) for v in rep_db],
            "ref_rel_db": [round(float(v), 2) for v in ref_rel],
            "replay_rel_db": [round(float(v), 2) for v in rep_rel],
            "rel_diff_db": [round(float(v), 2) for v in rel_diff],
            "max_abs_rel_diff_db": round(float(np.max(np.abs(rel_diff))), 2),
        }

    return {
        "bpm": float(bpm),
        "beats_per_bar": beats_per_bar,
        "subdivisions": subdivisions,
        "slots_per_bar": slots_per_bar,
        "bars_averaged": n_bars,
        "bands": band_reports,
    }


def mid_side_balance(
    reference: np.ndarray,
    replay: np.ndarray,
    sample_rate: int,
    *,
    bands: Sequence | None = None,
    match_loudness: bool = True,
) -> dict[str, object]:
    """Compare stereo Mid/Side energy across bands and Mid crest factor against a full mix.

    Use this on the full original mix rather than a de-reverbed vocal stem, because
    source separators strip diffuse stereo reverb air into accompaniment tracks.
    Highlights center-vs-side air deficits, boxy midrange reverb buildup and
    over-compressed Mid dynamics at matched integrated loudness.
    """
    from setloom.audio import db_to_gain, integrated_lufs
    from setloom.rhythm import FrequencyBand

    if sample_rate <= 0:
        raise ValueError("Require positive sample_rate")
    ref_a = np.asarray(reference, dtype=np.float64)
    rep_a = np.asarray(replay, dtype=np.float64)
    if ref_a.ndim != 2 or ref_a.shape[1] != 2 or rep_a.ndim != 2 or rep_a.shape[1] != 2:
        raise ValueError("mid_side_balance requires aligned stereo (frames, 2) arrays")
    if len(ref_a) != len(rep_a) or len(ref_a) < 32:
        raise ValueError("Align stereo comparison windows of at least 32 samples first")
    if not (np.all(np.isfinite(ref_a)) and np.all(np.isfinite(rep_a))):
        raise ValueError("Audio inputs must be finite")

    loudness_offset_lu = 0.0
    if match_loudness:
        matched = False
        if len(ref_a) >= round(0.4 * sample_rate):
            ref_lufs = integrated_lufs(ref_a, sample_rate=sample_rate)
            rep_lufs = integrated_lufs(rep_a, sample_rate=sample_rate)
            if np.isfinite(ref_lufs) and np.isfinite(rep_lufs):
                loudness_offset_lu = float(ref_lufs - rep_lufs)
                rep_a = rep_a * db_to_gain(loudness_offset_lu)
                matched = True
        if not matched:
            ref_rms = float(np.sqrt(np.mean(ref_a * ref_a)))
            rep_rms = float(np.sqrt(np.mean(rep_a * rep_a)))
            if ref_rms > 1e-8 and rep_rms > 1e-8:
                loudness_offset_lu = float(20.0 * np.log10(ref_rms / rep_rms))
                rep_a = rep_a * (ref_rms / rep_rms)

    ceiling = 0.475 * sample_rate
    if bands is None:
        defaults = (
            ("low", 40.0, 150.0),
            ("chest", 150.0, 400.0),
            ("box", 400.0, 2200.0),
            ("presence", 2200.0, 5200.0),
            ("air", 5200.0, 12000.0),
        )
        obs_bands = tuple(
            FrequencyBand(name, lo, min(hi, ceiling))
            for name, lo, hi in defaults
            if lo < ceiling and min(hi, ceiling) > lo * 1.05
        )
    else:
        obs_bands = tuple(bands)
    if not obs_bands:
        raise ValueError("Require at least one frequency band")

    ref_mid = 0.5 * (ref_a[:, 0] + ref_a[:, 1])
    ref_side = 0.5 * (ref_a[:, 0] - ref_a[:, 1])
    rep_mid = 0.5 * (rep_a[:, 0] + rep_a[:, 1])
    rep_side = 0.5 * (rep_a[:, 0] - rep_a[:, 1])

    def _rms_db(x: np.ndarray) -> float:
        return float(10.0 * np.log10(max(float(np.mean(x * x)), 1e-16)))

    def _crest_db(x: np.ndarray) -> float:
        rms = float(np.sqrt(max(float(np.mean(x * x)), 1e-16)))
        if rms <= 1e-7:
            return 0.0
        p99 = max(float(np.percentile(np.abs(x), 99.0)), 1e-8)
        return float(20.0 * np.log10(p99 / rms))

    mid_ref_db = _rms_db(ref_mid)
    mid_rep_db = _rms_db(rep_mid)
    side_ref_db = _rms_db(ref_side)
    side_rep_db = _rms_db(rep_side)
    s2m_ref = side_ref_db - mid_ref_db
    s2m_rep = side_rep_db - mid_rep_db
    crest_ref = _crest_db(ref_mid)
    crest_rep = _crest_db(rep_mid)

    band_reports: dict[str, dict[str, float]] = {}
    for band in obs_bands:
        if not (0 < band.low_hz < band.high_hz < sample_rate / 2):
            raise ValueError(f"Invalid band bounds for {band.name}: {band.low_hz}-{band.high_hz}")
        sos = signal.butter(
            4, [band.low_hz, band.high_hz], btype="bandpass", fs=sample_rate, output="sos"
        )
        use_filtfilt = len(ref_mid) > 3 * (2 * sos.shape[0] + 1)
        flt = signal.sosfiltfilt if use_filtfilt else signal.sosfilt

        bm_ref = _rms_db(flt(sos, ref_mid))
        bm_rep = _rms_db(flt(sos, rep_mid))
        bs_ref = _rms_db(flt(sos, ref_side))
        bs_rep = _rms_db(flt(sos, rep_side))
        bs2m_ref = bs_ref - bm_ref
        bs2m_rep = bs_rep - bm_rep
        band_reports[band.name] = {
            "low_hz": float(band.low_hz),
            "high_hz": float(band.high_hz),
            "mid_ref_dbfs": round(bm_ref, 2),
            "mid_replay_dbfs": round(bm_rep, 2),
            "mid_diff_db": round(bm_rep - bm_ref, 2),
            "side_ref_dbfs": round(bs_ref, 2),
            "side_replay_dbfs": round(bs_rep, 2),
            "side_diff_db": round(bs_rep - bs_ref, 2),
            "side_to_mid_ref_db": round(bs2m_ref, 2),
            "side_to_mid_replay_db": round(bs2m_rep, 2),
            "side_to_mid_diff_db": round(bs2m_rep - bs2m_ref, 2),
        }

    return {
        "loudness_offset_lu": round(loudness_offset_lu, 2),
        "mid_ref_dbfs": round(mid_ref_db, 2),
        "mid_replay_dbfs": round(mid_rep_db, 2),
        "side_ref_dbfs": round(side_ref_db, 2),
        "side_replay_dbfs": round(side_rep_db, 2),
        "side_to_mid_ref_db": round(s2m_ref, 2),
        "side_to_mid_replay_db": round(s2m_rep, 2),
        "side_to_mid_diff_db": round(s2m_rep - s2m_ref, 2),
        "mid_crest_ref_db": round(crest_ref, 2),
        "mid_crest_replay_db": round(crest_rep, 2),
        "mid_crest_diff_db": round(crest_rep - crest_ref, 2),
        "bands": band_reports,
    }
