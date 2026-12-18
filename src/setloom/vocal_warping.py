# SPDX-License-Identifier: AGPL-3.0-only
"""Open-vowel time warping and articulation-locked pitch snapping for tuned vocals."""

from __future__ import annotations

from collections.abc import Sequence

import numpy as np

from setloom.audio import gaussian_smooth
from setloom.vocal_acoustics import VowelStretchability


def warp_open_vowels(
    target_times_s: np.ndarray,
    anchors: Sequence[tuple[float, float]],
    stretchability: VowelStretchability,
    *,
    min_vowel_duration_scale: float = 0.48,
    max_stretch_concentration: float = 3.2,
    strict_stretch_cap: bool = False,
    weight_floor: float = 0.065,
) -> np.ndarray:
    """Solve a monotonic source-time map that stretches open vowel nuclei and shrinks dead gaps.

    Parameters
    ----------
    target_times_s : 1D array of target playback timestamps in seconds.
    anchors : Sequence of ``(target_s, source_s)`` pairs with strictly increasing ``target_s``
        and non-decreasing ``source_s``.
    stretchability : Output of :func:`setloom.vocal_acoustics.open_vowel_stretchability`.
    min_vowel_duration_scale : Lower floor on ``dt_out / dt_src`` during compression
        (default ``0.48``, preventing open vowels from compressing faster than ``~2.08x``).
    max_stretch_concentration : Upper cap on local stretch factor ``dt_out / dt_src``.
        By default (``strict_stretch_cap=False``), blended with ``2.1 * r_bar`` for legacy
        long-sustain compatibility. Set ``strict_stretch_cap=True`` to enforce
        ``max_stretch_concentration`` via iterative water-filling whenever ``max_stretch_concentration``
        exceeds the segment's average stretch ``r_bar``.
    strict_stretch_cap : When ``True``, redistribute clipped stretch across surrounding frames
        so post-normalization ``dt_out / dt_src`` never exceeds ``max(r_bar, max_stretch_concentration)``.
    weight_floor : Additive regularizer on ``vowel_weight`` preventing single-frame slivers
        from absorbing an entire word's stretch.
    """
    anc = np.asarray(anchors, dtype=np.float64)
    if anc.ndim != 2 or anc.shape[0] < 2 or anc.shape[1] != 2:
        raise ValueError("anchors must be a sequence of at least 2 (target_s, source_s) pairs")
    if np.any(np.diff(anc[:, 0]) <= 0.0):
        raise ValueError("anchor target_s values must be strictly increasing")
    if np.any(np.diff(anc[:, 1]) < 0.0):
        raise ValueError("anchor source_s values must be non-decreasing")

    t_grid = stretchability.times_s
    w_vowel = stretchability.vowel_weight
    dead_gap = stretchability.dead_gap

    source_pts = [float(anc[0, 1])]
    dest_pts = [float(anc[0, 0])]
    for (a, u), (b, z) in zip(anc[:-1], anc[1:]):
        goal = float(b - a)
        startlen = float(z - u)
        if startlen <= 1e-7:
            dest_pts.append(float(b))
            source_pts.append(float(z))
            continue

        n_steps = max(8, int(startlen * 1000.0) + 1)
        grid = np.linspace(u, z, n_steps)
        mid = 0.5 * (grid[1:] + grid[:-1])
        w_v = np.interp(mid, t_grid, w_vowel)
        w_g = np.interp(mid, t_grid, dead_gap)
        corners = np.clip(np.minimum(mid - u, z - mid) / min(0.035, startlen * 0.18), 0.0, 1.0)
        v_wt = w_v * (0.35 + 0.65 * corners)
        r_bar = goal / startlen

        if r_bar >= 1.0:
            if float(np.mean(w_g)) > 0.05 and float(np.mean(v_wt)) > 0.04:
                base_speed = 1.0 - 0.65 * w_g
            else:
                base_speed = np.ones_like(v_wt)
            avail = r_bar - float(np.mean(base_speed))
            if avail > 0.0 and float(np.mean(v_wt)) > 0.02:
                if strict_stretch_cap:
                    if max_stretch_concentration <= r_bar:
                        speed = np.full_like(v_wt, r_bar)
                    else:
                        cap = float(max_stretch_concentration)
                        speed = np.minimum(base_speed, cap).copy()
                        weights = (v_wt + weight_floor) * np.clip(1.0 - 0.85 * w_g, 0.05, 1.0)
                        for _ in range(8):
                            rem_stretch = r_bar - float(np.mean(speed))
                            if rem_stretch <= 1e-7:
                                break
                            free = speed < cap - 1e-7
                            if not np.any(free):
                                break
                            w_free = weights * free
                            w_mean = float(np.mean(w_free))
                            if w_mean <= 1e-9:
                                speed = np.minimum(cap, speed + rem_stretch / float(np.mean(free)))
                            else:
                                speed = np.minimum(cap, speed + rem_stretch * (w_free / w_mean))
                else:
                    wt_norm = (v_wt + weight_floor) / (float(np.mean(v_wt)) + weight_floor)
                    cap = max(r_bar * 2.1, max_stretch_concentration)
                    speed = np.minimum(base_speed + avail * wt_norm, cap)
            else:
                speed = np.full_like(v_wt, r_bar)
        else:
            deficit = 1.0 - r_bar
            gap_cap = 0.82 * w_g
            gap_avail = float(np.mean(gap_cap))
            if gap_avail >= deficit and gap_avail > 1e-6:
                speed = 1.0 - gap_cap * (deficit / gap_avail)
            else:
                rem = deficit - gap_avail
                non_gap = np.clip(1.0 - w_g, 0.0, 1.0)
                base = 1.0 - gap_cap
                comp_wt = non_gap * (0.22 + 0.78 * v_wt)
                mean_cw = float(np.mean(comp_wt))
                if mean_cw > 1e-6:
                    comp_norm = comp_wt / mean_cw
                    # Enforce min_vowel_duration_scale only on speech so dead stop
                    # silences remain excised at (1 - 0.82 * w_g).
                    floor_arr = min_vowel_duration_scale * non_gap + base * (1.0 - non_gap)
                    speed = np.maximum(floor_arr, base - rem * comp_norm)
                else:
                    speed = np.full_like(v_wt, r_bar)

        length = np.cumsum(np.maximum(0.05, speed))
        dest_pts.extend(a + goal * length / length[-1])
        source_pts.extend(grid[1:])

    return np.interp(np.asarray(target_times_s, dtype=np.float64), dest_pts, source_pts)


