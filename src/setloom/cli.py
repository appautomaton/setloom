# SPDX-License-Identifier: AGPL-3.0-only
"""Keyboard-first CLI for Setloom.

Commands: ``play`` (audition audio), ``inspect``
(waveform/spectrum/spectrogram plots), ``transcribe`` (audio-to-MIDI notes),
``separate`` (reference estimates), ``voicebox`` (speech-driven vocals),
and ``audition`` (Setloom Booth, the local page for reviewing a song).
Musical composition lives in per-track code.
"""

import argparse
import sys
from pathlib import Path

from setloom import paths as _paths


def _cmd_separate(args: argparse.Namespace) -> int:
    try:
        from setloom.anatomy.layers import write_separated_estimates

        targets = None
        if args.stems is not None:
            targets = [s.strip() for s in args.stems.split(",") if s.strip()]
            if not targets:
                raise ValueError("--stems requires at least one stem name")
        paths = write_separated_estimates(
            Path(args.audio),
            Path(args.out),
            Path(args.model_root),
            model_preset=args.model,
            target_stems=targets,
            output_format=args.format,
            triage=args.triage,
            review=args.review,
            report_path=args.report,
            local_dbfs=args.local_dbfs,
        )
    except Exception as exc:
        print(f"separate failed: {exc}", file=sys.stderr)
        return 1
    print(f"estimates: {len(paths)}")
    print(f"output: {args.out}")
    return 0


def _cmd_inspect(args: argparse.Namespace) -> int:
    from setloom.inspection import run as run_inspection

    return run_inspection(args)


def _cmd_voicebox(args: argparse.Namespace) -> int:
    from setloom.voicebox_score import render_file, write_score

    try:
        if args.midi is None:
            if (
                args.track is not None
                or args.phrase
                or args.save_score
                or args.use_score_times
                or args.p_center
            ):
                raise ValueError(
                    "--track, --phrase, --save-score, --use-score-times and --p-center "
                    "require --midi"
                )
            count, takes, trim = render_file(args.score, args.out, args.stems)
        else:
            from setloom.voicebox_alignment import align_midi, save_alignment

            score = align_midi(
                args.score,
                args.midi,
                track=args.track,
                phrase_ids=args.phrase,
                use_score_times=args.use_score_times,
                p_center=args.p_center,
            )
            if args.save_score:
                target = args.save_score.resolve()
                if target.suffix.lower() != ".json" or target in (
                    args.score.resolve(),
                    args.midi.resolve(),
                ):
                    raise ValueError("Save the generated score to a separate JSON file")
            count, takes, trim = write_score(score, args.score.parent, args.out, args.stems)
            if args.save_score:
                save_alignment(score, target)
    except (OSError, ValueError, RuntimeError) as exc:
        print(f"voicebox failed: {exc}", file=sys.stderr)
        return 1
    print(f"{count} phrases from {takes} takes, common trim {trim:.2f} dB -> {args.out}")
    return 0


def _cmd_play(args: argparse.Namespace) -> int:
    import shutil
    import subprocess

    audio = Path(args.audio)
    if not audio.is_file():
        print(f"play failed: {audio} is not a file", file=sys.stderr)
        return 1
    player = shutil.which("afplay")
    if player is None:
        print("play failed: afplay not found (macOS built-in)", file=sys.stderr)
        return 1
    print(f"playing: {audio}")
    return subprocess.run([player, str(audio)]).returncode


def _cmd_audition_clip(args: argparse.Namespace) -> int:
    import subprocess

    from setloom.audition.media import DEFAULT_CLIP_SECONDS, encode_listening_clip

    duration = DEFAULT_CLIP_SECONDS if args.duration is None else args.duration
    try:
        path = encode_listening_clip(
            args.audio,
            args.out,
            start=args.start,
            duration=duration,
            mono=args.mono,
            sample_rate=args.sample_rate,
            bitrate=args.bitrate,
        )
    except (OSError, ValueError, subprocess.CalledProcessError) as exc:
        print(f"audition clip failed: {exc}", file=sys.stderr)
        return 1
    print(f"{args.start:g}–{args.start + duration:g} s · {path.stat().st_size:,} bytes · {path}")
    return 0


