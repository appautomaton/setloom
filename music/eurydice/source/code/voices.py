"""Playable patches. The note files, not the composer, drive the players."""

from parts import *
from kit import render_drums, hp, lp, bp, eq, pan, PACKS, IR_ROOT
import numpy as np, mido, math, struct, xml.etree.ElementTree as ET
from functools import lru_cache
from bisect import bisect_left
from setloom.sampler import load_ableton_preset, read_sample_region, repitch_curve, repitch
from setloom.surge import load_surge_patch, parse_physical_value, set_surge_param

MOOD = PACKS / "Mood Reel/Samples"


def playfile(i):
    t = 0
    held = {}
    ev = []
    wheel = []
    for m in mido.MidiFile(midi(i)):
        t += m.time
        if m.type == "note_on" and m.velocity:
            held[m.note] = (t, m.velocity)
        elif m.type in ["note_on", "note_off"] and m.note in held:
            s, v = held.pop(m.note)
            ev.append((s, t, m.note, v))
        elif m.type == "pitchwheel":
            wheel.append((t, m.pitch * 12 / 8192))
    assert not held
    return sorted(ev), wheel


# Base programs are our own editable oscillator designs. These variations are
# written as self-contained Surge XT patches before the first note is played.
# template,cut,res,FEG,A,D,S,R,drive,slow motion period (seconds)
spec = {
    14: (12, 99, 0.09, 7, 0.004, 0.2, 0.89, 0.053, 2.55, 8.24),
    15: (13, 182, 0.285, 22, 0.003, 0.084, 0.54, 0.049, 6.9, 4.91),
    16: (21, 197, 0.14, 11, 0.010, 0.093, 0.32, 0.066, 0, 3.78),
    17: (14, 143, 0.18, 10, 0.23, 0.81, 0.79, 0.55, 2.3, 5.2),
    20: (15, 610, 0.18, 18, 0.22, 0.55, 0.82, 0.88, 3.75, 5.45),
    21: (17, 540, 0.125, 13, 0.42, 1.1, 0.83, 1.26, 0, 7.55),
    24: (19, 915, 0.21, 13, 0.033, 0.41, 0.78, 0.235, 3.85, 5.75),
    26: (27, 765, 0.096, 6.7, 0.014, 0.132, 0.59, 0.112, 1.15, 5.72),
    27: (18, 640, 0.296, 3, 0.105, 0.38, 0.84, 0.278, 1.8, 6.63),
    28: (20, 1030, 0.34, 11, 0.39, 1.61, 0.77, 1.41, 0, 4.99),
    30: (23, 4300, 0.14, 7, 0.009, 0.11, 0.17, 0.32, 0, 4.1),
    31: (21, 590, 0.39, 26, 0.005, 0.165, 0.27, 0.112, 5.82, 4.29),
    32: (20, 1560, 0.18, 7, 0.33, 1.0, 0.67, 1.45, 0, 6.9),
    34: (25, 1650, 0.235, 12, 0.48, 0.9, 0.78, 0.64, 0, 6.4),
    35: (14, 114, 0.13, 9, 0.19, 0.36, 0.64, 0.18, 2.1, 4.6),
    39: (18, 1700, 0.29, 11, 0.17, 0.74, 0.63, 0.61, 0, 5.85),
    40: (26, 6210, 0.21, -20, 0.045, 0.4, 0.14, 0.67, 0, 7.73),
}


