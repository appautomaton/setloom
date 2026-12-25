# SPDX-License-Identifier: AGPL-3.0-only

import numpy as np
import pytest
from scipy.signal import resample_poly

from setloom.audio import (
    beat_pump_envelope,
    integrated_lufs,
    limit_peak,
    master,
    mono_below,
    ms_width,
    normalize_peak,
    peak_dbfs,
)


def test_ms_width_preserves_shape_and_mono_mid() -> None:
    audio = np.column_stack([np.linspace(-0.5, 0.5, 128), np.linspace(-0.5, 0.5, 128)]).astype(
        np.float32
    )

    widened = ms_width(audio, 1.8)

    assert widened.shape == audio.shape
    np.testing.assert_allclose(widened, audio, atol=1e-6)


def test_pump_envelope_starts_below_unity() -> None:
    envelope = beat_pump_envelope(44_100, bpm=120, depth_db=6, release_ms=250)

    assert envelope.shape == (44_100,)
    assert envelope[0] < 1.0
    assert envelope.max() <= 1.0
    assert envelope.min() > 0.0


def test_normalize_peak_hits_target() -> None:
    audio = np.array([[0.25, -0.5], [0.125, 0.1]], dtype=np.float32)

    normalized = normalize_peak(audio, target_dbfs=-6.0)

    assert normalized.shape == audio.shape
    assert np.max(np.abs(normalized)) == np.float32(10 ** (-6.0 / 20.0))


def test_mono_below_preserves_stereo_shape() -> None:
    left = np.sin(np.linspace(0, 1, 2048, dtype=np.float32) * 30)
    right = -left
    audio = np.column_stack([left, right]).astype(np.float32)

    processed = mono_below(audio, 120)

    assert processed.shape == audio.shape


def test_integrated_lufs_returns_finite_value() -> None:
    tone = np.sin(np.linspace(0, np.pi * 64, 44_100, dtype=np.float32)) * 0.1
    audio = np.column_stack([tone, tone]).astype(np.float32)

    assert np.isfinite(integrated_lufs(audio))


def test_master_hits_target_lufs_with_stereo_meter() -> None:
    # A quiet 1 kHz sine needs only gain (no limiting), so it lands exactly on target.
    sr = 44_100
    tone = np.sin(np.linspace(0, 2 * np.pi * 1000 * 2.0, sr * 2, dtype=np.float32)) * 0.2
    audio = np.column_stack([tone, tone]).astype(np.float32)

    out = master(audio, sample_rate=sr, target_lufs=-16.0, ceiling_dbtp=-1.0)

    assert abs(integrated_lufs(out, sample_rate=sr) - (-16.0)) < 0.5
    assert peak_dbfs(out) <= -1.0 + 0.1


def test_limit_peak_holds_true_peak_ceiling() -> None:
    # Broadband transients expose inter-sample overshoot after gain modulation.
    sr = 44_100
    audio = np.random.default_rng(0).uniform(-2.0, 2.0, (sr, 2)).astype(np.float32)

    limited = limit_peak(audio, sample_rate=sr, ceiling_dbfs=-1.0)

    reconstructed_peak = np.max(np.abs(resample_poly(limited, 4, 1, axis=0)))
    assert 20 * np.log10(reconstructed_peak) <= -1.0 + 1e-5


def test_master_preserves_silence_without_nan() -> None:
    audio = np.zeros((44_100, 2), dtype=np.float32)

    out = master(audio, target_lufs=-16.0)

    assert np.isfinite(out).all()
    np.testing.assert_array_equal(out, audio)


def test_gaussian_smooth_matches_ndimage_for_large_kernels() -> None:
    from scipy import ndimage

    from setloom.audio import gaussian_smooth

    rng = np.random.default_rng(3)
    mono = rng.random(20_000)
    stereo = rng.standard_normal((20_000, 2)).astype(np.float32)
    for sigma in (3.0, 120.0, 1_100.0):
        assert np.allclose(gaussian_smooth(mono, sigma), ndimage.gaussian_filter1d(mono, sigma), atol=1e-12)
        smoothed = gaussian_smooth(stereo, sigma, axis=0)
        assert smoothed.dtype == np.float32
        assert np.allclose(smoothed, ndimage.gaussian_filter1d(stereo, sigma, axis=0), atol=1e-5)


def test_gaussian_smooth_keeps_non_negative_envelopes_non_negative() -> None:
    from setloom.audio import gaussian_smooth

    env = np.zeros(200_000)
    env[50_000:50_100] = 1.0  # isolated burst inside long silence
    smoothed = gaussian_smooth(env, 2_646.0)
    assert smoothed.min() >= 0.0
    assert np.isfinite(smoothed**0.28).all()