def _cmd_audition_prune_cache(args: argparse.Namespace) -> int:
    import stat
    import time

    from setloom.audition.media import stale_memo_caches, unused_previews

    try:
        memos = stale_memo_caches(max_age_days=args.max_age_days)
    except ValueError as exc:
        print(f"audition prune-cache failed: {exc}", file=sys.stderr)
        return 1
    previews = unused_previews()
    p_size = sum(occupied for _, occupied in previews)
    m_size = sum(occupied for _, occupied in memos)
    if not args.delete:
        print(f"{len(previews):,} cached previews are in no Booth and occupy {p_size / 1e9:.2f} GB.")
        if memos:
            print(
                f"{len(memos):,} stale projection and SuperCollider cache entries "
                f"older than {args.max_age_days:g}d occupy {m_size / 1e9:.2f} GB."
            )
        if previews or memos:
            print("Nothing was deleted. Add --delete to remove them.")
        return 0
    p_removed = p_freed = 0
    for path, occupied in previews:
        try:
            # A build may have linked the file since it was listed.
            info = path.stat(follow_symlinks=False)
            if stat.S_ISREG(info.st_mode) and info.st_nlink == 1:
                path.unlink()
                p_removed, p_freed = p_removed + 1, p_freed + occupied
        except FileNotFoundError:
            continue
        except OSError as exc:
            print(f"audition prune-cache failed: {exc}", file=sys.stderr)
            return 1
    cutoff = time.time() - args.max_age_days * 86_400
    m_removed = m_freed = 0
    for path, occupied in memos:
        if path.name.startswith("."):
            continue
        try:
            info = path.stat(follow_symlinks=False)
            if stat.S_ISREG(info.st_mode) and info.st_mtime < cutoff:
                path.unlink()
                m_removed, m_freed = m_removed + 1, m_freed + occupied
        except FileNotFoundError:
            continue
        except OSError as exc:
            print(f"audition prune-cache failed: {exc}", file=sys.stderr)
            return 1
    print(f"Deleted {p_removed:,} cached previews and freed {p_freed / 1e9:.2f} GB.")
    if memos or m_removed:
        print(
            f"Deleted {m_removed:,} stale projection and SuperCollider cache entries "
            f"and freed {m_freed / 1e9:.2f} GB."
        )
    return 0


def _cmd_audition_build(args: argparse.Namespace) -> int:
    import runpy

    from setloom.audition.studio import build_studio_from_spec

    target = Path(args.target).resolve()
    try:
        if target.is_file() and target.suffix == ".json":
            out = build_studio_from_spec(target)
            print(out)
            return 0
        if target.is_file() and target.suffix == ".py":
            runpy.run_path(str(target), run_name="__main__")
            return 0
        if target.is_dir():
            for spec_rel in ("audition/studio.json", "studio.json"):
                spec = target / spec_rel
                if spec.is_file():
                    out = build_studio_from_spec(spec, root=target)
                    print(out)
                    return 0
            script = target / "audition/build_page.py"
            if script.is_file():
                runpy.run_path(str(script), run_name="__main__")
                return 0
        print(
            f"audition build failed: no studio.json or audition/build_page.py in {args.target}",
            file=sys.stderr,
        )
        return 1
    except Exception as exc:
        print(f"audition build failed: {exc}", file=sys.stderr)
        return 1


