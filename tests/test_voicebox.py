# SPDX-License-Identifier: AGPL-3.0-only
"""Independent pitch, articulation, repeatability and CLI behavior without speech assets."""

import json

import numpy as np
import pytest
import soundfile as sf

from setloom.cli import main
from setloom.voicebox import VoiceBox

RATE = 24_000


def vowel(centre=800, duration=0.50):
    t = np.arange(round(RATE * duration)) / RATE
    k = np.arange(1, 25)
    strength = 0.04 + np.exp(-0.5 * ((k * 100 - centre) / 130) ** 2)
    return 0.12 * np.sin(2 * np.pi * 100 * t[:, None] * k) @ strength


def peak_hz(y, sr=RATE):
    return np.argmax(abs(np.fft.rfft(np.hanning(len(y)) * y, n=sr)))


def test_pitch_and_resonance_have_independent_controls():
    voice = VoiceBox.from_audio(vowel(), RATE)
    for hz in [100, 160, 200]:
        y = voice.render(hz, sample_rate=RATE, noise_gain=0)
        assert peak_hz(y) == pytest.approx(800, abs=2)
    raised = voice.render(200, sample_rate=RATE, formant_ratio=1.5, noise_gain=0)
    assert peak_hz(raised) == pytest.approx(1200, abs=2)


def test_change_notes_without_restarting_the_syllable():
    voice = VoiceBox.from_audio(vowel(100), RATE)
    pitch = np.repeat([220, 330], 100)
    y = voice.render(pitch, sample_rate=48000, duration_s=0.751, noise_gain=0)
    assert len(y) == round(0.751 * 48000)
    assert y.dtype == np.float32
    assert peak_hz(y[2000:15000], 48000) == pytest.approx(220, abs=1)
    assert peak_hz(y[-15000:-2000], 48000) == pytest.approx(330, abs=1)
    assert np.std(y[17800:18200]) > 0.01


def test_hold_and_release_on_the_articulation_clock():
    x = np.r_[vowel(), vowel(1600)]
    voice = VoiceBox.from_audio(np.column_stack([x, x]), RATE)
    y = voice.render(
        200,
        duration_s=1,
        sample_rate=RATE,
        noise_gain=0,
        time_map=[(0, 0), (0.2, 0.24), (0.67, 0.24), (0.8, 0.7), (1, 1)],
    )
    assert peak_hz(y[12000:15600]) == 800
    assert peak_hz(y[19600:23200]) == 1600


def test_noise_is_seeded_and_independent_of_carrier_register():
    rng = np.random.default_rng(5)
    dry = np.r_[np.diff(rng.normal(size=4801)) * 0.022, vowel()]
    box = VoiceBox.from_audio(dry, RATE)

    def noise(hz, seed):
        return box.render(hz, seed=seed) - box.render(hz, seed=seed, noise_gain=0)

    a = noise(150, 1)
    assert np.std(a[:6500]) > 0.003
    np.testing.assert_array_equal(a, noise(150, 1))
    np.testing.assert_allclose(a, noise(320, 1), atol=2e-6)
    assert not np.allclose(a, noise(150, 2))


@pytest.mark.parametrize(
    "kwargs",
    [
        dict(pitch_hz=[]),
        dict(pitch_hz=[120, np.nan]),
        dict(pitch_hz=0),
        dict(pitch_hz=120, formant_ratio=-1),
        dict(pitch_hz=120, noise_gain=-0.1),
        dict(pitch_hz=120, duration_s=0),
        dict(pitch_hz=120, time_map=[(0, 0), (0.3, 0.4), (0.5, 0.2)]),
        dict(pitch_hz=120, time_map=[(0, 0), (0.5, 0.51)]),
        dict(pitch_hz=120, time_map=[(0, 0), (0.25, 0.5)]),
    ],
)
def test_invalid_controls(kwargs):
    with pytest.raises(ValueError):
        VoiceBox.from_audio(vowel(), RATE).render(**kwargs)


