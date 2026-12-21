"""Apply saved top, bottom, and letterhead spacing to a template Word file."""
from pathlib import Path
import json
import zipfile
from xml.dom import minidom

W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
BACKUP = "gens-original-margins.json"


def _mm_to_twips(value):
    return str(round(float(value) * 1440 / 25.4))


def _attr(node, name):
    return node.getAttributeNS(W, name)


def _set_attr(node, name, value):
    prefix = node.prefix or "w"
    node.setAttributeNS(W, f"{prefix}:{name}", str(value))


def apply_page_spacing(folder: Path, settings: dict) -> bool:
    src = folder / "master.docx"
    if not src.exists():
        return False
    backup_path = folder / BACKUP
    with zipfile.ZipFile(src) as zin:
        files = {item.filename: zin.read(item.filename) for item in zin.infolist()}
        infos = zin.infolist()
    if "word/document.xml" not in files:
        return False
    dom = minidom.parseString(files["word/document.xml"])
    margins = dom.getElementsByTagNameNS(W, "pgMar")
    if not margins:
        return False

    if backup_path.exists():
        original = json.loads(backup_path.read_text(encoding="utf-8"))
    else:
        original = []
        for margin in margins:
            original.append({key: _attr(margin, key) for key in ("top", "bottom", "header", "footer")})
        backup_path.write_text(json.dumps(original), encoding="utf-8")

    wanted = {}
    if settings.get("topPaddingMm") not in (None, ""):
        wanted["top"] = settings["topPaddingMm"]
    if settings.get("bottomPaddingMm") not in (None, ""):
        wanted["bottom"] = settings["bottomPaddingMm"]
    header = settings.get("letterheadHeaderMm")
    footer = settings.get("letterheadFooterMm")
    if header not in (None, "") and float(header) != 28 and not settings.get("letterheadBlank"):
        wanted["header"] = header
    if footer not in (None, "") and float(footer) != 40 and not settings.get("letterheadBlank"):
        wanted["footer"] = footer

    changed = False
    for index, margin in enumerate(margins):
        saved = original[index] if index < len(original) else {}
        for key in ("top", "bottom", "header", "footer"):
            target = _mm_to_twips(wanted[key]) if key in wanted else saved.get(key, "")
            if not target:
                continue
            if float(target) < 0 or float(target) > 100 * 1440 / 25.4:
                continue
            if _attr(margin, key) != target:
                _set_attr(margin, key, target)
                changed = True
    if not changed:
        return False

    files["word/document.xml"] = dom.toxml(encoding="utf-8")
    tmp = folder / "master.spacing.docx"
    with zipfile.ZipFile(tmp, "w") as zout:
        for item in infos:
            zout.writestr(item, files[item.filename])
    tmp.replace(src)
    return True
