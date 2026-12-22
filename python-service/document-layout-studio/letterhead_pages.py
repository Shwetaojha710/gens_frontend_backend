"""Show the document letterhead only on the pages selected in template settings."""
from pathlib import Path
import json
import re
import zipfile
from xml.dom import minidom

W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships"
HEADER_REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/header"
STATE = "gens-letterhead-pages.json"
PLAIN = "word/header-ffd-plain.xml"
PLAIN_RID = "rIdFfdPlainHeader"
FIRST_RID = "rIdFfdFirstHeader"


def _read(path):
    with zipfile.ZipFile(path) as z:
        return {item.filename: z.read(item.filename) for item in z.infolist()}, z.infolist()


def _write(path, files, infos):
    tmp = path.with_suffix(".pages.docx")
    names = [item.filename for item in infos]
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as z:
        for item in infos:
            if item.filename in files:
                z.writestr(item, files[item.filename])
        for name, data in files.items():
            if name not in names:
                z.writestr(name, data)
    tmp.replace(path)


def _children(node, name):
    return [
        c for c in node.childNodes
        if c.nodeType == c.ELEMENT_NODE and c.namespaceURI == W and c.localName == name
    ]


def _paragraph_pages(folder: Path):
    index = folder / "visual-index.json"
    try:
        if index.exists():
            model = json.loads(index.read_text(encoding="utf-8")).get("model") or {}
        else:
            from visual import visual_model
            model = visual_model(folder / "master.docx", folder / "output.pdf")
    except (OSError, ValueError):
        return {}
    pages = {}
    for line in model.get("lines") or []:
        if line.get("part") != "word/document.xml":
            continue
        pages.setdefault(int(line["index"]), set()).add(int(line["page"]) + 1)
    return pages


def _section_paragraphs(dom):
    paragraphs = dom.getElementsByTagNameNS(W, "p")
    sections = list(dom.getElementsByTagNameNS(W, "sectPr"))
    result = []
    start = 0
    for section in sections:
        node = section
        owner = None
        while node is not None:
            if node.nodeType == node.ELEMENT_NODE and node.localName == "p":
                owner = node
                break
            node = node.parentNode
        if owner is None:
            end = len(paragraphs) - 1
        else:
            end = next((i for i, p in enumerate(paragraphs) if p is owner), len(paragraphs) - 1)
        result.append((section, start, end))
        start = end + 1
    return result


def _without_pictures(xml: str) -> str:
    xml = re.sub(r"<w:drawing\b.*?</w:drawing>", "", xml, flags=re.S)
    xml = re.sub(r"<w:pict\b.*?</w:pict>", "", xml, flags=re.S)
    return xml


def _header_target(files, rel_id):
    rels = files.get("word/_rels/document.xml.rels", b"").decode("utf-8")
    match = re.search(rf'<Relationship\b[^>]*Id="{re.escape(rel_id)}"[^>]*Target="([^"]+)"', rels)
    if not match:
        match = re.search(rf'<Relationship\b[^>]*Target="([^"]+)"[^>]*Id="{re.escape(rel_id)}"', rels)
    if not match:
        return None
    target = match.group(1)
    return target if target.startswith("word/") else "word/" + target.lstrip("/")


def _add_relationship(files, rel_id, target):
    name = "word/_rels/document.xml.rels"
    rels = files.get(name, f'<Relationships xmlns="{REL_NS}"></Relationships>'.encode()).decode("utf-8")
    rels = re.sub(rf'<Relationship\b[^>]*Id="{rel_id}"[^>]*/>', "", rels)
    rels = rels.replace(
        "</Relationships>",
        f'<Relationship Id="{rel_id}" Type="{HEADER_REL}" Target="{target}"/></Relationships>',
    )
    files[name] = rels.encode("utf-8")


def _content_type(files, part):
    name = "[Content_Types].xml"
    text = files[name].decode("utf-8")
    if f'PartName="/{part}"' not in text:
        text = text.replace(
            "</Types>",
            f'<Override PartName="/{part}" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/></Types>',
        )
        files[name] = text.encode("utf-8")


