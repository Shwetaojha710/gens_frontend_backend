"""Remove, replace, or restore the letterhead stored inside a Word template."""
from __future__ import annotations

import re
import shutil
import zipfile
from pathlib import Path

import fitz

W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships"
IMAGE_REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image"
HEADER_REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/header"
RID = "rIdFfdLetterhead"
MEDIA = "word/media/ffd-letterhead.png"
BACKUP = "master.original-letterhead.docx"

HEADER_PART = re.compile(r"^word/header\d+\.xml$")
FOOTER_PART = re.compile(r"^word/footer\d+\.xml$")


def _read_zip(path: Path) -> dict[str, bytes]:
    with zipfile.ZipFile(path) as z:
        return {name: z.read(name) for name in z.namelist()}


def _write_zip(path: Path, files: dict[str, bytes]) -> None:
    tmp = path.with_suffix(path.suffix + ".tmp")
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as z:
        for name, data in files.items():
            z.writestr(name, data)
    tmp.replace(path)


def _remove_pictures(xml: str) -> tuple[str, int]:
    count = 0

    def drop(match: re.Match) -> str:
        nonlocal count
        count += 1
        return ""

    xml = re.sub(r"<w:drawing\b.*?</w:drawing>", drop, xml, flags=re.S)
    xml = re.sub(r"<w:pict\b.*?</w:pict>", drop, xml, flags=re.S)
    return xml, count


def _empty_part(xml: str, tag: str) -> str:
    match = re.search(rf"<w:{tag}\b[^>]*>", xml)
    if not match:
        return xml
    return xml[: match.end()] + "<w:p/>" + f"</w:{tag}>"


def _page_size_emu(files: dict[str, bytes]) -> tuple[int, int]:
    doc = files.get("word/document.xml", b"").decode("utf-8", "replace")
    match = re.search(r'<w:pgSz\b[^>]*\bw:w="(\d+)"[^>]*\bw:h="(\d+)"', doc)
    if not match:
        match = re.search(r'<w:pgSz\b[^>]*\bw:h="(\d+)"[^>]*\bw:w="(\d+)"', doc)
        if match:
            return int(match.group(2)) * 635, int(match.group(1)) * 635
        return 7772400, 10058400
    return int(match.group(1)) * 635, int(match.group(2)) * 635


def _image_png(data: bytes) -> tuple[bytes, int, int]:
    try:
        pix = fitz.Pixmap(data)
    except Exception as exc:
        raise ValueError("Letterhead image could not be read. Use a PNG or JPG image.") from exc
    if pix.n - pix.alpha > 3:
        pix = fitz.Pixmap(fitz.csRGB, pix)
    if pix.width < 2 or pix.height < 2:
        raise ValueError("Letterhead image is too small.")
    return pix.tobytes("png"), pix.width, pix.height


def _drawing(cx: int, cy: int, full_page: bool, doc_id: int) -> str:
    if full_page:
        pos_h = '<wp:positionH relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionH>'
        pos_v = '<wp:positionV relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionV>'
        behind = "1"
        wrap = "<wp:wrapNone/>"
    else:
        pos_h = '<wp:positionH relativeFrom="margin"><wp:align>left</wp:align></wp:positionH>'
        pos_v = '<wp:positionV relativeFrom="paragraph"><wp:posOffset>0</wp:posOffset></wp:positionV>'
        behind = "0"
        wrap = "<wp:wrapNone/>"
    return (
        '<w:r><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" '
        f'relativeHeight="251659264" behindDoc="{behind}" locked="0" layoutInCell="1" allowOverlap="1">'
        '<wp:simplePos x="0" y="0"/>'
        f"{pos_h}{pos_v}"
        f'<wp:extent cx="{cx}" cy="{cy}"/>'
        '<wp:effectExtent l="0" t="0" r="0" b="0"/>'
        f"{wrap}"
        f'<wp:docPr id="{doc_id}" name="Letterhead {doc_id}"/>'
        '<wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>'
        '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">'
        '<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">'
        '<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">'
        f'<pic:nvPicPr><pic:cNvPr id="{doc_id}" name="Letterhead"/><pic:cNvPicPr/></pic:nvPicPr>'
        f'<pic:blipFill><a:blip r:embed="{RID}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>'
        f'<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{cx}" cy="{cy}"/></a:xfrm>'
        '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>'
        "</pic:pic></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>"
    )


def _insert_drawing(xml: str, drawing: str) -> str:
    paragraph = f"<w:p>{drawing}</w:p>"
    close = xml.rfind("</w:hdr>")
    if close < 0:
        raise ValueError("Word header could not be updated.")
    # Put the letterhead in the first paragraph so it stays at the top of the page.
    first = re.search(r"<w:p\b[^>]*>", xml)
    if first and not full_page_marker(drawing):
        return xml[: first.end()] + drawing + xml[first.end() :]
    return xml[:close] + paragraph + xml[close:]


def full_page_marker(drawing: str) -> bool:
    return 'behindDoc="1"' in drawing