def bank(only=None):
    for i, (tid, cut, res, depth, attack, dec, sus, rel, drive, period) in spec.items():
        if only is not None and i not in only:
            continue
        base = (PATCH / (slug(i) + ".fxp")).read_bytes()
        xml = ET.fromstring(base[92 : 92 + struct.unpack_from("<I", base, 64)[0]])
        params = xml.find("parameters")

        def setp(k, val):
            node = params.find("a_" + k)
            assert node is not None, k
            node.set("value", str(val))

        for j in [1, 2]:
            setp(f"filter{j}_cutoff", 12 * math.log2(cut / 440))
            setp(f"filter{j}_resonance", res)
            setp(f"filter{j}_envmod", depth)
        for k, v in [("attack", attack), ("decay", dec), ("release", rel)]:
            setp("env1_" + k, math.log2(v))
        setp("env1_sustain", sus)
        setp("ws_drive", drive)
        for k in ["up", "dn"]:
            setp("pbrange_" + k, 12)
        setp("lfo0_rate", -math.log2(period))
        if i in [15, 16, 26, 31]:
            setp("env2_decay", math.log2({15: 0.063, 16: 0.079, 26: 0.093, 31: 0.105}[i]))
        if i == 24:
            setp("osc1_param0", 0.32)
            setp("osc1_param1", 0.235)
            setp("osc1_param6", 1)
            setp("lfo1_rate", math.log2(5.27))
            setp("lfo1_attack", math.log2(0.53))
        if i == 26:
            setp("osc1_param0", -0.48)
            setp("osc1_param1", 0.43)
            setp("osc1_param6", 2)
            setp("filter1_type", 1)
            setp("filter2_type", 1)
            setp("env2_attack", math.log2(0.025))
            setp("env2_release", math.log2(0.056))
            setp("env2_sustain", 0.125)
            setp("osc1_param5", 0.042)
            setp("level_noise", 0.142)
            setp("osc2_param0", 0.53)
            setp("osc2_param1", 0.045)
            setp("level_o2", 0.36)
            setp("vca_velsense", -18)
            for j in (1, 2):
                for r in params.find(f"a_filter{j}_cutoff").findall("modrouting"):
                    if r.get("source") == "1":
                        r.set("depth", "5.5")
        if i == 15:
            setp("osc1_param0", -0.33)
        if i == 27:
            # A bowed saw below a narrower octave. The low partials let
            # the filter travel before the top begins to shine.
            for key, val in {
                "osc1_octave": -1,
                "osc1_param0": -0.064,
                "osc1_param1": 0.29,
                "osc1_param5": 0.125,
                "osc1_param6": 4,
                "osc2_octave": 0,
                "osc2_param0": 0.83,
                "osc2_param1": 0.27,
                "osc2_param2": 0.055,
                "osc2_param3": 0.223,
                "osc2_param5": 0.079,
                "osc2_param6": 3,
                "osc2_pitch": -0.037,
                "level_o2": 0.77,
                "level_noise": 0.381,
                "noisecol": 0.05,
                "ws_type": 1,
                "filter1_type": 2,
                "filter2_type": 2,
                "env2_attack": -5.82,
                "env2_sustain": 0.16,
                "env2_decay": -3.69,
                "env2_release": -3.14,
            }.items():
                setp(key, val)
            for j in (1, 2):
                for r in params.find(f"a_filter{j}_cutoff").findall("modrouting"):
                    if r.get("source") == "17":
                        r.set("depth", "1.25")
        if i == 16:
            # Leave the corners round before the post filter. No drive on
            # this layer: a pair of oscillators supplies the body.
            setp("ws_type", 0)
            setp("osc1_param0", -0.34)
            setp("mute_o3", 1)
            setp("osc2_pitch", 0)
            setp("level_o2", 0.49)
            setp("env2_attack", math.log2(0.01))
        if i in (20, 21, 32):
            for name in ("pitch", "osc1_pitch", "osc2_pitch", "osc3_pitch"):
                param = params.find("a_" + name)
                for route in param.findall("modrouting"):
                    param.remove(route)
                setp(name, 0)
            setp("drift", 0)
            setp("osc1_param5", 0.032)
            setp("osc2_param5", 0.041)
        if i in (24, 26, 27):
            # Keep the center steady and let the filter and PWM shape the phrase.
            # Removing the pitch routes also stops the negative attack excursion.
            for name in ("pitch", "osc1_pitch", "osc2_pitch", "osc3_pitch"):
                param = params.find("a_" + name)
                for route in param.findall("modrouting"):
                    param.remove(route)
                setp(name, 0)
            setp("drift", 0)
            setp("osc1_param5", {24: 0.01, 26: 0.031, 27: 0.044}[i])
            setp("osc2_param5", {24: 0.022, 26: 0.034, 27: 0.046}[i])
            if i == 24:
                setp("osc2_param6", 3)
                setp("level_o2", 0.727)
                setp("osc3_param5", 0.012)
        if i == 26:
            # A short pressure pulse into a longer, warm string decay.
            for key, val in {
                "osc1_param0": -0.21,
                "osc1_param1": 0.238,
                "osc1_param5": 0.058,
                "osc2_param0": 0.33,
                "osc2_param1": 0.21,
                "level_o2": 0.57,
                "level_noise": 0.103,
                "env1_attack": math.log2(0.012),
                "env1_decay": math.log2(0.179),
                "env1_sustain": 0.43,
                "env1_release": math.log2(0.148),
                "env2_attack": math.log2(0.012),
                "env2_decay": math.log2(0.108),
                "filter1_resonance": 0.162,
                "filter1_envmod": 11.4,
                "filter1_type": 10,
                "filter1_subtype": 0,
                "ws_drive": 2.7,
            }.items():
                setp(key, val)
        if i == 24:
            setp("env1_attack", math.log2(0.086))
            setp("env1_release", math.log2(0.318))
            setp("env2_attack", math.log2(0.121))
            setp("env2_decay", math.log2(0.69))
            setp("osc1_param0", 0.105)
            setp("level_o2", 0.61)
        if i == 20:
            setp("env1_attack", math.log2(0.41))
            setp("env1_release", math.log2(0.94))
            setp("ws_drive", 4.85)
        if i == 31:
            setp("filter1_resonance", 0.23)
            setp("filter1_envmod", 17)
        meta = xml.find("meta")
        if meta is not None:
            meta.set("name", NAMES[i])
            meta.set("category", TITLE)
        payload = ET.tostring(xml, encoding="utf-8", xml_declaration=True)
        chunk = b"sub3" + struct.pack("<I", len(payload)) + bytes(24) + payload
        hdr = bytearray(base[:60])
        hdr[28:56] = slug(i).encode()[:27].ljust(28, b"\0")
        hdr[56:60] = struct.pack(">I", len(chunk))
        (PATCH / (slug(i) + ".fxp")).write_bytes(hdr + chunk)


