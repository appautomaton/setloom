# SPDX-License-Identifier: AGPL-3.0-only
"""Build the single-mix room and the four-bar instrument examples."""

import soundfile as sf
from paths import ROOT
from performance import BAR

from setloom.audio import integrated_lufs
from setloom.audition import EditionSpec, PartSpec, PassageSpec, build_studio_page
from setloom.audition.media import encode_preview

GROUPS = [
    ("Surge XT", "#8de4d9", "Arc Horizon Reed Prism"),
    ("Cloud", "#a2b3fc", "tune riff pad drone energy stab curve read"),
    ("Pulse", "#fdac71", "kick sub fall tom rim clap closed open ride crash hat-dust"),
    ("Nuclei", "#ffc9ab", "helium hydrogen electron-1 electron-2"),
    (
        "Motion",
        "#b0b7d1",
        "found blade lift line pull copy pile one averaged gaussian tile fader fill solve scan set last",
    ),
    ("Space", "#bba4e7", "early delay room plate hall inhale"),
]
NAMES = {
    "Arc": "Arc · Lead",
    "Horizon": "Horizon · Chords",
    "Reed": "Reed · Bass",
    "Prism": "Prism · FM keys",
    "tune": "Seven notes",
    "riff": "Cloud pulse",
    "pad": "Held voices",
    "open": "Open hat",
    "closed": "Closed hat",
    "fall": "Sub drop",
    "found": "Scatter",
    "inhale": "Reverse hall",
    "early": "Early reflections",
    "energy": "Seven distances",
}
MARKS = [
    ("opening", "First light", 0, 8, "Prism"),
    ("theme", "First drop", 16, 24, "Arc"),
    ("turn", "Half time", 46, 50, "Arc"),
    ("loop", "Convergence", 78, 86, "Reed"),
    ("curve", "Second drop", 86, 94, "energy"),
    ("held", "Long notes", 104, 110, "Arc"),
    ("return", "Final drop", 116, 124, "tune"),
    ("end", "Coda", 125, 131.99, "last"),
]


def preview(source, stem):
    y, sr = sf.read(source, dtype="float32")
    file = ROOT / f"audition/{stem}.mp3"
    encode_preview(source, file, gain_db=-16.8 - integrated_lufs(y, sample_rate=sr), vbr_quality=1)
    return str(file.relative_to(ROOT))


def first_drop():
    """Four bars of the direct signals at a common gain, with no drum or reverb buses."""
    import numpy as np
    from mix import SR, mix

    from setloom.audition.media import encode_preview_array

    folder = ROOT / "audition/drop"
    folder.mkdir(exist_ok=True)
    parts = mix(16 * BAR, 20 * BAR)
    parts["synths"] = sum(
        parts[name]
        for name in (
            "Arc",
            "Reed",
            "Horizon",
            "Prism",
            "pad",
            "tune",
            "riff",
            "stab",
            "sub",
            "helium",
            "hydrogen",
        )
    )
    for name in ("Arc", "Horizon", "Reed", "Prism", "tune", "synths"):
        x = parts[name].copy()
        x[-441:] *= np.linspace(1, 0, 441)[:, None]
        encode_preview_array(x, SR, folder / f"{name}.mp3", gain_db=-1, vbr_quality=1)


def main(*, page_only=False):
    master = ROOT / "render/Potential Well.wav"
    if page_only:
        mix_path = "audition/Potential Well.mp3"
    else:
        (ROOT / "audition").mkdir(exist_ok=True)
        mix_path = preview(master, "Potential Well")
        first_drop()
    cover = {}
    if all((ROOT / "artwork" / name).is_file() for name in ("cover-512.png", "potential-well.png")):
        cover = dict(
            artwork="artwork/cover-512.png",
            extra_css="""
                .artwork-wrap { border-radius: 2px; }
                .artwork-wrap a { display: block; height: 100%; cursor: zoom-in; }
                .artwork-wrap:focus-within { outline: 2px solid currentColor; outline-offset: 4px; }
                @media (min-width: 760px) { .artwork-wrap { width: 92px; height: 92px; } }
            """,
            extra_script="""
                const coverImage = document.getElementById('artwork');
                const coverLink = document.createElement('a');
                coverLink.href = 'artwork/potential-well.png';
                coverLink.target = '_blank';
                coverLink.rel = 'noopener';
                coverLink.title = 'View full cover (3000 × 3000)';
                coverImage.alt = 'Potential Well · Open full-size cover';
                coverImage.replaceWith(coverLink);
                coverLink.append(coverImage);
            """,
        )
    parts = []
    for group, color, ids in GROUPS:
        for name in ids.split():
            kind = (
                "noise"
                if group == "Space"
                else "drum"
                if group == "Pulse" and name != "sub"
                else "tonal"
            )
            midi = None if group == "Space" else f"source/midi/{name}.mid"
            parts.append(
                PartSpec(
                    name,
                    NAMES.get(name, name.replace("-", " ").capitalize()),
                    group=group,
                    kind=kind,
                    color=color,
                    midi=midi,
                    stems={"play": f"audition/stems/{name}.mp3"},
                )
            )
    assert {p.id for p in parts} == {p.stem for p in (ROOT / "audition/stems").glob("*.mp3")}
    print(
        build_studio_page(
            ROOT,
            title="Potential Well",
            eyebrow="SETLOOM  /  势阱",
            **cover,
            subtitle="Seven notes trace the potential energy curve of a molecular bond.",
            editions=[EditionSpec("play", "Potential Well", mix_path)],
            default_edition="play",
            bpm=128.0,
            duration_s=sf.info(master).duration,
            parts=parts,
            passages=[
                PassageSpec(k, name, start * BAR, end * BAR, part=part)
                for k, name, start, end, part in MARKS
            ],
            meta=["G minor", "128 BPM", "4′07″"],
            preset="obsidian-club",
            tokens={
                "accent": "#8de4d9",
                "ed-b": "#8de4d9",
                "spec-mid": "#8de4d9",
                "spec-low": "#a1a8ee",
            },
            downloads=[{"path": "source/midi/Potential Well.mid", "label": "Full score · MIDI"}],
            footnote="Arc uses a wavetable drawn from the electron cloud at seven distances between the nuclei.",
        )
    )


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--page-only", action="store_true", help="Reuse the current audio previews."
    )
    main(page_only=parser.parse_args().page_only)
