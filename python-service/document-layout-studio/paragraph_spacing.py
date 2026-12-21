"""Adjust line spacing or paragraph spacing for one selected paragraph."""
from pathlib import Path
import zipfile
from xml.dom import minidom

W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
PARTS_PREFIX = "word/"

# Elements that come after w:spacing inside w:pPr.
AFTER_SPACING = {
    "ind", "contextualSpacing", "mirrorIndents", "suppressOverlap", "jc",
    "textDirection", "textAlignment", "textboxTightWrap", "outlineLvl",
    "divId", "cnfStyle", "rPr", "sectPr", "pPrChange",
}


def _attr(node, name):
    return node.getAttributeNS(W, name) if node is not None else ""


def _set(node, name, value):
    node.setAttributeNS(W, f"{node.prefix or 'w'}:{name}", str(value))


def _child(node, name):
    if node is None:
        return None
    for child in node.childNodes:
        if child.nodeType == child.ELEMENT_NODE and child.namespaceURI == W and child.localName == name:
            return child
    return None


def _style_spacing(styles, style_id, seen=None):
    seen = seen or set()
    if styles is None or not style_id or style_id in seen:
        return None
    seen.add(style_id)
    for style in styles.getElementsByTagNameNS(W, "style"):
        if _attr(style, "styleId") != style_id:
            continue
        ppr = _child(style, "pPr")
        spacing = _child(ppr, "spacing")
        if spacing is not None:
            return spacing
        based = _child(style, "basedOn")
        return _style_spacing(styles, _attr(based, "val"), seen)
    return None


def _default_spacing(styles):
    if styles is None:
        return None
    defaults = styles.getElementsByTagNameNS(W, "docDefaults")
    if not defaults:
        return None
    return _child(_child(_child(defaults[0], "pPrDefault"), "pPr"), "spacing")


def _effective(direct, style_spacing, default_spacing, name, fallback):
    for source in (direct, style_spacing, default_spacing):
        value = _attr(source, name)
        if value != "":
            return value
    return fallback


def _ensure_ppr(dom, paragraph):
    ppr = _child(paragraph, "pPr")
    if ppr is None:
        ppr = dom.createElementNS(W, "w:pPr")
        paragraph.insertBefore(ppr, paragraph.firstChild)
    return ppr


def _ensure_spacing(dom, ppr):
    spacing = _child(ppr, "spacing")
    if spacing is not None:
        return spacing
    spacing = dom.createElementNS(W, "w:spacing")
    for child in ppr.childNodes:
        if child.nodeType == child.ELEMENT_NODE and child.localName in AFTER_SPACING:
            ppr.insertBefore(spacing, child)
            return spacing
    ppr.appendChild(spacing)
    return spacing


def change_paragraph_spacing(src: Path, dst: Path, part: str, index: int, kind: str, direction: int) -> dict:
    if kind not in ("line", "before", "after"):
        raise ValueError("Choose line spacing or paragraph spacing.")
    if direction not in (-1, 1):
        raise ValueError("Choose increase or decrease.")
    if not part.startswith(PARTS_PREFIX) or not part.endswith(".xml") or ".." in part:
        raise ValueError("This paragraph cannot be changed.")

    with zipfile.ZipFile(src) as zin:
        infos = zin.infolist()
        files = {item.filename: zin.read(item.filename) for item in infos}
    if part not in files:
        raise ValueError("This paragraph cannot be changed.")

    dom = minidom.parseString(files[part])
    paragraphs = dom.getElementsByTagNameNS(W, "p")
    if index < 0 or index >= len(paragraphs):
        raise ValueError("Select a paragraph first.")
    paragraph = paragraphs[index]
    ppr = _ensure_ppr(dom, paragraph)
    spacing = _child(ppr, "spacing")

    styles = None
    if "word/styles.xml" in files:
        styles = minidom.parseString(files["word/styles.xml"])
    style = _child(ppr, "pStyle")
    style_spacing = _style_spacing(styles, _attr(style, "val"))
    default_spacing = _default_spacing(styles)

    if kind == "line":
        rule = _effective(spacing, style_spacing, default_spacing, "lineRule", "auto") or "auto"
        current = int(float(_effective(spacing, style_spacing, default_spacing, "line", "240")))
        step = 24 if rule == "auto" else 20
        text = "".join(
            node.firstChild.data
            for node in paragraph.getElementsByTagNameNS(W, "t")
            if node.firstChild is not None and node.firstChild.data
        )
        blank = not text.strip()
        if blank:
            # An empty paragraph is blank space, so its height can be reduced further.
            rule = "exact"
            if _effective(spacing, style_spacing, default_spacing, "lineRule", "auto") == "auto":
                current = round(current * 1.15)
            step = 40
            minimum = 20
            maximum = 2400
        else:
            minimum = 120
            maximum = 1200 if rule == "auto" else 2400
        value = max(minimum, min(maximum, current + direction * step))
    else:
        current = int(float(_effective(spacing, style_spacing, default_spacing, kind, "0")))
        value = max(0, min(2000, current + direction * 20))
        rule = ""

    if value == current:
        with zipfile.ZipFile(dst, "w") as zout:
            for item in infos:
                zout.writestr(item, files[item.filename])
        return {"changed": False, "kind": kind, "value": value}

    spacing = _ensure_spacing(dom, ppr)
    if kind == "line":
        _set(spacing, "line", value)
        if not _attr(spacing, "lineRule"):
            _set(spacing, "lineRule", rule)
    else:
        _set(spacing, kind, value)
        auto_name = "beforeAutospacing" if kind == "before" else "afterAutospacing"
        if _attr(spacing, auto_name):
            _set(spacing, auto_name, "0")

    files[part] = dom.toxml(encoding="utf-8")
    with zipfile.ZipFile(dst, "w") as zout:
        for item in infos:
            zout.writestr(item, files[item.filename])
    return {"changed": True, "kind": kind, "value": value}
