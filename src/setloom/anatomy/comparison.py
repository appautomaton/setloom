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

from setloom.audio import db_to_gain, integrated_lufs
from setloom.rhythm import FrequencyBand, default_bands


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
    if sample_rate <= 0 or not np.isfinite(bpm) or bpm <= 0:
        raise ValueError("Require positive sample_rate and finite bpm")
    if not (np.isfinite(grid_origin_s) and np.isfinite(start_s)):
        raise ValueError("grid_origin_s and start_s must be finite")
    if (
        not isinstance(beats_per_bar, int)
        or isinstance(beats_per_bar, bool)
        or beats_per_bar < 1
        or not isinstance(subdivisions, int)
        or isinstance(subdivisions, bool)
        or subdivisions < 1
    ):
        raise ValueError("beats_per_bar and subdivisions must be positive integers")

    ref_a = _to_frames_by_channels(reference)
    rep_a = _to_frames_by_channels(replay)
    if len(ref_a) != len(rep_a) or len(ref_a) < 64:
        raise ValueError("Align comparison windows of at least 64 frames first")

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
    """Compare Mid/Side energy, right-minus-left balance and Mid crest factor.

    Positive right_minus_left values mean more energy on the right. Relative
    levels alone cannot locate an instrument in a mix. Set match_loudness=False
    when checking successive events at a shared gain.

    Use this on the full original mix rather than a de-reverbed vocal stem, because
    source separators strip diffuse stereo reverb air into accompaniment tracks.
    Highlights center-vs-side air deficits, boxy midrange reverb buildup and
    over-compressed Mid dynamics at matched integrated loudness.
    """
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

    def _balance(ref_db: float, rep_db: float) -> dict[str, float]:
        return {
            "right_minus_left_ref_db": round(ref_db, 2),
            "right_minus_left_replay_db": round(rep_db, 2),
            "right_minus_left_diff_db": round(rep_db - ref_db, 2),
        }

    def _band_levels(
        mid: np.ndarray, side: np.ndarray, sos: np.ndarray
    ) -> tuple[float, float, float]:
        # Recover L/R from the same filtered signals used for width.
        flt = signal.sosfiltfilt if len(mid) > 3 * (2 * sos.shape[0] + 1) else signal.sosfilt
        m, s = flt(sos, mid), flt(sos, side)
        return _rms_db(m), _rms_db(s), _rms_db(m - s) - _rms_db(m + s)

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
        bm_ref, bs_ref, lr_ref = _band_levels(ref_mid, ref_side, sos)
        bm_rep, bs_rep, lr_rep = _band_levels(rep_mid, rep_side, sos)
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
            **_balance(lr_ref, lr_rep),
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
        **_balance(
            _rms_db(ref_a[:, 1]) - _rms_db(ref_a[:, 0]),
            _rms_db(rep_a[:, 1]) - _rms_db(rep_a[:, 0]),
        ),
        "mid_crest_ref_db": round(crest_ref, 2),
        "mid_crest_replay_db": round(crest_rep, 2),
        "mid_crest_diff_db": round(crest_rep - crest_ref, 2),
        "bands": band_reports,
    }