def _ensure_relationship(files: dict[str, bytes], part: str) -> None:
    rel_name = "word/_rels/" + Path(part).name + ".rels"
    rel = (
        f'<Relationship Id="{RID}" Type="{IMAGE_REL}" Target="media/ffd-letterhead.png"/>'
    )
    if rel_name in files:
        text = files[rel_name].decode("utf-8")
        text = re.sub(rf'<Relationship\b[^>]*Id="{RID}"[^>]*/>', "", text)
        text = text.replace("</Relationships>", rel + "</Relationships>")
        files[rel_name] = text.encode("utf-8")
    else:
        files[rel_name] = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            f'<Relationships xmlns="{REL_NS}">{rel}</Relationships>'
        ).encode("utf-8")


def _ensure_png_content_type(files: dict[str, bytes]) -> None:
    name = "[Content_Types].xml"
    text = files[name].decode("utf-8")
    if not re.search(r'Extension="png"', text):
        text = text.replace(
            "</Types>",
            '<Default Extension="png" ContentType="image/png"/></Types>',
        )
        files[name] = text.encode("utf-8")


def _ensure_headers(files: dict[str, bytes]) -> list[str]:
    headers = sorted(name for name in files if HEADER_PART.match(name))
    if headers:
        return headers
    part = "word/header1.xml"
    files[part] = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
        'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">'
        "<w:p/></w:hdr>"
    ).encode("utf-8")
    rel_name = "word/_rels/document.xml.rels"
    rels = files.get(rel_name, f'<Relationships xmlns="{REL_NS}"></Relationships>'.encode()).decode()
    rel_id = "rIdFfdHeader"
    if rel_id not in rels:
        rels = rels.replace(
            "</Relationships>",
            f'<Relationship Id="{rel_id}" Type="{HEADER_REL}" Target="header1.xml"/></Relationships>',
        )
    files[rel_name] = rels.encode()
    doc = files["word/document.xml"].decode("utf-8")
    if "<w:headerReference" not in doc:
        doc = re.sub(
            r"(<w:sectPr\b[^>]*>)",
            rf'\1<w:headerReference w:type="default" r:id="{rel_id}"/>',
            doc,
        )
        files["word/document.xml"] = doc.encode("utf-8")
    ct = files["[Content_Types].xml"].decode("utf-8")
    if "/word/header1.xml" not in ct:
        ct = ct.replace(
            "</Types>",
            '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/></Types>',
        )
        files["[Content_Types].xml"] = ct.encode()
    return [part]


def _backup(folder: Path, src: Path) -> None:
    backup = folder / BACKUP
    if not backup.exists():
        shutil.copyfile(src, backup)


def apply_letterhead(
    src: Path,
    dst: Path,
    folder: Path,
    action: str,
    image: bytes | None = None,
    remove_footer: bool = True,
) -> dict:
    if action == "restore":
        backup = folder / BACKUP
        if not backup.exists():
            raise ValueError("Original letterhead is not available to restore.")
        shutil.copyfile(backup, dst)
        return {"action": action, "restored": True}

    files = _read_zip(src)
    removed = 0

    if action in ("remove", "replace"):
        _backup(folder, src)
        for name in list(files):
            if HEADER_PART.match(name):
                xml, count = _remove_pictures(files[name].decode("utf-8"))
                files[name] = xml.encode("utf-8")
                removed += count
            elif remove_footer and FOOTER_PART.match(name):
                xml = files[name].decode("utf-8")
                if "<w:drawing" in xml or "<w:pict" in xml or re.search(r"<w:t[^>]*>[^<]+", xml):
                    removed += 1
                files[name] = _empty_part(xml, "ftr").encode("utf-8")

    if action == "replace":
        if not image:
            raise ValueError("Choose a letterhead image to upload.")
        png, width, height = _image_png(image)
        files[MEDIA] = png
        _ensure_png_content_type(files)
        page_w, page_h = _page_size_emu(files)
        full_page = height / width >= 1.15
        if full_page:
            cx, cy = page_w, page_h
        else:
            cx = min(int(50 * 36000), page_w // 2)
            cy = max(1, int(cx * height / width))
            max_h = int(32 * 36000)
            if cy > max_h:
                cy = max_h
                cx = max(1, int(cy * width / height))
        drawing = _drawing(cx, cy, full_page, 9100)
        for index, part in enumerate(_ensure_headers(files)):
            xml = files[part].decode("utf-8")
            xml = _insert_drawing(xml, drawing.replace('id="9100"', f'id="{9100 + index}"'))
            files[part] = xml.encode("utf-8")
            _ensure_relationship(files, part)
        if full_page and remove_footer:
            for name in list(files):
                if FOOTER_PART.match(name):
                    files[name] = _empty_part(files[name].decode("utf-8"), "ftr").encode("utf-8")
    elif action != "remove":
        raise ValueError("Unknown letterhead action.")

    _write_zip(dst, files)
    return {
        "action": action,
        "removed": removed,
        "fullPage": bool(action == "replace" and image and _image_png(image)[2] / _image_png(image)[1] >= 1.15),
    }
