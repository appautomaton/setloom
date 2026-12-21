"""Local, paused, one playhead shared by the full mix and all solo contributions."""

from parts import *
from setloom.audition import EditionSpec, PartSpec, PassageSpec, build_studio_page

colors = {
    "Pulse": "#efaa83",
    "Weight": "#deb0f1",
    "Harmony": "#8ba6fc",
    "Voice": "#f9d3a8",
    "Orbit": "#7ce2d8",
    "Air": "#b8caf0",
    "Space": "#9ba7bd",
}
roles = [
    "Low drum with a felt edge and short 909 attack",
    "Filtered pulse before the return",
    "Dry wood in the gaps",
    "Two offset hands",
    "Velocity swell on the snare",
    "Short sixteenths",
    "Pedal-choked 909 offbeats",
    "A lighter hand behind the hats",
    "Tuned low tom",
    "Syncopated conga",
    "Soft crash after the entry",
    "Metal on the rim",
    "Cloth mallet on marimba",
    "Mono pedal under the kick",
    "Two-bar bass roll · alternating accents open the Vintage Ladder",
    "Round octave attacks on selected bass strokes",
    "Sustained low note beneath the opening",
    "Legato root and bow",
    "Inner line on viola",
    "A chord that releases one note at a time",
    "Open chords in the distance",
    "Veronica · extended C–A♭–G with the recorded turns",
    "Low clarinet inside the chord",
    "The four-note reply and its final transformation",
    "Spitfire upright piano · soft hammers, pedal up",
    "Overlapping pulses with every third sixteenth accented",
    "The high partial opens across each bar line",
    "Two low notes, then the space for a third",
    "Maike · distant, reversed vowels",
    "Glass on alternate turns",
    "Two knocks, three sixteenths apart",
    "High thread behind the strings",
    "Reversed vibraphone",
    "Filtered air across the build",
    "Rising undertone",
    "Single bowed line",
    "Prepared piano on the offbeats",
    "Field texture beneath the strings",
    "Upper resonance of the second knock",
    "High filtered release",
    "Bricasti early reflections",
    "Dotted eighths with a drifting answer",
    "Phrase-end stereo delay",
    "Short digital plate",
    "Long, dark vocal hall",
    "High reflections and parallel saturation from the chord",
]
assert len(roles) == len(NAMES)
parts = [
    PartSpec(
        id=slug(i),
        name=name,
        kind="drum" if i <= 12 else "texture" if i >= 41 or i in [34, 38, 40] else "tonal",
        role=roles[i - 1],
        color=colors[GROUP[i]],
        group=GROUP[i],
        stems={"play": audio(i)},
        midi="score/" + midi(i).name if i <= 40 else None,
    )
    for i, name in NAMES.items()
]
# Each landmark keeps the same continuous playhead.
cues = [
    ("Footsteps", 1, 31, "Two hollow knocks beneath the first chord."),
    ("Underground", 9, 15, "The bass leans against the straight kick."),
    ("A shadow", 17, 24, "The answer begins with a single semitone."),
    ("The pact", 33, 24, "The reply finds its full shape."),
    ("Undertow", 49, 26, "A high current passes through the bass pulse."),
    ("Further down", 65, 20, "The brass swells as the rhythm falls away."),
    ("Still air", 73, 21, "The pulse retreats into the low strings."),
    ("Eurydice", 89, 22, "For one breath she comes close."),
    ("The ascent", 97, 27, "A rising filter moves across the bar line."),
    ("The turn", 105, 13, "The footsteps return alone."),
    ("Afterimage", 107, 28, "A distant C gathers into two notes. The third never sounds."),
    ("Stone", 113, 20, "The brass takes up the answer."),
    ("Daylight", 129, 24, "The brass and reed inherit the singer’s timing."),
    ("One shadow", 145, 20, "The brass fades one note at a time. The footsteps continue."),
    ("Threshold", 161, 25, "The last knock rings out."),
]
passages = [
    PassageSpec(
        id="place" + str(idx),
        name=name,
        start=(bar - 1) * 4 * B,
        end=(cues[idx + 1][1] - 1) * 4 * B if idx + 1 < len(cues) else N / SR,
        part=slug(focus),
        focus=text,
        section="Descent"
        if bar < 33
        else "Pact"
        if bar < 73
        else "Ascent"
        if bar < 105
        else "Return"
        if bar < 145
        else "Daylight",
    )
    for idx, (name, bar, focus, text) in enumerate(cues)
]
if __name__ == "__main__":
    print(
        build_studio_page(
            ROOT,
            title=TITLE,
            subtitle="F minor   ·   125 BPM   ·   172 bars",
            eyebrow="appautomaton",
            artwork="artwork/cover-512.png",
            extra_css="""
                .artwork-wrap {border-radius: 2px}
                .artwork-wrap a {display:block;height:100%;cursor:zoom-in}
                .artwork-wrap:focus-within {outline:2px solid var(--audition-accent);outline-offset:3px}
                @media(min-width:760px) {.artwork-wrap {width:86px;height:86px}}
            """,
            extra_script="""
                const sleeve = document.getElementById('artwork');
                const full = document.createElement('a');
                full.href = 'artwork/eurydice-cover.png';
                full.target = '_blank';
                full.rel = 'noopener';
                full.title = 'View cover at full size (3000 × 3000)';
                sleeve.alt = 'EURYDICE by appautomaton — open full cover';
                sleeve.replaceWith(full);
                full.append(sleeve);
            """,
            meta=["5:30", "40 parts", "6 returns"],
            editions=[
                EditionSpec(
                    "play",
                    "Full mix",
                    "audio/mix.mp3",
                    option_id="play:full",
                    option_label=TITLE,
                )
            ],
            parts=parts,
            passages=passages,
            default_edition="play",
            bpm=BPM,
            preset="midnight-slate",
            default_theme="dark",
            initial_seek_s=0,
            master_points=1720,
            stem_points=516,
            default_waveform_mode="spectral",
            visual_fps=24,
            tokens={
                "paper": "#0c0d11",
                "surface": "#16171d",
                "surface-solid": "#16171d",
                "well": "#100e16",
                "accent": "#eeb587",
                "accent-ink": "#221710",
                "ed-a": "#f2c796",
                "ed-a-ink": "#21120d",
                "spec-low": "#ba90f0",
                "spec-mid": "#ffac8a",
                "spec-high": "#99e6de",
            },
            extra_exports=("score/ensemble.mid",),
        )
    )

    # Keep direct-file VBR seeking frame-indexed after long silent lead-ins.
    import re, json, subprocess, base64
    from importlib.resources import files

    page = ROOT / "index.html"
    html = page.read_text()
    data = json.loads(
        re.search(r'<script id="setloom-audition-data"[^>]*>(.*?)</script>', html, re.S)[1]
    )
    # Keep the small cover available when the HTML travels by itself.
    preview = (ROOT / data["presentation"]["artwork"]).read_bytes()
    assignment = "$('artwork').src = encodeRelPath(view.artwork);"
    assert html.count(assignment) == 1
    html = html.replace(
        assignment, "$('artwork').src = 'data:image/png;base64," +
        base64.b64encode(preview).decode("ascii") + "';"
    )
    index = {}
    blocks = []
    for opt in data["session"]["options"]:
        path = ROOT / opt["path"]
        meta = json.loads(
            subprocess.check_output(
                [
                    "ffprobe",
                    "-v",
                    "error",
                    "-select_streams",
                    "a:0",
                    "-read_intervals",
                    "%+#1",
                    "-show_entries",
                    "packet=pos:stream=start_time",
                    "-of",
                    "json",
                    str(path),
                ]
            )
        )
        index[opt["id"]] = [int(meta["packets"][0]["pos"]), float(meta["streams"][0]["start_time"])]
        blocks.append(
            '<script type="application/octet-stream" id="file-'
            + opt["id"]
            + '">'
            + base64.b64encode(path.read_bytes()).decode()
            + "</script>"
        )
    needle = "const transport = new SetloomAudition.Transport(payload.session, audioEl);"
    assert html.count(needle) == 1
    js = files("setloom.audition").joinpath("indexed_mp3.js").read_text()
    html = html.replace(
        needle,
        js + "\nconst transport = makePlayer(audioEl,payload.session," + json.dumps(index) + ");",
    )
    html = html.replace(
        '<script id="setloom-audition-data"',
        "".join(blocks) + '<script id="setloom-audition-data"',
        1,
    )
    html = html.replace('controls preload="metadata"', 'controls preload="none"', 1)
    page.write_text(html)
