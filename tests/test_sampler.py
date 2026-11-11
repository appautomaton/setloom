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
