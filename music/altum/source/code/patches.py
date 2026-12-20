# SPDX-License-Identifier: AGPL-3.0-only
"""ALTUM. Playable Surge programs authored on the CC0 Init Saw template."""

from __future__ import annotations

import json
import math
import struct
import sys
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

import numpy as np
from session import PATCH_DIR, ROOT, SCORE_DIR, SR

from setloom.gpu import exclusive_gpu
from setloom.surge import load_surge_patch, render_surge_segments, surge_data_dir

BASE = surge_data_dir() / "patches_factory/Templates/Init Saw.fxp"

LP24 = "LP 24 dB"
LP12 = "LP 12 dB"
LAD = "LP Vintage Ladder"
OB12 = "LP OB-Xd 12 dB"
BP12 = "BP 12 dB"

# id: (filter, cut_hz, res_%, feg_st, amp_adsr_ms_pct, feg_adsr_ms_pct,
#      shape, pw, unison, detune_c, width_%, vel_vca_db, test_note, target_rms_db)
BANK = {
    12: (LP24, 124, 7, 9, (4, 170, 72, 98), (5, 88, 9, 97), 0, 50, 1, 0, 0, -9, 31, -13.3),
    13: (LAD, 235, 18, 19, (3, 162, 27, 83), (2, 95, 2, 53), -24, 33, 1, 0, 0, -14, 43, -17.3),
    14: (
        LP24,
        143,
        12,
        14,
        (231, 980, 77, 640),
        (390, 1200, 48, 800),
        -21,
        36,
        2,
        4,
        22,
        -9,
        34,
        -19.1,
    ),
    15: (
        OB12,
        538,
        18,
        22,
        (147, 1250, 48, 1370),
        (370, 970, 18, 720),
        -31,
        39,
        3,
        9,
        64,
        -14,
        53,
        -26,
    ),
    16: (LP12, 493, 21, 27, (4, 205, 16, 152), (9, 172, 4, 155), 31, 23, 2, 5, 39, -16, 62, -24.1),
    17: (
        LP24,
        870,
        9,
        21,
        (422, 2100, 77, 1650),
        (930, 1600, 21, 1100),
        -14,
        36,
        4,
        9,
        71,
        -11,
        60,
        -28.8,
    ),
    18: (
        BP12,
        1332,
        14,
        13,
        (580, 2300, 65, 1980),
        (720, 1580, 37, 1000),
        12,
        27,
        3,
        9,
        65,
        -11,
        69,
        -31.7,
    ),
    19: (
        OB12,
        892,
        22,
        21,
        (47, 595, 61, 403),
        (91, 498, 9, 318),
        14,
        32,
        3,
        7,
        43,
        -15,
        70,
        -20.85,
    ),
    20: (
        LP12,
        1670,
        16,
        15,
        (102, 550, 52, 497),
        (125, 720, 18, 405),
        24,
        31,
        2,
        8,
        56,
        -14,
        77,
        -24.6,
    ),
    21: (LAD, 523, 32, 28, (6, 297, 11, 191), (8, 185, 5, 103), -27, 31, 1, 0, 23, -17, 65, -21.5),
    22: (
        LP24,
        687,
        18,
        25,
        (13, 438, 26, 295),
        (23, 255, 9, 196),
        -24,
        34,
        2,
        6,
        61,
        -13,
        58,
        -23.7,
    ),
    23: (LP12, 2370, 8, 12, (6, 387, 17, 358), (7, 171, 4, 168), 0, 50, 2, 6, 54, -16, 74, -22.5),
    24: (BP12, 1750, 32, 19, (2, 103, 2, 68), (2, 93, 0, 96), -12, 24, 2, 9, 70, -16, 81, -30.3),
    25: (
        BP12,
        860,
        23,
        12,
        (640, 1270, 76, 306),
        (1180, 829, 45, 276),
        0,
        50,
        1,
        0,
        84,
        -13,
        64,
        -27.5,
    ),
    26: (
        LP12,
        2890,
        14,
        -26,
        (22, 1480, 15, 1485),
        (1700, 1937, 83, 1180),
        0,
        50,
        1,
        0,
        81,
        -14,
        61,
        -27.2,
    ),
    27: (
        LP12,
        2430,
        17,
        13,
        (12, 143, 17, 107),
        (8, 107, 3, 77),
        -16,
        31,
        2,
        6.1,
        53,
        -14,
        81,
        -22.45,
    ),
}
NOISE_IDS = {25, 26}
PAD_IDS = {15, 17, 18}
LEAD_IDS = {19, 20}
PLUCK_IDS = {16, 21, 22, 23, 24, 27}


