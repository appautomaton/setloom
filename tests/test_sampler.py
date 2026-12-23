# SPDX-License-Identifier: AGPL-3.0-only
"""Tests for multi-zone preset parsing, Hermite sampler playback, IR convolution, and LUFS scaling."""

from __future__ import annotations

import gzip
from pathlib import Path

import numpy as np
import soundfile as sf

from setloom.audio import (
    convolve_stereo_ir,
    integrated_lufs,
    load_impulse_response,
    scale_window_lufs,
)
from setloom.sampler import (
    MultiSampler,
    VelocityDrumKit,
    clear_region_cache,
    load_ableton_preset,
    repitch,
    repitch_curve,
)


def _write_sine(path: Path, freq_hz: float, dur_s: float = 0.5, sr: int = 44_100) -> None:
    t = np.arange(round(dur_s * sr), dtype=np.float32) / sr
    y = 0.4 * np.sin(2.0 * np.pi * freq_hz * t)
    sf.write(path, np.column_stack([y, y]), sr, subtype="PCM_16")


def _peak_hz(x: np.ndarray, sr: int = 44_100) -> float:
    spectrum = np.abs(np.fft.rfft(x[:, 0] * np.hanning(len(x)), n=1 << 18))
    return float(np.argmax(spectrum)) * sr / (1 << 18)


