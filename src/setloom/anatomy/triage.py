# SPDX-License-Identifier: AGPL-3.0-only
"""Screen overlapping separator outputs in memory before writing audio.

A short passage can justify keeping an estimate even when the rest is silent.
Check local power and shared waveforms before discarding quiet or redundant
estimates. Report the strongest window so a musician can check the decision.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import asdict, dataclass

import numpy as np

# Canonical specificity rank within overlapping MVSEP 53-stem multi-label families.
# Higher specificity wins when two heads emit virtually identical waveforms (|cos| >= 0.92).
STEM_SPECIFICITY: dict[str, int] = {
    "strings": 0,
    "bowed_strings": 1,
    "woodwind": 0,
    "wind": 0,
    "brass": 1,
    "drums": 0,
    "vocal": 0,
    "keys": 1,
    "guitar": 1,
    "piano": 2,
    "digital-piano": 3,
    "electric-guitar": 3,
    "acoustic-guitar": 3,
    "dobro": 3,
    "banjo": 3,
    "mandolin": 3,
    "ukulele": 3,
    "lead-vocal": 3,
    "back-vocal": 3,
    "bass": 3,
    "double-bass": 2,
    "synth": 2,
    "kick": 3,
    "snare": 3,
    "hh": 3,
    "toms": 3,
    "percussion": 2,
    "congas": 3,
    "tambourine": 3,
    "triangle": 3,
    "timpani": 3,
    "violin": 3,
    "viola": 3,
    "cello": 3,
    "trumpet": 3,
    "trombone": 3,
    "french-horn": 3,
    "tuba": 3,
    "flute": 3,
    "clarinet": 3,
    "oboe": 3,
    "bassoon": 3,
    "saxophone": 3,
}

# Known parent -> child decomposition groups in the 53-stem taxonomy.
COMPOSITE_PARENTS: dict[str, tuple[str, ...]] = {
    "vocal": ("lead-vocal", "back-vocal"),
    "strings": (
        "electric-guitar",
        "acoustic-guitar",
        "guitar",
        "dobro",
        "banjo",
        "mandolin",
        "ukulele",
        "bowed_strings",
        "violin",
        "viola",
        "cello",
        "harp",
    ),
    "guitar": ("electric-guitar", "acoustic-guitar"),
    "keys": ("piano", "digital-piano", "organ", "harpsichord"),
    "bowed_strings": ("violin", "viola", "cello"),
    "brass": ("trumpet", "trombone", "french-horn", "tuba"),
    "woodwind": ("flute", "clarinet", "oboe", "bassoon", "saxophone"),
    "wind": (
        "brass",
        "woodwind",
        "trumpet",
        "trombone",
        "french-horn",
        "tuba",
        "flute",
        "clarinet",
        "oboe",
        "bassoon",
        "saxophone",
    ),
    "percussion": ("congas", "tambourine", "triangle", "timpani"),
    "drums": (
        "kick",
        "snare",
        "hh",
        "toms",
        "percussion",
        "congas",
        "tambourine",
        "triangle",
        "timpani",
    ),
}

DEFAULT_LOCAL_DBFS = -40.0
VOCAL_HEADS = frozenset({"vocal", "vocals", "lead-vocal", "back-vocal", "voice"})


@dataclass(frozen=True)
class StemTriageEntry:
    """Diagnostic metrics and retention verdict for one separated stem estimate."""

    name: str
    status: str
    keep: bool
    overall_dbfs: float
    gated_active_dbfs: float
    p95_dbfs: float
    p99_dbfs: float
    peak_dbfs: float
    crest_db: float
    active_fraction: float
    active_windows_s: list[tuple[float, float]]
    strongest_dbfs: float = -120.0
    strongest_window_s: tuple[float, float] = (0.0, 0.0)
    duplicate_of: str | None = None
    bleed_source: str | None = None
    bleed_correlation: float = 0.0
    waveform_cosine: float = 0.0
    parent_residual_dbfs: float | None = None
    formant_modulation_index: float = 0.0
    vocoder_talkbox_candidate: bool = False


def _channels_first(arr: np.ndarray) -> np.ndarray:
    x = np.asarray(arr, dtype=np.float32)
    if x.ndim == 1:
        return x[None, :]
    if x.ndim != 2:
        raise ValueError(f"Expected mono or multichannel audio, got {x.shape}")
    return x if x.shape[0] <= 4 and x.shape[1] > x.shape[0] else x.T


def _frame_product(a: np.ndarray, b: np.ndarray, hop: int) -> np.ndarray:
    """Average channel-wise products without folding stereo or dropping the tail."""
    channels, n = a.shape
    frames, tail = divmod(n, hop)
    end = frames * hop
    shape = (channels, frames, hop)
    x, y = a[:, :end].reshape(shape), b[:, :end].reshape(shape)
    values = np.einsum("cij,cij->i", x, y) / (channels * hop)
    if tail:
        # Zero-pad a partial final frame so a single last sample cannot dominate.
        values = np.append(values, np.sum(a[:, end:] * b[:, end:]) / (channels * min(n, hop)))
    return values


def _window_means(power: np.ndarray, width: int) -> np.ndarray:
    """Measure every one-second window, advancing one analysis hop at a time."""
    width = min(width, len(power))
    cumulative = np.cumsum(np.r_[0.0, power], dtype=np.float64)
    return (cumulative[width:] - cumulative[:-width]) / width


def _gated_active_dbfs(
    pwr_db: np.ndarray, abs_gate_db: float = -52.0, rel_gate_db: float = -10.0
) -> float:
    """Two-stage BS.1770-style gated loudness so sparse solos read at their true playing level."""
    above_abs = pwr_db[pwr_db > abs_gate_db]
    if above_abs.size == 0:
        return -120.0
    mean_abs_lin = float(np.mean(10.0 ** (above_abs / 10.0)))
    rel_thresh = 10.0 * np.log10(max(mean_abs_lin, 1e-12)) + rel_gate_db
    above_rel = above_abs[above_abs >= rel_thresh]
    if above_rel.size == 0:
        return round(10.0 * np.log10(max(mean_abs_lin, 1e-12)), 2)
    return round(10.0 * np.log10(max(float(np.mean(10.0 ** (above_rel / 10.0))), 1e-12)), 2)


def _compact_active_windows(
    pwr_db: np.ndarray,
    hop_s: float,
    *,
    threshold_db: float = -40.0,
    merge_gap_s: float = 2.0,
    min_dur_s: float = 0.75,
) -> list[tuple[float, float]]:
    """Summarize active time spans `[start_s, end_s]` for quick structural inspection."""
    idx = np.flatnonzero(pwr_db >= threshold_db)
    if idx.size == 0:
        return []
    spans: list[list[float]] = []
    gap_frames = max(1, round(merge_gap_s / hop_s))
    run_start = int(idx[0])
    prev = int(idx[0])
    for cur_raw in idx[1:]:
        cur = int(cur_raw)
        if cur - prev <= gap_frames:
            prev = cur
        else:
            spans.append([run_start * hop_s, (prev + 1) * hop_s])
            run_start = cur
            prev = cur
    spans.append([run_start * hop_s, (prev + 1) * hop_s])
    return [(round(s, 2), round(e, 2)) for s, e in spans if (e - s) >= min_dur_s]


def _formant_modulation_index(
    mono: np.ndarray, sample_rate: int, active_mask: np.ndarray, hop_s: float
) -> float:
    """Measure syllabic (2.5-9 Hz) F1/F2 log-band ratio modulation characteristic of talkboxes/vocoders.

    Static keyboard/pad notes move F1 (300-850 Hz) and F2 (1000-2800 Hz) proportionally on
    attack/decay, yielding low log-ratio modulation during sustain. Talkboxes and vocoders
    continuously sweep vowel formants (`a` <-> `o` <-> `i` <-> `u`) at speech rates (3-8 Hz),
    producing strong syllabic variance in `log(E_F2 / E_F1)`.
    """
    if not np.any(active_mask) or mono.size < sample_rate:
        return 0.0
    hop = max(1, round(hop_s * sample_rate))
    n_frames = min(len(active_mask), len(mono) // hop)
    if n_frames < 16:
        return 0.0

    # Windowed rFFT over 50 ms hops to extract F1 (300-850 Hz) and F2 (1000-2800 Hz) envelopes cheaply
    frames = mono[: n_frames * hop].reshape(n_frames, hop)
    win = np.hanning(hop).astype(np.float32)
    spec_pwr = np.abs(np.fft.rfft(frames * win[None, :], axis=1)) ** 2
    freqs = np.fft.rfftfreq(hop, d=1.0 / sample_rate)

    f1_bins = (freqs >= 300.0) & (freqs <= 850.0)
    f2_bins = (freqs >= 1000.0) & (freqs <= 2800.0)
    if not (np.any(f1_bins) and np.any(f2_bins)):
        return 0.0

    e1 = np.mean(spec_pwr[:, f1_bins], axis=1) + 1e-12
    e2 = np.mean(spec_pwr[:, f2_bins], axis=1) + 1e-12
    log_tilt = 10.0 * np.log10(e2 / e1)  # dB F2/F1 vowel color trajectory at 20 Hz frame rate

    # High-pass / band-focus syllabic rate (~2.5..8.5 Hz at fs=20 Hz) via first/second difference energy
    act = active_mask[:n_frames]
    if int(np.sum(act)) < 12:
        return 0.0
    diff1 = np.diff(log_tilt, prepend=log_tilt[0])
    # Smooth out single-frame transient spikes (chord attacks) by taking median-clipped std on sustained frames
    sustained = act & np.roll(act, 1) & np.roll(act, -1)
    vals = diff1[sustained] if int(np.sum(sustained)) >= 8 else diff1[act]
    q90, q10 = np.percentile(vals, [90.0, 10.0])
    iqr_mod = float(q90 - q10)
    return round(iqr_mod, 3)


def triage_stems(
    stems: Mapping[str, np.ndarray],
    sample_rate: int = 44_100,
    *,
    hop_s: float = 0.05,
    local_dbfs: float = DEFAULT_LOCAL_DBFS,
    primary_p95_dbfs: float = -34.0,
    sparse_p99_dbfs: float = -25.5,
    silent_p99_dbfs: float = -52.0,
    duplicate_cosine: float = 0.92,
    bleed_margin_db: float = 12.0,
    bleed_corr_threshold: float = 0.65,
    parent_residual_margin_db: float = 9.5,
) -> dict[str, StemTriageEntry]:
    """Classify separated stems into genuine parts, sparse accents, duplicates, bleed, and silence."""
    if not -120 < local_dbfs <= 0 or hop_s <= 0 or sample_rate <= 0:
        raise ValueError("Expected -120 < local_dbfs <= 0, positive hop and sample rate")
    hop = max(1, round(hop_s * sample_rate))
    width = max(1, round(sample_rate / hop))
    audio = {name: _channels_first(arr) for name, arr in stems.items()}
    if len({x.shape for x in audio.values()}) > 1 or any(not x.size for x in audio.values()):
        raise ValueError("Stem estimates must have matching channels and nonempty timelines")
    local_floor = 10.0 ** (local_dbfs / 10.0)
    pwr_map: dict[str, np.ndarray] = {}
    pwr_db_map: dict[str, np.ndarray] = {}
    env_map: dict[str, np.ndarray] = {}
    base: dict[str, dict[str, object]] = {}

    for name, arr in audio.items():
        pwr = _frame_product(arr, arr, hop)
        windows = _window_means(pwr, width)
        best = int(np.argmax(windows))
        strongest = float(10 * np.log10(max(windows[best], 1e-12)))
        start = best * hop / sample_rate
        end = min((best + width) * hop, arr.shape[1]) / sample_rate
        pwr_db = 10.0 * np.log10(np.maximum(pwr, 1e-12))
        pwr_map[name] = pwr
        pwr_db_map[name] = pwr_db
        env_map[name] = np.sqrt(np.maximum(pwr, 1e-16))

        ov_db = round(10.0 * np.log10(max(float(np.mean(pwr)), 1e-12)), 2)
        p95_db = round(float(np.percentile(pwr_db, 95.0)), 2)
        p99_db = round(float(np.percentile(pwr_db, 99.0)), 2)
        pk_lin = float(np.max(np.abs(arr))) if arr.size else 0.0
        pk_db = round(20.0 * np.log10(max(pk_lin, 1e-12)), 2)
        gated_db = _gated_active_dbfs(pwr_db)
        crest = round(max(0.0, pk_db - gated_db), 2) if gated_db > -110.0 else 0.0
        act_mask = pwr_db >= -42.0
        act_frac = round(float(np.mean(act_mask)), 4)
        wins = _compact_active_windows(pwr_db, hop_s=hop_s)

        f_mod = 0.0
        if p99_db >= -36.0 and name not in (
            "drums",
            "kick",
            "snare",
            "hh",
            "percussion",
            "toms",
            "congas",
            "tambourine",
        ):
            f_mod = _formant_modulation_index(arr.mean(axis=0), sample_rate, act_mask, hop_s)

        base[name] = {
            "strongest_dbfs": strongest,
            "strongest_window_s": (round(start, 3), round(end, 3)),
            "overall_dbfs": ov_db,
            "gated_active_dbfs": gated_db,
            "p95_dbfs": p95_db,
            "p99_dbfs": p99_db,
            "peak_dbfs": pk_db,
            "crest_db": crest,
            "active_fraction": act_frac,
            "active_windows_s": wins,
            "act_mask": act_mask,
            "formant_modulation_index": f_mod,
        }

    def level(name: str) -> float:
        # Percentiles alone tie even loud one-off hits with digital silence.
        return max(float(base[name]["p99_dbfs"]), float(base[name]["strongest_dbfs"]))

    residual_ratio = 10 ** (-parent_residual_margin_db / 10)

    def has_distinct_passage(name: str, residual: np.ndarray) -> bool:
        remaining = _window_means(residual, width)
        original = _window_means(pwr_map[name], width)
        return bool(np.any((remaining >= local_floor) & (remaining > original * residual_ratio)))

    def shared_waveform(name: str, other: str) -> float:
        """Only count a match if no local phrase stands out after gain fitting."""
        a, b = pwr_map[name], pwr_map[other]
        scale = np.sqrt(float(a.sum()) * float(b.sum()))
        if scale == 0:
            return 0.0
        # Cauchy-Schwarz bounds the waveform match by the envelope match.
        if np.dot(env_map[name], env_map[other]) < min(0.82, duplicate_cosine) * scale:
            return 0.0
        cross = _frame_product(audio[name], audio[other], hop)
        cosine = abs(float(cross.sum()) / scale)
        if cosine >= min(0.82, duplicate_cosine):
            residual = np.maximum(0.0, a - cross**2 / np.maximum(b, 1e-16))
            if has_distinct_passage(name, residual):
                return 0.0
        return min(1.0, cosine)

    ranked_names = sorted(base, key=lambda k: (level(k), STEM_SPECIFICITY.get(k, 2)), reverse=True)
    status_map: dict[str, str] = {}
    bleed_src: dict[str, str | None] = {k: None for k in base}
    bleed_corr: dict[str, float] = {k: 0.0 for k in base}

    for idx, name in enumerate(ranked_names):
        b = base[name]
        p95 = float(b["p95_dbfs"])
        p99 = float(b["p99_dbfs"])
        pk = float(b["peak_dbfs"])
        act = float(b["active_fraction"])

        primary = p95 >= primary_p95_dbfs and act >= 0.04
        sparse = p99 >= sparse_p99_dbfs and pk >= -14.0
        if not (primary or sparse or float(b["strongest_dbfs"]) >= local_dbfs):
            quiet = p99 < silent_p99_dbfs and pk < -35.0
            status_map[name] = "silent" if quiet else "below_threshold"
            continue

        # Check envelope correlation and local dominance against stems >= bleed_margin_db stronger
        e_cur = env_map[name]
        std_cur = float(np.std(e_cur))
        best_c = 0.0
        best_parent: str | None = None

        own_hot = pwr_db_map[name] >= max(p95 - 3.0, -45.0)
        if std_cur > 1e-7:
            for p_name in ranked_names[:idx]:
                # Do not treat a parent super-stem (e.g. `drums`, `vocal`, `strings`) as bleed source of its own child!
                if name in COMPOSITE_PARENTS.get(p_name, ()):
                    continue
                if level(p_name) - level(name) < bleed_margin_db:
                    continue
                e_par = env_map[p_name]
                if float(np.std(e_par)) <= 1e-7:
                    continue
                c = float(np.corrcoef(e_cur, e_par)[0, 1])
                if c < bleed_corr_threshold or c <= best_c or not np.any(own_hot):
                    continue
                own_pwr = float(np.mean(pwr_map[name][own_hot]))
                par_pwr = float(np.mean(pwr_map[p_name][own_hot]))
                if par_pwr < own_pwr * 10 ** (bleed_margin_db / 10):
                    continue
                # Two different instruments can play the same rhythm.
                if shared_waveform(name, p_name) >= 0.82:
                    best_c, best_parent = c, p_name

        bleed_corr[name] = round(best_c, 3)
        bleed_src[name] = best_parent
        if best_parent is not None and p95 < -28.0:
            status_map[name] = "phantom_bleed"
        elif act < 0.08:
            status_map[name] = "kept_sparse"
        else:
            status_map[name] = "kept_primary"

    # Step 2: Pairwise waveform-cosine alias deduplication among active candidates
    dup_of: dict[str, str | None] = {k: None for k in base}
    wav_cos: dict[str, float] = {k: 0.0 for k in base}

    active_cands = [k for k in ranked_names if status_map[k] in ("kept_primary", "kept_sparse")]
    # Sort so higher specificity wins ties within 2.5 dB, otherwise much stronger stem wins
    active_cands.sort(
        key=lambda k: (round(level(k) / 2.5), STEM_SPECIFICITY.get(k, 2), level(k)),
        reverse=True,
    )

    surviving: list[str] = []
    for cand in active_cands:
        matched_winner: str | None = None
        matched_cos = 0.0
        for winner in surviving:
            db_gap = level(winner) - level(cand)
            cos = shared_waveform(cand, winner)
            # Case A: Near-identical multi-label alias (`electric-guitar` vs `guitar` vs `strings`)
            if cos >= duplicate_cosine and abs(db_gap) <= 3.5:
                matched_winner = winner
                matched_cos = cos
                break
            # Case B: Sub-stem harmonic/low-pass shadow (`double-bass` <- `bass` or `digital-piano` <- `keys`)
            if cos >= 0.82 and db_gap >= 6.0:
                matched_winner = winner
                matched_cos = cos
                break

        if matched_winner is not None:
            status_map[cand] = "hierarchical_duplicate"
            dup_of[cand] = matched_winner
            wav_cos[cand] = round(matched_cos, 3)
        else:
            surviving.append(cand)

    # Step 3: Composite parent sum check (`vocal` ~= `lead-vocal + back-vocal`, etc.)
    parent_res_db: dict[str, float | None] = {k: None for k in base}
    for parent, children in COMPOSITE_PARENTS.items():
        if parent not in surviving:
            continue
        kept_kids = [c for c in children if c in surviving]
        if not kept_kids:
            continue
        # Fit bounded bus weights so overlapping sub-buses do not double-subtract
        # and an active child absent from the parent cannot inject fake residual.
        k = len(kept_kids)
        gram = np.zeros((k, k), dtype=np.float64)
        rhs = np.zeros(k, dtype=np.float64)
        par_arr = audio[parent]
        for i_c, ci in enumerate(kept_kids):
            ai = audio[ci]
            rhs[i_c] = float(np.sum(ai * par_arr, dtype=np.float64))
            for j_c in range(i_c, k):
                val = float(np.sum(ai * audio[kept_kids[j_c]], dtype=np.float64))
                gram[i_c, j_c] = gram[j_c, i_c] = val
        reg = max(float(np.trace(gram)) * 1e-9, 1e-12)
        weights = np.linalg.lstsq(gram + reg * np.eye(k), rhs, rcond=None)[0]
        weights = np.clip(weights, 0.0, 1.5)
        contributing = [(c, float(w)) for c, w in zip(kept_kids, weights, strict=True) if w >= 0.15]
        if not contributing:
            continue
        residual = par_arr.copy()
        for child, weight in contributing:
            residual -= np.float32(weight) * audio[child]
        act_m = np.asarray(base[parent]["act_mask"], dtype=bool)
        res_pwr = _frame_product(residual, residual, hop)
        del residual
        if np.any(act_m):
            par_active_db = 10.0 * np.log10(max(float(np.mean(pwr_map[parent][act_m])), 1e-12))
            res_active_db = 10.0 * np.log10(max(float(np.mean(res_pwr[act_m])), 1e-12))
            parent_res_db[parent] = round(res_active_db, 2)
            if (
                par_active_db - res_active_db >= parent_residual_margin_db
                and not has_distinct_passage(parent, res_pwr)
            ):
                status_map[parent] = "hierarchical_duplicate"
                dup_of[parent] = "+".join(c for c, _ in contributing)
                surviving.remove(parent)

    out: dict[str, StemTriageEntry] = {}
    for name in stems:
        b = base[name]
        st = status_map[name]
        keep = st in ("kept_primary", "kept_sparse")
        f_mod = float(b["formant_modulation_index"])
        is_voc_cand = bool(
            keep
            and name not in VOCAL_HEADS
            and name
            not in (
                "drums",
                "kick",
                "snare",
                "hh",
                "percussion",
                "toms",
                "congas",
                "tambourine",
                "bass",
                "double-bass",
            )
            and f_mod >= 3.6
        )
        out[name] = StemTriageEntry(
            name=name,
            status=st,
            keep=keep,
            strongest_dbfs=round(float(b["strongest_dbfs"]), 2),
            strongest_window_s=b["strongest_window_s"],
            overall_dbfs=float(b["overall_dbfs"]),
            gated_active_dbfs=float(b["gated_active_dbfs"]),
            p95_dbfs=float(b["p95_dbfs"]),
            p99_dbfs=float(b["p99_dbfs"]),
            peak_dbfs=float(b["peak_dbfs"]),
            crest_db=float(b["crest_db"]),
            active_fraction=float(b["active_fraction"]),
            active_windows_s=list(b["active_windows_s"]),  # type: ignore[arg-type]
            duplicate_of=dup_of[name],
            bleed_source=bleed_src[name],
            bleed_correlation=bleed_corr[name],
            waveform_cosine=wav_cos[name],
            parent_residual_dbfs=parent_res_db[name],
            formant_modulation_index=f_mod,
            vocoder_talkbox_candidate=is_voc_cand,
        )
    return out


def triage_summary_dict(entries: Mapping[str, StemTriageEntry]) -> dict[str, object]:
    """Serialize triage entries into a human- and agent-readable JSON report."""
    counts: dict[str, int] = {}
    for e in entries.values():
        counts[e.status] = counts.get(e.status, 0) + 1

    def _rank(entry: StemTriageEntry) -> tuple[float, float]:
        return (max(entry.p99_dbfs, entry.strongest_dbfs), entry.p99_dbfs)

    ordered = sorted(entries.values(), key=_rank, reverse=True)
    kept = [e.name for e in ordered if e.keep]
    vocoder_alerts = [e.name for e in ordered if e.vocoder_talkbox_candidate]
    return {
        "counts": counts,
        "kept_stems": kept,
        "vocoder_talkbox_candidates": vocoder_alerts,
        "stems": {e.name: asdict(e) for e in ordered},
    }


def spectral_residual_audit(
    reference: np.ndarray,
    rebuilt: np.ndarray,
    sample_rate: int = 44_100,
    *,
    window_s: float = 10.0,
    min_ref_band_dbfs: float = -36.0,
    deficit_threshold_db: float = 8.0,
) -> list[dict[str, float | str]]:
    """Detect time-frequency holes where a rebuilt stem/mix omitted an active reference layer.

    Tiles `(reference, rebuilt)` into `window_s` segments across three musical bands
    (`low`: 40-250 Hz, `mid`: 250-2500 Hz, `high`: 2500-10000 Hz) and flags tiles where
    `reference >= min_ref_band_dbfs` yet `rebuilt` falls `>= deficit_threshold_db` below it.
    """
    if not np.isfinite(window_s) or window_s <= 0 or sample_rate <= 0:
        raise ValueError("Expected a positive window and sample rate")
    ref, replay = _channels_first(reference), _channels_first(rebuilt)
    win = max(1, round(window_s * sample_rate))
    n_fft = 4096
    hop = 1024
    hann = np.hanning(n_fft).astype(np.float32)
    freqs = np.fft.rfftfreq(n_fft, d=1.0 / sample_rate)
    bands = (
        ("low", (freqs >= 40.0) & (freqs < 250.0)),
        ("mid", (freqs >= 250.0) & (freqs < 2500.0)),
        ("high", (freqs >= 2500.0) & (freqs <= 10000.0)),
    )

    def _tile_band_dbfs(seg: np.ndarray, size: int) -> dict[str, float]:
        # Center the windows so an attack or release on a tile edge survives.
        # A truncated replay contributes silence for the missing samples.
        pad = n_fft // 2
        padded = np.pad(seg, ((0, 0), (pad, pad + size - seg.shape[1])))
        frames = np.lib.stride_tricks.sliding_window_view(padded, n_fft, axis=1)[:, ::hop]
        power = np.abs(np.fft.rfft(frames * hann, axis=-1)) ** 2
        # Sum positive and negative frequencies. Average power across channels
        # after the FFT so wide or opposite-polarity parts cannot cancel.
        power[..., 1:-1] *= 2
        mean_power = power.mean(axis=0).sum(axis=0) * hop / (size * n_fft * np.sum(hann**2))
        return {
            name: round(10.0 * np.log10(max(float(mean_power[mask].sum()), 1e-12)), 2)
            for name, mask in bands
        }

    deficits: list[dict[str, float | str]] = []
    for i0 in range(0, ref.shape[1], win):
        i1 = min(i0 + win, ref.shape[1])
        r_db = _tile_band_dbfs(ref[:, i0:i1], i1 - i0)
        b_db = _tile_band_dbfs(replay[:, i0:i1], i1 - i0)
        for b_name, _ in bands:
            rv, bv = r_db[b_name], b_db[b_name]
            gap = round(rv - bv, 2)
            if rv >= min_ref_band_dbfs and gap >= deficit_threshold_db:
                deficits.append(
                    {
                        "start_s": i0 / sample_rate,
                        "end_s": i1 / sample_rate,
                        "band": b_name,
                        "ref_dbfs": rv,
                        "rebuilt_dbfs": bv,
                        "missing_db": gap,
                    }
                )
    return deficits
