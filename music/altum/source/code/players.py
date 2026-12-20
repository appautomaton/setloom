# SPDX-License-Identifier: AGPL-3.0-only
"""Playable factory multisamples for the horn, strings and attack registers."""

from functools import lru_cache

import numpy as np
from drums import PACKS, hp, pan, repitch
from session import SR

from setloom.sampler import load_ableton_preset, read_sample_region, repitch_curve

PLAYERS = {
    28: ("Orchestral Brass", "French Horn Solo Legato", 0.44, 0.072, 0.079),
    29: ("Orchestral Strings", "Cello Solo Legato", 0.62, 0.136, 0.084),
    30: ("Orchestral Mallets", "Vibraphone Hits", 0.31, 0.013, 0.065),
    32: ("Orchestral Strings", "Viola Section Legato", 0.76, 0.174, 0.078),
    31: ("Orchestral Mallets", "Marimba Cloth Hits", 0.115, 0.003, 0.083),
}


@lru_cache
def zones(i):
    pack, title, *_ = PLAYERS[i]
    p = next((PACKS / pack / "Sounds").rglob(title + ".adg"))
    return load_ableton_preset(p, packs_root=PACKS).chains[0].zones


@lru_cache
def source(z):
    a = read_sample_region(z.path, z.start, z.end, sample_rate=SR)
    if a.shape[1] < 2:
        a = np.repeat(a, 2, axis=1)
    edge = np.flatnonzero(abs(a[:SR]).max(1) > max(1e-6, np.max(abs(a[:SR])) * 0.035))
    a = hp(a[max(0, int(edge[0]) - 600) :], 64)
    return a


def play(i, events, n):
    bank = zones(i)
    y = np.zeros((n, 2), "f")
    _, _, release, attack, amp = PLAYERS[i]
    for j, (t, u, k, v) in enumerate(events):
        z = min(
            bank, key=lambda a: (not a.covers(k, v), abs(k - a.root), abs(v - sum(a.vels) * 0.5))
        )
        src = source(z)
        ratio = 2 ** ((k - z.root + z.detune * 0.01) / 12)
        h = max(0.02, u - t)
        start = round(t * SR)
        m = min(n - start, round((h + release) * SR))
        if m < 3:
            continue
        a = np.arange(m) / SR
        env = (1 - np.exp(-a / attack)) * np.clip(1 - (a - h).clip(0) / release, 0, 1) ** 2
        if i in (28, 29, 32):
            bend = (-0.33 if i == 28 else -0.11) * np.exp(-a / 0.074) + 0.029 * np.sin(
                2 * np.pi * 4.61 * a + 0.34 * j
            ) * np.minimum(1, a / 0.27)
            speeds = ratio * 2 ** (bend / 12)
            pos = np.cumsum(speeds) - speeds
            end = len(src) - 4
            if pos[-1] >= end:
                end = int(0.83 * end)
                cross = min(int(0.22 * SR), end // 5)
                begin = int(0.36 * end)
                p = np.where(
                    pos < begin + cross,
                    pos,
                    begin + cross + (pos - begin - cross) % (end - begin - cross),
                )
                ix = p.astype(int)
                mix = (p - ix)[:, None]
                hit = src[ix] * (1 - mix) + src[ix + 1] * mix
                sel = p > end - cross
                w = ((p[sel] - end + cross) / cross)[:, None]
                alt = (
                    src[ix[sel] - end + cross + begin] * (1 - mix[sel])
                    + src[ix[sel] - end + cross + begin + 1] * mix[sel]
                )
                hit[sel] = hit[sel] * np.cos(w * np.pi / 2) + alt * np.sin(w * np.pi / 2)
            else:
                hit = repitch_curve(src, speeds)
            env *= np.interp(a / h, [0, 0.13, 0.37, 0.78, 1], [0.77, 0.95, 1.07, 0.87, 0.63])
            gain = amp / max(0.0001, float(np.mean(src[:SR] ** 2) ** 0.5))
        else:
            hit = repitch(src, ratio, m)
            gain = amp / max(0.0001, float(abs(src).max())) * 2.7
        y[start : start + m] += (
            pan(
                hit,
                (
                    -0.155
                    if i == 28
                    else -0.18
                    if i == 32
                    else 0.185
                    if i == 29
                    else (-1) ** j * 0.32
                ),
            )
            * (gain * (v / 100) ** 1.51 * env)[:, None]
        )
    return y
