# SPDX-License-Identifier: AGPL-3.0-only
"""Hermetic tests for the MLX BS-RoFormer core and the layer-lens logic.

No model weights, no network, no audio files: a tiny randomly initialized MLX
model proves the architecture and the chunked separate() path, the torch->MLX
key rename is checked against the known module tree, and load_weights is proven
to leave the model in eval mode (dropout off) so inference is deterministic.
"""

import numpy as np
import pytest
import yaml

mx = pytest.importorskip("mlx.core", reason="requires the optional anatomy group")
if not mx.metal.is_available():
    pytest.skip("MLX separation tests require an accessible Metal device", allow_module_level=True)
pytest.importorskip("mlx_spectro", reason="requires the optional anatomy group")

from mlx.utils import tree_flatten  # noqa: E402 -- load only after the optional backend checks

from setloom.anatomy import layers as ll  # noqa: E402
from setloom.anatomy.roformer import separate as separation  # noqa: E402
from setloom.anatomy.roformer import weights as rfw  # noqa: E402


def test_separate_cli_preserves_quiet_estimates_and_float_headroom(tmp_path, monkeypatch):
    import soundfile as sf
    from setloom.cli import main

    source = tmp_path / "original.wav"
    sf.write(source, np.zeros((100000, 2)), 44100)
    estimates = {
        "synth": np.full((2, 100000), 1.25, dtype=np.float32),
        "quiet": np.full((2, 100000), 1e-30, dtype=np.float32),
        "silent": np.zeros((2, 100000), dtype=np.float32),
    }
    monkeypatch.setattr(ll, "_extract_stems", lambda audio, models: estimates)
    out = tmp_path / "estimates"
    assert main(["separate", str(source), "--out", str(out), "--format", "wav"]) == 0
    assert sorted(p.name for p in out.iterdir()) == ["quiet.wav", "silent.wav", "synth.wav"]
    for name, expected in estimates.items():
        actual, sr = sf.read(out / f"{name}.wav", dtype="float32", always_2d=True)
        assert sr == 44100
        assert sf.info(out / f"{name}.wav").subtype == "FLOAT"
        np.testing.assert_array_equal(actual, expected.T)


def test_default_separation_encodes_mp3_after_triage_with_one_gain(tmp_path, monkeypatch):
    import json

    import soundfile as sf
    from setloom.cli import main

    source = tmp_path / "original.mp3"
    source.touch()
    out = tmp_path / "stems"
    t = np.arange(44100 * 3 + 222) / 44100
    a = (1.25 * np.sin(2 * np.pi * 440 * t)).astype("f")
    b = (0.25 * np.sin(2 * np.pi * 660 * t)).astype("f")
    estimates = {
        "bass": np.stack([a, a]),
        "keys": np.stack([b, b]),
        "silent": np.zeros((2, len(t)), dtype="f"),
    }
    monkeypatch.setattr(ll, "_extract_stems", lambda *a, **kw: estimates)
    monkeypatch.setattr(ll, "write_audio", lambda *a, **kw: pytest.fail("unexpected WAV"))
    args = ["separate", str(source), "--out", str(out)]
    assert main([*args, "--triage", "--local-dbfs", "-38"]) == 0
    assert {f.name for f in out.iterdir()} == {"keys.mp3", "bass.mp3", "triage.json"}
    data = json.loads((out / "triage.json").read_text())
    assert data["local_dbfs"] == -38 and data["output_gain_db"] < -1
    assert data["stems"]["silent"]["status"] == "silent"
    assert set(data["written_stems"]) == {"keys", "bass"}
    levels = []
    for name in ("bass", "keys"):
        path = out / f"{name}.mp3"
        assert sf.info(path).subtype == "MPEG_LAYER_III"
        decoded, sr = sf.read(path, always_2d=True)
        assert decoded.shape == (len(t), 2) and sr == 44100
        assert path.stat().st_size < estimates[name].nbytes / 4
        levels.append(decoded.std())
    assert levels[0] / levels[1] == pytest.approx(5, rel=0.05)

    # A diagnostic report alone must leave the audio selection intact.
    report = tmp_path / "screen.json"
    assert main([*args, "--report", str(report)]) == 0
    assert (out / "silent.mp3").exists()
    assert "silent" in json.loads(report.read_text())["written_stems"]