from conduct import MOVES


def bends(wheel, t):
    if not wheel:
        return np.zeros(len(t))
    # A glide starts at a marked attack, never across a previous sustained note.
    pts = []
    for u, v in wheel:
        if pts and u - pts[-1][0] > 0.24 and abs(v) > 0.29:
            pts.append((u - 0.002, pts[-1][1]))
        pts.append((u, v))
    return np.interp(t, *np.array(pts).T)


def play_surge(i, ev, wheel):
    y = np.zeros((N, 2), "f")
    if not ev:
        return y
    prog = PATCH / (slug(i) + ".fxp")
    inst, info = load_surge_patch(prog, sr=SR, verify_params=True, bypass_time_fx=False)
    assert info["scene_mode"] == "Single" and info["f1_type"] != "Off", info
    usemove = i in MOVES
    if usemove:
        knobs = ["a_filter_1_cutoff"] + (
            ["a_filter_2_cutoff"] if info["filter_cfg"] in ["Stereo", "Wide"] else []
        )
        scale = sorted(
            (p[0], v)
            for v in inst.parameters[knobs[0]].valid_values
            if (p := parse_physical_value(v)) and p[0] > 0
        )
        hz = [v[0] for v in scale]
        points = np.array(MOVES[i]).T
    if i == 27:
        # Avoid an exposed stationary resonance in the ear's most sensitive band.
        # The second filter arrives just behind the first, following the same arm.
        lag = 0.128 / B
    msgs = []
    for a, b, p, v in ev:
        msgs.extend(
            [(round(a * SR), 2, bytes([144, p, v])), (round(b * SR), 0, bytes([128, p, 0]))]
        )
    if wheel:
        ticks = np.arange(0, N, 192)
        for frame, st in zip(ticks, bends(wheel, ticks / SR)):
            pb = round(8192 + 8192 * st / 12)
            msgs.append((int(frame), 1, bytes([224, pb & 127, pb >> 7])))
    msgs.sort()
    j = 0
    last = -1
    if i == 15:
        # The pickup opens the filter further than a ghost. Read the
        # performed MIDI velocities a few ms before each actual trigger.
        touches = [(a - 0.006, v) for a, _, _, v in ev if a >= 0]
        next_touch = 0
        colour = 1.0
    block = 240 if i == 27 else 480 if i == 26 else 960
    first_frame = 0 if i == 15 else max(0, int((ev[0][0] - 1.6) * SR) // block * block)
    stop_frame = min(N, round((max(e[1] for e in ev) + 4.5) * SR))
    for start in range(first_frame, stop_frame, block):
        end = min(start + block, N)
        t = (start + end) * 0.5 / SR
        if usemove:
            val = np.interp(t / B, *points) * (
                1
                + (0.126 if i in (26, 27, 28, 31) else 0.039)
                * math.sin(math.tau * t / spec[i][-1] + i * 0.78)
            )
            if i == 15:
                if start == 0:
                    for param, value in [
                        ("a_amp_eg_attack", 5.3),
                        ("a_amp_eg_release", 33.0),
                        ("a_amp_eg_decay", 85.0),
                        ("a_amp_eg_sustain", 48.0),
                        ("a_filter_1_resonance", 24.6),
                        ("a_filter_1_feg_mod_amount", "18.5 semitones"),
                    ]:
                        set_surge_param(inst, param, value, verify=True)
                while next_touch < len(touches) and touches[next_touch][0] <= t:
                    colour = 2 ** ((touches[next_touch][1] - 100) / 101)
                    next_touch += 1
                val *= colour
            k = min(len(hz) - 1, bisect_left(hz, val))
            if k != last or i == 27:
                for ix, key in enumerate(knobs):
                    kk = k
                    if i == 27 and ix == 1:
                        shifted = np.interp(t / B - lag, *points)
                        shifted *= 1 + 0.074 * math.sin(
                            math.tau * t / spec[i][-1] + i * 0.78 + 0.61
                        )
                        kk = min(len(hz) - 1, bisect_left(hz, shifted))
                    setattr(inst, key, scale[kk][1])
                last = k
        notes = []
        while j < len(msgs) and msgs[j][0] < end:
            frame, _, m = msgs[j]
            notes.append((m, (frame - start) / SR))
            j += 1
        y[start:end] = inst(notes, duration=(end - start) / SR, sample_rate=SR, reset=False).T[
            : end - start
        ]
    return y


@lru_cache
def sample(path):
    x = read_sample_region(path, sample_rate=SR)
    onset = np.argmax(abs(x).max(1) > 0.017 * abs(x).max())
    return x[max(0, onset - 42) :].copy()


@lru_cache
def zones(title):
    if title == "Upright Piano":
        path = next(PACKS.glob("Upright Piano*/Instruments/**/Upright Piano.adg"))
        chains = load_ableton_preset(path, packs_root=PACKS).chains
        return next(c.zones for c in chains if c.name == "1 - Long (Pedal up) Sustain")
    path = next(PACKS.glob("Orchestral */Sounds/**/" + title + ".adg"))
    chains = load_ableton_preset(path, packs_root=PACKS).chains
    bank = [c for c in chains if c.name == "Sustain"]
    assert len(bank) == 1
    return bank[0].zones


@lru_cache
def held_phrase():
    """Splice stable vowels from the same singer, keeping the real transitions."""

    def voice(label):
        return sample(PACKS / f"Voice Box/Samples/Veronica/Veronica {label}.aif")

    def join(left, right, lo, at, width):
        # Align these two recordings locally within a few glottal cycles.
        # Do not alter either performance's playback speed.
        a, n, r = round(lo * SR), round(width * SR), round(at * SR)
        side = round(0.008 * SR)
        test = right[r - side : r + side + n].mean(1)
        ref = left[a : a + n].mean(1)
        norm = np.sqrt(np.maximum(1e-11, np.convolve(test**2, np.ones(n), mode="valid")))
        offset = r - side + int(np.argmax(np.correlate(test, ref, mode="valid") / norm))
        piece = right[offset:].copy()
        scale = np.clip(np.std(ref) / max(1e-6, np.std(piece[:n])), 0.74, 1.26)
        piece *= scale
        f = (0.5 - 0.5 * np.cos(np.linspace(0, np.pi, n)))[:, None]
        piece[:n] = (1 - f) * left[a : a + n] + f * piece[:n]
        return np.concatenate([left[:a], piece]), a - offset

    original = voice("C4-G#3-G3 Fmin A")
    longer, delta = join(voice("C4 A long"), original, 1.155, 0.515, 0.069)
    middle, shift = join(longer, voice("G#3 A long"), delta / SR + 1.104, 0.32, 0.067)
    line, offset = join(middle, original, shift / SR + 1.48, 1.333, 0.071)
    result, _ = join(line, voice("G3 A long 120_1"), offset / SR + 1.616, 0.123, 0.074)
    # The sustain sample starts with a fully voiced vowel. Keep the singer's
    # quieter approach from her whole phrase instead. Align a few cycles of
    # the incoming take without shifting either of the later sung turns.
    attack = read_sample_region(
        PACKS / "Voice Box/Samples/Veronica/Veronica C4-G#3-G3 Fmin A.aif", sample_rate=SR
    )
    pickup = round(VOCAL_PICKUP * SR)
    start, width, search = round(0.139 * SR), round(0.088 * SR), round(0.004 * SR)
    ref = result[start : start + width].mean(1)
    j = pickup + start
    overlap = attack[j - search : j + width + search].mean(1)
    lag = int(np.argmax(np.correlate(overlap, ref, mode="valid"))) - search
    # Move only the quiet lead-in. The sustained vowel starts at the
    # original sample position and retains the original recording speed.
    head = attack[np.clip(np.arange(j + width) + lag, 0, len(attack) - 1)].copy()
    head[:720] *= np.sin(np.linspace(0, np.pi / 2, 720)[:, None]) ** 2
    xfade = np.sin(np.linspace(0, np.pi / 2, width)[:, None]) ** 2
    head[j:] = (1 - xfade) * head[j:] + xfade * result[start : start + width]
    result = np.concatenate((head, result[start + width :]))
    return result, delta + pickup, offset + pickup


def take(i, k, v):
    if i == 22:
        return held_phrase()[0], 72
    if i == 29:
        who = "Maike"
        phon = "O"
        names = {
            60: "C3",
            62: "D3",
            64: "E3",
            66: "F#3",
            68: "G#3",
            70: "A#3",
            72: "C4",
            74: "D4",
            76: "E4",
        }
        for r in sorted(names, key=lambda x: abs(k - x)):
            path = PACKS / f"Voice Box/Samples/{who}/{who} {names[r]} {phon} long.aif"
            if path.exists():
                return sample(path), r
    if i in [12, 37, 38]:
        return sample(
            {
                12: MOOD / "Field Recordings/Dragging Metallic Rod.aif",
                37: MOOD / "Multisamples/Piano/Prepared Piano/Prepared Piano Metal 13.aif",
                38: MOOD / "Field Recordings/Klong Chao Waterfall 02.aif",
            }[i]
        ), (69 if i == 37 else 60)
    name = {
        13: "Marimba Cloth Hits",
        18: "Cello Solo Legato",
        19: "Viola Section Legato",
        23: "Bb Clarinet Solo Legato",
        25: "Upright Piano",
        33: "Vibraphone Hits",
        36: "Violin Solo Legato",
    }[i]
    zone = min(
        zones(name), key=lambda z: (not z.covers(k, v), abs(k - z.root), abs(v - sum(z.vels) * 0.5))
    )
    src = read_sample_region(zone.path, zone.start, zone.end, sample_rate=SR)
    ix = np.argmax(abs(src).max(1) > 0.025 * abs(src).max())
    return src[max(0, ix - 300) :], zone.root - zone.detune * 0.01


def play_sample(i, ev, wheel):
    y = np.zeros((N, 2), "f")
    att, rel = {
        12: (0.004, 0.03),
        13: (0.002, 0.19),
        18: (0.066, 0.37),
        19: (0.132, 0.53),
        22: (0.032, 0.137),
        23: (0.19, 0.5),
        25: (0.0018, 0.315),
        29: (0.002, 0.025),
        33: (0.002, 0.018),
        36: (0.196, 0.49),
        37: (0.002, 0.06),
        38: (0.24, 0.56),
    }[i]
    for j, (a, b, k, v) in enumerate(ev):
        src, root = take(i, k, v)
        start = round(a * SR)
        h = b - a
        m = min(N - start, round((h + rel) * SR))
        if m < 4:
            continue
        if i == 22:
            shift = held_phrase()[1] / SR
            # MIDI boundaries are rounded to the nearest tick as a group.
            first = round((0.96 + shift) * TICKS / B) * B / TICKS
            second = round((1.48 + held_phrase()[2] / SR) * TICKS / B) * B / TICKS
            segments = [(0, first, 72), (first, second, 68), (second, len(src) / SR, 67)]
            # Resolve each attack independently, even when another note is deleted.
            lo, hi, anchor = min(segments, key=lambda z: (abs(k - z[2]), abs(h - (z[1] - z[0]))))
            raw = src[round(lo * SR) : round(hi * SR)]
            frames = round(b * SR) - start
            diff = k - anchor
            if diff == 0 and abs(frames - len(raw)) < 32:
                # Quantization at 960 PPQ can move an edit point by a few samples.
                out = raw[:frames].copy()
            else:
                out = repitch(raw, 2 ** (diff / 12), frames)
                fade = min(len(out) // 3, 600)
                out[:fade] *= np.linspace(0, 1, fade)[:, None]
                out[-fade:] *= np.linspace(1, 0, fade)[:, None]
            y[start : start + len(out)] += out * (v / 96)
            continue
        t = np.arange(m) / SR
        pitch = bends(wheel, a + t)
        if i in [18, 19, 36]:
            pitch += -0.16 * np.exp(-t / 0.09) + 0.024 * np.sin(
                math.tau * 4.71 * t + 0.33 * j
            ) * np.minimum(1, t / 0.29)
        speed = 2 ** ((k - root + pitch) / 12)
        pos = np.cumsum(speed)
        if pos[-1] >= len(src) - 4 and i in (18, 19, 23, 36, 38):
            end = int(len(src) * 0.78)
            st = int(len(src) * 0.29)
            fade = min(int(0.108 * SR), (end - st) // 4)
            ix = pos.copy()
            after = pos >= end
            ix[after] = st + fade + (pos[after] - end) % (end - st - fade)
            hit = np.stack([np.interp(ix, np.arange(len(src)), ch) for ch in src.T], axis=1)
            blend = ix >= end - fade
            w = (ix[blend] - end + fade)[:, None] / fade
            alt = np.stack(
                [np.interp(st + ix[blend] - end + fade, np.arange(len(src)), ch) for ch in src.T],
                axis=1,
            )
            hit[blend] = hit[blend] * np.cos(w * math.pi * 0.5) + alt * np.sin(w * math.pi * 0.5)
        else:
            hit = repitch_curve(src, speed)
        env = (1 - np.exp(-t / att)) * np.maximum(0, 1 - np.maximum(t - h, 0) / rel) ** 2
        if i in (18, 19, 23, 36):
            env *= np.interp(
                t / h,
                [0, 0.08, 0.28, 0.62, 0.84, 0.99, 1.3],
                [0.7, 0.9, 1.02, 0.96, 0.91, 0.68, 0.57],
            )
        if i in (29, 33):
            env *= np.minimum(1, np.exp(-t / max(0.13, h * 0.45)))
            hit = hit[::-1]
            env = env[::-1]
        gain = (v / 100) ** 1.23 / max(np.sqrt(np.mean(src[:SR] ** 2)), 1e-6)
        out = hit * (gain * env)[:, None]
        y[start : start + m] += out.astype("f")
    return y


def play(i):
    ev, wheel = playfile(i)
    if i <= 11:
        return render_drums(i, ev, N)
    if i in spec:
        return play_surge(i, ev, wheel)
    return play_sample(i, ev, wheel)


if __name__ == "__main__":
    bank()