def test_hermite_repitch_and_curve_looping() -> None:
    sr = 44_100
    t = np.arange(sr // 2, dtype=np.float32) / sr
    src = np.column_stack([np.sin(2.0 * np.pi * 440.0 * t)] * 2).astype(np.float32)

    # Constant octave-up repitch with sustain loop outlasting source length
    out = repitch(src, ratio=2.0, n_frames=sr, loop=(4000, 16000))
    assert out.shape == (sr, 2)
    assert float(np.max(np.abs(out[-4000:]))) > 0.5

    # Time-varying pitch bend curve
    curve = np.linspace(1.0, 1.12246, 8000, dtype=np.float64)
    bent = repitch_curve(src, curve, loop=(4000, 16000), offset_frames=100.0)
    assert bent.shape == (8000, 2)
    assert np.isfinite(bent).all()


def test_melodic_and_drum_adg_presets(tmp_path: Path) -> None:
    clear_region_cache()
    packs = tmp_path / "Packs"
    samp_dir = packs / "TestPack/Samples"
    samp_dir.mkdir(parents=True)
    _write_sine(samp_dir / "rr1.wav", 220.0)
    _write_sine(samp_dir / "rr2.wav", 330.0)
    _write_sine(samp_dir / "snare_soft.wav", 180.0, dur_s=0.2)
    _write_sine(samp_dir / "snare_hard.wav", 260.0, dur_s=0.2)

    melodic_xml = b"""<?xml version="1.0" encoding="UTF-8"?>
    <Ableton><InstrumentBranchPreset>
      <Name Value="Sustain" />
      <ZoneSettings><KeyRange><Min Value="0"/><Max Value="127"/></KeyRange></ZoneSettings>
      <MultiSamplePart>
        <IsActive Value="true"/>
        <SampleRef><FileRef><LivePackName Value="TestPack"/><RelativePath Value="Samples/rr1.wav"/></FileRef></SampleRef>
        <KeyRange><Min Value="48"/><Max Value="72"/></KeyRange>
        <VelocityRange><Min Value="1"/><Max Value="127"/></VelocityRange>
        <SelectorRange><Min Value="0"/><Max Value="0"/></SelectorRange>
        <RootKey Value="60"/><Detune Value="0"/><SampleStart Value="0"/><SampleEnd Value="22050"/>
        <Volume Value="1.0"/><Panorama Value="-0.2"/>
        <SustainLoop><Mode Value="1"/><Start Value="2000"/><End Value="18000"/></SustainLoop>
      </MultiSamplePart>
      <MultiSamplePart>
        <IsActive Value="true"/>
        <SampleRef><FileRef><LivePackName Value="TestPack"/><RelativePath Value="Samples/rr2.wav"/></FileRef></SampleRef>
        <KeyRange><Min Value="48"/><Max Value="72"/></KeyRange>
        <VelocityRange><Min Value="1"/><Max Value="127"/></VelocityRange>
        <SelectorRange><Min Value="1"/><Max Value="1"/></SelectorRange>
        <RootKey Value="60"/><Detune Value="0"/><SampleStart Value="0"/><SampleEnd Value="22050"/>
        <Volume Value="1.0"/><Panorama Value="0.2"/>
      </MultiSamplePart>
    </InstrumentBranchPreset></Ableton>"""
    mel_adg = tmp_path / "melodic.adg"
    mel_adg.write_bytes(gzip.compress(melodic_xml))

    preset = load_ableton_preset(mel_adg, packs_root=packs)
    assert len(preset.chains) == 1
    sampler = MultiSampler(preset, packs_root=packs)
    n1 = sampler.voice(60, 100, 0.25)
    n2 = sampler.voice(60, 100, 0.25)
    assert n1.shape == n2.shape and n1.shape[1] == 2
    # Round-robin alternates left-panned rr1 and right-panned rr2
    assert float(np.mean(n1[:, 0] ** 2)) > float(np.mean(n1[:, 1] ** 2))
    assert float(np.mean(n2[:, 1] ** 2)) > float(np.mean(n2[:, 0] ** 2))

    drum_xml = b"""<?xml version="1.0" encoding="UTF-8"?>
    <Ableton><DrumBranchPreset>
      <Name Value="Snare" />
      <ZoneSettings><ReceivingNote Value="90"/><ChokeGroup Value="0"/></ZoneSettings>
      <MultiSamplePart>
        <IsActive Value="true"/>
        <SampleRef><FileRef><LivePackName Value="TestPack"/><RelativePath Value="Samples/snare_soft.wav"/></FileRef></SampleRef>
        <VelocityRange><Min Value="1"/><Max Value="64"/></VelocityRange>
        <SelectorRange><Min Value="0"/><Max Value="0"/></SelectorRange>
        <SampleStart Value="0"/><SampleEnd Value="8820"/><Volume Value="0.8"/><Panorama Value="0.0"/>
      </MultiSamplePart>
      <MultiSamplePart>
        <IsActive Value="true"/>
        <SampleRef><FileRef><LivePackName Value="TestPack"/><RelativePath Value="Samples/snare_hard.wav"/></FileRef></SampleRef>
        <VelocityRange><Min Value="65"/><Max Value="127"/></VelocityRange>
        <SelectorRange><Min Value="0"/><Max Value="0"/></SelectorRange>
        <SampleStart Value="0"/><SampleEnd Value="8820"/><Volume Value="1.0"/><Panorama Value="0.0"/>
      </MultiSamplePart>
    </DrumBranchPreset></Ableton>"""
    drum_adg = tmp_path / "kit.adg"
    drum_adg.write_bytes(gzip.compress(drum_xml))

    kit = VelocityDrumKit(drum_adg, packs_root=packs)
    # ReceivingNote 90 -> MIDI note 128 - 90 = 38 (D1 Snare)
    soft = kit.hit(38, 40)
    hard = kit.hit(38, 115)
    assert float(np.sqrt(np.mean(hard**2))) > float(np.sqrt(np.mean(soft**2)))


def test_impulse_response_and_window_lufs(tmp_path: Path) -> None:
    sr = 44_100
    rng = np.random.default_rng(7)
    t = np.arange(sr // 2, dtype=np.float64) / sr
    decay = np.exp(-8.0 * t)
    ir_raw = np.column_stack(
        [rng.standard_normal(len(t)) * decay, rng.standard_normal(len(t)) * decay]
    ).astype(np.float32)
    ir_file = tmp_path / "hall.wav"
    sf.write(ir_file, ir_raw, sr, subtype="PCM_24")

    ir = load_impulse_response(ir_file, sample_rate=sr, predelay_ms=20.0)
    assert ir.shape[1] == 2 and ir.dtype == np.float32

    # 2 seconds of silence + 2 seconds of stereo tone
    sig = np.zeros((4 * sr, 2), dtype=np.float32)
    tt = np.arange(2 * sr, dtype=np.float32) / sr
    sig[2 * sr :, 0] = 0.25 * np.sin(2.0 * np.pi * 440.0 * tt)
    sig[2 * sr :, 1] = 0.25 * np.sin(2.0 * np.pi * 554.37 * tt)

    wet = convolve_stereo_ir(sig, ir, stereo_width=1.35)
    assert wet.shape == sig.shape
    assert float(np.max(np.abs(wet[2 * sr :]))) > 0.01

    cal = scale_window_lufs(sig, 2.0, 4.0, -22.0, sample_rate=sr)
    measured = integrated_lufs(cal[2 * sr : 4 * sr], sample_rate=sr)
    assert abs(measured - (-22.0)) < 0.05


def _part(file: str, *, root: int = 60, end: str = '<SampleEnd Value="22050"/>', loop: str = "") -> str:
    return f"""
      <MultiSamplePart>
        <IsActive Value="true"/>
        <SampleRef><FileRef><LivePackName Value="TestPack"/><RelativePath Value="Samples/{file}"/></FileRef></SampleRef>
        <KeyRange><Min Value="0"/><Max Value="127"/></KeyRange>
        <VelocityRange><Min Value="1"/><Max Value="127"/></VelocityRange>
        <RootKey Value="{root}"/><Detune Value="0"/><SampleStart Value="0"/>{end}
        <Volume Value="0.9"/><Panorama Value="0.3"/>{loop}
      </MultiSamplePart>"""


def _sustain_and_release_preset(tmp_path: Path) -> tuple[Path, Path]:
    packs = tmp_path / "Packs"
    samp_dir = packs / "TestPack/Samples"
    samp_dir.mkdir(parents=True)
    _write_sine(samp_dir / "body.wav", 220.0)
    _write_sine(samp_dir / "fret_rt.wav", 900.0, dur_s=0.3)
    loop = '<SustainLoop><Mode Value="1"/><Start Value="2000"/><End Value="18000"/></SustainLoop>'
    xml = f"""<?xml version="1.0" encoding="UTF-8"?>
    <Ableton>
      <InstrumentBranchPreset><Name Value="Sustain"/>{_part("body.wav", loop=loop)}</InstrumentBranchPreset>
      <InstrumentBranchPreset><Name Value="Release"/>{_part("fret_rt.wav", end="")}</InstrumentBranchPreset>
    </Ableton>"""
    adg = tmp_path / "guitar.adg"
    adg.write_bytes(gzip.compress(xml.encode()))
    return adg, packs


def test_cached_voices_match_direct_renders(tmp_path: Path) -> None:
    from setloom.sampler import _RepitchCache

    clear_region_cache()
    adg, packs = _sustain_and_release_preset(tmp_path)
    cached = MultiSampler(adg, packs_root=packs)
    direct = MultiSampler(adg, packs_root=packs)
    direct._cache = _RepitchCache(max_frames=0)  # every request renders from scratch
    # Short, long, then short again: later requests must slice the grown prefix exactly.
    for key, vel, dur in [(60, 90, 0.05), (60, 90, 0.9), (64.5, 70, 0.2), (60, 90, 0.05), (64.5, 70, 1.4)]:
        a = cached.voice(key, vel, dur)
        b = direct.voice(key, vel, dur)
        assert a.shape == b.shape
        assert np.array_equal(a, b)
    # The 220 Hz sample has root key 60, so key 67 must sound a fifth higher.
    assert abs(_peak_hz(cached.voice(67, 90, 0.2)[:8820]) - 220.0 * 2 ** (7 / 12)) < 1.0


def test_missing_sample_end_plays_to_end_of_file(tmp_path: Path) -> None:
    clear_region_cache()
    adg, packs = _sustain_and_release_preset(tmp_path)
    preset = load_ableton_preset(adg, packs_root=packs)
    release_zone = next(c for c in preset.chains if c.release).zones[0]
    assert release_zone.end is None
    note = MultiSampler(preset, packs_root=packs).voice(60, 100, 0.01)
    # The 900 Hz release sample lasts 0.3 s from note-off; the 220 Hz body has faded by its end.
    end = note[int(0.21 * 44_100) : int(0.31 * 44_100)]
    assert abs(_peak_hz(end) - 900.0) < 1.0
    assert float(np.max(np.abs(end))) > 0.05


def test_drum_hits_are_independent_buffers(tmp_path: Path) -> None:
    clear_region_cache()
    packs = tmp_path / "Packs"
    (packs / "TestPack/Samples").mkdir(parents=True)
    _write_sine(packs / "TestPack/Samples/kick.wav", 60.0, dur_s=0.3)
    xml = f"""<?xml version="1.0" encoding="UTF-8"?>
    <Ableton><DrumBranchPreset><Name Value="Kick"/>
      <ZoneSettings><ReceivingNote Value="92"/></ZoneSettings>{_part("kick.wav", end="")}
    </DrumBranchPreset></Ableton>"""
    adg = tmp_path / "kit.adg"
    adg.write_bytes(gzip.compress(xml.encode()))
    kit = VelocityDrumKit(adg, packs_root=packs)
    first = kit.hit(36, 100, max_dur_s=0.1)
    first[:] = 0.0  # callers may mutate a hit in place
    second = kit.hit(36, 100, max_dur_s=0.2)
    assert float(np.max(np.abs(second[:4000]))) > 0.05


def test_xfade_excludes_unmatched_chains_and_scales_sustain_loop_across_sr(tmp_path: Path) -> None:
    clear_region_cache()
    packs = tmp_path / "Packs"
    (packs / "TestPack/Samples").mkdir(parents=True)
    # 48 kHz sample with a loop near the end of the file, played back at 44.1 kHz.
    sr_src = 48_000
    n_src = 24_000  # 0.5 s at 48 kHz -> 22,050 frames at 44.1 kHz (< loop_end=23,500 if unscaled!)
    t = np.arange(n_src, dtype=np.float32) / sr_src
    tone = 0.5 * np.sin(2.0 * np.pi * 220.0 * t)
    sf.write(packs / "TestPack/Samples/soft.wav", np.column_stack([tone, tone]), sr_src)
    sf.write(packs / "TestPack/Samples/hard.wav", np.column_stack([tone, tone]), sr_src)
    loud_noise = np.full((n_src, 2), 0.9, dtype=np.float32)
    sf.write(packs / "TestPack/Samples/staccato.wav", loud_noise, sr_src)

    def _loop_part(name: str) -> str:
        rel = f"Packs/TestPack/Samples/{name}"
        return f"""
        <MultiSamplePart>
          <KeyRange><Min Value="0"/><Max Value="127"/></KeyRange>
          <VelocityRange><Min Value="1"/><Max Value="127"/></VelocityRange>
          <RootKey Value="57"/><Detune Value="0"/><Volume Value="1"/><Pan Value="0"/>
          <SampleStart Value="0"/><SampleEnd Value="{n_src}"/>
          <SustainLoop><Start Value="12000"/><End Value="23520"/><Mode Value="1"/></SustainLoop>
          <SampleRef><FileRef><RelativePath Value="{rel}"/><Path Value=""/></FileRef></SampleRef>
        </MultiSamplePart>"""

    xml = f"""<?xml version="1.0" encoding="UTF-8"?>
    <Ableton>
      <InstrumentBranchPreset><Name Value="Soft"/>{_loop_part("soft.wav")}</InstrumentBranchPreset>
      <InstrumentBranchPreset><Name Value="Hard"/>{_loop_part("hard.wav")}</InstrumentBranchPreset>
      <InstrumentBranchPreset><Name Value="Staccato"/>{_loop_part("staccato.wav")}</InstrumentBranchPreset>
    </Ableton>"""
    adg = tmp_path / "multi.adg"
    adg.write_bytes(gzip.compress(xml.encode()))

    ms = MultiSampler(adg, packs_root=packs, sample_rate=44_100, xfade=(r"^Soft$", r"^Hard$"))
    note = ms.voice(57, 60, 1.5)
    # Staccato DC=0.9 chain was excluded (mean stays ~0), and 1.5 s looped tail never drops to 0!
    assert abs(float(np.mean(note[:44_100]))) < 0.05
    tail_rms = float(np.sqrt(np.mean(note[int(1.0 * 44_100) : int(1.4 * 44_100)] ** 2)))
    assert tail_rms > 0.20
