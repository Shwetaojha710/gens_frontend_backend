"""Remove selected pages from downloaded documents while keeping them restorable."""

from __future__ import annotations

import io
import json
import re
import zipfile
from pathlib import Path
from xml.dom import minidom

import fitz

STATE = "removed-pages.json"
W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"


def _normalize(text: str) -> str:
    return re.sub(r"\s+", " ", text or "").strip()


def page_texts(pdf_path: Path) -> list[str]:
    with fitz.open(pdf_path) as doc:
        return [_normalize(page.get_text()) for page in doc]


def load_state(folder: Path) -> dict:
    path = folder / STATE
    if not path.exists():
        return {"removed": [], "pages": []}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return {"removed": [], "pages": []}
    removed = data.get("removed") if isinstance(data, dict) else []
    pages = data.get("pages") if isinstance(data, dict) else []
    if not isinstance(removed, list):
        removed = []
    if not isinstance(pages, list):
        pages = []
    clean = sorted({int(i) for i in removed if isinstance(i, int) and not isinstance(i, bool) and i >= 0})
    return {"removed": clean, "pages": [str(x) for x in pages]}


def removed_indexes(folder: Path) -> list[int]:
    return load_state(folder)["removed"]


def save_state(folder: Path, removed: list[int], pages: list[str]) -> None:
    path = folder / STATE
    temp = path.with_suffix(".tmp")
    temp.write_text(
        json.dumps({"removed": sorted(set(removed)), "pages": pages}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    temp.replace(path)


def change_page(folder: Path, page: int, action: str) -> list[int]:
    texts = page_texts(folder / "output.pdf")
    if page < 0 or page >= len(texts):
        raise ValueError("This page does not exist.")
    state = load_state(folder)
    removed = set(state["removed"])
    removed = {i for i in removed if i < len(texts)}
    if action == "remove":
        if page not in removed and len(removed) >= len(texts) - 1:
            raise ValueError("At least one page must remain in the document.")
        removed.add(page)
    elif action == "restore":
        removed.discard(page)
    else:
        raise ValueError("Unknown page action.")
    save_state(folder, sorted(removed), texts)
    return sorted(removed)


def _match_removed(folder: Path, texts: list[str]) -> list[int]:
    """Map removed template pages onto a generated PDF, even if text changed slightly."""
    state = load_state(folder)
    removed = [i for i in state["removed"] if i >= 0]
    if not removed:
        return []
    source = state["pages"]
    if not source or len(source) == len(texts):
        return [i for i in removed if i < len(texts)]

    # Page count changed. Match pages that contain the same text.
    chosen: list[int] = []
    used: set[int] = set()
    for index in removed:
        if index >= len(source):
            continue
        wanted = source[index]
        if not wanted:
            blanks = [i for i, text in enumerate(texts) if not text and i not in used]
            if not blanks:
                continue
            # Keep the blank page's position relative to the end of the document.
            from_end = len(source) - 1 - index
            candidate = len(texts) - 1 - from_end
            pick = candidate if candidate in blanks else min(blanks, key=lambda i: abs(i - index))
        else:
            candidates = [i for i, text in enumerate(texts) if i not in used and text == wanted]
            if not candidates:
                prefix = wanted[:80]
                candidates = [
                    i for i, text in enumerate(texts)
                    if i not in used and text and (text.startswith(prefix) or wanted.startswith(text[:80]))
                ]
            if not candidates:
                continue
            pick = min(candidates, key=lambda i: abs(i - index))
        used.add(pick)
        chosen.append(pick)
    return sorted(chosen)


def filter_pdf_bytes(folder: Path, data: bytes) -> bytes:
    if not removed_indexes(folder):
        return data
    doc = fitz.open(stream=data, filetype="pdf")
    try:
        texts = [_normalize(page.get_text()) for page in doc]
        drop = _match_removed(folder, texts)
        drop = [i for i in drop if 0 <= i < len(doc)]
        if not drop or len(drop) >= len(doc):
            return data
        doc.delete_pages(drop)
        return doc.tobytes(garbage=3, deflate=True)
    finally:
        doc.close()


def filter_pdf_file(folder: Path, pdf_path: Path) -> None:
    if not pdf_path.exists() or not removed_indexes(folder):
        return
    filtered = filter_pdf_bytes(folder, pdf_path.read_bytes())
    pdf_path.write_bytes(filtered)


def _text(node) -> str:
    return "".join(
        t.firstChild.data if t.firstChild else ""
        for t in node.getElementsByTagNameNS(W, "t")
    ).strip()


def _has_content(node) -> bool:
    if _text(node):
        return True
    for name in ("drawing", "pict", "object", "tbl"):
        if node.localName == name or node.getElementsByTagNameNS(W, name):
            return True
    return False


def _trailing_blank_pages(folder: Path) -> list[int]:
    pdf = folder / "output.pdf"
    if not pdf.exists():
        return []
    texts = page_texts(pdf)
    trailing = []
    for index in range(len(texts) - 1, -1, -1):
        if texts[index]:
            break
        with fitz.open(pdf) as doc:
            page = doc[index]
            if page.get_images() or page.get_drawings():
                break
        trailing.append(index)
    return sorted(trailing)


def filter_docx_bytes(folder: Path, data: bytes) -> bytes:
    """Drop removed blank pages at the end of the Word file.

    The original template file is left unchanged so a removed page can be restored.
    """
    removed = set(removed_indexes(folder))
    if not removed:
        return data
    trailing = _trailing_blank_pages(folder)
    drop_count = sum(1 for index in trailing if index in removed)
    if drop_count <= 0:
        return data

    with zipfile.ZipFile(io.BytesIO(data)) as source:
        files = {name: source.read(name) for name in source.namelist()}
    if "word/document.xml" not in files:
        return data
    dom = minidom.parseString(files["word/document.xml"])
    bodies = dom.getElementsByTagNameNS(W, "body")
    if not bodies:
        return data
    body = bodies[0]
    children = [node for node in body.childNodes if node.nodeType == node.ELEMENT_NODE]
    if not children or children[-1].localName != "sectPr":
        return data

    # Find the empty blocks after the section that ends the last page with content.
    # The section break that closes that page must stay, otherwise its layout changes.
    last_content = -1
    for index, node in enumerate(children[:-1]):
        if _has_content(node):
            last_content = index
    tail_start = last_content + 1
    for index in range(last_content + 1, len(children) - 1):
        node = children[index]
        if node.localName == "p" and node.getElementsByTagNameNS(W, "sectPr"):
            tail_start = index + 1
            break
    tail = children[tail_start:-1]
    if not tail:
        return data

    remove_all = drop_count >= len(trailing)
    section_nodes = [
        node for node in tail
        if node.localName == "p" and node.getElementsByTagNameNS(W, "sectPr")
    ]
    if remove_all:
        for node in tail:
            body.removeChild(node)
        final = children[-1]
        types = final.getElementsByTagNameNS(W, "type")
        if types:
            types[0].setAttributeNS(W, "w:val", "continuous")
        else:
            kind = dom.createElementNS(W, "w:type")
            kind.setAttributeNS(W, "w:val", "continuous")
            final.insertBefore(kind, final.firstChild)
    else:
        # Each removed trailing section break removes one blank page.
        for node in section_nodes[:drop_count]:
            body.removeChild(node)

    files["word/document.xml"] = dom.toxml(encoding="utf-8")
    output = io.BytesIO()
    with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as target:
        for name, content in files.items():
            target.writestr(name, content)
    return output.getvalue()


def filter_docx_file(folder: Path, docx_path: Path) -> None:
    if not docx_path.exists() or not removed_indexes(folder):
        return
    docx_path.write_bytes(filter_docx_bytes(folder, docx_path.read_bytes()))