def test_separate_protects_original_and_rejects_ambiguous_threshold(tmp_path, monkeypatch):
    from setloom.cli import main

    source = tmp_path / "bass.mp3"
    source.write_bytes(b"original")
    stems = {"bass": np.ones((2, 44100), dtype="f")}
    monkeypatch.setattr(ll, "_extract_stems", lambda *a, **kw: stems)
    args = ["separate", str(source), "--out", str(tmp_path)]
    assert main(args) == 1
    assert main([*args, "--format", "wav", "--report", str(source)]) == 1
    assert main([*args, "--format", "wav", "--local-dbfs", "-45"]) == 1
    assert source.read_bytes() == b"original"
    assert not (tmp_path / "bass.wav").exists()


TINY = dict(
    dim=32,
    depth=1,
    stereo=True,
    num_stems=2,
    time_transformer_depth=1,
    freq_transformer_depth=1,
)


@pytest.fixture(scope="module")
def tiny_model():
    return separation.build_model({"model": TINY})


def test_tiny_model_forward_shape(tiny_model) -> None:
    audio = mx.array(np.random.default_rng(0).standard_normal((1, 2, 8000)).astype(np.float32))
    out = np.array(tiny_model(audio))
    assert out.shape == (1, 2, 2, 8000)
    assert np.isfinite(out).all()


def test_separate_preserves_length_and_names(tiny_model) -> None:
    rng = np.random.default_rng(0)
    mix = rng.standard_normal((2, 12000)).astype(np.float32) * 0.1
    stems = separation.separate(tiny_model, mix, ["a", "b"], chunk_size=4096, num_overlap=2)
    assert sorted(stems) == ["a", "b"]
    for stem in stems.values():
        assert stem.shape == (2, 12000)
        assert np.isfinite(stem).all()


def test_config_loader_accepts_python_tuple(tmp_path) -> None:
    cfg_file = tmp_path / "c.yaml"
    cfg_file.write_text(
        "model:\n  freqs_per_bands: !!python/tuple\n    - 2\n    - 2\n", encoding="utf-8"
    )
    cfg = separation.load_config(cfg_file)
    assert cfg["model"]["freqs_per_bands"] == (2, 2)
    assert isinstance(cfg["model"]["freqs_per_bands"], tuple)
    with pytest.raises(yaml.YAMLError):
        yaml.safe_load(cfg_file.read_text(encoding="utf-8"))  # proves the tag needs our loader


def test_instruments_prefers_target() -> None:
    cfg = {"training": {"instruments": ["x", "y"], "target_instrument": None}}
    assert separation.instruments(cfg) == ["x", "y"]
    cfg["training"]["target_instrument"] = "x"
    assert separation.instruments(cfg) == ["x"]


# The torch->MLX key rename is the load-bearing bridge between upstream checkpoints
# and the MLX module tree. These cases are verified to land in a real model's
# parameter set; the mask-estimator MLP carries three torch indices
# (band . wrapper . sequential) that collapse to one underscore index + layers.N.
@pytest.mark.parametrize(
    "torch_key, has_linear, mlx_key",
    [
        ("band_split.to_features.0.0.gamma", False, "band_split.to_features_0.norm.weight"),
        ("band_split.to_features.0.1.bias", False, "band_split.to_features_0.linear.bias"),
        (
            "layers.0.0.layers.0.0.to_out.0.weight",
            False,
            "layers_0.time_transformer.layers_0.attn.to_out.layers.0.weight",
        ),
        (
            "layers.0.1.layers.0.1.net.4.weight",
            False,
            "layers_0.freq_transformer.layers_0.ff.net.layers.4.weight",
        ),
        (
            "mask_estimators.0.to_freqs.0.0.0.weight",
            False,
            "mask_estimators_0.to_freqs_0.layers.0.weight",
        ),
        (
            "mask_estimators.0.to_freqs.1.0.2.bias",
            False,
            "mask_estimators_0.to_freqs_1.layers.2.bias",
        ),
        ("final_norm.gamma", False, "final_norm.weight"),
        # has_linear=True names the three block branches (linear, time, freq).
        (
            "layers.2.0.layers.0.0.norm.gamma",
            True,
            "layers_2.linear_transformer.layers_0.attn.norm.weight",
        ),
    ],
)
def test_weight_key_rename(torch_key, has_linear, mlx_key) -> None:
    assert rfw._rename(torch_key, has_linear) == mlx_key


