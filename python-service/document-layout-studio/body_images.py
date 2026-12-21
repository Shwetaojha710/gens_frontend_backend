"""Find, replace, and remove pictures that sit in the body of a Word document."""
from __future__ import annotations

import io
import re
import zipfile
from pathlib import Path

import fitz

REL = re.compile(r'<Relationship\b[^>]*\bId="([^"]+)"[^>]*\bTarget="([^"]+)"[^>]*/?>')
EMBED = re.compile(r'(?:r:embed|r:id)="([^"]+)"')


def _read_zip(path: Path) -> dict[str, bytes]:
    with zipfile.ZipFile(path) as archive:
        return {name: archive.read(name) for name in archive.namelist()}


def _write_zip(path: Path, files: dict[str, bytes]) -> None:
    tmp = path.with_suffix(path.suffix + ".tmp")
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, data in files.items():
            archive.writestr(name, data)
    tmp.replace(path)


def _pixmap(data: bytes) -> fitz.Pixmap | None:
    try:
        pix = fitz.Pixmap(data)
    except Exception:
        return None
    if pix.colorspace is None:
        return None
    if pix.n - pix.alpha > 3:
        pix = fitz.Pixmap(fitz.csRGB, pix)
    return pix


def _pixels(pix: fitz.Pixmap) -> tuple[int, int, bytes]:
    if pix.alpha:
        pix = fitz.Pixmap(pix, 0)
    if pix.n != 3:
        pix = fitz.Pixmap(fitz.csRGB, pix)
    return pix.width, pix.height, bytes(pix.samples)


def _same_image(left: bytes, right: bytes) -> bool:
    if left == right:
        return True
    a = _pixmap(left)
    b = _pixmap(right)
    if a is None or b is None:
        return False
    aw, ah, ap = _pixels(a)
    bw, bh, bp = _pixels(b)
    if aw != bw or ah != bh or len(ap) != len(bp):
        return False
    diff = sum(abs(x - y) for x, y in zip(ap, bp)) / max(1, len(ap))
    return diff < 3


def _body_relationships(files: dict[str, bytes]) -> dict[str, str]:
    rels = files.get("word/_rels/document.xml.rels", b"").decode("utf-8", "ignore")
    found = {}
    for rid, target in REL.findall(rels):
        if "media/" not in target:
            continue
        target = target.replace("\\", "/")
        if target.startswith("/"):
            name = target.lstrip("/")
        elif target.startswith("../"):
            name = target[3:]
        else:
            name = "word/" + target
        found[rid] = name
    return found


def _media_used_in_body(files: dict[str, bytes]) -> dict[str, list[str]]:
    xml = files.get("word/document.xml", b"").decode("utf-8", "ignore")
    rels = _body_relationships(files)
    used: dict[str, list[str]] = {}
    for rid in set(EMBED.findall(xml)):
        media = rels.get(rid)
        if media and media in files:
            used.setdefault(media, []).append(rid)
    return used


def list_body_images(docx: Path, pdf: Path) -> list[dict]:
    """Images drawn in the document body, with their position on the rendered page."""
    if not docx.exists() or not pdf.exists():
        return []
    files = _read_zip(docx)
    used = _media_used_in_body(files)
    if not used:
        return []
    found = []
    seen = set()
    document = fitz.open(pdf)
    try:
        for page_index, page in enumerate(document):
            for info in page.get_image_info(xrefs=True):
                xref = info.get("xref") or 0
                if not xref:
                    continue
                try:
                    extracted = document.extract_image(xref)["image"]
                except Exception:
                    continue
                media = next((name for name in used if _same_image(files[name], extracted)), None)
                if not media:
                    continue
                box = [round(float(v), 2) for v in info["bbox"]]
                key = (page_index, media, tuple(box))
                if key in seen:
                    continue
                seen.add(key)
                found.append(
                    {
                        "id": media,
                        "page": page_index,
                        "box": box,
                        "width": info.get("width"),
                        "height": info.get("height"),
                        "canRestore": original_body_image(docx.parent, media, files[media]) is not None,
                        "blank": _is_blank(files[media]),
                    }
                )
    finally:
        document.close()
    return found


def _png_bytes(pix: fitz.Pixmap) -> bytes:
    return pix.tobytes("png")