def test_measure_loudness_array_matches_file_meter_and_write_master_writes_once(
    tmp_path, monkeypatch
) -> None:
    import soundfile as sf

    import setloom.audio as sa

    monkeypatch.setenv("SETLOOM_CACHE_DIR", str(tmp_path / "cache"))
    sr = 44_100
    t = np.arange(sr * 2, dtype=np.float32) / sr
    tone = (0.35 * np.sin(2 * np.pi * 440.0 * t)).astype(np.float32)
    stereo = np.column_stack([tone, tone * 0.9])
    wav = tmp_path / "ref.wav"
    sf.write(wav, stereo, sr, subtype="PCM_24")

    from_file = sa.measure_loudness(wav)
    from_arr = sa.measure_loudness_array(stereo, sample_rate=sr)
    assert from_file["integrated_lufs"] is not None and from_arr["integrated_lufs"] is not None
    assert abs(from_file["integrated_lufs"] - from_arr["integrated_lufs"]) < 0.05
    assert sa.measure_loudness_array(np.zeros((0, 2), dtype=np.float32), sample_rate=sr) == {
        "integrated_lufs": None,
        "true_peak_dbtp": None,
        "loudness_range_lu": None,
    }

    writes: list[str] = []
    real_write_audio = sa.write_audio

    def _spy_write_audio(path, audio, **kwargs):
        writes.append(str(path))
        return real_write_audio(path, audio, **kwargs)

    monkeypatch.setattr(sa, "write_audio", _spy_write_audio)
    hot = np.random.default_rng(7).uniform(-1.8, 1.8, (sr * 2, 2)).astype(np.float32)
    master_out = tmp_path / "master.flac"
    report = sa.write_master(
        master_out,
        hot,
        sample_rate=sr,
        target_lufs=-11.0,
        input_gain_db=3.0,
        ceiling_dbtp=-1.0,
        lookahead_ms=3.0,
        release_ms=60.0,
    )
    assert len(writes) == 1
    assert master_out.is_file()
    assert report["within_peak_ceiling"] is True


def test_silence_normalize_lufs_short_buffers_and_1d_mono_helpers() -> None:
    import setloom.audio as sa

    sr = 44_100
    silent = np.zeros((sr, 2), dtype=np.float32)
    norm_silent = sa.normalize_lufs(silent, target_lufs=-14.0, sample_rate=sr)
    assert np.all(np.isfinite(norm_silent)) and float(np.max(np.abs(norm_silent))) == 0.0

    # Short (< 0.4 s) active buffer and empty buffer do not crash integrated_lufs / limit_peak.
    short = 0.25 * np.sin(2.0 * np.pi * 440.0 * (np.arange(4000, dtype=np.float32) / sr))
    assert np.isfinite(sa.integrated_lufs(np.column_stack([short, short]), sample_rate=sr))
    assert sa.limit_peak(np.zeros((0, 2), dtype=np.float32), sample_rate=sr).shape == (0, 2)

    # 1D mono shapes work cleanly across match_length and limit_peak.
    padded_1d = sa.match_length(short, 6000)
    assert padded_1d.shape == (6000,)
    lim_1d = sa.limit_peak(short * 6.0, sample_rate=sr, ceiling_dbfs=-1.0)
    assert lim_1d.shape == short.shape and float(np.max(np.abs(lim_1d))) <= 1.0


def test_an_interrupted_loudness_write_leaves_nothing(tmp_path, monkeypatch) -> None:
    from pathlib import Path

    import setloom.audio as sa

    monkeypatch.setenv("SETLOOM_CACHE_DIR", str(tmp_path / "cache"))
    replace = Path.replace

    def interrupted(self, target):
        assert self.read_text() == '{"integrated_lufs": -9.0}'
        raise KeyboardInterrupt

    monkeypatch.setattr(Path, "replace", interrupted)
    with pytest.raises(KeyboardInterrupt):
        sa._cached_loudness("key", lambda: {"integrated_lufs": -9.0})
    folder = tmp_path / "cache/loudness"
    assert list(folder.iterdir()) == []
    monkeypatch.setattr(Path, "replace", replace)
    sa._LOUDNESS_MEMO.clear()
    assert sa._cached_loudness("key", lambda: {"integrated_lufs": -9.0}) == {"integrated_lufs": -9.0}
    assert [p.name for p in folder.iterdir()] == ["key.json"]