def stem_name(tid: int) -> str:
    return next(SCORE_DIR.glob(f"{tid:02d}_*.mid")).stem


def fxp_path(tid: int) -> Path:
    return PATCH_DIR / f"{stem_name(tid)}.fxp"


def parse_xml(synth) -> ET.Element:
    raw = synth.preset_data
    return ET.fromstring(raw[raw.index(b"<?xml") : raw.index(b"</patch>") + 8])


def author_patch(tid: int) -> dict:
    flt, cut, res, feg, amp, feg_env, shape, pw, uni, det, wid, vel_vca, test_note, target_db = (
        BANK[tid]
    )
    cfg: dict = {
        "a_filter_1_type": flt,
        "a_filter_1_cutoff": cut,
        "a_filter_1_resonance": res,
        "a_filter_1_feg_mod_amount": feg,
        "a_velocity_vca_gain": vel_vca,
        "a_width": wid,
    }
    if tid == 12:
        cfg["a_osc_1_type"] = "Sine"
        cfg["a_osc_1_retrigger"] = True
    elif tid == 23:
        cfg.update(
            a_osc_1_type="Sine", a_osc_1_unison_voices=uni, a_osc_1_unison_detune=det, a_osc_drift=4
        )
    elif tid in NOISE_IDS:
        cfg.update(
            a_osc_1_mute=True,
            a_noise_mute=False,
            a_noise_volume=-2.5,
            a_noise_color=(-10.0 if tid == 25 else 8.0),
        )
    else:
        cfg.update(a_osc_1_shape=shape, a_osc_1_width_1=pw, a_osc_1_unison_voices=uni)
        if uni > 1:
            cfg["a_osc_1_unison_detune"] = det
        if tid in (13, 21):
            cfg["a_osc_1_retrigger"] = True
        else:
            cfg["a_osc_drift"] = 6 if tid in PAD_IDS | LEAD_IDS else 3

    for label, vals in [("amp", amp), ("filter", feg_env)]:
        for part, val in zip(("attack", "decay", "sustain", "release"), vals):
            cfg[f"a_{label}_eg_{part}"] = float(val) if part == "sustain" else f"{val} ms"

    if tid in (12, 13, 14, 15, 19, 21, 22):
        ws_type = "Asymmetric" if tid in (15, 19, 21) else "Soft"
        ws_drv = {12: 2.2, 13: 3.6, 14: 1.5, 15: 2.0, 19: 2.8, 21: 4.4, 22: 1.6}[tid]
        cfg.update(a_waveshaper_type=ws_type, a_waveshaper_drive=ws_drv)

    if tid == 12:
        cfg.update(
            a_osc_2_mute=False,
            a_osc_2_volume=-7.5,
            a_osc_2_octave=0,
            a_osc_2_shape=-18,
            a_osc_2_width_1=44,
        )
    elif tid == 23:
        cfg.update(
            a_osc_2_mute=False,
            a_osc_2_type="Sine",
            a_osc_2_volume=-9.5,
            a_osc_2_octave=1,
            a_osc_2_pitch=0.04,
        )
    elif tid in (13, 15, 16, 17, 18, 19, 20, 21, 22, 27):
        o2_vol = {
            13: -4.2,
            15: -6.0,
            16: -8.0,
            17: -7.5,
            18: -10.0,
            19: -4.0,
            20: -8.0,
            21: -2.5,
            22: -8.0,
            27: -8.5,
        }[tid]
        o2_oct = {13: 0, 15: 0, 16: 0, 17: 1, 18: 1, 19: 0, 20: 1, 21: 0, 22: 0, 27: 1}[tid]
        o2_det = -0.05 if tid in PAD_IDS else (0.06 if tid in LEAD_IDS | {21} else 0.03)
        cfg.update(
            a_osc_2_mute=False, a_osc_2_volume=o2_vol, a_osc_2_octave=o2_oct, a_osc_2_pitch=o2_det
        )

    if tid == 21:
        cfg.update(
            a_osc_3_mute=False,
            a_osc_3_volume=-10.5,
            a_osc_3_octave=-1,
            a_osc_3_shape=-14,
            a_osc_3_width_1=46,
        )
    elif tid == 19:
        cfg.update(
            a_osc_3_mute=False,
            a_osc_3_volume=-11.7,
            a_osc_3_octave=0,
            a_osc_3_shape=-22,
            a_osc_3_width_1=22,
        )

    if tid in (18, 19, 23):
        n_vol = {18: -17.5, 19: -25.6, 23: -31.0}[tid]
        n_col = {18: 26.0, 19: 16.0, 23: 28.0}[tid]
        cfg.update(a_noise_mute=False, a_noise_volume=n_vol, a_noise_color=n_col)

    if tid == 27:
        # Rounded pulse at the fundamental, a quieter octave and air in the release.
        cfg.update(
            a_osc_2_volume=-11.9,
            a_osc_2_pitch=-0.038,
            a_waveshaper_type="Soft",
            a_waveshaper_drive=1.9,
            a_filter_1_keytrack=17,
            a_noise_mute=False,
            a_noise_volume=-34,
            a_noise_color=12,
        )
    if tid == 21:
        cfg.update(a_filter_1_keytrack=49, a_osc_3_volume=-19.4, a_waveshaper_drive=3.16)
    fcfg = "Serial 1" if tid in (12, 13, 14, 21) else "Wide"
    s, info = load_surge_patch(
        BASE, sr=SR, static_params=cfg, force_filter_cfg=fcfg, verify_params=True
    )
    xml = parse_xml(s)
    for tag in xml.findall("dawExtraState"):
        xml.remove(tag)
    title = stem_name(tid).replace("_", " ").title()
    xml.find("meta").attrib.update(
        name=title,
        author="Setloom",
        category="Sounding Line",
        comment="Standalone playable Surge XT patch built on CC0 Init Saw template.",
    )
    params = xml.find("parameters")
    expected: dict[str, float] = {}
    routes: list[tuple[str, int, float]] = []

    def setp(k: str, v: float) -> None:
        node = params.find("a_" + k)
        assert node is not None, k
        node.set("value", str(v))
        expected["a_" + k] = float(v)

    def mod(k: str, src: int, depth: float) -> None:
        node = params.find("a_" + k)
        assert node is not None, k
        ET.SubElement(
            node, "modrouting", source=str(src), depth=str(depth), muted="0", source_index="0"
        )
        routes.append(("a_" + k, src, depth))

    def modern(osc_n: int, vals: list[float]) -> None:
        setp(f"osc{osc_n}_type", 8)
        for j, v in enumerate(vals):
            k = f"osc{osc_n}_param{j}"
            node = params.find("a_" + k)
            node.clear()
            node.set("type", "0" if j == 6 else "2")
            setp(k, v)

    if tid in (13, 16, 17, 18, 19, 20, 21, 22):
        sync_v = 0.0
        uni2 = 3 if tid in PAD_IDS | {19} else (1 if tid in (13, 21) else 2)
        modern(2, [0.53, -0.26, 0.38, 0.27, sync_v, 0.085, uni2])
        mod("osc2_param3", 17, 0.09 if tid in PAD_IDS else 0.04)

    if tid == 27:
        modern(2, [0.39, 0.43, 0.58, 0.25, 0, 0.051, 2])
        mod("osc1_param1", 17, 0.053)
        mod("osc2_param3", 16, 0.127)
        mod("osc1_pitch", 16, -0.114)
        mod("level_o2", 1, 0.083)
        mod("pan", 17, 0.154)
        mod("pan", 31, 0.124)
        mod("filter1_resonance", 16, 0.063)
    if tid == 21:
        modern(2, [0.63, 0.21, 0.52, 0.24, 0.0, 0.037, 1])
        mod("osc2_param4", 16, 1.23)
        mod("osc1_param1", 16, 0.11)
        mod("filter1_resonance", 1, 0.071)
        mod("filter1_resonance", 16, 0.037)
        mod("filter1_cutoff", 17, 2.9)
    if tid == 23:
        modern(2, [0.23, 0.13, 0.62, 0.32, 0, 0.056, 2])
        mod("osc2_param3", 16, 0.092)
        mod("pan", 17, 0.23)
        mod("level_o2", 16, 0.065)
    if tid == 19:
        mod("osc2_param3", 16, 0.082)
        mod("osc1_param1", 17, 0.054)
        mod("osc1_pitch", 16, -0.215)
        mod("osc2_pitch", 16, -0.11)
        mod("level_o3", 16, 0.081)
    filt_list = [1, 2] if fcfg == "Wide" else [1]
    for f_i in filt_list:
        vel_cut = 6.0 if tid == 21 else (4.8 if tid in PLUCK_IDS | {13} else 3.0)
        mod(f"filter{f_i}_cutoff", 1, vel_cut)
        if tid in PAD_IDS | LEAD_IDS | NOISE_IDS | {13}:
            mod(
                f"filter{f_i}_cutoff",
                17,
                4.2 if tid in PAD_IDS | NOISE_IDS else (2.6 if tid == 13 else 2.2),
            )
        if tid not in (12, 14):
            mod(f"filter{f_i}_cutoff", 31, 1.4)

    setp(
        "lfo0_rate",
        math.log2(
            0.214
            if tid == 27
            else 0.187
            if tid in PAD_IDS
            else (0.42 if tid in NOISE_IDS else 0.51)
        ),
    )
    setp("lfo0_trigmode", 0)
    if tid in (18, 19, 20):
        setp("lfo1_rate", math.log2(5.1))
        setp("lfo1_attack", math.log2(0.39))
        mod("pitch", 18, 0.067 if tid == 19 else 0.045)
    if tid == 21:
        mod("level_o2", 1, 0.18)
        mod("osc1_pitch", 16, 0.09)
    if tid in (13, 16, 22, 23):
        mod("osc1_pitch", 16, 0.11 if tid == 13 else 0.06)
        mod("level_o2", 1, 0.08)
    if tid in NOISE_IDS:
        mod("pan", 17, 0.34)

    payload = ET.tostring(xml, encoding="utf-8", xml_declaration=True)
    chunk = b"sub3" + struct.pack("<I", len(payload)) + bytes(24) + payload
    hdr = bytearray(BASE.read_bytes()[:60])
    hdr[28:56] = title.encode("ascii")[:27].ljust(28, b"\0")
    hdr[56:60] = struct.pack(">I", len(chunk))
    out_p = fxp_path(tid)
    out_p.write_bytes(hdr + chunk)

    s2, info2 = load_surge_patch(out_p, sr=SR, verify_params=True)
    par2 = parse_xml(s2).find("parameters")
    for k, v in expected.items():
        got = float(par2.find(k).get("value"))
        if abs(got - v) > 0.001:
            raise ValueError((tid, k, v, got))
    assert float(s2.parameters["a_filter_1_feg_mod_amount"].string_value.split()[0]) != 0.0

    dur = 0.20 if tid in PLUCK_IDS | {12, 13} else (1.4 if tid in LEAD_IDS | {14} else 2.6)
    test_notes = [
        (0.04 + j * (dur + 0.10), 0.04 + j * (dur + 0.10) + dur, test_note, 100) for j in range(3)
    ]
    x, _ = render_surge_segments(
        test_notes,
        out_p,
        int((test_notes[-1][1] + 0.30) * SR),
        sr=SR,
        verify_params=True,
        bypass_time_fx=False,
    )
    active = np.concatenate([x[round(a * SR) : round(b * SR)] for a, b, _, _ in test_notes])
    rms_val = float(np.sqrt(np.mean(active * active)))
    assert rms_val > 1e-7 and np.isfinite(active).all(), (tid, rms_val)
    gain = float((10.0 ** (target_db / 20.0)) / rms_val)
    lr = float(np.corrcoef(active.T)[0, 1]) if np.std(active[:, 0]) > 1e-7 else 1.0
    print(
        f"{tid:02d} {stem_name(tid):22s} | {info2['f1_type']:17s} | FEG={s2.parameters['a_filter_1_feg_mod_amount'].string_value:>8s} | gain={gain:5.3f} | LR={lr:+.2f}",
        flush=True,
    )
    return dict(
        id=tid,
        file=out_p.name,
        filter=info2["f1_type"],
        feg=s2.parameters["a_filter_1_feg_mod_amount"].string_value,
        gain=gain,
        target_db=target_db,
        lr=round(lr, 3),
        routes=len(routes),
    )


def build_all() -> None:
    with exclusive_gpu("Sounding Line Surge XT patch bank"):
        manifest = {}
        ids = list(map(int, sys.argv[1:])) if len(sys.argv) > 1 else sorted(BANK)
        lvl_path = PATCH_DIR / "levels.json"
        if len(sys.argv) > 1 and lvl_path.exists():
            manifest = json.loads(lvl_path.read_text())
        for tid in ids:
            manifest[str(tid)] = author_patch(tid)
        lvl_path.write_text(json.dumps(manifest, indent=2))
        with zipfile.ZipFile(ROOT / "Sounding-Line-Surge-XT.zip", "w", zipfile.ZIP_DEFLATED) as zf:
            for tid in sorted(BANK):
                p = fxp_path(tid)
                if p.exists():
                    zf.write(p, f"Sounding-Line/{p.name}")
        print(f"Authored and verified {len(ids)} standalone Surge XT patches -> {PATCH_DIR}")


if __name__ == "__main__":
    build_all()
