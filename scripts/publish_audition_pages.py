#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
"""Stage and optionally deploy a local HTML audition to Cloudflare Pages.

Staging copies only the assembled ``index.html`` and its referenced in-root
assets, strips Finder ``.DS_Store`` files, enforces the 25 MiB Pages asset
limit, rejects uncompressed audio unless explicitly allowed, and scans every
staged file to ensure secrets from ``.env.cloudflare`` never enter a public
bundle. Deployment is opt-in via ``--deploy`` and redacts credentials from logs.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

PAGES_MAX_FILE_BYTES = 25 * 1024 * 1024
PAGES_MAX_FILES = 20_000
LOSSLESS_SUFFIXES = {".wav", ".wv", ".flac", ".aif", ".aiff", ".caf", ".alac"}
PUBLIC_ASSET_SUFFIXES = {
    ".html",
    ".m4a",
    ".mp3",
    ".ogg",
    ".opus",
    ".mid",
    ".midi",
    ".musicxml",
    ".xml",
    ".json",
    ".zip",
    ".png",
    ".jpg",
    ".jpeg",
    ".webp",
    ".svg",
    ".ico",
    ".txt",
}


def _repo_root() -> Path:
    here = Path(__file__).resolve()
    for parent in here.parents:
        if (parent / "pyproject.toml").is_file() and (parent / "src/setloom").is_dir():
            return parent
    raise RuntimeError("Could not locate Setloom repository root")


def _sha256(path: Path) -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def _parse_env_file(path: Path) -> dict[str, str]:
    values: dict[str, str] = {}
    if not path.is_file():
        return values
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        cleaned = value.strip().strip("\"'")
        if cleaned:
            values[key.strip()] = cleaned
    return values


def _secret_tokens(env_values: dict[str, str]) -> list[str]:
    return [value for value in env_values.values() if len(value) >= 8]


def _redact(text: str, secrets: list[str]) -> str:
    redacted = text
    for secret in secrets:
        if secret:
            redacted = redacted.replace(secret, "[redacted]")
    return redacted


def _ensure_env_not_tracked(env_file: Path, repo: Path) -> None:
    resolved = env_file.resolve()
    if not resolved.is_relative_to(repo.resolve()):
        return
    check = subprocess.run(
        ["git", "ls-files", "--error-unmatch", str(resolved)],
        cwd=repo,
        capture_output=True,
        text=True,
    )
    if check.returncode == 0:
        raise ValueError(f"Refusing to read Git-tracked credential file: {env_file.name}")


class _AuditionReferenceParser(HTMLParser):
    """Collect relative HTML asset links and embedded Setloom audition payload."""

    def __init__(self) -> None:
        super().__init__()
        self._in_payload = False
        self._payload_chunks: list[str] = []
        self.links: set[str] = set()

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        values = dict(attrs)
        if tag == "script" and values.get("id") == "setloom-audition-data":
            self._in_payload = True
        for key in ("src", "href"):
            raw = values.get(key)
            if not raw or raw.startswith("#"):
                continue
            parsed = urlsplit(raw)
            if parsed.scheme or parsed.netloc:
                continue
            if parsed.path:
                self.links.add(unquote(parsed.path))

    def handle_endtag(self, tag: str) -> None:
        if tag == "script":
            self._in_payload = False

    def handle_data(self, data: str) -> None:
        if self._in_payload:
            self._payload_chunks.append(data)

    def option_paths(self) -> tuple[set[str], set[str]]:
        """Return ``(core_paths, download_paths)`` relative to this HTML page's directory."""
        if not self._payload_chunks:
            return set(), set()
        payload = json.loads("".join(self._payload_chunks))
        core_paths: set[str] = set()
        download_paths: set[str] = set()
        for opt in payload.get("session", {}).get("options", []):
            if opt.get("path"):
                core_paths.add(unquote(opt["path"]))
        exports = payload.get("exports", {})
        pres = payload.get("presentation", {})
        if isinstance(pres, dict):
            artwork = pres.get("artwork")
            if isinstance(artwork, str) and artwork:
                core_paths.add(unquote(artwork))
            est_href = pres.get("estimatesHref")
            if isinstance(est_href, str) and est_href:
                parsed_est = urlsplit(est_href)
                if not parsed_est.scheme and not parsed_est.netloc and parsed_est.path:
                    core_paths.add(unquote(parsed_est.path))
            downloads = pres.get("downloads", ())
            if isinstance(downloads, list):
                for dl in downloads:
                    if not isinstance(dl, dict):
                        continue
                    if dl.get("path"):
                        rel = unquote(dl["path"])
                    elif dl.get("href"):
                        parsed = urlsplit(dl["href"])
                        if parsed.scheme or parsed.netloc or not parsed.path:
                            continue
                        rel = unquote(parsed.path)
                    else:
                        continue
                    if rel not in exports:
                        download_paths.add(rel)
            score = pres.get("score")
            if isinstance(score, dict):
                for part in score.get("parts", ()):
                    midi_rel = part.get("midi") if isinstance(part, dict) else None
                    if midi_rel and midi_rel not in exports:
                        download_paths.add(unquote(midi_rel))
        return core_paths, download_paths


