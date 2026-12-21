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
- The primary agent owns musical diagnosis, arrangement decisions and fidelity
  verdicts. Isolate multi-clip audio listening (`audio-inspect`) and multi-image
  spectrogram or UI review (`visual-inspect`) into disposable read-only
  subagents that return concise text findings and are terminated immediately,
  keeping raw media out of the main conversation context.
- Keep composition, voice grouping, articulation and sound design in per-track
  source. Shared code supplies MIDI, DSP, analysis and rendering primitives.
- Use each modality where it is exact. Read pitches, onsets, durations,
  rhythmic subdivisions, dropped voices, and harmonic partials visually from
  adjustable-resolution time-frequency plots (`setloom inspect`, zoomed to the
  exact bar and register), and reserve auditory perception (`audio-inspect`)
  for what requires hearing: sample realism, synth timbre, articulation, groove
  feel, and spatial depth. Viewing plots never replaces hearing timbre, and
  listening through reverb cannot replace zoomed visual score inspection.
  Honor playback preferences with no autoplay without authorization.
- The human directs and listens. Correct demonstrated flaws before auditions;
  do not require the user to operate the studio or inspect MIDI and charts.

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

- The root Git repository is public. Keep `local/`, `tmp/` and `models/` outside its
  index. Never force-add private work, a nested repository or a submodule.
- `local/` is one independent, offline Git repository for all private projects on
  this workstation. Read `local/AGENTS.md` before working there. Check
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
  Keep third-party transcriptions and derived arrangements private, including
  MIDI, patches and controls. Retained private productions use `local/productions/`.
  Audio, artwork images, weights and proprietary samples stay out of Git.
- Tie listening feedback to the reviewed artifact; technical reports cannot
  invent or reset its verdict. Distinguish current state from history and direct
  observations from user reports.
- Keep temporary material needed for feedback or rebuilds. Remove obsolete
  scratch, rejected duplicates and instructions only after checking callers,
  rebuild inputs, asset provenance and ownership. Preserve useful source and
  credits; do not turn history into the next agent's task list.
