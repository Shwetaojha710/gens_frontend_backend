"""Keep previous template states so the editor can undo changes."""
from pathlib import Path
import hashlib
import json
import shutil

UNDO_DIR = "undo-history"
LIMIT = 30
SKIP_FILES = {
    "master.next.docx",
    "output.next.pdf",
    "gens_employees.json",
    "gens_hr_variables.json",
}
SKIP_DIRS = {UNDO_DIR, "runs"}


def _files(folder: Path):
    found = {}
    for item in folder.rglob("*"):
        if not item.is_file():
            continue
        relative = item.relative_to(folder)
        if relative.parts[0] in SKIP_DIRS or item.name in SKIP_FILES:
            continue
        if item.name.startswith("master.blank-"):
            continue
        found[relative.as_posix()] = item
    return found


def fingerprint(folder: Path) -> str:
    digest = hashlib.sha256()
    for name, path in sorted(_files(folder).items()):
        if name == "visual-index.json":
            continue
        digest.update(name.encode("utf-8"))
        digest.update(path.read_bytes())
    return digest.hexdigest()


def _stack(folder: Path) -> Path:
    return folder / UNDO_DIR


def undo_count(folder: Path) -> int:
    stack = _stack(folder)
    if not stack.is_dir():
        return 0
    return len([item for item in stack.iterdir() if item.is_dir() and (item / "manifest.json").exists()])


def save_snapshot(folder: Path) -> Path:
    stack = _stack(folder)
    stack.mkdir(exist_ok=True)
    numbers = []
    for item in stack.iterdir():
        if item.is_dir() and item.name.isdigit():
            numbers.append(int(item.name))
    target = stack / f"{(max(numbers) + 1) if numbers else 1:06d}"
    pending = stack / (target.name + ".pending")
    if pending.exists():
        shutil.rmtree(pending)
    pending.mkdir()
    names = []
    for name, path in _files(folder).items():
        destination = pending / name
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(path, destination)
        names.append(name)
    (pending / "manifest.json").write_text(json.dumps({"files": names}), encoding="utf-8")
    pending.rename(target)

    entries = sorted(
        item for item in stack.iterdir()
        if item.is_dir() and item.name.isdigit()
    )
    for old in entries[:-LIMIT]:
        shutil.rmtree(old, ignore_errors=True)
    return target


def discard_snapshot(snapshot: Path) -> None:
    if snapshot.exists():
        shutil.rmtree(snapshot, ignore_errors=True)


def restore_latest(folder: Path) -> bool:
    stack = _stack(folder)
    if not stack.is_dir():
        return False
    entries = sorted(
        item for item in stack.iterdir()
        if item.is_dir() and item.name.isdigit() and (item / "manifest.json").exists()
    )
    if not entries:
        return False
    latest = entries[-1]
    manifest = json.loads((latest / "manifest.json").read_text(encoding="utf-8"))
    saved = set(manifest.get("files") or [])

    for name, path in _files(folder).items():
        if name not in saved:
            path.unlink(missing_ok=True)
    for name in saved:
        source = latest / name
        if not source.is_file():
            continue
        destination = folder / name
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, destination)

    index = folder / "visual-index.json"
    if "visual-index.json" not in saved and index.exists():
        index.unlink()
    shutil.rmtree(latest, ignore_errors=True)
    return True
