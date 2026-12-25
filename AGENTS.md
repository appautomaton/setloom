<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# AGENTS.md

Setloom is an open-source music-production tool and agentic harness. Agents own
musical taste, creative judgment and production quality. The human directs and
judges the result; rejection requires substantive revision regardless of metrics.
Current user instructions take precedence over historical task contracts.

## Working principles

- **First principles:** start from the intended musical effect and the actual
  recording, performance, and sound. Choose tools after understanding the
  question. Historical reports are leads, not a substitute for fresh reasoning.
- **Long-term compounding:** carry forward supported musical decisions, editable
  performances and proven tools, including why and where they worked. Add
  abstractions after demonstrated reuse; leave room for musical judgment.
- Complete authorized work through patient internal revisions. Resolve routine
  uncertainty; ask when missing direction or authorization changes the outcome,
  while continuing independent work. Genre and past choices are examples,
  not musical defaults.
- Use automation to gather evidence and execute understood operations, never to
  excuse sacrificing sound quality, real instruments, or complete notes for
  offline script convenience. Examine passages for content the current
  explanation misses and revise failed explanations. Pipeline completion does
  not establish musical quality.
- The primary agent owns musical diagnosis, arrangement decisions, and fidelity
  verdicts. **High-resolution zoomed visual inspection (`setloom inspect` at
  `1 to 2 bars` / `2 to 4 s`, `MediaResolution=high`) is our primary precision
  microscope**: read exact semitone voicings, linear `0 to 6/12 kHz` harmonic
  ladders, filter-sweep decay shapes, `Mid`/`Side` reverb tails, and
  `0 to 500 ms` transient waveforms directly with your own eyes, comparing both
  the full mix and **each core instrument solo** against the original mix and
  isolated stems. Because compressed multimodal audio tokens smooth over fine
  timbral plasticness, harmonic comb gaps, and voicing collisions inside a dense
  mix, treat direct audio listening strictly as a lean secondary check (sparse,
  un-normalized `5 to 10 s` same-file `[Orig + 0.25s + Replay]` or solo-stem
  spot checks after the `1 to 2 bar` visual microscope already matches). Never
  flood primary context with dozens of MP3 clips, and never let a full-mix audio
  impression or coarse 5-band RMS table override a flaw visible on a zoomed
  `1 to 2 bar` plot. Reserve disposable read-only subagents (`visual-inspect`,
  `audio-inspect`) for bulk multi-clip sweeps, large image folders, or browser
  UI screenshot loops, and terminate them as soon as they reply.
- Keep composition, voice grouping, articulation, and sound design in per-track
  source. Shared code supplies MIDI, DSP, analysis, and rendering primitives.
- Pair real programmable instruments (`Surge XT`, `SuperCollider`, studio
  samplers, convolution reverbs) with cleaned MIDI section by section,
  verifying **each core voice solo** and **every section vertically** on zoomed
  `1 to 2 bar` visual microscopes before expanding across the full timeline.
  Lock true relative section loudness against the original recording (never
  per-clip auto-normalized) and use quantitative diagnostics (`mid_side_balance`,
  `bar_step_dynamics`, `groove_grid`, `harmonic_comb_profile`) strictly as
  targeted debugging aids after zoomed visual inspection confirms matching
  voicings, harmonic ladders, envelopes, and space. Honor playback preferences
  with no autoplay without authorization.
- The human directs and listens. Correct demonstrated flaws autonomously before
  auditions without asking the user to babysit intermediate checkpoints, operate
  the studio, or inspect MIDI and charts.

## Context routing

Open the relevant skill or document section directly; use
[docs/README.md](docs/README.md) when the route is unclear. Load references for
the current question and reuse inspected context unless it has changed.

Skills hold reusable task guidance; tool references hold capabilities and units.
Start with the current source and the user's feedback in chat. Consult earlier
work only when it helps the present task. Query large scores and analysis files by part, time range and needed
fields; keep raw events on disk.
Use `setloom <command> --help` for options. For license/policy changes, read
`LICENSE`, `CONTRIBUTING.md`, and `LICENSES/`.

## Tools and execution

- Prefer open, CLI/API-controllable tools for the public core. Python is the
  control plane. Authorized computer use is available when it serves the task;
  preserve editable source and the settings needed to repeat the result.
- Add CLI operations when they demonstrably save repeated code, without fixing
  a musical workflow in a wrapper.
