# SPDX-License-Identifier: AGPL-3.0-only
"""Four playable Surge XT voices. CC1 controls brightness, velocity changes the attack."""

import well
from paths import ROOT

from setloom.surge_patch import SurgePatch

OUT = ROOT / "source/patches"


def voice(name, controls, amp, curves, routes, raw=()):
    attack, decay, sustain, release = amp
    patch = SurgePatch.from_params(
        {
            "polyphony_limit": 12.0,
            "a_velocity_vca_gain": -18.0,
            "a_amp_eg_attack": attack,
            "a_amp_eg_decay": decay,
            "a_amp_eg_sustain": float(sustain),
            "a_amp_eg_release": release,
            "a_filter_2_type": "Off",
            "a_pitch_bend_up_range": 2,
            "a_pitch_bend_down_range": 2,
            **controls,
        }
    )
    if name == "Arc":
        patch.wavetable_oscillator(2, well.contours(), position=0.16, detune=0.09)
    for param, value in raw:
        patch.set(param, value)
    for i, points in enumerate(curves, 1):
        patch.draw_lfo(i, points)
    for target, source, depth in routes:
        patch.modulate("a_" + target, source, depth)
    patch.save(OUT / f"{name}.fxp", category="Potential Well")


def main():
    OUT.mkdir(exist_ok=True, parents=True)
    # The brass opens a second time after the tongue of the note has passed.
    voice(
        "Arc",
        {
            "a_osc_1_shape": 0.0,
            "a_osc_1_unison_voices": 3,
            "a_osc_1_unison_detune": 6.5,
            "a_osc_2_mute": False,
            "a_osc_2_retrigger": True,
            "a_osc_1_volume": -2.0,
            "a_osc_2_pitch": -0.035,
            "a_osc_2_volume": -2.0,
            "a_osc_drift": 8.0,
            "a_osc_3_mute": False,
            "a_osc_3_type": "Sine",
            "a_osc_3_octave": 1.0,
            "a_osc_3_volume": -16.0,
            "a_noise_mute": False,
            "a_noise_volume": -32.0,
            "a_filter_1_type": "LP Vintage Ladder",
            "a_filter_1_cutoff": 473.0,
            "a_filter_1_resonance": 26.0,
            "a_waveshaper_type": "Asymmetric",
            "a_waveshaper_drive": 4.0,
            "a_highpass": 110.0,
        },
        (6, 365, 68, 191),
        [
            [
                (0, -0.48),
                (0.012, 0.94),
                (0.048, 0.03),
                (0.116, 0.72),
                (0.29, 0.18),
                (0.48, -0.15),
                (0.90, 0.14),
                (1.9, -0.35),
            ],
            [
                (0, -0.95),
                (0.023, -0.28),
                (0.055, 0.06),
                (0.096, 0),
                (0.35, 0),
                (0.43, 0.08),
                (0.54, -0.11),
                (0.65, 0.12),
                (0.76, -0.14),
                (0.87, 0.13),
                (0.98, -0.14),
                (1.09, 0.12),
                (1.20, -0.1),
                (1.31, 0),
            ],
        ],
        [
            ("filter1_cutoff", "lfo1", 19),
            ("filter1_cutoff", "velocity", 8),
            ("filter1_cutoff", "modwheel", 24),
            ("osc1_pitch", "lfo2", 0.65),
            ("osc2_pitch", "lfo2", 0.82),
            ("osc3_pitch", "lfo2", 0.44),
            ("osc2_param0", "lfo1", 0.51),
            ("osc2_param0", "velocity", 0.24),
            ("osc2_param0", "modwheel", 0.12),
            ("filter1_cutoff", "lfo2", 4.5),
        ],
    )
    # A wide, slowly beating pair of filters, with extra air on the second half of the swell.
    voice(
        "Horizon",
        {
            "a_filter_configuration": "Wide",
            "a_osc_1_shape": -68.0,
            "a_osc_1_width_1": 41.0,
            "a_osc_1_unison_voices": 3,
            "a_osc_1_unison_detune": 13.0,
            "a_osc_2_mute": False,
            "a_osc_2_shape": 0.0,
            "a_osc_2_unison_voices": 3,
            "a_osc_2_unison_detune": 16.0,
            "a_osc_2_octave": 1.0,
            "a_osc_2_volume": -10.0,
            "a_osc_drift": 11.0,
            "a_filter_1_type": "LP 12 dB",
            "a_filter_1_cutoff": 288.0,
            "a_filter_1_resonance": 21.0,
            "a_filter_2_type": "LP 12 dB",
            "a_filter_2_cutoff": 360.0,
            "a_filter_2_resonance": 17.0,
            "a_waveshaper_type": "Soft",
            "a_waveshaper_drive": 3.0,
            "a_highpass": 129.0,
        },
        (192, 1650, 80, 645),
        [
            [
                (0, -0.5),
                (0.42, 0.3),
                (1.1, 0.62),
                (1.8, -0.16),
                (3, 0.6),
                (4.3, 0.1),
                (6.6, -0.3),
                (9, 0.2),
            ],
        ],
        [
            ("filter1_cutoff", "lfo1", 11),
            ("filter2_cutoff", "lfo1", -4),
            ("filter1_cutoff", "modwheel", 36),
            ("filter2_cutoff", "modwheel", 37),
            ("osc1_param1", "lfo1", 0.17),
        ],
    )
    # Nearly closed between the sixteenths. A little pitch movement articulates the front.
    voice(
        "Reed",
        {
            "a_osc_1_shape": 0.0,
            "a_osc_1_retrigger": True,
            "a_osc_1_volume": -3.0,
            "a_osc_2_mute": False,
            "a_osc_2_type": "Sine",
            "a_osc_2_retrigger": True,
            "a_osc_2_volume": -5.0,
            "a_osc_3_mute": False,
            "a_osc_3_shape": -100.0,
            "a_osc_3_width_1": 31.0,
            "a_osc_3_volume": -9.0,
            "a_osc_3_octave": 1.0,
            "a_osc_drift": 3.0,
            "a_filter_1_type": "LP Vintage Ladder",
            "a_filter_1_cutoff": 158.0,
            "a_filter_1_resonance": 35.0,
            "a_waveshaper_type": "Soft",
            "a_waveshaper_drive": 6.0,
            "a_highpass": 60.0,
        },
        (1, 117, 28, 35),
        [
            [(0, 0.28), (0.004, 1), (0.018, 0.73), (0.038, 0.25), (0.088, 0.04), (0.24, -0.24)],
            [(0, 1), (0.008, 0.11), (0.019, 0), (0.2, 0)],
        ],
        [
            ("filter1_cutoff", "lfo1", 32),
            ("filter1_cutoff", "modwheel", 17),
            ("filter1_cutoff", "velocity", 10),
            ("osc1_pitch", "lfo2", 4.6),
            ("osc2_pitch", "lfo2", 2.6),
        ],
    )
    # The hammer fades to a long sine. Its return falls in the spaces the brass leaves open.
    voice(
        "Prism",
        {
            "a_osc_1_type": "FM2",
            "a_osc_1_retrigger": True,
            "a_filter_1_type": "LP 12 dB",
            "a_filter_1_cutoff": 1850.0,
            "a_filter_1_resonance": 12.0,
            "a_highpass": 185.0,
            "a_waveshaper_type": "Soft",
            "a_waveshaper_drive": 1.0,
        },
        (2, 375, 16, 320),
        [
            [(0, 1), (0.012, 0.84), (0.049, 0.34), (0.22, 0.06), (0.74, 0)],
        ],
        [
            ("osc1_param0", "lfo1", 0.13),
            ("osc1_param2", "lfo1", 0.096),
            ("osc1_param0", "velocity", 0.11),
            ("filter1_cutoff", "modwheel", 16),
            ("filter1_cutoff", "lfo1", 18),
        ],
        [
            ("a_osc1_param0", 0.11),
            ("a_osc1_param1", 2),
            ("a_osc1_param2", 0.016),
            ("a_osc1_param3", 5),
            ("a_osc1_param4", 0.5),
        ],
    )


if __name__ == "__main__":
    main()