def _contained_asset(root: Path, relative: str, *, allow_lossless: bool) -> Path:
    rel = Path(relative)
    if rel.is_absolute() or ".." in rel.parts:
        raise ValueError(f"Public asset must stay inside audition root: {relative}")
    resolved = (root / rel).resolve()
    if not resolved.is_relative_to(root) or not resolved.is_file():
        raise ValueError(f"Missing or out-of-root public asset: {relative}")
    suffix = resolved.suffix.lower()
    if suffix in LOSSLESS_SUFFIXES:
        if not allow_lossless:
            raise ValueError(
                f"Refusing lossless audio in public bundle without --allow-lossless: {relative}"
            )
    elif suffix not in PUBLIC_ASSET_SUFFIXES:
        raise ValueError(f"Unsupported public asset suffix ({suffix}): {relative}")
    if resolved.stat().st_size >= PAGES_MAX_FILE_BYTES:
        raise ValueError(f"Asset exceeds Cloudflare Pages 25 MiB file limit: {relative}")
    return resolved


def _scan_for_secrets(public_dir: Path, secrets: list[str]) -> None:
    secret_bytes = [s.encode("utf-8") for s in secrets]
    if not secret_bytes:
        return
    for path in sorted(public_dir.rglob("*")):
        if not path.is_file():
            continue
        content = path.read_bytes()
        rel = path.relative_to(public_dir)
        for needle in secret_bytes:
            if needle in content:
                raise ValueError(f"Credential value detected inside staged asset: {rel}")
        if path.suffix.lower() == ".html":
            text = content.decode("utf-8", errors="ignore")
            m = re.search(
                r'<script id="setloom-audition-data" type="application/json">(.*?)</script>',
                text,
                flags=re.S,
            )
            if m:
                try:
                    payload = json.loads(m.group(1))
                    for exp_val in payload.get("exports", {}).values():
                        if isinstance(exp_val, dict) and exp_val.get("base64"):
                            decoded = base64.b64decode(exp_val["base64"])
                            for needle in secret_bytes:
                                if needle in decoded:
                                    raise ValueError(
                                        f"Credential value detected inside embedded export: {rel}"
                                    )
                except ValueError:
                    raise
                except Exception:
                    pass


def _resolve_relative_to_page(root: Path, page_dir: Path, relative: str) -> str:
    rel = Path(relative)
    if rel.is_absolute():
        raise ValueError(f"Public asset must stay inside audition root: {relative}")
    resolved = (page_dir / rel).resolve()
    if not resolved.is_relative_to(root):
        raise ValueError(f"Public asset must stay inside audition root: {relative}")
    return resolved.relative_to(root).as_posix()


_AUDITION_DATA_RE = re.compile(
    r'(<script\b[^>]*\bid=["\']setloom-audition-data["\'][^>]*>)(.*?)(</script>)',
    re.IGNORECASE | re.DOTALL,
)


