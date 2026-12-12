<!-- SPDX-License-Identifier: CC-BY-SA-4.0 -->

# Workflow

Production stages and continuity. Musical responsibilities are in
[AGENTS.md](../AGENTS.md); task skills guide the production work.

```text
musical intent → temporary audition → listening feedback → revision or promotion
```

## Working stages

| Location | Purpose |
| --- | --- |
| `music/` | Editable original productions selected for public source distribution. |
| `tmp/<track>/` | New source, MIDI, analysis, separated estimates, experiments, working renders and auditions, including named versions. |
| `local/reconstructions/` | User-approved reconstruction baselines: editable notes/MIDI, patches, retained performances and supporting references for later reinterpretation. |
| `local/productions/` | Retained private productions, including reinterpretations based on third-party music. |
| `local/candidates/` | Candidates the user considers good enough to retain for the longer term. |
| `local/releases/` | Release assets within the commissioned release scope. |
| `local/corpus/` | Original recordings and reference assets the user has chosen to retain. New separated estimates stay in `tmp`. |

Choose a location by provenance and intended audience. A MIDI file, score or
control array can be essential to a public original or a private transcription.
Keep transcribed performances, arrangements derived from another artist's work
and work with uncertain provenance under `local/` when retained. An independent
renderer or a published recording does not establish permission to distribute
the underlying source. Reusable tools can travel separately with synthetic tests.

Keep one editable source for each retained production. Preserve its score,
instruments, patches, controls, credits and rebuild instructions together.
For public originals, prompts and export code can accompany the score. Keep
images and audio local, including historical `published/` exports. Check callers
and rebuild inputs before removing superseded copies. The public repository ignores `local/`,
`tmp/` and `models/`. A workstation may keep one independent Git repository at
`local/` with no remote. Its ignore rules select editable sources. Back up
private files and media separately.

Promotion is a quality and scope decision informed by the brief, listening
feedback, and existing authorization. Supplied originals keep their existing
location; new derivatives begin in `tmp`. A filename, technical check or relative
improvement does not authorize promotion. Use the user's acceptance and scope
already given without imposing a fixed approval phrase or repeated confirmation.
Approval of a part applies to that part; retention does not authorize publication.

An approved reconstruction's retained notes and performance become the baseline
for further work. Keep reference analysis distinct from that accepted source;
rerunning a transcription must not silently replace it. Develop new
interpretations in `tmp/<track>/` until the user chooses to retain them.

Keep directory placement, renderer defaults, links, and current state consistent.
When moving a version, preserve its identity; an old reviewed file must not
silently acquire different audio. Temporary material can remain necessary for
active feedback or rebuilds. Clean it up when those dependencies are resolved.

## Listening and continuity

Deliver identifiable audio within playback preferences; for reconstruction use
the [first-audition guidance](reconstruction.md#first-audition).

Use chat for listening feedback and Git for change history. Compare the relevant
files with `git diff` and `git log -- <path>` in the repository that owns them.
No separate version list, listening form or per-change report is needed.
Apply feedback only to the performance the user heard. A rebuild cannot establish
a new listening verdict.

Feedback normally steers the commissioned work. Answer questions, incorporate
corrections and continue independent work. Pause when the user explicitly asks,
or when a missing decision or authorization blocks the dependent action.

Preserve editable notes, controls, patches, source, and credits needed to reproduce
useful work. Keep track-specific preferences and failure details with that track.
Shared guidance should retain reusable distinctions, not a history of each attempt.