def _cmd_audition_estimates(args: argparse.Namespace) -> int:
    import json

    from setloom.audition.estimates import build_estimate_page

    root = Path(args.target).resolve()
    report_path = (args.report if args.report is not None else root / "triage.json").resolve()
    try:
        if not root.is_dir():
            raise ValueError(f"estimates directory not found: {args.target}")
        if not report_path.is_file():
            raise ValueError(f"missing triage report: {report_path}")
        report = json.loads(report_path.read_text(encoding="utf-8"))
        mix_path = Path(args.mix)
        if mix_path.is_absolute():
            mix_rel = mix_path.resolve().relative_to(root).as_posix()
        else:
            mix_rel = mix_path.as_posix()
        routes = None
        parts = None
        notes = None
        if args.routes is not None:
            raw = json.loads(Path(args.routes).read_text(encoding="utf-8"))
            if not isinstance(raw, dict):
                raise ValueError("--routes JSON must be an object")
            if "routes" in raw or "performance_parts" in raw or "notes" in raw:
                routes = raw.get("routes")
                parts = raw.get("performance_parts")
                notes = raw.get("notes")
            else:
                routes = raw
                parts = {part: part for targets in raw.values() for part in targets}
        out = build_estimate_page(
            root,
            title=args.title or f"{root.name} · Source estimates",
            mix=mix_rel,
            report=report,
            routes=routes,
            performance_parts=parts,
            notes=notes,
            mix_gain=args.mix_gain,
        )
    except Exception as exc:
        print(f"audition estimates failed: {exc}", file=sys.stderr)
        return 1
    print(out)
    return 0


def _cmd_audition_parts(args: argparse.Namespace) -> int:
    from urllib.parse import unquote

    from setloom.audition.page import read_payload

    target = Path(args.target).resolve()
    page = target / "index.html" if target.is_dir() else target
    try:
        payload = read_payload(page)
    except (OSError, ValueError) as exc:
        print(f"audition parts failed: {exc}", file=sys.stderr)
        return 1
    view = payload["presentation"]
    paths = {opt["id"]: unquote(opt["path"]) for opt in payload["session"]["options"]}
    midi = {part["id"]: part.get("midi") for part in view.get("score", {}).get("parts", ())}
    group_of = {part_id: group for group in view.get("groups", ()) for part_id in group["parts"]}
    parts = {part.get("number") or i: part for i, part in enumerate(view.get("parts", ()), 1)}
    unknown = [number for number in args.numbers if number not in parts]
    if unknown:
        print(f"audition parts failed: no part has number {unknown[0]}", file=sys.stderr)
        return 1
    for number, part in parts.items():
        if args.numbers and number not in args.numbers:
            continue
        group = group_of.get(part["id"])
        print(f"{number}  {part['name']}  ({part['id']}{', ' + group['name'] if group else ''})")
        for edition in view.get("editions", ()):
            own = part["options"].get(edition["id"])
            shared = group["options"].get(edition["id"]) if group else None
            if own:
                print(f"    {edition['label']}: {paths[own]}")
            elif shared:
                print(f"    {edition['label']}: {paths[shared]}, shared by the group")
            else:
                print(f"    {edition['label']}: nothing of its own")
        if midi.get(part["id"]):
            print(f"    MIDI: {midi[part['id']]}")
    return 0


def _cmd_audition_refresh_seek(args: argparse.Namespace) -> int:
    from setloom.audition.page import refresh_seek

    failures = 0
    for target in args.targets:
        try:
            changed = refresh_seek(target)
            print(f"{'updated' if changed else 'unchanged'}: {target}")
        except Exception as exc:
            failures += 1
            print(f"audition refresh-seek failed for {target}: {exc}", file=sys.stderr)
    return int(failures > 0)