def test_cli_reuses_takes_and_exports_additive_stems(tmp_path, monkeypatch):
    dry = tmp_path / "dry.wav"
    sf.write(dry, vowel(100), RATE)
    score = tmp_path / "score.json"
    base = dict(audio="dry.wav", notes=[[57, 0.5], [64, 0.5]], start_beat=0, gain_db=24)
    phrases = [base, dict(base, part="right", pan=1), dict(base, start_beat=1.5, pan=-1)]
    score.write_text(json.dumps(dict(bpm=120, phrases=phrases, sample_rate=24000)))
    analyzed = []
    rendered = []
    analyze = VoiceBox.from_audio
    render = VoiceBox.render

    def count_analysis(*args):
        analyzed.append(True)
        return analyze(*args)

    def count_performance(*args, **kw):
        rendered.append(True)
        return render(*args, **kw)

    monkeypatch.setattr(VoiceBox, "from_audio", staticmethod(count_analysis))
    monkeypatch.setattr(VoiceBox, "render", count_performance)
    mix = tmp_path / "mix.wav"
    args = ["voicebox", str(score), "--out", str(mix), "--stems", str(tmp_path / "parts")]
    assert main(args) == 0
    assert len(analyzed) == len(rendered) == 1
    audio, sr = sf.read(mix)
    assert sr == RATE and audio.shape == (30000, 2)
    assert 0.87 < np.max(abs(audio)) < 0.891
    lead = sf.read(tmp_path / "parts/lead.wav")[0]
    right = sf.read(tmp_path / "parts/right.wav")[0]
    np.testing.assert_allclose(audio, lead + right, atol=3e-7)
    assert np.max(abs(right[:, 0])) < 2e-7
    assert np.max(abs(audio[12000:18000])) == 0
    assert main(args) == 0
    np.testing.assert_array_equal(sf.read(mix)[0], audio)
    # A new run honors a changed take at the same path.
    sf.write(dry, vowel(800), RATE)
    assert main(args) == 0
    assert not np.allclose(sf.read(mix)[0], audio)
    flac_mix = tmp_path / "mix.flac"
    assert main(["voicebox", str(score), "--out", str(flac_mix), "--stems", str(tmp_path / "fparts")]) == 0
    assert flac_mix.is_file() and (tmp_path / "fparts/lead.flac").is_file()


def test_cli_writes_mp3_mix_and_stems_without_lossless_files(tmp_path):
    dry = tmp_path / "dry.wav"
    sf.write(dry, vowel(), RATE)
    phrases = [
        dict(audio="dry.wav", notes=[[57, 2]], start_beat=0, pan=-1),
        dict(audio="dry.wav", notes=[[64, 2]], start_beat=1, pan=1, part="right"),
    ]
    score = tmp_path / "score.json"

    def run(name, rate=44_100):
        score.write_text(json.dumps(dict(bpm=120, phrases=phrases, sample_rate=rate)))
        parts = tmp_path / f"parts-{name}"
        return main(["voicebox", str(score), "--out", str(tmp_path / name), "--stems", str(parts)])

    assert run("mix.mp3") == 0
    assert sorted(p.name for p in (tmp_path / "parts-mix.mp3").iterdir()) == ["lead.mp3", "right.mp3"]
    assert {p.name for p in tmp_path.glob("*.*")} == {"dry.wav", "score.json", "mix.mp3", "parts-mix.mp3"}
    assert run("master.flac") == 0
    for name in ["{}/lead", "{}/right", ""]:
        lossy = tmp_path / (name.format("parts-mix.mp3") + ".mp3" if name else "mix.mp3")
        exact = tmp_path / (name.format("parts-master.flac") + ".flac" if name else "master.flac")
        a, b = sf.read(lossy)[0], sf.read(exact)[0]
        # The same length and start: a shift of one sample would already leave a larger residue.
        assert a.shape == b.shape
        assert np.sqrt(np.mean((a - b) ** 2)) < 0.02 * np.sqrt(np.mean(b**2))
    assert run("odd.mp3", rate=96_000) == 1
    assert not (tmp_path / "odd.mp3").exists()


def test_cli_checks_inputs_before_writing(tmp_path):
    dry = tmp_path / "take.wav"
    sf.write(dry, vowel(), RATE)
    original = dry.read_bytes()
    score = tmp_path / "score.json"
    out = tmp_path / "out.wav"
    phrase = dict(start_beat=0, audio=dry.name, notes=[[60, 1]])

    def run(p, dest=out):
        score.write_text(json.dumps(dict(bpm=120, phrases=[p])))
        return main(["voicebox", str(score), "--out", str(dest)])

    assert run(phrase, dry) == 1
    assert dry.read_bytes() == original
    for change in [
        dict(audio="missing.wav"),
        dict(notes=[[60, 0]]),
        dict(part="../outside"),
        dict(formant_raito=1),
        dict(time_map=[[0, 0], [1, 2]]),
    ]:
        assert run(dict(phrase, **change)) == 1
    assert not out.exists()
