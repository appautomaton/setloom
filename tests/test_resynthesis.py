# SPDX-License-Identifier: AGPL-3.0-only
"""Tests for compact phase-free synthesis control persistence."""

from __future__ import annotations

import numpy as np
import pytest

from setloom.resynthesis import load_controls, save_controls


def test_save_and_load_controls_roundtrip_shrinks_archive_and_rejects_complex_stft(
    tmp_path,
) -> None:
    sr = 44_100
    n_ctrl = 600
    time_s = np.arange(n_ctrl, dtype=np.float64) * 0.01
    env = np.zeros(n_ctrl, dtype=np.float32)
    env[100:250] = np.linspace(0.0, 1.0, 150, dtype=np.float32)
    env[250:400] = 1e-10  # sub-floor mantissa dust should zero cleanly
    controls = {
        "sample_rate": sr,
        "time_s": time_s,
        "edges_hz": np.array([120.0, 480.0, 2200.0, 8000.0], dtype=np.float64),
        "amp_env": env,
        "cutoff_hz": np.linspace(380.0, 2400.0, n_ctrl, dtype=np.float32),
    }

    raw_npz = tmp_path / "raw.npz"
    np.savez(raw_npz, **controls)
    compact_npz = save_controls(tmp_path / "compact.npz", controls)
    assert compact_npz.stat().st_size < raw_npz.stat().st_size * 0.65

    reloaded = load_controls(compact_npz)
    assert reloaded["sample_rate"] == sr and isinstance(reloaded["sample_rate"], int)
    np.testing.assert_allclose(reloaded["time_s"], time_s, atol=1e-9)
    np.testing.assert_allclose(reloaded["edges_hz"], controls["edges_hz"], atol=1e-9)
    np.testing.assert_allclose(reloaded["cutoff_hz"], controls["cutoff_hz"], atol=1e-6)
    assert reloaded["amp_env"].dtype == np.float32
    assert float(np.max(np.abs(reloaded["amp_env"][250:400]))) == 0.0

    with pytest.raises(ValueError, match="complex"):
        save_controls(tmp_path / "bad.npz", {"stft": np.ones((8, 8), dtype=np.complex64)})

    long_key = "custom_formant_trajectory_parameter_" + ("x" * 40) + "_hz"
    bespoke = save_controls(
        tmp_path / "bespoke.npz",
        {
            "f1_hz": np.array([720.125, 2500.375, 4480.875], dtype=np.float32),
            "onset_s": np.array([12.3456, 350.1234], dtype=np.float64),
            "unscaled_energy": np.array([25.5, 120.25], dtype=np.float32),
            "voiced_flag": True,
            long_key: np.array([1234.567], dtype=np.float32),
        },
    )
    loaded_bespoke = load_controls(bespoke)
    assert loaded_bespoke["voiced_flag"] is True and isinstance(loaded_bespoke["voiced_flag"], bool)
    assert loaded_bespoke["f1_hz"].dtype == np.float32
    np.testing.assert_array_equal(
        loaded_bespoke["f1_hz"], np.array([720.125, 2500.375, 4480.875], dtype=np.float32)
    )
    assert loaded_bespoke["onset_s"].dtype == np.float64
    np.testing.assert_allclose(loaded_bespoke["onset_s"], [12.3456, 350.1234], atol=1e-12)
    np.testing.assert_array_equal(
        loaded_bespoke["unscaled_energy"], np.array([25.5, 120.25], dtype=np.float32)
    )
    np.testing.assert_array_equal(
        loaded_bespoke[long_key], np.array([1234.567], dtype=np.float32)
    )
