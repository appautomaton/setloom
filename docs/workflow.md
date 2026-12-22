<!-- SPDX-License-Identifier: CC-BY-SA-4.0 -->

# Workflow

```text
musical intent -> temporary work in tmp/<track>/ -> listening feedback -> revision or promotion
```

## Working stages

| Location | Purpose |
| --- | --- |
| `tmp/<track>/` | Work in progress: source, MIDI, separated estimates, trials, renders and local auditions. |
| `music/` | Editable original productions selected for public source release. |
| `local/reconstructions/` | User-approved reconstruction baselines (editable MIDI/scores, patches, retained performances and supporting notes). |
| `local/productions/` | Retained private productions, published tracks whose source stays private, and third-party reinterpretations. |
| `local/candidates/` | Longer-term private candidates retained before release scoping. |
| `local/releases/` | Commissioned private release deliverables. |
| `local/corpus/` | Retained original reference recordings (new separated estimates stay in `tmp/<track>/`). |

- **Provenance and repository boundary**: keep transcriptions, arrangements derived from third-party recordings and uncertain-provenance material under `local/` when retained. The public Git index ignores `local/`, `tmp/` and `models/`. `local/` runs its own offline Git repository with no remote, tracking editable source (`.py`, `.json`, `.mid`, `README.md`, `audition/*.py`) while leaving audio, images, weights and proprietary samples untracked on disk. Its `.gitignore` admits files by pattern, so hand-written page source (`.js`, `.mjs`, `.html`, `.css`) needs a line of its own there.
- **Links to public source**: when a track's source is in `music/`, its folder in `local/` links to it and keeps only what the public copy lacks, such as audio, artwork, its Booth and its Cloudflare page. The Booth still needs real copies of its MIDI files, because the page builder rejects any path outside its folder.
- **Promotion and identity**: promotion from `tmp/<track>/` into `local/` or `music/` requires user acceptance of the audited performance within the commissioned scope. Preserve one canonical editable source per retained work (`source/`, `audition/`, rebuild instructions and credits), verify clean rebuilds from the promoted path before pruning superseded `tmp/<track>/` scratch, and never overwrite a previously reviewed artifact under the same filename with unreviewed audio.
