"""Check the release files in place, including the indexed local MP3 data."""

from pathlib import Path
import base64, json, re
import numpy as np
import soundfile as sf
import mido
from parts import *
from master import level, truepeak, dbfs
from voices import playfile


def verify():
    assert len(list((ROOT / "audio").rglob("*.mp3"))) == 47
    assert not any(f.suffix.lower() in (".wav", ".flac") for f in ROOT.rglob("*"))
    song = mido.MidiFile(SCORE / "ensemble.mid")
    assert len(song.tracks) == 41 and abs(song.length - N / SR) < 0.001
    counts = {}
    for i in range(1, 41):
        ns, _ = playfile(i)
        score = mido.MidiFile(midi(i))
        assert abs(score.length - N / SR) < 0.001
        counts[i] = sum(m.type == "note_on" and m.velocity > 0 for m in score)
        assert len(ns) == counts[i] > 0
        assert counts[i] == sum(m.type == "note_on" and m.velocity > 0 for m in song.tracks[i])
    k = playfile(1)[0]
    assert all(abs(s / B - round(s / B)) < 0.001 for s, *_ in k)
    assert not any(72 * 4 * B <= s < 104 * 4 * B for s, *_ in k)
    assert abs(next(s for s, *_ in k if s >= 72 * 4 * B) - 199.68) < 0.0001
    vocal = playfile(22)[0]
    answer = [e for e in playfile(24)[0] if 247 < e[0] < 254]
    lower = [e for e in playfile(28)[0] if 247 < e[0] < 254]
    assert (
        [e[2] for e in vocal]
        == [e[2] for e in answer]
        == [e[2] + 12 for e in lower]
        == [72, 68, 67]
    )
    assert np.allclose([b[0] - a[0] for a, b in zip(vocal, answer)], 40 * 4 * B, atol=0.0001)
    assert not any(199.68 < s < 215.04 for i in (22, 24, 29) for s, *_ in playfile(i)[0])
    partial = [e for e in playfile(28)[0] if 199.68 < e[0] < 215.04]
    assert [e[2] for e in partial] == [60, 60, 56] and partial[0][3] < partial[1][3]
    missed = partial[1][0] + vocal[2][0] - vocal[0][0]
    assert abs(partial[-1][1] - missed) < 0.001
    assert abs(partial[-1][0] - partial[1][0] - (vocal[1][0] - vocal[0][0])) < 0.001
    assert not any(
        missed <= e[0] < missed + 2 * B for i in (24, 26, 27, 28) for e in playfile(i)[0]
    )
    assert len([s for s, *_ in k if missed < s < missed + 2 * B]) == 2
    # The three brass voices now release separately over the continuing
    # drums. The open chord should get there before the fourth low call.
    release = [e[1] for e in playfile(20)[0] if 272.6 < e[0] < 273]
    assert len(release) == 3 and release[0] < 276.48 < release[1] < release[2]
    assert release[2] - release[0] > 3.8
    unresolved = [a for a, b, key, v in playfile(21)[0] if 286 < a < 292 and key == 61]
    assert len(unresolved) == 1 and 287.8 < unresolved[0] < 288.4
    # The rising A flat has room between the two entries of G.
    a, b, *_ = next(e for e in playfile(24)[0] if 256 < e[0] < 257 and e[2] == 68)
    for i, key in [(21, 67), (26, 67), (27, 79)]:
        assert not any(s < b and e > a and k == key for s, e, k, v in playfile(i)[0])
    # At the last call the bowed root lasts beyond the piano attack.
    ending = 168 * 4 * B
    assert all(e < ending for i in (13, 40) for _, e, *_ in playfile(i)[0])
    knocks = [s for s, *_ in playfile(31)[0] if s > ending]
    assert len(knocks) == 2 and abs(knocks[1] - knocks[0] - B * 0.75) < 0.001
    piano = min(s for s, *_ in playfile(25)[0] if s > ending)
    assert 0 <= piano - knocks[1] < 0.01
    assert playfile(19)[0][-1][1] < piano < playfile(18)[0][-1][1]
    html = (ROOT / "index.html").read_bytes()
    data = json.loads(
        re.search(rb'<script id="setloom-audition-data"[^>]*>(.*?)</script>', html, re.S)[1]
    )
    files = {e["id"]: ROOT / e["path"] for e in data["session"]["options"]}
    assert len(files) == 47 and b"EURYDICE" in html
    for m in re.finditer(
        rb'<script type="application/octet-stream" id="file-([^"]+)">([^<]+)</script>', html
    ):
        p = files.pop(m[1].decode())
        assert base64.b64decode(m[2], validate=True) == p.read_bytes()
        info = sf.info(p)
        assert info.frames == N and info.samplerate == SR and info.channels == 2, (p, info)
        y = sf.read(p, dtype="float32")[0]
        assert np.isfinite(y).all() and abs(y).max() > 0.001, p
        if p.name == "mix.mp3":
            lufs = level(y)
            peak = dbfs(truepeak(y).max())
            rms = np.sqrt((y.reshape(-1, round(B * SR), 2) ** 2).mean(axis=(1, 2)))
            assert np.min(rms[1:-8]) > 1e-4 and abs(y[-200:]).max() < 0.005
            assert peak <= -1 and -14 < lufs < -10
        del y
    assert not files
    out = dict(
        seconds=N / SR,
        bars=BARS,
        notes=sum(counts.values()),
        programs=len(list(PATCH.glob("*.fxp"))),
        stems=46,
        embedded=47,
        lufs=lufs,
        dbtp=peak,
        voice_s=vocal[0][0],
        turn_s=104 * 4 * B,
        open_beats_s=[round(missed, 4), round(missed + 2 * B, 4)],
        brass_release_s=release,
        suspension_s=unresolved[0],
        answer_s=answer[0][0],
    )
    (ROOT / "proof/verified.json").write_text(json.dumps(out, indent=2))
    print(out)


if __name__ == "__main__":
    verify()