def _cmd_audition_verify(args: argparse.Namespace) -> int:
    from urllib.parse import unquote, urlsplit

    from setloom.audition.page import CONTROLLER_VERSION, LocalPage, local_file, read_payload

    target = Path(args.target).resolve()
    page = target / "index.html" if target.is_dir() else target
    if not page.is_file():
        print(f"audition verify failed: missing {page}", file=sys.stderr)
        return 1
    root = page.parent
    try:
        content = page.read_text(encoding="utf-8")
        checker = LocalPage(root)
        checker.feed(content)
        checker.close()
        payload = read_payload(page)
        if payload.get("controller_version") != CONTROLLER_VERSION:
            raise ValueError(f"unexpected controller_version: {payload.get('controller_version')}")
        opts = payload.get("session", {}).get("options", [])
        if not opts:
            raise ValueError("session has no audio options")
        for opt in opts:
            local_file(root, unquote(opt["path"]))
            if opt.get("seekPath"):
                local_file(root, unquote(opt["seekPath"]))
        for exp_path in payload.get("exports", {}):
            local_file(root, exp_path)
        pres = payload.get("presentation", {})
        if args.reconstruction:
            editions = pres.get("editions", [])
            if len(editions) != 2 or len({ed["id"] for ed in editions}) != 2:
                raise ValueError("expected just two editions, the reference and the replay")
            pair = [ed["mixOption"] for ed in editions]
            if payload["session"]["default"] != pair[1]:
                raise ValueError("the page must open on the replay full mix")
            paths = {opt["id"]: unquote(opt["path"]) for opt in opts}
            if len(paths) != len(opts) or any(key not in paths for key in pair):
                raise ValueError("each mix must resolve to a unique audio option")
            mixes = [local_file(root, paths[key]) for key in pair]
            if mixes[0].samefile(mixes[1]):
                raise ValueError("reference and replay point to the same file")
            for actual, expected in zip(mixes, args.reconstruction):
                if not actual.samefile(local_file(root, expected)):
                    raise ValueError(f"expected {expected} in place of {actual.name}")
        if isinstance(pres, dict):
            downloads = pres.get("downloads", ())
            if isinstance(downloads, list):
                for dl in downloads:
                    if not isinstance(dl, dict):
                        continue
                    if dl.get("path"):
                        local_file(root, unquote(dl["path"]))
                    elif dl.get("href"):
                        parsed = urlsplit(dl["href"])
                        if not parsed.scheme and not parsed.netloc and parsed.path:
                            local_file(root, unquote(parsed.path))
            score = pres.get("score")
            if isinstance(score, dict):
                for part in score.get("parts", ()):
                    midi_rel = part.get("midi") if isinstance(part, dict) else None
                    if midi_rel:
                        local_file(root, unquote(midi_rel))
            art_rel = pres.get("artwork")
            if isinstance(art_rel, str) and art_rel:
                local_file(root, unquote(art_rel))
            est_href = pres.get("estimatesHref")
            if isinstance(est_href, str) and est_href:
                parsed_est = urlsplit(est_href)
                if not parsed_est.scheme and not parsed_est.netloc and parsed_est.path:
                    local_file(root, unquote(parsed_est.path))
    except Exception as exc:
        print(f"audition verify failed: {exc}", file=sys.stderr)
        return 1
    print(f"verified: {page} ({len(opts)} audio options)")
    return 0


def _cmd_transcribe(args: argparse.Namespace) -> int:
    try:
        notes, midi_path, events_path = _transcribe_with_engine(args)
    except Exception as exc:
        print(f"transcribe failed: {exc}", file=sys.stderr)
        return 1
    print(f"midi: {midi_path}")
    if events_path is not None:
        print(f"events: {events_path}")
    print(f"notes: {len(notes)}")
    return 0


def _transcribe_with_engine(args: argparse.Namespace):
    """Run the selected engine and return ``(notes, midi_path, events_path)``."""
    if args.engine in ("basic-pitch", "basic-pitch-mlx"):
        result = _run_basic_pitch(args)
        return result.notes, result.midi_path, result.events_path

    if args.engine == "muscriptor":
        from setloom.transcription.muscriptor_mlx import (
            DEFAULT_MUSCRIPTOR_ROOT,
            MLXMuScriptorModel,
            write_muscriptor_events_json,
            write_muscriptor_midi,
        )

        model_loc = args.model_path or DEFAULT_MUSCRIPTOR_ROOT
        instruments = (
            [tok.strip() for tok in args.instruments.split(",") if tok.strip()]
            if args.instruments
            else None
        )
        runner = MLXMuScriptorModel(model_path=model_loc)
        ms_notes = runner.transcribe(
            audio=args.audio,
            instruments=instruments,
            cfg_coef=args.cfg,
            start_s=args.start,
            end_s=args.end,
            bpm=args.bpm,
            grid_origin_s=args.grid_origin,
            allow_unconditioned_mix=args.allow_full_mix,
        )
        midi_path = write_muscriptor_midi(ms_notes, args.out, bpm=args.bpm)
        events_path = write_muscriptor_events_json(ms_notes, args.events) if args.events else None
        return ms_notes, midi_path, events_path

    raise ValueError(f"Unsupported transcription engine: {args.engine!r}")