def _fit_replacement(image: bytes, original: bytes, extension: str) -> bytes:
    """Place the new picture inside the old picture's shape so the page layout stays put."""
    source = _pixmap(image)
    if source is None:
        raise ValueError("Upload a PNG, JPG, or JPEG image.")
    target = _pixmap(original)
    if target is None or target.width < 1 or target.height < 1:
        return _png_bytes(source) if extension == "png" else image

    canvas_w, canvas_h = target.width, target.height
    scale = min(canvas_w / source.width, canvas_h / source.height)
    draw_w = max(1, round(source.width * scale))
    draw_h = max(1, round(source.height * scale))
    left = (canvas_w - draw_w) // 2
    top = (canvas_h - draw_h) // 2

    if source.alpha == 0 and extension != "png":
        background = fitz.Pixmap(fitz.csRGB, fitz.IRect(0, 0, canvas_w, canvas_h), 0)
        background.clear_with(255)
    else:
        background = fitz.Pixmap(fitz.csRGB, fitz.IRect(0, 0, canvas_w, canvas_h), 1)
        background.clear_with(0)

    resized = fitz.Pixmap(source, draw_w, draw_h) if hasattr(fitz.Pixmap, "__call__") else None
    if resized is None or resized.width != draw_w:
        # Scale through a temporary PDF page so any image format can be resized.
        page_doc = fitz.open()
        page = page_doc.new_page(width=draw_w, height=draw_h)
        page.insert_image(page.rect, stream=image)
        resized = page.get_pixmap(alpha=source.alpha > 0)
        page_doc.close()
    if background.alpha and not resized.alpha:
        resized = fitz.Pixmap(resized, 1)
    if not background.alpha and resized.alpha:
        resized = fitz.Pixmap(resized, 0)
    if resized.n != background.n:
        resized = fitz.Pixmap(fitz.csRGB, resized)
        if background.alpha and not resized.alpha:
            resized = fitz.Pixmap(resized, 1)
    background.copy(resized, fitz.IRect(left, top, left + draw_w, top + draw_h))
    if extension in ("jpg", "jpeg"):
        return background.tobytes("jpeg")
    return background.tobytes("png")


def _remove_references(xml: str, rids: set[str]) -> tuple[str, int]:
    removed = 0

    def references(block: str) -> bool:
        return any(rid in EMBED.findall(block) for rid in rids)

    def drop_drawing(match: re.Match) -> str:
        nonlocal removed
        if references(match.group(0)):
            removed += 1
            return ""
        return match.group(0)

    def drop_pict(match: re.Match) -> str:
        nonlocal removed
        if references(match.group(0)):
            removed += 1
            return ""
        return match.group(0)

    xml = re.sub(r"<w:drawing\b.*?</w:drawing>", drop_drawing, xml, flags=re.S)
    xml = re.sub(r"<w:pict\b.*?</w:pict>", drop_pict, xml, flags=re.S)
    return xml, removed


def _backup_path(folder: Path, media: str) -> Path:
    safe = re.sub(r"[^A-Za-z0-9._-]+", "_", media)
    return folder / "body-image-originals" / safe


def _is_blank(data: bytes) -> bool:
    pix = _pixmap(data)
    if pix is None:
        return False
    _, _, samples = _pixels(pix)
    return bool(samples) and min(samples) >= 250


def _image_from_docx(path: Path, media: str) -> bytes | None:
    if not path.exists():
        return None
    try:
        with zipfile.ZipFile(path) as archive:
            if media not in archive.namelist():
                return None
            return archive.read(media)
    except (OSError, zipfile.BadZipFile):
        return None


def original_body_image(folder: Path, media: str, current: bytes) -> bytes | None:
    """Return the picture as it was before it was replaced or removed."""
    saved = _backup_path(folder, media)
    if saved.exists():
        data = saved.read_bytes()
        if data and data != current:
            return data
    for name in ("master.original-letterhead.docx", "Editable-Word-Copy.docx"):
        data = _image_from_docx(folder / name, media)
        if data and data != current and not _is_blank(data):
            return data
    return None


def _remember_original(folder: Path, media: str, current: bytes) -> None:
    saved = _backup_path(folder, media)
    if saved.exists() or _is_blank(current):
        return
    saved.parent.mkdir(parents=True, exist_ok=True)
    saved.write_bytes(current)


def apply_body_image(
    src: Path,
    dest: Path,
    media: str,
    action: str,
    image: bytes | None,
    folder: Path | None = None,
) -> dict:
    files = _read_zip(src)
    used = _media_used_in_body(files)
    if media not in used:
        raise ValueError("This image is no longer in the document. Reopen the editor.")
    folder = folder or src.parent
    if action == "restore":
        original = original_body_image(folder, media, files[media])
        if not original:
            raise ValueError("The original image is not available to restore.")
        files[media] = original
        _write_zip(dest, files)
        return {"action": "restore", "image": media}
    if action == "replace":
        if not image:
            raise ValueError("Choose an image to replace this signature.")
        if len(image) > 15 * 1024 * 1024:
            raise ValueError("Image must be 15 MB or smaller.")
        _remember_original(folder, media, files[media])
        extension = Path(media).suffix.lower().lstrip(".")
        files[media] = _fit_replacement(image, files[media], extension)
        _write_zip(dest, files)
        return {"action": "replace", "image": media}
    if action == "remove":
        # Keep the picture's place in the Word file and make the picture itself blank,
        # so the surrounding text and layout stay where they are.
        _remember_original(folder, media, files[media])
        original = _pixmap(files[media])
        width = original.width if original else 80
        height = original.height if original else 48
        extension = Path(media).suffix.lower().lstrip(".")
        blank = fitz.Pixmap(fitz.csRGB, fitz.IRect(0, 0, width, height), 0)
        blank.clear_with(255)
        if extension in ("jpg", "jpeg"):
            files[media] = blank.tobytes("jpeg")
        else:
            files[media] = blank.tobytes("png")
        _write_zip(dest, files)
        return {"action": "remove", "image": media}
    raise ValueError("Choose replace, remove, or restore.")