def _strip_skipped_downloads_from_html(
    html_text: str,
    page_dir: Path,
    root: Path,
    skipped: set[str],
) -> str:
    """Drop skipped lossless download entries from a staged HTML copy so no 404 links remain."""
    if not skipped:
        return html_text

    def _replace(match: re.Match[str]) -> str:
        prefix, body, suffix = match.groups()
        try:
            payload = json.loads(body)
        except json.JSONDecodeError:
            return match.group(0)
        presentation = payload.get("presentation")
        if not isinstance(presentation, dict):
            return match.group(0)
        downloads = presentation.get("downloads")
        if not isinstance(downloads, list):
            return match.group(0)
        kept = []
        changed = False
        for item in downloads:
            raw = item.get("href") or item.get("path") if isinstance(item, dict) else None
            if isinstance(raw, str):
                parsed = urlsplit(raw)
                if not parsed.scheme and not parsed.netloc and parsed.path:
                    norm = _resolve_relative_to_page(root, page_dir, unquote(parsed.path))
                    if norm in skipped:
                        changed = True
                        continue
            kept.append(item)
        if not changed:
            return match.group(0)
        presentation["downloads"] = kept
        encoded = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
        return f"{prefix}{encoded}{suffix}"

    return _AUDITION_DATA_RE.sub(_replace, html_text, count=1)


def stage_bundle(
    root: Path,
    out_dir: Path,
    *,
    project: str,
    branch: str,
    env_file: Path | None = None,
    allow_lossless: bool = False,
    skip_lossless_downloads: bool = False,
    overwrite: bool = False,
) -> dict:
    """Stage referenced audition files (including linked subpages) into ``out_dir``."""
    root = root.resolve(strict=True)
    entry = root / "index.html"
    if not entry.is_file():
        raise FileNotFoundError(f"Missing audition entry page: {entry}")

    required: set[str] = {"index.html"}
    core_required: set[str] = {"index.html"}
    skipped_lossless: list[str] = []
    html_queue: list[str] = ["index.html"]
    visited_html: set[str] = set()

    while html_queue:
        html_rel = html_queue.pop(0)
        if html_rel in visited_html:
            continue
        visited_html.add(html_rel)
        html_path = _contained_asset(root, html_rel, allow_lossless=True)
        page_dir = html_path.parent
        parser = _AuditionReferenceParser()
        parser.feed(html_path.read_text(encoding="utf-8"))
        core_paths, dl_paths = parser.option_paths()
        for raw_rel in (*parser.links, *core_paths):
            norm = _resolve_relative_to_page(root, page_dir, raw_rel)
            required.add(norm)
            core_required.add(norm)
            if norm.lower().endswith(".html") and norm not in visited_html:
                html_queue.append(norm)
        for raw_rel in dl_paths:
            norm = _resolve_relative_to_page(root, page_dir, raw_rel)
            if (
                skip_lossless_downloads
                and not allow_lossless
                and Path(norm).suffix.lower() in LOSSLESS_SUFFIXES
                and norm not in core_required
            ):
                if norm not in skipped_lossless:
                    skipped_lossless.append(norm)
                continue
            required.add(norm)
            if norm.lower().endswith(".html") and norm not in visited_html:
                html_queue.append(norm)

    if len(required) > PAGES_MAX_FILES:
        raise ValueError("Bundle exceeds Cloudflare Pages 20,000-file limit")

    sources = {
        rel: _contained_asset(root, rel, allow_lossless=allow_lossless)
        for rel in sorted(required)
    }

    secrets: list[str] = []
    if env_file is not None and env_file.is_file():
        secrets = _secret_tokens(_parse_env_file(env_file))

    out_dir = out_dir.resolve()
    if out_dir == root or root.is_relative_to(out_dir) or out_dir.is_relative_to(root):
        raise ValueError("Staging output directory must be separate from the audition root")
    if out_dir.exists():
        if not overwrite:
            raise FileExistsError(f"{out_dir} already exists; pass --overwrite to replace it")
        shutil.rmtree(out_dir)

    out_dir.mkdir(parents=True, exist_ok=True)
    skipped_set = set(skipped_lossless)
    rows: list[dict] = []
    for relative, source in sources.items():
        destination = out_dir / relative
        destination.parent.mkdir(parents=True, exist_ok=True)
        if skipped_set and relative.lower().endswith(".html"):
            original_text = source.read_text(encoding="utf-8")
            rewritten = _strip_skipped_downloads_from_html(
                original_text, source.parent, root, skipped_set
            )
            if rewritten != original_text:
                destination.write_text(rewritten, encoding="utf-8")
                dst_hash = _sha256(destination)
                rows.append({"path": relative, "bytes": destination.stat().st_size, "sha256": dst_hash})
                continue
        try:
            os.link(source, destination)
            dst_hash = _sha256(destination)
        except OSError:
            shutil.copy2(source, destination)
            src_hash = _sha256(source)
            dst_hash = _sha256(destination)
            if src_hash != dst_hash:
                raise ValueError(f"Staged copy hash mismatch: {relative}")
        rows.append({"path": relative, "bytes": destination.stat().st_size, "sha256": dst_hash})

    for ds_store in out_dir.rglob(".DS_Store"):
        ds_store.unlink()

    _scan_for_secrets(out_dir, secrets)

    receipt = {
        "project": project,
        "branch": branch,
        "public_url": f"https://{branch}.{project}.pages.dev/",
        "file_count": len(rows),
        "total_bytes": sum(row["bytes"] for row in rows),
        "largest_file_bytes": max(row["bytes"] for row in rows),
        **({"skipped_lossless_downloads": sorted(skipped_lossless)} if skipped_lossless else {}),
        "assets": rows,
    }
    manifest_path = out_dir.parent / "publication.json"
    manifest_path.write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
    return receipt


