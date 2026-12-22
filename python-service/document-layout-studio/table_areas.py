"""Select, edit, remove, and restore empty table areas in a Word document."""

from __future__ import annotations

import io
import json
import zipfile
from pathlib import Path
from xml.dom import minidom

import fitz

W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
XML = "http://www.w3.org/XML/1998/namespace"
STATE = "table-areas.json"
BACKUP = "table-area-originals"


def _read(docx: Path) -> dict[str, bytes]:
    with zipfile.ZipFile(docx) as archive:
        return {name: archive.read(name) for name in archive.namelist()}


def _write(docx: Path, files: dict[str, bytes]) -> None:
    tmp = docx.with_suffix(docx.suffix + ".tmp")
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, data in files.items():
            archive.writestr(name, data)
    tmp.replace(docx)


def _text(node) -> str:
    return "".join(
        t.firstChild.data if t.firstChild else ""
        for t in node.getElementsByTagNameNS(W, "t")
    )


def _rows(table):
    return [n for n in table.childNodes if n.nodeType == n.ELEMENT_NODE and n.localName == "tr"]


def _cells(row):
    return [n for n in row.childNodes if n.nodeType == n.ELEMENT_NODE and n.localName == "tc"]


def _cell_texts(table) -> list[list[str]]:
    return [[_text(cell) for cell in _cells(row)] for row in _rows(table)]


def _load_state(folder: Path) -> dict:
    path = folder / STATE
    if not path.exists():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return {}
    return data if isinstance(data, dict) else {}


def _save_state(folder: Path, state: dict) -> None:
    path = folder / STATE
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(state, indent=2), encoding="utf-8")
    tmp.replace(path)


def _backup_file(folder: Path, index: int) -> Path:
    return folder / BACKUP / f"table-{index}.xml"


def _remember(folder: Path, index: int, table) -> None:
    path = _backup_file(folder, index)
    if path.exists():
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    clone = table.cloneNode(True)
    # A table copied out of the document does not carry the namespace declarations
    # from the document root, so add the ones its own tags use.
    root = table.ownerDocument.documentElement
    for name, value in root.attributes.items():
        if name.startswith("xmlns") and not clone.hasAttribute(name):
            clone.setAttribute(name, value)
    path.write_bytes(clone.toxml(encoding="utf-8"))


def _grid_boxes(pdf: Path) -> list[dict]:
    """Find bordered table grids drawn on the rendered pages."""
    boxes = []
    with fitz.open(pdf) as doc:
        for page_index, page in enumerate(doc):
            horizontal = []
            vertical = []
            for drawing in page.get_drawings():
                rect = drawing["rect"]
                if rect.width > 20 and rect.height <= 2.5:
                    horizontal.append(rect)
                elif rect.height > 4 and rect.width <= 2.5:
                    vertical.append(rect)
            if not horizontal or not vertical:
                continue
            # Group horizontal lines that share the same left and right edges.
            # Lines separated by a larger vertical gap belong to different tables.
            groups: list[list] = []
            for line in sorted(horizontal, key=lambda r: r.y0):
                placed = False
                for group in groups:
                    ref = group[-1]
                    gap = line.y0 - max(item.y0 for item in group)
                    if abs(ref.x0 - line.x0) < 8 and abs(ref.x1 - line.x1) < 8 and gap < 18:
                        group.append(line)
                        placed = True
                        break
                if not placed:
                    groups.append([line])
            for group in groups:
                if len(group) < 2:
                    continue
                x0 = min(line.x0 for line in group)
                x1 = max(line.x1 for line in group)
                y0 = min(line.y0 for line in group)
                y1 = max(line.y1 for line in group)
                inside = [
                    line for line in vertical
                    if x0 - 3 <= line.x0 <= x1 + 3 and line.y0 >= y0 - 3 and line.y1 <= y1 + 3
                ]
                if len(inside) < 2 or y1 - y0 < 6:
                    continue
                xs = sorted({round(line.x0, 1) for line in inside})
                ys = sorted({round((line.y0 + line.y1) / 2, 1) for line in group})
                # Merge horizontal lines that belong to the same border.
                merged_y = []
                for y in sorted(line.y0 for line in group):
                    if not merged_y or abs(y - merged_y[-1]) > 3:
                        merged_y.append(y)
                boxes.append({
                    "page": page_index,
                    "box": [round(x0, 2), round(y0, 2), round(x1, 2), round(y1, 2)],
                    "rows": max(1, len(merged_y) - 1),
                    "cols": max(1, len(xs) - 1),
                })
    return boxes


def _tables(dom):
    body = dom.getElementsByTagNameNS(W, "body")[0]
    return [
        node for node in body.childNodes
        if node.nodeType == node.ELEMENT_NODE and node.localName == "tbl"
    ]


