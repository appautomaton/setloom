# SPDX-License-Identifier: AGPL-3.0-only

from pathlib import Path

import numpy as np
import pytest
import soundfile as sf

import setloom.inspection as inspection
from setloom.audio import write_audio
from setloom.cli import main


def test_compact_comparison_leaves_space_for_both_titles():
    inspection.load_plotting_backend()
    fig, axes = inspection.make_figure(2, 1200, 820, 160)
    try:
        inspection.set_figure_title(fig, "synth.flac vs synth.mp3 | 0.00-7.70s | spectrogram")
        for i, ax in enumerate(axes, 1):
            inspection.set_panel_title(ax, i, "Spectrogram")
        fig.canvas.draw()
        renderer = fig.canvas.get_renderer()
        title = fig.texts[0].get_window_extent(renderer)
        top, bottom = (ax.get_tightbbox(renderer) for ax in axes)
        assert title.y0 > top.y1 and top.y0 > bottom.y1
    finally:
        inspection.plt.close(fig)


def test_cli_inspect_writes_wave_plot(tmp_path) -> None:
    sr = 44_100
    t = np.arange(sr // 20, dtype=np.float32) / sr
    tone = 0.1 * np.sin(2 * np.pi * 440 * t)
    wav_path = tmp_path / "tone.wav"
    out_path = tmp_path / "tone-wave.png"

    write_audio(wav_path, np.column_stack([tone, tone]), sample_rate=sr)

    rc = main([
        "inspect",
        str(wav_path),
        "--view",
        "wave",
        "--out",
        str(out_path),
        "--end",
        "0.05",
    ])

    assert rc == 0
    assert out_path.is_file()
    assert out_path.stat().st_size > 0


@pytest.mark.parametrize("view,compare", [("wave", False), ("wave", True),
                                        ("rhythm", False), ("rhythm", True)])
def test_default_inspection_output_preserves_reference_directory(tmp_path, monkeypatch, view, compare):
    monkeypatch.chdir(tmp_path)
    source_dir = tmp_path / "local/corpus/audio"
    source_dir.mkdir(parents=True)
    source = source_dir / "reference.wav"
    sf.write(source, np.zeros((2048, 2)), 8000)
    output = inspection.render_audio_inspection(
        source, view=view, compare=source if compare else None,
    )
    assert output.is_relative_to(Path("tmp/inspection"))
    assert output.is_file()
    assert list(source_dir.iterdir()) == [source]


@pytest.mark.parametrize("length", [4096, 8192, 16384])
def test_bin_centered_tone_level_is_independent_of_window_length(length) -> None:
    sr = 8192
    tone = 0.1 * np.sin(2 * np.pi * 512 * np.arange(length) / sr)
    freqs, db = inspection.spectrum_db(tone, sr, 2000)
    assert freqs[np.argmax(db)] == 512
    assert np.max(db) == pytest.approx(-20.0, abs=1e-5)
    freqs, times, db = inspection.spectrogram_db(tone, sr, 2000)
    assert times[0] == 1024 / sr  # frame center, not the frame's left edge
    assert freqs[np.argmax(db[:, 0])] == 512
    assert db.max() == pytest.approx(-20.0, abs=1e-5)


def test_comparison_reads_only_selected_frames(tmp_path, monkeypatch) -> None:
    sr = 8000
    paths = [tmp_path / "a.wav", tmp_path / "b.wav"]
    for path in paths:
        sf.write(path, np.zeros((2 * sr, 2)), sr)
    original = sf.read
    reads = []

    def record_read(path, **kwargs):
        reads.append((kwargs["start"], kwargs["stop"]))
        return original(path, **kwargs)

    monkeypatch.setattr(sf, "read", record_read)
    inspection.render_audio_inspection(
        paths[0], compare=paths[1], view="wave", start=0.5, end=0.75,
        out=tmp_path / "nested" / "wave.png",
    )
    assert reads == [(4000, 6000), (4000, 6000)]
    assert (tmp_path / "nested" / "wave.png").is_file()


@pytest.mark.parametrize("layout", [None, "stack", "diff"])
def test_short_spectrogram_supports_pitch_labels_and_silence(tmp_path, layout) -> None:
    sr = 44100
    path = tmp_path / "silence.wav"
    sf.write(path, np.zeros((sr // 100, 2)), sr)
    args = [
        "inspect", str(path), "--view", "spectrogram", "--pitch-labels",
        "--fft-size", "8192", "--hop-size", "256", "--min-freq", "100",
        "--max-freq", "4000", "--out", str(tmp_path / "short.png"),
    ]
    if layout is not None:
        args += ["--compare", str(path), "--compare-layout", layout]
    assert main(args) == 0
    assert (tmp_path / "short.png").is_file()


def test_spectrogram_mesh_uses_frame_and_frequency_centers() -> None:
    inspection.load_plotting_backend()
    fig, (wave_ax, ax) = inspection.make_figure(2, 1200, 1400, 100)
    try:
        inspection.draw_spectrogram(
            ax, np.array([400.0, 440.0, 480.0]), np.array([0.05, 0.10]),
            np.zeros((3, 2)), 10.0, -40, 0, pitch_labels=True,
        )
        coords = ax.collections[0].get_coordinates()
        np.testing.assert_allclose(coords[0, :, 0], [10.025, 10.075, 10.125])
        np.testing.assert_allclose(coords[:, 0, 1], [380, 420, 460, 500])
        labels = dict(zip(ax.get_yticks(), [tick.get_text() for tick in ax.get_yticklabels()]))
        assert labels[440.0] == "A4"
        for panel in (wave_ax, ax):
            panel.set_xlim(10, 11)
        fig.canvas.draw()
        assert wave_ax.transData.transform((10.5, 0))[0] == pytest.approx(
            ax.transData.transform((10.5, 440))[0]
        )
    finally:
        inspection.plt.close(fig)


@pytest.mark.parametrize("start,end", [(1, 0.5), (2, 3), (0, float("nan"))])
def test_invalid_windows_fail_before_loading_pcm(tmp_path, monkeypatch, start, end) -> None:
    path = tmp_path / "silence.wav"
    sf.write(path, np.zeros(8000), 8000)

    def unexpected_read(*args, **kwargs):
        pytest.fail("invalid window should not load PCM")

    monkeypatch.setattr(sf, "read", unexpected_read)
    with pytest.raises(SystemExit, match="window"):
        inspection.render_audio_inspection(path, start=start, end=end)


def test_grid_origin_applies_to_bar_windows_and_drawn_subdivisions():
    args = inspection.parse_args([
        "input.wav", "--bpm", "150", "--grid-origin", "0.234",
        "--bar-start", "1", "--bar-end", "2",
    ])
    assert inspection.window_seconds(args, 10) == pytest.approx((1.834, 3.434))
    inspection.load_plotting_backend()
    fig, (ax,) = inspection.make_figure(1, 1200, 700, 100)
    try:
        inspection.add_time_grid(ax, 0.2, 0.55, 150, "subdivisions", 0.234, 4)
        positions = [line.get_xdata()[0] for line in ax.lines]
        assert positions == pytest.approx([0.234, 0.334, 0.434, 0.534])
        ax.clear()
        inspection.add_time_grid(ax, 0, 1, None, "bars")
        assert not ax.lines  # No invented tempo when bpm is unspecified.
    finally:
        inspection.plt.close(fig)


def test_bar_window_requires_tempo_and_input_cannot_be_overwritten(tmp_path):
    path = tmp_path / "audio.wav"
    sf.write(path, np.zeros(8000), 8000)
    before = path.read_bytes()
    with pytest.raises(SystemExit, match="explicit --bpm"):
        main(["inspect", str(path), "--bar-end", "1"])
    with pytest.raises(SystemExit, match="input paths"):
        main(["inspect", str(path), "--out", str(path)])
    assert path.read_bytes() == before


@pytest.mark.parametrize("layout", [None, "stack", "side", "diff"])
def test_linear_spectrogram_axis_and_bin_spacing(tmp_path, monkeypatch, layout):
    source = tmp_path / "partials.wav"
    t = np.arange(4096) / 8192
    sf.write(source, 0.2 * np.sin(2 * np.pi * 512 * t), 8192)
    args = ["inspect", str(source), "--view", "spectrogram", "--spectrogram-scale", "linear",
            "--min-freq", "0", "--max-freq", "2048", "--out", str(tmp_path / "plot.png")]
    if layout:
        args.extend(["--compare", str(source), "--compare-layout", layout])

    def check_axes(fig, out, dpi, *, announce):
        try:
            assert len(fig.axes) == (2 if layout in ("stack", "side") else 1)
            for ax in fig.axes:
                assert ax.get_yscale() == "linear"
                assert ax.get_ylim()[0] == 0
                points = ax.transData.transform([(0, 512), (0, 1024), (0, 1536)])
                assert np.diff(points[:, 1], n=2)[0] == pytest.approx(0)
        finally:
            inspection.plt.close(fig)
        return out

    monkeypatch.setattr(inspection, "save", check_axes)
    assert main(args) == 0


def test_zero_frequency_requires_linear_hz_axis(tmp_path):
    source = tmp_path / "tone.wav"
    sf.write(source, np.zeros(2048), 8000)
    for kwargs in ({}, {"spectrogram_scale": "linear", "pitch_labels": True}):
        with pytest.raises(SystemExit, match="min-freq"):
            inspection.render_audio_inspection(source, view="spectrogram", min_freq=0, **kwargs)


@pytest.mark.parametrize("options", [
    dict(view="wave"),
    dict(view="all", start=0.1, end=0.3),
    dict(view="spectrogram", compare=True, compare_layout="diff"),
    dict(view="rhythm", compare=True, bpm=120, end=0.4),
])
def test_audio_in_memory_draws_the_same_picture_as_its_file(tmp_path, options):
    sr = 8000
    t = np.arange(sr // 2) / sr
    a = np.column_stack([np.sin(2 * np.pi * 440 * t), np.sin(2 * np.pi * 700 * t)]) * np.exp(-9 * t)[:, None]
    b = a[:, ::-1] * 0.5
    # The name appears in the title, so give the file the one that memory has.
    files = [tmp_path / name / "audio in memory" for name in "ab"]
    for file, samples in zip(files, (a, b)):
        file.parent.mkdir()
        sf.write(file, samples, sr, format="WAV", subtype="FLOAT")
    options = dict(options)
    compare = options.pop("compare", False)
    pictures = []
    for name, first, second in [("file", *files), ("memory", (a, sr), (b.astype("f4"), sr))]:
        out = tmp_path / f"{name}.png"
        inspection.render_audio_inspection(
            first, out=out, compare=second if compare else None, max_freq=3000, **options
        )
        pictures.append(out.read_bytes())
    assert pictures[0] == pictures[1]


def test_audio_in_memory_states_what_it_needs(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    tone = 0.1 * np.sin(np.arange(4000) / 9)
    with pytest.raises(ValueError, match="out="):
        inspection.render_audio_inspection((tone, 8000), view="wave")
    for audio, message in [
        ((np.zeros(4000, "i2"), 8000), "float"),
        ((np.zeros((2, 4000)), 8000), "frames, channels"),
        ((tone, 0), "sample rate"),
    ]:
        with pytest.raises(ValueError, match=message):
            inspection.render_audio_inspection(audio, out="a.png")
    with pytest.raises(TypeError, match="samples, sample_rate"):
        inspection.render_audio_inspection(tone, out="a.png")
    assert not list(tmp_path.rglob("*.png"))