- Full-song generative experiments are opt-in.
- For artwork, use the currently available image-generation skill/capabilities.
  Verify the delivered file and inspect it. Retain the prompt, source image,
  and editable typography/export work needed for later changes.
- Preserve existing user work. Approval of an artifact does not authorize a new
  stage or unrelated external action; follow the scope already commissioned.

## Environment and resources

- Use the one repo-local `uv` environment and dependency groups. Do not create
  side environments. Keep Node tooling in-project. System package installs need
  user authorization; project Python dependencies may be added when justified.
- Neural separation (`53stem` / `6stem` BS-RoFormer) and transcription (`Basic Pitch`
  FP32 and `MuScriptor` FP16) run natively on Apple Silicon MLX with `.safetensors`
  weights and zero PyTorch runtime dependency. Port external model inference to MLX
  when adopting new neural tools rather than reintroducing heavy side frameworks.
- Check actual resource pressure before heavy work. Serialize heavy separation,
  generation, transcription, and rendering jobs across MLX/Metal, which consumes
  unified memory (`setloom.gpu.exclusive_gpu`). Installed RAM is not an allocation budget.
- Run numeric jobs in one process first. A `multiprocessing.Pool` replaces failed
  workers forever, so an initializer that raises floods the machine with processes.
  `os.nice` raises inside the agent sandbox. Test a pool with one worker before scaling.
- Weights live in gitignored `models/`; `.references/` clones are read-only.
  Do not override `HF_HOME`, which holds the user's login.

## Linked worktrees

Create parallel worktrees with native Git under the main checkout's
`.agents/worktrees/<task>/`. Run dependency syncs and installs only in the
main checkout. Reuse its Node tools and `uv` environment. From a linked
worktree's root, put its own source ahead of the main editable install.

```sh
MAIN="$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")"
PYTHONPATH="$PWD/src" "$MAIN/.venv/bin/python" -m pytest
```

Use `-m setloom.cli` for the CLI and set `SETLOOM_MODELS_DIR="$MAIN/models"`
only for commands that need weights. Keep outputs in the working tree's own
`tmp/`. Before `git worktree remove`, inspect `git -C <worktree> status --ignored`
and preserve needed artifacts. Git can delete ignored files without warning.

## Repository boundary

- The root Git repository is public. It holds shared libraries, UI modules and
  components, plus the originals in `music/`. Keep `local/`, `tmp/` and `models/`
  outside its index. Never force-add private work, a nested repository or a submodule.
- `local/` is one independent, offline Git repository for all private projects on
  this workstation, on the branch `local`. Read `local/AGENTS.md` before working there. Check
  `git -C local rev-parse --show-toplevel` before staging. If it resolves to the
  parent, stop the Git operation. Never configure a remote or push the inner repo.
- Use normal commits and diffs for history. Keep feedback in chat. No per-change
  reports, manual version numbers, review forms or file hashes are required.

## Files and continuity

- Keep new track source, MIDI, analysis, separated reference estimates, renders
  and auditions under `tmp/<track>/`. Retained work uses the authorized stage
  under `local/` or `music/`; see [Workflow](docs/workflow.md#working-stages).
  Originals in `local/corpus/` do not confer retained status on derivatives.
  Naming, technical success or relative praise alone does not imply promotion.
  Reserve `music/` for original productions selected for public source release.
  Their folders in `local/` link to that source and keep the track's own pages, both
  for review and for Cloudflare.
  Keep third-party transcriptions and derived arrangements private, including
  MIDI, patches and controls. Retained private productions use `local/productions/`.
  Audio, artwork images, weights and proprietary samples stay out of Git.
- Keep audio in memory between synthesis, mixing and analysis, and save what we listen to as
  variable-bitrate MP3 with `setloom.audition.encode_preview_array`. Write WAV or FLAC only for a
  master the user asked for, or in a temporary folder for a tool that has to read a file. See
  [Audio files](docs/tooling.md#audio-files-and-write-amplification).
- Tie listening feedback to the reviewed artifact; technical reports cannot
  invent or reset its verdict. Distinguish current state from history and direct
  observations from user reports.
- Keep temporary material needed for feedback or rebuilds. Remove obsolete
  scratch, rejected duplicates and instructions only after checking callers,
  rebuild inputs, asset provenance and ownership. Preserve useful source and
  credits; do not turn history into the next agent's task list.