def list_table_areas(folder: Path) -> list[dict]:
    docx = folder / "master.docx"
    pdf = folder / "output.pdf"
    if not docx.exists() or not pdf.exists():
        return []
    files = _read(docx)
    dom = minidom.parseString(files["word/document.xml"])
    tables = _tables(dom)
    state = _load_state(folder)
    grids = _grid_boxes(pdf)

    candidates = []
    for index, table in enumerate(tables):
        texts = _cell_texts(table)
        rows = len(texts)
        cols = max((len(row) for row in texts), default=0)
        empty = all(not cell.strip() for row in texts for cell in row)
        saved = state.get(str(index)) if isinstance(state.get(str(index)), dict) else {}
        originally_empty = bool(saved) or empty
        if not originally_empty:
            continue
        candidates.append({
            "index": index,
            "rows": rows,
            "cols": cols,
            "cells": texts,
            "removed": bool(saved.get("removed")),
            "canRestore": _backup_file(folder, index).exists(),
            "savedBox": saved.get("box"),
            "savedPage": saved.get("page"),
        })

    result = []
    used_grids = set()
    for item in candidates:
        box = None
        page = None
        matches = [
            (i, grid) for i, grid in enumerate(grids)
            if i not in used_grids and grid["rows"] == item["rows"] and grid["cols"] == item["cols"]
        ]
        # Prefer a grid that contains no text, matching an empty table.
        if matches and not any(c.strip() for row in item["cells"] for c in row):
            with fitz.open(pdf) as doc:
                blank_matches = []
                for i, grid in matches:
                    clip = fitz.Rect(*grid["box"])
                    text = doc[grid["page"]].get_text(clip=clip).strip()
                    if not text:
                        blank_matches.append((i, grid))
                matches = blank_matches
        if matches:
            chosen_i, chosen = matches[0]
            # Empty tables are matched in document order when several share dimensions.
            used_grids.add(chosen_i)
            box = chosen["box"]
            page = chosen["page"]
        if item["savedBox"] is not None and item["savedPage"] is not None and (item["removed"] or any(c.strip() for row in item["cells"] for c in row)):
            box = item["savedBox"]
            page = item["savedPage"]
        elif box is None and item["savedBox"] is not None and item["savedPage"] is not None:
            box = item["savedBox"]
            page = item["savedPage"]
        if box is None:
            continue
        item["box"] = box
        item["page"] = page
        result.append(item)
    return result


def _set_cell_text(dom, cell, value: str) -> None:
    paragraphs = [
        n for n in cell.childNodes
        if n.nodeType == n.ELEMENT_NODE and n.localName == "p"
    ]
    if not paragraphs:
        paragraph = dom.createElementNS(W, "w:p")
        cell.appendChild(paragraph)
        paragraphs = [paragraph]
    paragraph = paragraphs[0]
    for extra in paragraphs[1:]:
        cell.removeChild(extra)
    for child in list(paragraph.childNodes):
        if child.nodeType == child.ELEMENT_NODE and child.localName == "r":
            paragraph.removeChild(child)
    if not value:
        return
    run = dom.createElementNS(W, "w:r")
    props = None
    for child in paragraph.childNodes:
        if child.nodeType == child.ELEMENT_NODE and child.localName == "pPr":
            for prop in child.childNodes:
                if prop.nodeType == prop.ELEMENT_NODE and prop.localName == "rPr":
                    props = prop.cloneNode(True)
    if props is not None:
        run.appendChild(props)
    text = dom.createElementNS(W, "w:t")
    text.setAttributeNS(XML, "xml:space", "preserve")
    text.appendChild(dom.createTextNode(value))
    run.appendChild(text)
    paragraph.appendChild(run)


def _hide_borders(table) -> None:
    borders = list(table.getElementsByTagNameNS(W, "tcBorders"))
    borders += list(table.getElementsByTagNameNS(W, "tblBorders"))
    for border in borders:
        for edge in list(border.childNodes):
            if edge.nodeType == edge.ELEMENT_NODE:
                edge.setAttributeNS(W, "w:val", "none")
                edge.setAttributeNS(W, "w:sz", "0")


def apply_table_area(folder: Path, src: Path, dest: Path, index: int, action: str, cells=None, location=None) -> dict:
    files = _read(src)
    dom = minidom.parseString(files["word/document.xml"])
    tables = _tables(dom)
    if index < 0 or index >= len(tables):
        raise ValueError("This table area is no longer in the document.")
    table = tables[index]
    state = _load_state(folder)
    entry = state.get(str(index)) if isinstance(state.get(str(index)), dict) else {}

    if action == "restore":
        backup = _backup_file(folder, index)
        if not backup.exists():
            raise ValueError("The original table area is not available to restore.")
        original = minidom.parseString(backup.read_bytes()).documentElement
        imported = dom.importNode(original, True)
        table.parentNode.replaceChild(imported, table)
        state.pop(str(index), None)
    elif action == "remove":
        _remember(folder, index, table)
        for row in _rows(table):
            for cell in _cells(row):
                _set_cell_text(dom, cell, "")
        _hide_borders(table)
        entry["removed"] = True
        if location:
            entry["box"] = location.get("box")
            entry["page"] = location.get("page")
        state[str(index)] = entry
    elif action == "edit":
        if not isinstance(cells, list):
            raise ValueError("Enter the text for the table cells.")
        _remember(folder, index, table)
        if entry.get("removed"):
            backup = _backup_file(folder, index)
            if backup.exists():
                original = minidom.parseString(backup.read_bytes()).documentElement
                imported = dom.importNode(original, True)
                table.parentNode.replaceChild(imported, table)
                table = imported
        rows = _rows(table)
        for r, row in enumerate(rows):
            values = cells[r] if r < len(cells) and isinstance(cells[r], list) else []
            for c, cell in enumerate(_cells(row)):
                value = str(values[c]) if c < len(values) and values[c] is not None else ""
                if len(value) > 500 or any(ord(ch) < 32 and ch not in "\n\t" for ch in value):
                    raise ValueError("Cell text must be 500 characters or less.")
                _set_cell_text(dom, cell, value.replace("\n", " "))
        entry["removed"] = False
        entry["edited"] = True
        if location:
            entry["box"] = location.get("box")
            entry["page"] = location.get("page")
        state[str(index)] = entry
    else:
        raise ValueError("Choose edit, remove, or restore.")

    files["word/document.xml"] = dom.toxml(encoding="utf-8")
    _write(dest, files)
    _save_state(folder, state)
    return {"ok": True, "action": action, "index": index}