def micro_slice_audit(
    reference: np.ndarray,
    replay: np.ndarray,
    sample_rate: int,
    *,
    window_s: float = 0.5,
    start_s: float = 0.0,
    bands: Sequence | None = None,
    texture_band_hz: tuple[float, float] | None = None,
    floor_dbfs: float = -62.0,
    max_tot_db: float = 2.0,
    max_band_db: float = 4.0,
    max_s2m_db: float = 2.5,
) -> dict[str, object]:
    """Audit sub-second bucket balance and upper-mid spectral diffuseness vs Reference.

    Surfaces localized defects that long-window LUFS/RMS averages mask:
    - Fixed ``window_s`` (default 0.5 s) total, Mid/Side, and 6-band
      (``sub``, ``low``, ``mid``, ``hi_mid``, ``presence``, ``air``) dB diffs with outlier flags.
    - ``texture_band_hz`` (default 1–6 kHz) peak-to-valley spread (``p95 - p10`` dB) to distinguish
      diffuse analog clouds from sharp discrete-harmonic laser lines with dark inter-harmonic valleys.
    """
    if sample_rate <= 0 or not np.isfinite(window_s) or window_s <= 0:
        raise ValueError("Require positive sample_rate and window_s")
    ref_a = np.asarray(reference, dtype=np.float64)
    rep_a = np.asarray(replay, dtype=np.float64)
    if ref_a.ndim != 2 or ref_a.shape[1] != 2 or rep_a.ndim != 2 or rep_a.shape[1] != 2:
        raise ValueError("micro_slice_audit requires aligned stereo (frames, 2) arrays")
    if len(ref_a) != len(rep_a) or len(ref_a) < 64:
        raise ValueError("Align stereo comparison windows first")
    if not (np.all(np.isfinite(ref_a)) and np.all(np.isfinite(rep_a))):
        raise ValueError("Audio inputs must be finite")

    ceiling = 0.475 * sample_rate
    if bands is None:
        defaults = (
            ("sub", 30.0, 85.0),
            ("low", 85.0, 250.0),
            ("mid", 250.0, 900.0),
            ("hi_mid", 900.0, 2800.0),
            ("presence", 2800.0, 6000.0),
            ("air", 6000.0, 14000.0),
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

    def _rms_db(x: np.ndarray) -> float:
        return float(10.0 * np.log10(max(float(np.mean(x * x)), 1e-16)))

    # Filter once across the full slice causally (preserves exact onset timing without pre-ring).
    band_ref: dict[str, np.ndarray] = {}
    band_rep: dict[str, np.ndarray] = {}
    for band in obs_bands:
        if not (0 < band.low_hz < band.high_hz < sample_rate / 2):
            raise ValueError(f"Invalid band bounds for {band.name}: {band.low_hz}-{band.high_hz}")
        sos = signal.butter(
            4, [band.low_hz, band.high_hz], btype="bandpass", fs=sample_rate, output="sos"
        )
        band_ref[band.name] = signal.sosfilt(sos, ref_a, axis=0)
        band_rep[band.name] = signal.sosfilt(sos, rep_a, axis=0)

    step = max(32, round(window_s * sample_rate))
    buckets: list[dict[str, object]] = []
    flagged_windows: list[dict[str, object]] = []
    for i0 in range(0, len(ref_a), step):
        i1 = min(len(ref_a), i0 + step)
        if i1 - i0 < max(32, step // 4):
            break
        r = ref_a[i0:i1]
        m = rep_a[i0:i1]
        r_tot, m_tot = _rms_db(r), _rms_db(m)
        r_s2m = _rms_db(0.5 * (r[:, 0] - r[:, 1])) - _rms_db(0.5 * (r[:, 0] + r[:, 1]))
        m_s2m = _rms_db(0.5 * (m[:, 0] - m[:, 1])) - _rms_db(0.5 * (m[:, 0] + m[:, 1]))
        tot_d = m_tot - r_tot
        s2m_d = m_s2m - r_s2m
        b_diffs: dict[str, float] = {}
        active_band_outlier = False
        for band in obs_bands:
            rb = _rms_db(band_ref[band.name][i0:i1])
            mb = _rms_db(band_rep[band.name][i0:i1])
            diff = mb - rb
            b_diffs[band.name] = round(diff, 2)
            if max(rb, mb) >= floor_dbfs and abs(diff) > max_band_db:
                active_band_outlier = True
        active = max(r_tot, m_tot) >= floor_dbfs
        flagged = bool(
            active
            and (abs(tot_d) > max_tot_db or abs(s2m_d) > max_s2m_db or active_band_outlier)
        )
        row = {
            "start_s": round(start_s + i0 / sample_rate, 3),
            "end_s": round(start_s + i1 / sample_rate, 3),
            "ref_dbfs": round(r_tot, 2),
            "tot_diff_db": round(tot_d, 2),
            "s2m_diff_db": round(s2m_d, 2),
            "band_diffs_db": b_diffs,
            "flagged": flagged,
        }
        buckets.append(row)
        if flagged:
            flagged_windows.append(row)

    if texture_band_hz is None:
        hi_default = min(6000.0, ceiling)
        lo_default = min(1000.0, 0.25 * hi_default)
        lo_tx, hi_tx = lo_default, hi_default
    else:
        lo_tx, hi_tx = texture_band_hz
    if not (0 < lo_tx < hi_tx < sample_rate / 2):
        raise ValueError(f"Invalid texture_band_hz: {texture_band_hz}")
    nperseg = min(4096, len(ref_a))
    freqs, p_ref_lr = signal.welch(ref_a, fs=sample_rate, nperseg=nperseg, axis=0)
    _, p_rep_lr = signal.welch(rep_a, fs=sample_rate, nperseg=nperseg, axis=0)
    p_ref = np.mean(p_ref_lr, axis=1)
    p_rep = np.mean(p_rep_lr, axis=1)
    sel = (freqs >= lo_tx) & (freqs <= hi_tx)
    if not np.any(sel):
        nearest = int(np.argmin(np.abs(freqs - 0.5 * (lo_tx + hi_tx))))
        sel = np.zeros_like(freqs, dtype=bool)
        sel[nearest] = True
    ref_tx = 10.0 * np.log10(np.maximum(p_ref[sel], 1e-16))
    rep_tx = 10.0 * np.log10(np.maximum(p_rep[sel], 1e-16))
    r_p95, r_p50, r_p10 = (float(v) for v in np.percentile(ref_tx, [95, 50, 10]))
    m_p95, m_p50, m_p10 = (float(v) for v in np.percentile(rep_tx, [95, 50, 10]))
    ref_spread = r_p95 - r_p10
    rep_spread = m_p95 - m_p10

    return {
        "window_s": float(window_s),
        "n_buckets": len(buckets),
        "flagged_count": len(flagged_windows),
        "buckets": buckets,
        "flagged_windows": flagged_windows,
        "texture_diffuseness": {
            "band_hz": [float(lo_tx), float(hi_tx)],
            "ref_p95_db": round(r_p95, 2),
            "ref_p50_db": round(r_p50, 2),
            "ref_p10_db": round(r_p10, 2),
            "ref_spread_db": round(ref_spread, 2),
            "replay_p95_db": round(m_p95, 2),
            "replay_p50_db": round(m_p50, 2),
            "replay_p10_db": round(m_p10, 2),
            "replay_spread_db": round(rep_spread, 2),
            "spread_diff_db": round(rep_spread - ref_spread, 2),
        },
    }


def harmonic_comb_profile(
    audio: np.ndarray,
    sample_rate: int,
    *,
    f0_hz: float,
    max_harmonics: int = 24,
    search_hz: float = 6.0,
    notch_drop_db: float = 10.0,
) -> dict[str, object]:
    """Measure harmonic amplitudes, HNR, odd-even balance, and periodic comb notches at ``f0_hz``.

    Use on an isolated note or dry separated synth/bass stem to identify oscillator geometry
    before choosing a patch:
    - High ``hnr_db`` (> 20 dB) indicates clean harmonic synthesis rather than broadband fuzz.
    - ``odd_minus_even_db`` > +6 dB indicates symmetric square/hollow odd-harmonic dominance.
    - ``notched_harmonics`` (e.g. ``[8, 16, 24]``) reveals narrow-pulse PWM duty-cycle zeros
      (``duty ≈ 1 / first_notch``) or phaser/comb cancellations.
    """
    if sample_rate <= 0 or not np.isfinite(f0_hz) or f0_hz <= 20.0:
        raise ValueError("Require positive sample_rate and f0_hz > 20 Hz")
    if max_harmonics < 4 or search_hz <= 0 or notch_drop_db <= 0:
        raise ValueError("Invalid harmonic profile parameters")

    x_ch = _to_frames_by_channels(audio).astype(np.float64)
    min_frames = max(64, int(np.ceil(4.0 * sample_rate / f0_hz)))
    if len(x_ch) < min_frames or not np.all(np.isfinite(x_ch)):
        raise ValueError(
            f"Require at least {min_frames} finite audio frames (>= 4 periods at {f0_hz:.1f} Hz)"
        )
    if float(np.max(np.abs(x_ch))) < 1e-8:
        raise ValueError("Audio window is silent")

    # Channel-power-averaged, Hann-normalized spectrum prevents anti-phase stereo cancellation
    # and keeps dB floors independent of window length.
    min_nfft = max(
        16_384, int(2 ** np.ceil(np.log2(max(len(x_ch) * 2, sample_rate * 8.0 / f0_hz))))
    )
    win = signal.windows.hann(len(x_ch), sym=False)
    win_gain = 2.0 / max(float(np.sum(win)), 1e-12)
    spec_ch = np.abs(rfft(x_ch * win[:, None], n=min_nfft, axis=0)) * win_gain
    spec = np.sqrt(np.mean(spec_ch * spec_ch, axis=1))
    freqs = np.fft.rfftfreq(min_nfft, 1.0 / sample_rate)

    nyq_guard = 0.49 * sample_rate
    # Refine f0 locally within +-2.5% from the strongest of H1..H3 so minor detuning
    # does not walk outside search_hz at H16..H24.
    f0_eff = float(f0_hz)
    best_amp = -1.0
    for h_ref in (1, 2, 3):
        fc0 = h_ref * float(f0_hz)
        tol0 = 0.025 * fc0
        if fc0 + tol0 >= nyq_guard:
            break
        m0 = (freqs >= fc0 - tol0) & (freqs <= fc0 + tol0)
        if np.any(m0):
            sub = spec[m0]
            pk_i = int(np.argmax(sub))
            amp = float(sub[pk_i])
            if amp > best_amp:
                best_amp = amp
                f0_eff = float(freqs[m0][pk_i]) / h_ref

    r_hz = min(float(search_hz), 0.22 * f0_eff)
    floor_amp = 1e-7
    h_dbs: list[float] = []
    between_dbs: list[float] = []
    for h in range(1, max_harmonics + 1):
        fc = h * f0_eff
        fb = (h + 0.5) * f0_eff
        if fb + r_hz >= nyq_guard:
            break
        m_h = (freqs >= fc - r_hz) & (freqs <= fc + r_hz)
        m_b = (freqs >= fb - r_hz) & (freqs <= fb + r_hz)
        if not (np.any(m_h) and np.any(m_b)):
            break
        h_dbs.append(float(20.0 * np.log10(max(float(np.max(spec[m_h])), floor_amp))))
        between_dbs.append(float(20.0 * np.log10(max(float(np.median(spec[m_b])), floor_amp))))

    if len(h_dbs) < 4:
        raise ValueError("f0_hz too high relative to Nyquist for harmonic comb analysis")

    peak_db = max(h_dbs)
    rel_db = [round(v - peak_db, 2) for v in h_dbs]
    upper_end = min(len(h_dbs), 12)
    active_diffs = [
        h_dbs[i] - between_dbs[i]
        for i in range(upper_end)
        if h_dbs[i] >= peak_db - 35.0
    ]
    if not active_diffs:
        active_diffs = [h_dbs[0] - between_dbs[0]]
    hnr = float(np.mean(active_diffs))

    clamp_floor = peak_db - 60.0
    odds = [max(h_dbs[i], clamp_floor) for i in range(0, min(len(h_dbs), 10), 2)]
    evens = [max(h_dbs[i], clamp_floor) for i in range(1, min(len(h_dbs), 10), 2)]
    odd_even = float(np.mean(odds) - np.mean(evens)) if evens else 0.0

    notches: list[int] = []
    for idx in range(1, len(h_dbs) - 1):
        neighbor_avg = 0.5 * (h_dbs[idx - 1] + h_dbs[idx + 1])
        if neighbor_avg - h_dbs[idx] >= notch_drop_db:
            notches.append(idx + 1)

    return {
        "f0_hz": round(float(f0_hz), 2),
        "harmonics_measured": len(h_dbs),
        "harmonics_rel_db": rel_db,
        "hnr_db": round(hnr, 2),
        "odd_minus_even_db": round(odd_even, 2),
        "notched_harmonics": notches,
    }


def bar_step_dynamics(
    reference: np.ndarray,
    replay: np.ndarray,
    sample_rate: int,
    *,
    bpm: float,
    grid_origin_s: float = 0.0,
    start_s: float = 0.0,
    band_hz: tuple[float, float] = (250.0, 5500.0),
    beats_per_bar: int = 4,
    subdivisions: int = 4,
    floor_dbfs: float = -50.0,
    max_bar_diff_db: float = 2.0,
    max_step_diff_db: float = 3.0,
) -> dict[str, object]:
    """Audit unfolded bar-by-bar and per-step dynamic envelopes without bar-averaging.

    Complements ``groove_grid`` (which folds bars together) by exposing non-periodic
    phrase dynamics:
    - Multi-bar crescendo slopes and section-transition cliffs (e.g. post-reverb gate cuts).
    - Fourth-bar turnaround spikes or wet-tail stacking on phrase endings.
    - ``backwards_swells``: adjacent steps where Reference decays naturally after an attack
      while Replay swells upward (typical of over-deep slow sidechain ducking).
    """
    if sample_rate <= 0 or not np.isfinite(bpm) or bpm <= 0:
        raise ValueError("Require positive sample_rate and finite bpm")
    if not (np.isfinite(grid_origin_s) and np.isfinite(start_s)):
        raise ValueError("grid_origin_s and start_s must be finite")
    if (
        not isinstance(beats_per_bar, int)
        or isinstance(beats_per_bar, bool)
        or beats_per_bar < 1
        or not isinstance(subdivisions, int)
        or isinstance(subdivisions, bool)
        or subdivisions < 1
    ):
        raise ValueError("beats_per_bar and subdivisions must be positive integers")
    lo_hz, hi_hz = band_hz
    if not (0.0 < lo_hz < hi_hz < 0.49 * sample_rate):
        raise ValueError(f"Invalid band_hz for sample_rate={sample_rate}: {band_hz}")

    ref_a = _to_frames_by_channels(reference).astype(np.float64)
    rep_a = _to_frames_by_channels(replay).astype(np.float64)
    if len(ref_a) != len(rep_a) or len(ref_a) < 64:
        raise ValueError("Align comparison windows of at least 64 frames first")
    if not (np.all(np.isfinite(ref_a)) and np.all(np.isfinite(rep_a))):
        raise ValueError("Audio inputs must be finite")

    # Causal filtering keeps post-breath drop attacks from pre-ringing into preceding silent steps.
    sos = signal.butter(4, [lo_hz, hi_hz], btype="bandpass", fs=sample_rate, output="sos")
    ref_b = signal.sosfilt(sos, ref_a, axis=0)
    rep_b = signal.sosfilt(sos, rep_a, axis=0)

    def _rms_db(x: np.ndarray) -> float:
        return float(10.0 * np.log10(max(float(np.mean(x * x)), 1e-16)))

    slots = beats_per_bar * subdivisions
    bar_s = beats_per_bar * 60.0 / bpm
    slot_s = bar_s / slots
    end_s = start_s + len(ref_a) / sample_rate
    first_bar = max(0, int(np.ceil((start_s - grid_origin_s) / bar_s - 1e-9)))
    last_bar = int(np.floor((end_s - grid_origin_s) / bar_s + 1e-9))
    if last_bar - first_bar < 1:
        raise ValueError("Window must span at least one complete bar on the supplied grid")

    bars_out: list[dict[str, object]] = []
    flagged_bars: list[int] = []
    flagged_steps: list[dict[str, object]] = []
    backwards_swells: list[dict[str, object]] = []

    for b_idx in range(first_bar, last_bar):
        bar_num = b_idx + 1
        b_t0 = grid_origin_s + b_idx * bar_s
        bi0 = max(0, round((b_t0 - start_s) * sample_rate))
        bi1 = min(len(ref_a), round((b_t0 + bar_s - start_s) * sample_rate))
        if bi1 - bi0 < 32:
            continue

        tot_ref = _rms_db(ref_a[bi0:bi1])
        tot_rep = _rms_db(rep_a[bi0:bi1])
        bnd_ref = _rms_db(ref_b[bi0:bi1])
        bnd_rep = _rms_db(rep_b[bi0:bi1])
        tot_diff = tot_rep - tot_ref
        bnd_diff = bnd_rep - bnd_ref

        s_ref_list: list[float] = []
        s_rep_list: list[float] = []
        s_diff_list: list[float] = []
        for s_idx in range(slots):
            si0 = max(0, round((b_t0 + s_idx * slot_s - start_s) * sample_rate))
            si1 = min(len(ref_a), round((b_t0 + (s_idx + 0.95) * slot_s - start_s) * sample_rate))
            sr_db = _rms_db(ref_b[si0:si1]) if si1 > si0 else -160.0
            sp_db = _rms_db(rep_b[si0:si1]) if si1 > si0 else -160.0
            sd = sp_db - sr_db
            s_ref_list.append(round(sr_db, 2))
            s_rep_list.append(round(sp_db, 2))
            s_diff_list.append(round(sd, 2))
            if max(sr_db, sp_db) >= floor_dbfs and abs(sd) > max_step_diff_db:
                flagged_steps.append(
                    {"bar": bar_num, "step": s_idx + 1, "ref_dbfs": round(sr_db, 2), "diff_db": round(sd, 2)}
                )

        for s_idx in range(slots - 1):
            r0, r1 = s_ref_list[s_idx], s_ref_list[s_idx + 1]
            p0, p1 = s_rep_list[s_idx], s_rep_list[s_idx + 1]
            if min(r0, r1, p0, p1) >= floor_dbfs and (r1 - r0) <= -0.5 and (p1 - p0) >= 1.5:
                backwards_swells.append(
                    {
                        "bar": bar_num,
                        "from_step": s_idx + 1,
                        "to_step": s_idx + 2,
                        "ref_delta_db": round(r1 - r0, 2),
                        "replay_delta_db": round(p1 - p0, 2),
                    }
                )

        active = max(tot_ref, tot_rep, bnd_ref, bnd_rep) >= floor_dbfs
        bar_flagged = bool(
            active and (abs(tot_diff) > max_bar_diff_db or abs(bnd_diff) > max_bar_diff_db)
        )
        if bar_flagged:
            flagged_bars.append(bar_num)

        bars_out.append(
            {
                "bar": bar_num,
                "bar_index": b_idx,
                "start_s": round(b_t0, 3),
                "tot_ref_dbfs": round(tot_ref, 2),
                "tot_replay_dbfs": round(tot_rep, 2),
                "tot_diff_db": round(tot_diff, 2),
                "band_ref_dbfs": round(bnd_ref, 2),
                "band_replay_dbfs": round(bnd_rep, 2),
                "band_diff_db": round(bnd_diff, 2),
                "step_band_ref_dbfs": s_ref_list,
                "step_band_replay_dbfs": s_rep_list,
                "step_band_diff_db": s_diff_list,
                "flagged": bar_flagged,
            }
        )

    return {
        "bpm": float(bpm),
        "band_hz": [float(lo_hz), float(hi_hz)],
        "bars_audited": len(bars_out),
        "flagged_bars": flagged_bars,
        "flagged_steps": flagged_steps,
        "backwards_swells": backwards_swells,
        "bars": bars_out,
    }