def _set_reference(dom, section, kind, rel_id):
    for ref in _children(section, "headerReference"):
        if ref.getAttributeNS(W, "type") == kind:
            ref.setAttributeNS(R, "r:id", rel_id)
            return
    ref = dom.createElementNS(W, "w:headerReference")
    ref.setAttributeNS(W, "w:type", kind)
    ref.setAttributeNS(R, "r:id", rel_id)
    section.insertBefore(ref, section.firstChild)


def _remove_reference(section, kind):
    for ref in _children(section, "headerReference"):
        if ref.getAttributeNS(W, "type") == kind and ref.parentNode:
            ref.parentNode.removeChild(ref)


def apply_letterhead_pages(folder: Path, pages: str, blank: bool = False) -> bool:
    src = folder / "master.docx"
    if not src.exists() or blank:
        return False
    pages = str(pages or "all")
    if pages not in ("1", "2", "all"):
        pages = "all"
    files, infos = _read(src)
    if "word/document.xml" not in files:
        return False
    before = {name: data for name, data in files.items()}
    dom = minidom.parseString(files["word/document.xml"])
    sections = _section_paragraphs(dom)
    if not sections:
        return False

    state_path = folder / STATE
    state = {}
    if state_path.exists():
        try:
            state = json.loads(state_path.read_text(encoding="utf-8"))
        except ValueError:
            state = {}

    # Find the header that contains the letterhead.
    letter_part = None
    letter_rid = None
    for section, _, _ in sections:
        for ref in _children(section, "headerReference"):
            if ref.getAttributeNS(W, "type") not in ("default", "first"):
                continue
            rid = ref.getAttributeNS(R, "id")
            target = _header_target(files, rid)
            if target and target in files and target != PLAIN and (
                b"<w:drawing" in files[target] or b"<w:pict" in files[target]
            ):
                letter_part, letter_rid = target, rid
                break
        if letter_part:
            break
    if not letter_part and state.get("letterRid"):
        letter_rid = state["letterRid"]
        letter_part = _header_target(files, letter_rid)

    if pages == "all":
        if not state:
            return False
        if letter_rid:
            for section, _, _ in sections:
                _set_reference(dom, section, "default", letter_rid)
                if state.get("addedTitle"):
                    for flag in _children(section, "titlePg"):
                        section.removeChild(flag)
                _remove_reference(section, "first")
        files["word/document.xml"] = dom.toxml(encoding="utf-8")
        changed = files != before
        if changed:
            _write(src, files, infos)
        state_path.unlink(missing_ok=True)
        return changed

    if not letter_part or letter_part not in files:
        return False

    limit = int(pages)
    paragraph_pages = _paragraph_pages(folder)
    files[PLAIN] = _without_pictures(files[letter_part].decode("utf-8")).encode("utf-8")
    rel_source = "word/_rels/" + Path(letter_part).name + ".rels"
    if rel_source in files:
        files["word/_rels/header-ffd-plain.xml.rels"] = files[rel_source]
    _add_relationship(files, PLAIN_RID, "header-ffd-plain.xml")
    _add_relationship(files, FIRST_RID, Path(letter_part).name)
    _content_type(files, PLAIN)

    added_title = False
    for section, start, end in sections:
        covered = set()
        for index in range(start, end + 1):
            covered.update(paragraph_pages.get(index, set()))
        if not covered:
            covered = {1} if start == 0 else {limit + 1}
        allowed = {page for page in covered if page <= limit}
        blocked = {page for page in covered if page > limit}
        if allowed and not blocked:
            _set_reference(dom, section, "default", letter_rid)
        elif allowed and blocked:
            _set_reference(dom, section, "default", PLAIN_RID)
            _set_reference(dom, section, "first", FIRST_RID)
            if not _children(section, "titlePg"):
                flag = dom.createElementNS(W, "w:titlePg")
                section.appendChild(flag)
                added_title = True
        else:
            _set_reference(dom, section, "default", PLAIN_RID)
            if state.get("addedTitle"):
                for flag in _children(section, "titlePg"):
                    section.removeChild(flag)

    files["word/document.xml"] = dom.toxml(encoding="utf-8")
    changed = any(files.get(name) != data for name, data in before.items()) or any(name not in before for name in files)
    if changed:
        _write(src, files, infos)
    state_path.write_text(
        json.dumps({
            "pages": pages,
            "letterRid": letter_rid,
            "addedTitle": bool(state.get("addedTitle") or added_title),
        }),
        encoding="utf-8",
    )
    return changed