def deploy_bundle(
    out_dir: Path,
    *,
    env_file: Path,
    wrangler_bin: Path,
    commit_message: str,
    repo: Path | None = None,
) -> dict:
    """Verify staged ``publication.json`` and deploy via local Wrangler with log redaction."""
    out_dir = out_dir.resolve(strict=True)
    manifest_path = out_dir.parent / "publication.json"
    if not manifest_path.is_file():
        raise FileNotFoundError(f"Missing publication manifest: {manifest_path}")
    if repo is not None:
        _ensure_env_not_tracked(env_file, repo)

    credentials = _parse_env_file(env_file)
    token = credentials.get("CLOUDFLARE_API_TOKEN", "")
    account = credentials.get("CLOUDFLARE_ACCOUNT_ID", "")
    if not token or not account:
        raise ValueError("Missing CLOUDFLARE_API_TOKEN or CLOUDFLARE_ACCOUNT_ID in env file")
    secrets = _secret_tokens(credentials)

    for ds_store in out_dir.rglob(".DS_Store"):
        ds_store.unlink()

    publication = json.loads(manifest_path.read_text(encoding="utf-8"))
    expected = {row["path"]: row["sha256"] for row in publication["assets"]}
    actual = {str(p.relative_to(out_dir)) for p in out_dir.rglob("*") if p.is_file()}
    if actual != set(expected):
        raise ValueError("Staged directory contents do not match publication.json")
    for relative in sorted(actual):
        if _sha256(out_dir / relative) != expected[relative]:
            raise ValueError(f"Staged asset hash changed since staging: {relative}")

    _scan_for_secrets(out_dir, secrets)

    if not wrangler_bin.is_file():
        raise FileNotFoundError(f"Local Wrangler binary not found: {wrangler_bin}")

    environment = os.environ.copy()
    environment.update(
        CLOUDFLARE_API_TOKEN=token,
        CLOUDFLARE_ACCOUNT_ID=account,
        WRANGLER_SEND_METRICS="false",
        CI="true",
        WRANGLER_LOG_PATH=str(out_dir.parent / "wrangler.log"),
    )
    project = publication["project"]
    branch = publication["branch"]
    log_path = out_dir.parent / "wrangler.log"
    try:
        result = subprocess.run(
            [
                str(wrangler_bin),
                "pages",
                "deploy",
                str(out_dir),
                "--project-name",
                project,
                "--branch",
                branch,
                "--commit-dirty=true",
                "--commit-message",
                commit_message,
            ],
            cwd=out_dir.parent,
            env=environment,
            capture_output=True,
            text=True,
            timeout=300,
        )
    finally:
        if log_path.is_file():
            log_path.write_text(
                _redact(log_path.read_text(errors="ignore"), secrets), encoding="utf-8"
            )

    output = _redact(result.stdout + result.stderr, secrets)
    (out_dir.parent / "deploy-output.txt").write_text(output, encoding="utf-8")
    if result.returncode != 0:
        raise RuntimeError(f"Wrangler deploy failed (exit {result.returncode}):\n{output}")

    urls = re.findall(rf"https://[a-z0-9-]+\.{re.escape(project)}\.pages\.dev", output)
    public_url = f"https://{branch}.{project}.pages.dev/"
    unique_urls = [u for u in urls if u.rstrip("/") != public_url.rstrip("/")]
    receipt = {
        "project": project,
        "branch": branch,
        "public_url": public_url,
        "deployment_url": unique_urls[-1] + "/" if unique_urls else None,
        "file_count": len(expected),
        "total_bytes": publication["total_bytes"],
    }
    (out_dir.parent / "deployment.json").write_text(
        json.dumps(receipt, indent=2) + "\n", encoding="utf-8"
    )
    return receipt