def test_read_torch_state_dict_unwraps_nested(tmp_path, monkeypatch) -> None:
    import io
    import pickle
    import sys
    import types
    import zipfile

    stub_torch = types.ModuleType("torch")
    stub_utils = types.ModuleType("torch._utils")

    class FloatStorage:
        pass

    FloatStorage.__module__ = "torch"
    FloatStorage.__qualname__ = "FloatStorage"

    def _rebuild_tensor_v2(storage, offset, size, stride, requires_grad, hooks):
        return (storage, offset, size, stride, requires_grad, hooks)

    _rebuild_tensor_v2.__module__ = "torch._utils"
    _rebuild_tensor_v2.__qualname__ = "_rebuild_tensor_v2"
    stub_torch.FloatStorage = FloatStorage  # type: ignore[attr-defined]
    stub_utils._rebuild_tensor_v2 = _rebuild_tensor_v2  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "torch", stub_torch)
    monkeypatch.setitem(sys.modules, "torch._utils", stub_utils)

    class _TestPickler(pickle.Pickler):
        def persistent_id(self, obj):
            if isinstance(obj, tuple) and len(obj) == 2 and obj[0] == "__storage__":
                key, count = obj[1]
                return ("storage", FloatStorage, key, "cpu", count)
            return None

    class _TensorProxy:
        def __init__(self, key: str, shape: tuple[int, ...]):
            self.key = key
            self.shape = shape

        def __reduce__(self):
            n = int(np.prod(self.shape))
            return (_rebuild_tensor_v2, (("__storage__", (self.key, n)), 0, self.shape, (1,), False, ()))

    buf = io.BytesIO()
    _TestPickler(buf, protocol=2).dump(
        {"state_dict": {"a": _TensorProxy("0", (2,)), "b": _TensorProxy("1", (3,))}}
    )
    ckpt = tmp_path / "w.ckpt"
    with zipfile.ZipFile(ckpt, "w") as zf:
        zf.writestr("archive/data.pkl", buf.getvalue())
        zf.writestr("archive/data/0", np.array([0.0, 0.0], dtype="<f4").tobytes())
        zf.writestr("archive/data/1", np.array([1.0, 2.0, 3.0], dtype="<f4").tobytes())

    got = rfw._read_torch_state_dict(ckpt)
    assert set(got) == {"a", "b"}
    assert np.allclose(got["a"], [0.0, 0.0])
    assert np.allclose(got["b"], [1.0, 2.0, 3.0])


def test_load_weights_sets_eval_mode_so_dropout_is_disabled(tmp_path) -> None:
    # Regression: MLX modules default to training mode; the architecture's dropout
    # would then randomly perturb inference. load_weights must switch to eval.
    cfg = {"model": {**TINY, "attn_dropout": 0.5, "ff_dropout": 0.5}}
    model = separation.build_model(cfg)
    weights = tmp_path / "tiny.safetensors"
    mx.save_safetensors(str(weights), dict(tree_flatten(model.parameters())))
    separation.load_weights(model, weights)  # loads safetensors directly, sets eval
    audio = mx.array(np.random.default_rng(1).standard_normal((1, 2, 6000)).astype(np.float32))
    first = np.array(model(audio))
    second = np.array(model(audio))
    assert np.array_equal(first, second)  # deterministic only if dropout is off


def test_ff_mult_is_fixed_not_tied_to_mlp_expansion_factor() -> None:
    # Regression: the transformer FF expansion is a fixed 4; mlp_expansion_factor
    # sizes only the mask MLP. Conflating them broke the 53-stem checkpoint.
    model = separation.build_model({"model": {**TINY, "mlp_expansion_factor": 2}})
    first_linear = model.layers_0.time_transformer.layers_0.ff.net.layers[1]
    assert first_linear.weight.shape[0] == TINY["dim"] * 4


def test_chunk_size_prefers_inference_over_audio() -> None:
    assert (
        separation.chunk_size(
            {"inference": {"chunk_size": 882000}, "audio": {"chunk_size": 441000}}
        )
        == 882000
    )
    assert separation.chunk_size({"audio": {"chunk_size": 588800}}) == 588800  # fall back


def test_load_model_and_separate_track_roundtrip(tmp_path) -> None:
    # The two-call public API: load_model resolves the sibling .yaml + bf16 weights,
    # and separate_track derives names + chunk settings from the config. bf16 weights
    # must make the model run in bf16 (the hybrid path) automatically.
    cfg = {
        "model": dict(TINY),
        "training": {"instruments": ["a", "b"], "target_instrument": None},
        "inference": {"chunk_size": 4096, "num_overlap": 2},
    }
    weights = tmp_path / "tiny.safetensors"
    (tmp_path / "tiny.yaml").write_text(yaml.safe_dump(cfg), encoding="utf-8")
    src = separation.build_model(cfg)
    mx.save_safetensors(
        str(weights), {k: v.astype(mx.bfloat16) for k, v in tree_flatten(src.parameters())}
    )

    model, loaded = separation.load_model(weights)  # config_path defaults to the sibling .yaml
    assert loaded["training"]["instruments"] == ["a", "b"]
    assert model.neural_dtype == mx.bfloat16  # precision follows the bf16 weights

    mix = np.random.default_rng(0).standard_normal((2, 12000)).astype(np.float32) * 0.1
    stems = separation.separate_track(model, loaded, mix)
    assert sorted(stems) == ["a", "b"]
    assert stems["a"].shape == (2, 12000)
    assert np.isfinite(stems["a"]).all()