def _run_basic_pitch(args: argparse.Namespace):
    from setloom.transcription import TranscriptionRequest, transcribe_audio

    return transcribe_audio(
        TranscriptionRequest(
            audio=args.audio,
            out_midi=args.out,
            out_events=args.events,
            model_path=args.model_path,
            model_root=args.model_root,
            start_s=args.start,
            end_s=args.end,
            onset_threshold=args.onset_threshold,
            frame_threshold=args.frame_threshold,
            minimum_note_length_ms=args.min_note_ms,
            minimum_frequency=args.min_frequency,
            maximum_frequency=args.max_frequency,
            midi_tempo=args.bpm,
            channel=args.channel,
            melodia=not args.no_melodia,
            infer_onsets=not args.no_infer_onsets,
            energy_tol=args.energy_tol,
            include_pitch_bends=not args.no_pitch_bends,
            multiple_pitch_bends=args.multiple_pitch_bends,
        ),
    )


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="setloom", description="Setloom audio and MIDI tools")
    sub = parser.add_subparsers(dest="command", required=True)

    p_separate = sub.add_parser(
        "separate", help="export separated estimates as MP3, PCM24 FLAC, or float WAV"
    )
    p_separate.add_argument("audio", help="input audio file")
    p_separate.add_argument("--out", required=True, help="output directory for separated estimates")
    p_separate.add_argument(
        "--format",
        choices=("mp3", "flac", "wav"),
        default="mp3",
        help="MP3 (default), lossless PCM24 FLAC, or float32 WAV for unscaled analysis",
    )
    p_separate.add_argument(
        "--model-root",
        default=str(_paths.models_dir("roformer")),
        help="local model directory (default <setloom>/models/roformer)",
    )
    p_separate.add_argument(
        "--model",
        choices=("53stem", "6stem"),
        default="53stem",
        help="BS-RoFormer model preset (default 53stem)",
    )
    p_separate.add_argument(
        "--stems",
        help="comma-separated subset of target stem heads to decode (skips unused mask MLPs & iSTFTs)",
    )
    p_separate.add_argument(
        "--triage",
        action="store_true",
        help="write only selected estimates after checking local activity, bleed and duplicates",
    )
    p_separate.add_argument(
        "--review",
        action="store_true",
        help="triage, compare active stems and save six-second MP3 checks of excluded estimates",
    )
    p_separate.add_argument(
        "--local-dbfs",
        type=float,
        help="rescue short parts by their loudest one-second RMS (default -40 dBFS, with --triage or --report)",
    )
    p_separate.add_argument(
        "--report",
        type=Path,
        help="JSON report path (default with --triage: OUT/triage.json). Alone it does not filter audio",
    )
    p_separate.set_defaults(func=_cmd_separate)

    p_inspect = sub.add_parser(
        "inspect",
        help="render waveform, spectrum, spectrogram, and stereo inspection plots",
    )
    from setloom.inspection import configure_parser as configure_inspection_parser

    configure_inspection_parser(p_inspect)
    p_inspect.set_defaults(func=_cmd_inspect)

    p_voice = sub.add_parser("voicebox", help="render dry speech on a beat-based vocal score")
    p_voice.add_argument(
        "score", type=Path, help="JSON score, or a timed speech manifest with --midi"
    )
    p_voice.add_argument("--midi", type=Path, help="align dry takes to a monophonic MIDI melody")
    p_voice.add_argument("--track", type=int, help="zero-based MIDI track index")
    p_voice.add_argument("--phrase", action="append", help="take ID, repeat in performance order")
    p_voice.add_argument(
        "--use-score-times",
        action="store_true",
        help="use each take's score_start and score_end in seconds on this MIDI timeline",
    )
    p_voice.add_argument(
        "--p-center",
        action="store_true",
        help="align vowel nuclei to MIDI note onsets by pre-rolling consonant attacks",
    )
    p_voice.add_argument("--save-score", type=Path, help="save the editable aligned JSON score")
    p_voice.add_argument("--out", required=True, type=Path, help="stereo mix as .mp3, or .flac/.wav for 24-bit")
    p_voice.add_argument("--stems", type=Path, help="also write one aligned file per part, in the same format")
    p_voice.set_defaults(func=_cmd_voicebox)

    p_play = sub.add_parser("play", help="play an audio file for the listening gate")
    p_play.add_argument("audio", help="path to the audio file")
    p_play.set_defaults(func=_cmd_play)

    p_transcribe = sub.add_parser(
        "transcribe",
        help="recover note events from audio and write MIDI",
    )
    p_transcribe.add_argument("audio", help="input audio file")
    p_transcribe.add_argument("--out", required=True, help="output MIDI path")
    p_transcribe.add_argument("--events", help="optional output note-events JSON path")
    p_transcribe.add_argument(
        "--engine",
        choices=("basic-pitch", "basic-pitch-mlx", "muscriptor"),
        default="basic-pitch",
        help="basic-pitch (default, MLX GPU FP32, needs --group transcription) | "
        "basic-pitch-mlx (alias for basic-pitch) | "
        "muscriptor (multi-instrument MLX GPU FP16, needs --group transcription)",
    )
    p_transcribe.add_argument(
        "--instruments",
        help="comma-separated MT3_FULL_PLUS group names for muscriptor "
        "(auto-inferred from BS-RoFormer stem filenames like drums.mp3, bass.mp3, guitar.mp3)",
    )
    p_transcribe.add_argument(
        "--cfg",
        type=float,
        default=None,
        help="classifier-free guidance scale for muscriptor (default 1.0)",
    )
    p_transcribe.add_argument(
        "--start",
        type=float,
        default=0.0,
        help="bounded start time in file seconds for basic-pitch or muscriptor (default 0.0)",
    )
    p_transcribe.add_argument(
        "--end",
        type=float,
        default=None,
        help="bounded end time in file seconds for basic-pitch or muscriptor",
    )
    p_transcribe.add_argument(
        "--grid-origin",
        type=float,
        default=None,
        help="known beat-zero in file seconds for muscriptor steady-grid onset-lag alignment",
    )
    p_transcribe.add_argument(
        "--allow-full-mix",
        action="store_true",
        help="bypass stem-only guardrail and run unconditioned muscriptor decoding",
    )
    p_transcribe.add_argument(
        "--model-path",
        help="explicit Basic Pitch MLX model directory",
    )
    p_transcribe.add_argument(
        "--model-root",
        default=str(_paths.models_dir("basic-pitch-mlx", "icassp_2022")),
        help="MLX model asset root (default <setloom>/models/basic-pitch-mlx/icassp_2022)",
    )
    p_transcribe.add_argument("--bpm", type=float, default=120.0, help="MIDI tempo")
    p_transcribe.add_argument("--channel", type=int, default=0, help="MIDI channel")
    p_transcribe.add_argument("--onset-threshold", type=float, default=0.5)
    p_transcribe.add_argument("--frame-threshold", type=float, default=0.3)
    p_transcribe.add_argument("--min-note-ms", type=float, default=127.7)
    p_transcribe.add_argument("--min-frequency", type=float)
    p_transcribe.add_argument("--max-frequency", type=float)
    p_transcribe.add_argument("--no-melodia", action="store_true")
    p_transcribe.add_argument(
        "--no-infer-onsets",
        action="store_true",
        help="disable onset inference from frame-amplitude jumps",
    )
    p_transcribe.add_argument(
        "--energy-tol",
        type=int,
        default=11,
        help="frames tolerated below frame-threshold before a note ends (default 11)",
    )
    p_transcribe.add_argument(
        "--no-pitch-bends",
        action="store_true",
        help="omit pitch-bend estimation from the contour output",
    )
    p_transcribe.add_argument(
        "--multiple-pitch-bends",
        action="store_true",
        help="keep bends on overlapping notes (writes one MIDI track per pitch)",
    )
    p_transcribe.set_defaults(func=_cmd_transcribe)

    p_audition = sub.add_parser(
        "audition",
        help="build and verify a Setloom Booth for reviewing a song, or cut short listening clips",
    )
    aud_sub = p_audition.add_subparsers(dest="audition_command", required=True)
    clip = aud_sub.add_parser("clip", help="export a short MP3 or M4A listening window")
    clip.add_argument("audio", type=Path, help="input recording or stem")
    clip.add_argument("--start", type=float, required=True, help="start in file seconds")
    clip.add_argument("--duration", type=float, help="seconds (default 3, max 5)")
    clip.add_argument("--mono", action="store_true", help="64 kb/s mono instead of 96 kb/s stereo")
    clip.add_argument(
        "--sample-rate",
        type=int,
        default=24_000,
        help="clip sample rate in Hz (default 24000; pass 48000 for full-air stereo checks)",
    )
    clip.add_argument(
        "--bitrate",
        help="override target audio bitrate (e.g. 128k for stereo blind checks)",
    )
    clip.add_argument("--out", type=Path, required=True, help="output .mp3 or .m4a")
    clip.set_defaults(func=_cmd_audition_clip)
    p_aud_build = aud_sub.add_parser(
        "build",
        help="compile a studio.json manifest or run a track's audition/build_page.py",
    )
    p_aud_build.add_argument(
        "target",
        help="track directory or path to studio.json / build_page.py",
    )
    p_aud_build.set_defaults(func=_cmd_audition_build)

    p_aud_parts = aud_sub.add_parser(
        "parts",
        help="say which part a number on the pads stands for, with its recordings and its MIDI file",
    )
    p_aud_parts.add_argument("target", help="track directory or assembled index.html")
    p_aud_parts.add_argument("numbers", nargs="*", type=int, help="only these numbers")
    p_aud_parts.set_defaults(func=_cmd_audition_parts)

    p_aud_refresh = aud_sub.add_parser(
        "refresh-seek",
        help="upgrade local MP3 seeking on existing Booth pages without rebuilding the music",
    )
    p_aud_refresh.add_argument("targets", nargs="+", type=Path, help="Booth folders or HTML files")
    p_aud_refresh.set_defaults(func=_cmd_audition_refresh_seek)

    p_aud_verify = aud_sub.add_parser(
        "verify",
        help="verify an assembled index.html has valid local assets and zero external dependencies",
    )
    p_aud_verify.add_argument("target", help="track directory or assembled index.html")
    p_aud_verify.add_argument(
        "--reconstruction",
        nargs=2,
        metavar=("REFERENCE", "REPLAY"),
        help="check a two-edition room against these preview paths relative to the page (reference first, replay default)",
    )
    p_aud_verify.set_defaults(func=_cmd_audition_verify)

    p_aud_prune = aud_sub.add_parser(
        "prune-cache",
        help="count the cached previews that no Booth uses, and delete them with --delete",
    )
    p_aud_prune.add_argument(
        "--delete", action="store_true", help="delete them instead of only counting"
    )
    p_aud_prune.add_argument(
        "--max-age-days",
        type=float,
        default=7.0,
        help="days before unused projection and SuperCollider caches are pruned (default 7)",
    )
    p_aud_prune.set_defaults(func=_cmd_audition_prune_cache)

    p_aud_est = aud_sub.add_parser(
        "estimates",
        help="build an offline listening index for a `setloom separate --review` directory",
    )
    p_aud_est.add_argument(
        "target", help="directory containing separated estimates and triage.json"
    )
    p_aud_est.add_argument(
        "--mix",
        required=True,
        help="reference audio path inside the target directory (relative to target)",
    )
    p_aud_est.add_argument(
        "--report", type=Path, help="triage.json path (default TARGET/triage.json)"
    )
    p_aud_est.add_argument("--title", help="page title (default derived from directory name)")
    p_aud_est.add_argument(
        "--routes",
        type=Path,
        help="optional JSON mapping stem names to performance parts (or {routes, performance_parts, notes})",
    )
    p_aud_est.add_argument(
        "--mix-gain",
        type=float,
        help="linear playback gain for Reference (default matches output_gain_db for MP3 runs)",
    )
    p_aud_est.set_defaults(func=_cmd_audition_estimates)

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    return args.func(args)


def run() -> None:
    raise SystemExit(main())


if __name__ == "__main__":
    run()