def main(argv: list[str] | None = None) -> int:
    repo = _repo_root()
    parser = argparse.ArgumentParser(description="Stage or deploy a Setloom HTML audition to Pages")
    parser.add_argument("--root", required=True, type=Path, help="audition root containing index.html")
    parser.add_argument("--out", required=True, type=Path, help="staging public/ directory")
    parser.add_argument("--branch", required=True, help="Cloudflare Pages branch / subdomain slug")
    parser.add_argument("--project", default="setloom", help="Cloudflare Pages project name")
    parser.add_argument(
        "--env-file",
        type=Path,
        default=repo / ".env.cloudflare",
        help="gitignored Cloudflare credentials file (default: .env.cloudflare)",
    )
    parser.add_argument(
        "--wrangler",
        type=Path,
        default=repo / "tools/cloudflare/node_modules/.bin/wrangler",
        help="local Wrangler CLI binary",
    )
    parser.add_argument("--allow-lossless", action="store_true", help="allow lossless audio in bundle")
    parser.add_argument(
        "--skip-lossless-downloads",
        action="store_true",
        help="omit lossless download-only files (e.g. raw reference takes) from public bundle",
    )
    parser.add_argument("--overwrite", action="store_true", help="replace an existing staging folder")
    parser.add_argument("--deploy", action="store_true", help="deploy after staging verification")
    parser.add_argument(
        "--commit-message",
        default="Publish Setloom HTML audition",
        help="Pages deployment commit message",
    )
    args = parser.parse_args(argv)

    if args.env_file.is_file():
        _ensure_env_not_tracked(args.env_file, repo)

    staged = stage_bundle(
        args.root,
        args.out,
        project=args.project,
        branch=args.branch,
        env_file=args.env_file,
        allow_lossless=args.allow_lossless,
        skip_lossless_downloads=args.skip_lossless_downloads,
        overwrite=args.overwrite,
    )
    if not args.deploy:
        print(
            json.dumps(
                {k: staged[k] for k in ("public_url", "file_count", "total_bytes", "largest_file_bytes")},
                indent=2,
            )
        )
        return 0

    deployed = deploy_bundle(
        args.out,
        env_file=args.env_file,
        wrangler_bin=args.wrangler,
        commit_message=args.commit_message,
        repo=repo,
    )
    print(json.dumps(deployed, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
