# SPDX-License-Identifier: AGPL-3.0-only
"""Reference-track anatomy: measurement, transcription, and diagnostics.

Import layering contract: `analysis` and `corpus` are pure numpy math and
stay cheap to import. `layers` owns the active 53-stem reference lens.
`pipeline` orchestrates and loads audio via librosa/soundfile. Callers opt into
this package for specific reference-analysis or separation operations.
"""

from __future__ import annotations

from pathlib import Path


def write_yaml_if_changed(path: Path, data: dict) -> bool:
    """Write ``data`` as YAML only when the serialized output changes."""
    import yaml

    text = yaml.safe_dump(data, sort_keys=False, width=100, allow_unicode=True)
    if path.is_file() and path.read_text(encoding="utf-8") == text:
        return False
    path.write_text(text, encoding="utf-8")
    return True