# --- layer pass (slice 2) ---


def _sine(freq, dur, sr, amp=0.3):
    t = np.arange(int(dur * sr)) / sr
    return (amp * np.sin(2 * np.pi * freq * t)).astype(np.float32)


def test_keep_threshold_on_stats() -> None:
    sr = 22050
    loud = _sine(220, 2.0, sr)  # ~ -13 dBFS
    quiet = _sine(220, 2.0, sr, amp=0.001)  # ~ -63 dBFS
    loud_db, loud_active = ll._stem_stats(np.stack([loud, loud]), sr)
    quiet_db, _ = ll._stem_stats(np.stack([quiet, quiet]), sr)
    assert ll._keep(loud_db) and loud_active == 1.0
    assert not ll._keep(quiet_db)


def test_layer_pass_writes_keeps_and_caches(tmp_path, monkeypatch) -> None:
    # layer_pass is separation-only now: kept stems + manifest + kept-layers dossier.
    # Note extraction runs via `setloom transcribe` directly per part.
    sr = 44100
    synth = np.stack([_sine(440, 3.0, sr), _sine(440, 3.0, sr)])
    keys = np.stack([_sine(660, 3.0, sr), _sine(660, 3.0, sr)])
    bleed = np.stack([_sine(500, 3.0, sr, amp=0.002)] * 2)
    monkeypatch.setattr(
        ll, "_extract_stems", lambda *_a, **_k: {"synth": synth, "keys": keys, "clarinet": bleed}
    )

    out_dir = tmp_path / "dossiers"
    out_dir.mkdir()
    audio = tmp_path / "fake.mp3"
    audio.touch()

    status = ll.layer_pass(audio, "fake", out_dir, tmp_path / "stems53", tmp_path / "models")
    assert status == ["layers:analyzed"]
    layer_dir = tmp_path / "stems53" / "fake"
    assert (layer_dir / "synth.mp3").is_file() and (layer_dir / "keys.mp3").is_file()
    assert not (layer_dir / "clarinet.mp3").exists()  # below the keep threshold
    assert not list(layer_dir.glob("*.wav"))

    manifest = yaml.safe_load((layer_dir / "manifest.yml").read_text(encoding="utf-8"))
    flags = {e["layer"]: e["kept"] for e in manifest["stems"]}
    assert flags == {"synth": True, "keys": True, "clarinet": False}
    dossier = yaml.safe_load((out_dir / "fake.layers.yml").read_text(encoding="utf-8"))
    assert dossier["kept_layers"] == ["synth", "keys"]
    assert "melodic" not in dossier  # transcription moved to the --transcribe pass

    before = {p: p.stat().st_mtime for p in layer_dir.iterdir()}
    status2 = ll.layer_pass(audio, "fake", out_dir, tmp_path / "stems53", tmp_path / "models")
    assert status2 == ["layers:cached"]
    assert {p: p.stat().st_mtime for p in layer_dir.iterdir()} == before


