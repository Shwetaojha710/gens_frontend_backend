"""Move the paragraph that contains selected text left, right, up, or down."""
from pathlib import Path
import zipfile
from xml.dom import minidom

W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"

HORIZONTAL_STEP = 144  # 0.1 inch, in twips
VERTICAL_STEP = 60  # 3 points, in twips

AFTER_IND = {
    "contextualSpacing", "mirrorIndents", "suppressOverlap", "jc", "textDirection",
    "textAlignment", "textboxTightWrap", "outlineLvl", "divId", "cnfStyle", "rPr",
    "sectPr", "pPrChange",
}
AFTER_SPACING = {"ind", *AFTER_IND}
AFTER_JC = {
    "textDirection", "textAlignment", "textboxTightWrap", "outlineLvl", "divId",
    "cnfStyle", "rPr", "sectPr", "pPrChange",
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


def _int(value, fallback=0):
    try:
        return int(float(value))
    except (TypeError, ValueError):
        return fallback


def _style_ppr(styles, style_id, seen=None):
    seen = seen or set()
    if styles is None or not style_id or style_id in seen:
        return []
    seen.add(style_id)
    for style in styles.getElementsByTagNameNS(W, "style"):
        if _attr(style, "styleId") != style_id:
            continue
        ppr = _child(style, "pPr")
        based = _child(style, "basedOn")
        return ([ppr] if ppr is not None else []) + _style_ppr(styles, _attr(based, "val"), seen)
    return []


def _default_ppr(styles):
    if styles is None:
        return None
    defaults = styles.getElementsByTagNameNS(W, "docDefaults")
    if not defaults:
        return None
    return _child(_child(defaults[0], "pPrDefault"), "pPr")


def _inherited(sources, element, names):
    for ppr in sources:
        node = _child(ppr, element)
        if node is None:
            continue
        for name in names:
            value = _attr(node, name)
            if value != "":
                return value
    return ""


def _ensure_ppr(dom, paragraph):
    ppr = _child(paragraph, "pPr")
    if ppr is None:
        ppr = dom.createElementNS(W, "w:pPr")
        paragraph.insertBefore(ppr, paragraph.firstChild)
    return ppr


def _ensure_child(dom, ppr, name, following):
    node = _child(ppr, name)
    if node is not None:
        return node
    node = dom.createElementNS(W, f"w:{name}")
    for child in ppr.childNodes:
        if child.nodeType == child.ELEMENT_NODE and child.localName in following:
            ppr.insertBefore(node, child)
            return node
    ppr.appendChild(node)
    return node


def _previous_paragraph(paragraph):
    node = paragraph.previousSibling
    while node is not None:
        if node.nodeType == node.ELEMENT_NODE and node.namespaceURI == W and node.localName == "p":
            return node
        node = node.previousSibling
    return None


def _write(dst, infos, files):
    with zipfile.ZipFile(dst, "w") as zout:
        for item in infos:
            zout.writestr(item, files[item.filename])


def _has_break_before(paragraph, start):
    """True when a line break appears before the selected text in this paragraph."""
    if start is None or start <= 0:
        return False
    offset = 0
    for node in paragraph.getElementsByTagNameNS(W, "*"):
        if node.localName == "t":
            text = node.firstChild.data if node.firstChild is not None and node.firstChild.data else ""
            offset += len(text)
            if offset >= start and text:
                return False
        elif node.localName in ("br", "cr"):
            if offset < start:
                return True
            offset += 1
        elif node.localName == "tab":
            offset += 1
    return False


def move_paragraph(src: Path, dst: Path, part: str, index: int, direction: str, start=None) -> dict:
    if direction not in ("left", "right", "up", "down"):
        raise ValueError("Choose left, right, up, or down.")
    if not part.startswith("word/") or not part.endswith(".xml") or ".." in part:
        raise ValueError("This content cannot be moved.")

    with zipfile.ZipFile(src) as zin:
        infos = zin.infolist()
        files = {item.filename: zin.read(item.filename) for item in infos}
    if part not in files:
        raise ValueError("This content cannot be moved.")

    dom = minidom.parseString(files[part])
    paragraphs = dom.getElementsByTagNameNS(W, "p")
    if index < 0 or index >= len(paragraphs):
        raise ValueError("Select the content first.")
    paragraph = paragraphs[index]
    ppr = _ensure_ppr(dom, paragraph)

    styles = minidom.parseString(files["word/styles.xml"]) if "word/styles.xml" in files else None
    style = _child(ppr, "pStyle")
    sources = [ppr] + _style_ppr(styles, _attr(style, "val"))
    default = _default_ppr(styles)
    if default is not None:
        sources.append(default)

    changed = False

    if direction in ("left", "right"):
        alignment = (_inherited(sources, "jc", ["val"]) or "left").lower()
        ind = _ensure_child(dom, ppr, "ind", AFTER_IND)
        left_name = "start" if _attr(ind, "start") or (not _attr(ind, "left") and _inherited(sources, "ind", ["start"])) else "left"
        right_name = "end" if _attr(ind, "end") or (not _attr(ind, "right") and _inherited(sources, "ind", ["end"])) else "right"
        left = _int(_attr(ind, left_name) or _inherited(sources, "ind", [left_name, "left", "start"]))
        right = _int(_attr(ind, right_name) or _inherited(sources, "ind", [right_name, "right", "end"]))
        shift = HORIZONTAL_STEP if direction == "right" else -HORIZONTAL_STEP

        if alignment in ("right", "end"):
            new_right = max(-1440, min(8000, right - shift))
            if new_right != right:
                _set(ind, right_name, new_right)
                changed = True
        elif alignment == "center":
            new_left = max(-1440, min(8000, left + shift))
            new_right = max(-1440, min(8000, right - shift))
            if new_left != left or new_right != right:
                _set(ind, left_name, new_left)
                _set(ind, right_name, new_right)
                changed = True
        else:
            new_left = max(-1440, min(8000, left + shift))
            if new_left != left:
                _set(ind, left_name, new_left)
                changed = True
                first = _attr(ind, "firstLine")
                hanging = _attr(ind, "hanging")
                if first:
                    _set(ind, "firstLine", first)
                if hanging:
                    _set(ind, "hanging", hanging)
    else:
        spacing = _ensure_child(dom, ppr, "spacing", AFTER_SPACING)
        before = _int(_attr(spacing, "before") or _inherited(sources, "spacing", ["before"]))
        if direction == "down":
            new_before = min(4000, before + VERTICAL_STEP)
            if new_before != before:
                _set(spacing, "before", new_before)
                if _attr(spacing, "beforeAutospacing"):
                    _set(spacing, "beforeAutospacing", "0")
                changed = True
        else:
            if before > 0:
                new_before = max(0, before - VERTICAL_STEP)
                _set(spacing, "before", new_before)
                if _attr(spacing, "beforeAutospacing"):
                    _set(spacing, "beforeAutospacing", "0")
                changed = True
            else:
                previous = _previous_paragraph(paragraph)
                if previous is not None:
                    previous_ppr = _ensure_ppr(dom, previous)
                    previous_spacing = _ensure_child(dom, previous_ppr, "spacing", AFTER_SPACING)
                    previous_style = _child(previous_ppr, "pStyle")
                    previous_sources = [previous_ppr] + _style_ppr(styles, _attr(previous_style, "val"))
                    if default is not None:
                        previous_sources.append(default)
                    after = _int(_attr(previous_spacing, "after") or _inherited(previous_sources, "spacing", ["after"]))
                    if after > 0:
                        _set(previous_spacing, "after", max(0, after - VERTICAL_STEP))
                        if _attr(previous_spacing, "afterAutospacing"):
                            _set(previous_spacing, "afterAutospacing", "0")
                        changed = True
                if not changed and _has_break_before(paragraph, start):
                    # Blank lines above the selected text are inside this paragraph.
                    # Reducing its line spacing moves the selected line upward.
                    rule = _attr(spacing, "lineRule") or _inherited(sources, "spacing", ["lineRule"]) or "auto"
                    current = _int(_attr(spacing, "line") or _inherited(sources, "spacing", ["line"]), 240)
                    step = 24 if rule == "auto" else 20
                    minimum = 120 if rule == "auto" else 160
                    value = max(minimum, current - step)
                    if value < current:
                        _set(spacing, "line", value)
                        if not _attr(spacing, "lineRule"):
                            _set(spacing, "lineRule", rule)
                        changed = True

    if changed:
        files[part] = dom.toxml(encoding="utf-8")
    _write(dst, infos, files)
    return {"changed": changed, "direction": direction}