def snap_pitch_to_articulation(
    times_s: np.ndarray,
    note_midi: np.ndarray,
    voiced_gate: np.ndarray,
    vowel_weight: np.ndarray,
    *,
    step_events: Sequence[tuple[float, float]] | None = None,
    bend_midi: np.ndarray | None = None,
    search_pre_s: float = 0.115,
    search_post_s: float = 0.055,
    unvoiced_glide_s: float = 0.012,
    sonorant_glide_s: float = 0.026,
    melisma_glide_s: float = 0.056,
    pre_leap_bend_scale: float = 0.15,
    post_leap_bend_scale: float = 0.15,
    unvoiced_settle_ratio: float = 0.0,
    unvoiced_settle_tau_s: float = 0.022,
    unvoiced_settle_cap_st: float = 0.45,
    voiced_arch_max_note_s: float = 0.0,
    dezipper_s: float = 0.008,
) -> np.ndarray:
    """Snap discrete MIDI pitch steps into unvoiced closures or sonorant dips.

    Prevents fixed-width Gaussian pitch smoothing from sweeping large intervals through the
    middle of open vowels when note steps land slightly after syllable onsets:
      - Unvoiced closure (``min(voiced_gate) < 0.25``): ``unvoiced_glide_s`` cosine ramp,
        with optional exponential vocal-fold settle tail (``unvoiced_settle_ratio``)
      - Voiced sonorant/flap dip (``min(vowel_weight) < 0.35``): ``sonorant_glide_s`` ramp
      - Genuine intra-vowel melisma: ``melisma_glide_s`` cosine portamento at ``t_step``
      - Optional continuous laryngeal arch (``voiced_arch_max_note_s > 0``) across short
        continuously voiced passing notes to eliminate flat staircase shelves
    """
    tt = np.asarray(times_s, dtype=np.float64)
    mel = np.asarray(note_midi, dtype=np.float64).copy()
    v_out = np.asarray(voiced_gate, dtype=np.float64)
    w_out = np.asarray(vowel_weight, dtype=np.float64)
    if not (len(tt) == len(mel) == len(v_out) == len(w_out)):
        raise ValueError("times_s, note_midi, voiced_gate and vowel_weight must have equal length")
    if len(tt) < 4:
        return mel + (np.asarray(bend_midi, dtype=np.float64) if bend_midi is not None else 0.0)

    bends = (
        np.zeros_like(mel)
        if bend_midi is None
        else np.asarray(bend_midi, dtype=np.float64).copy()
    )
    if len(bends) != len(tt):
        raise ValueError("bend_midi must match times_s length")

    if step_events is None:
        jumps = np.flatnonzero(np.abs(np.diff(mel)) >= 0.75)
        events = [(float(tt[idx + 1]), float(mel[idx + 1] - mel[idx])) for idx in jumps]
    else:
        events = sorted(
            [(float(t_s), float(dp)) for t_s, dp in step_events if abs(dp) >= 0.75],
            key=lambda item: item[0],
        )

    dt = float(np.median(np.diff(tt)))
    pivots: list[tuple[float, float, float, bool]] = []
    settle_specs: list[tuple[int, int, float, float, float]] = []

    for idx_e, (t_step, _dp) in enumerate(events):
        prev_mid = 0.5 * (events[idx_e - 1][0] + t_step) if idx_e > 0 else float(tt[0])
        next_mid = (
            0.5 * (t_step + events[idx_e + 1][0]) if idx_e + 1 < len(events) else float(tt[-1])
        )
        s_lo = max(prev_mid, t_step - search_pre_s)
        s_hi = min(next_mid, t_step + search_post_s)
        i_lo = int(np.searchsorted(tt, s_lo))
        i_hi = int(np.searchsorted(tt, s_hi))
        if i_hi <= i_lo + 2:
            continue

        v_win = v_out[i_lo:i_hi]
        w_win = w_out[i_lo:i_hi]
        t_win = tt[i_lo:i_hi]
        dist_pen = 0.14 * np.abs(t_win - t_step) / 0.10

        is_unvoiced = False
        if float(np.min(v_win)) < 0.25:
            best = i_lo + int(np.argmin(v_win + dist_pen))
            t_piv = float(tt[best])
            glide_s = unvoiced_glide_s
            is_unvoiced = True
        elif float(np.min(w_win)) < 0.35:
            best = i_lo + int(np.argmin(w_win + dist_pen))
            t_piv = float(tt[best])
            glide_s = sonorant_glide_s
        else:
            t_piv = t_step
            glide_s = melisma_glide_s

        probe_dt = min(0.025, 0.4 * max(t_step - prev_mid, dt), 0.4 * max(next_mid - t_step, dt))
        i_bef = int(np.clip(np.searchsorted(tt, t_step - max(probe_dt, dt)), 0, len(tt) - 1))
        i_aft = int(np.clip(np.searchsorted(tt, t_step + max(probe_dt, dt)), 0, len(tt) - 1))
        p_bef = float(mel[i_bef])
        p_aft = float(mel[i_aft])
        if abs(p_aft - p_bef) < 0.5:
            continue

        t_r0 = max(prev_mid, min(t_piv, t_step) - glide_s)
        t_r1 = min(next_mid, max(t_piv, t_step) + glide_s)
        r0 = int(np.searchsorted(tt, t_r0))
        r1 = int(np.searchsorted(tt, t_r1))
        if r1 <= r0:
            continue
        u = np.clip((tt[r0:r1] - (t_piv - 0.5 * glide_s)) / max(glide_s, 1e-4), 0.0, 1.0)
        ramp = 0.5 - 0.5 * np.cos(np.pi * u)
        mel[r0:r1] = p_bef * (1.0 - ramp) + p_aft * ramp
        pivots.append((t_piv, p_bef, p_aft, is_unvoiced))

        if is_unvoiced and unvoiced_settle_ratio > 0.0 and abs(p_aft - p_bef) >= 0.75:
            offset_0 = float(
                np.clip(
                    -unvoiced_settle_ratio * (p_aft - p_bef),
                    -abs(unvoiced_settle_cap_st),
                    abs(unvoiced_settle_cap_st),
                )
            )
            settle_specs.append((r0, r1, t_piv, next_mid, offset_0))

        if abs(p_aft - p_bef) >= 2.8:
            b0 = int(np.searchsorted(tt, max(prev_mid, t_piv - 0.030)))
            b_piv = int(np.clip(np.searchsorted(tt, t_piv), b0, len(tt)))
            b1 = int(np.searchsorted(tt, min(next_mid, t_piv + 0.065)))
            bends[b0:b_piv] *= pre_leap_bend_scale
            bends[b_piv:b1] *= post_leap_bend_scale

    if settle_specs:
        tau = max(unvoiced_settle_tau_s, 1e-4)
        for r0, r1, t_piv, next_mid, offset_0 in settle_specs:
            search_hi = int(np.searchsorted(tt, min(next_mid, t_piv + 0.120)))
            i_start = int(np.clip(np.searchsorted(tt, t_piv), r0, len(tt) - 1))
            voiced_rel = np.flatnonzero(v_out[i_start : max(i_start + 1, search_hi)] >= 0.45)
            i_ton = i_start + int(voiced_rel[0]) if voiced_rel.size > 0 else min(r1, len(tt) - 1)
            t_ton = float(tt[i_ton])
            t_end = min(next_mid, t_ton + 4.5 * tau)
            i_end = int(np.searchsorted(tt, t_end))
            if i_ton > r0:
                u_pre = np.linspace(0.0, 1.0, i_ton - r0, endpoint=False)
                mel[r0:i_ton] += offset_0 * (0.5 - 0.5 * np.cos(np.pi * u_pre))
            if i_end > i_ton:
                dt_post = tt[i_ton:i_end] - t_ton
                span = max(t_end - t_ton, 1e-4)
                taper = 0.5 + 0.5 * np.cos(np.pi * np.clip(dt_post / span, 0.0, 1.0))
                mel[i_ton:i_end] += offset_0 * np.exp(-dt_post / tau) * taper

    if voiced_arch_max_note_s > 0.0 and len(pivots) >= 2 and dt > 0.0:
        unvoiced_times = [p[0] for p in pivots if p[3]]
        for k in range(len(pivots) - 1):
            t_a, p_prev, p_mid, unv_a = pivots[k]
            t_b, _p_mid2, p_next, unv_b = pivots[k + 1]
            note_dur = t_b - t_a
            if unv_a or unv_b or not (0.035 <= note_dur <= voiced_arch_max_note_s):
                continue
            i_va = int(np.searchsorted(tt, max(float(tt[0]), t_a - 0.015)))
            i_vb = int(np.searchsorted(tt, min(float(tt[-1]), t_b + 0.015)))
            if i_vb <= i_va or float(np.min(v_out[i_va:i_vb])) < 0.45:
                continue

            prev_unv = [u_t + 0.015 for u_t in unvoiced_times if u_t < t_a]
            next_unv = [u_t - 0.015 for u_t in unvoiced_times if u_t > t_b]
            w0 = max(max(prev_unv) if prev_unv else float(tt[0]), t_a - 0.30 * note_dur)
            w1 = min(min(next_unv) if next_unv else float(tt[-1]), t_b + 0.30 * note_dur)
            if w1 <= w0 + 2.0 * dt:
                continue

            g_curve = gaussian_smooth(mel, sigma=max(0.5, (0.30 * note_dur) / dt))
            if (p_mid - p_prev) * (p_next - p_mid) < 0.0:
                mid_idx = int(np.clip(np.searchsorted(tt, 0.5 * (t_a + t_b)), 0, len(tt) - 1))
                base_ref = 0.5 * (p_prev + p_next)
                cur_amp = float(g_curve[mid_idx] - base_ref)
                target_amp = (p_mid - base_ref) * 0.96
                if abs(cur_amp) > 1e-4:
                    g_curve = g_curve + (target_amp - cur_amp) * np.exp(
                        -0.5 * ((tt - 0.5 * (t_a + t_b)) / max(0.26 * note_dur, dt)) ** 2
                    )
            taper_w = max(0.35 * note_dur, 2.0 * dt)
            u_l = np.clip((tt - w0) / taper_w, 0.0, 1.0)
            u_r = np.clip((w1 - tt) / taper_w, 0.0, 1.0)
            win = (0.5 - 0.5 * np.cos(np.pi * u_l)) * (0.5 - 0.5 * np.cos(np.pi * u_r))
            mel = mel * (1.0 - win) + g_curve * win

    combined = mel + bends
    if dezipper_s > 0.0 and dt > 0.0:
        sigma = dezipper_s / dt
        if sigma >= 0.4:
            combined = gaussian_smooth(combined, sigma=sigma)
    return combined