def test_review_saves_excerpts_and_builds_index_from_one_pass(tmp_path, monkeypatch):
    import json

    import soundfile as sf
    from setloom.audition import build_estimate_page
    from setloom.cli import main

    root = tmp_path / "review"
    root.mkdir()
    sr = 44100
    t = np.arange(9 * sr) / sr
    tone = np.sin(2 * np.pi * 440 * t).astype("f")
    source = root / "original.flac"
    sf.write(source, tone * 0.2, sr)
    calls = []

    def separate(*args, **kwargs):
        calls.append(1)
        a = np.stack([tone, tone])
        return {
            "keys": a * 0.2,
            "bass": a * 0.03 + 0.15 * np.cos(2 * np.pi * 80 * t),
            "quiet": a * 0.0004 * (t > 8),
            "empty": a * 0,
        }

    monkeypatch.setattr(ll, "_extract_stems", separate)
    assert main(["separate", str(source), "--out", str(root), "--review"]) == 0
    report = json.loads((root / "triage.json").read_text())
    assert len(calls) == 1
    assert set(report["overlaps"]) == set(report["written_stems"]) == {"keys", "bass"}
    assert set(report["excerpts"]) == {"quiet", "empty"}
    assert report["excerpts"]["quiet"]["offset_s"] == 3
    assert sf.info(root / "excerpts/quiet.mp3").frames == 6 * sr
    assert not (root / "quiet.mp3").exists()
    path = build_estimate_page(
        root,
        title="Comparison",
        report=report,
        mix=source.name,
        routes={"keys": ["pad"]},
        performance_parts={"pad": "Strings"},
    )
    page = path.read_text()
    data = json.loads(page.split('type="application/json">')[1].split("</script>")[0])
    assert len(data["session"]["options"]) == 5
    heads = {h["name"]: h for h in data["presentation"]["heads"]}
    assert heads["keys"]["voices"] == ["Strings"] and heads["bass"]["pending"]
    assert heads["quiet"]["excerpt"] and not heads["quiet"]["pending"]


def test_review_wav_scales_hot_excerpts_and_audition_estimates_cli_matches_mp3_gain(
    tmp_path, monkeypatch
):
    import json

    import soundfile as sf
    from setloom.cli import main

    sr = 44100
    t = np.arange(7 * sr) / sr
    hot_tone = (1.25 * np.sin(2 * np.pi * 440 * t)).astype("f")
    # 1) --review --format wav keeps float WAVs unscaled while attenuating hot MP3 excerpts.
    wav_dir = tmp_path / "wav-review"
    wav_dir.mkdir()
    src = wav_dir / "ref.flac"
    sf.write(src, np.column_stack([hot_tone * 0.2] * 2), sr)
    estimates = {
        "keys": np.stack([hot_tone, hot_tone]),
        # Duplicate of keys that will be excluded as hierarchical_duplicate yet peaks at 1.25.
        "piano": np.stack([hot_tone * 1.0, hot_tone * 1.0]),
    }
    monkeypatch.setattr(ll, "_extract_stems", lambda *a, **kw: estimates)
    assert main(["separate", str(src), "--out", str(wav_dir), "--review", "--format", "wav"]) == 0
    wav_report = json.loads((wav_dir / "triage.json").read_text())
    assert wav_report["output_gain_db"] == 0.0
    assert wav_report["excerpt_gain_db"] < -1.0
    decoded_wav, _ = sf.read(wav_dir / "piano.wav", dtype="float32")
    assert float(np.max(np.abs(decoded_wav))) == pytest.approx(1.25, abs=1e-4)
    assert (wav_dir / "excerpts/keys.mp3").is_file()

    # 2) --review --format mp3 + `setloom audition estimates` auto-matches mix gain to output_gain_db.
    mp3_dir = tmp_path / "mp3-review"
    mp3_dir.mkdir()
    src2 = mp3_dir / "ref.flac"
    sf.write(src2, np.column_stack([hot_tone * 0.2] * 2), sr)
    assert main(["separate", str(src2), "--out", str(mp3_dir), "--review"]) == 0
    mp3_report = json.loads((mp3_dir / "triage.json").read_text())
    assert mp3_report["output_gain_db"] < -1.0
    routes_file = tmp_path / "routes.json"
    routes_file.write_text(json.dumps({"piano": ["Piano"]}), encoding="utf-8")
    assert (
        main(
            [
                "audition",
                "estimates",
                str(mp3_dir),
                "--mix",
                src2.name,
                "--routes",
                str(routes_file),
            ]
        )
        == 0
    )
    assert main(["audition", "verify", str(mp3_dir)]) == 0
    page = (mp3_dir / "index.html").read_text(encoding="utf-8")
    payload = json.loads(page.split('type="application/json">')[1].split("</script>")[0])
    mix_opt = next(o for o in payload["session"]["options"] if o["id"] == "mix")
    assert mix_opt["gain"] == pytest.approx(10 ** (mp3_report["output_gain_db"] / 20), rel=1e-3)

    # 3) --format flac writes lossless headroom-scaled PCM24 FLAC stems.
    flac_dir = tmp_path / "flac-review"
    flac_dir.mkdir()
    src3 = flac_dir / "ref.flac"
    sf.write(src3, np.column_stack([hot_tone * 0.2] * 2), sr)
    assert main(["separate", str(src3), "--out", str(flac_dir), "--triage", "--format", "flac"]) == 0
    assert (flac_dir / "piano.flac").is_file()
