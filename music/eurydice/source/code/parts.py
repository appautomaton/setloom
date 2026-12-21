"""125 BPM · F minor. Times are quarter notes from zero."""

from pathlib import Path
import os

TITLE = "EURYDICE"
ROOT = Path(__file__).resolve().parents[1]
SCORE = ROOT / "score"
PATCH = ROOT / "patches"
SR = 48000
BPM = 125
B = 60 / BPM
# Lead-in from the recorded opening of the sung phrase, in seconds.
VOCAL_PICKUP = 0.30
BARS = 172
BEATS = 4 * BARS
N = round(BEATS * B * SR)
TICKS = 960
GROUPS = [
    (
        "Pulse",
        [
            "Impact",
            "Low heartbeat",
            "Rim",
            "Split clap",
            "Skin roll",
            "Tight hat",
            "Loose hat",
            "Hand shaker",
            "Low drum",
            "Knuckles",
            "Bronze",
            "Rod tap",
            "Rosewood",
        ],
    ),
    ("Weight", ["Fundamental", "Rolling ladder", "Friction", "Underpull"]),
    ("Harmony", ["Cello", "Viola", "Dark brass", "Ninth"]),
    ("Voice", ["Vowel", "Clarinet", "Answer", "Upright"]),
    (
        "Orbit",
        ["Slipstream", "High sweep", "Low sweep", "Reversed vowel", "Glass", "Knock", "Held light"],
    ),
    (
        "Air",
        [
            "Backwards mallet",
            "Wind",
            "Pressure",
            "Bowed sky",
            "Porcelain",
            "Water",
            "Overtone",
            "Release",
        ],
    ),
    ("Space", ["Early walls", "Orbit echo", "Vowel throw", "Plate", "Basilica", "Upper air"]),
]
NAMES = {i + 1: n for i, n in enumerate(n for _, names in GROUPS for n in names)}
GROUP = {i: next(g for g, names in GROUPS if name in names) for i, name in NAMES.items()}


def slug(i):
    return f"{i:02d}_" + NAMES[i].lower().replace(" ", "_")


def midi(i):
    return SCORE / (slug(i) + ".mid")


def audio(i):
    return "audio/stems/" + slug(i) + ".mp3"
