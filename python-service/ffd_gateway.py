"""
Internal JSON gateway around Document Layout Studio V1.2.

Does not replace v12server.py. Binds 127.0.0.1 only. Node.js is the public client.
Set FFD_INTERNAL_KEY and FFD_PORT in the environment (see START_FFD.bat).
"""
from __future__ import annotations

import json
import os
import re
import secrets
import shutil
import sys
import uuid
from datetime import datetime
from email.parser import BytesParser
from email.policy import default
from http.server import HTTPServer
from pathlib import Path
from urllib.parse import urlsplit

HERE = Path(__file__).resolve().parent
STUDIO = HERE / "document-layout-studio"
sys.path.insert(0, str(STUDIO))
os.chdir(STUDIO)

from app import MAX, TOKEN, records, render, validate  # noqa: E402
from layout import dynamic_check, fill_tokens, sha, transform, validate_mapping  # noqa: E402
from legacy import prepare_upload  # noqa: E402
from studio import atomic, escjson, loadmap, record  # noqa: E402
from letterhead import apply_letterhead  # noqa: E402
from page_spacing import apply_page_spacing  # noqa: E402
from paragraph_spacing import change_paragraph_spacing  # noqa: E402
from content_move import move_paragraph  # noqa: E402
from undo_history import (  # noqa: E402
    discard_snapshot,
    fingerprint,
    restore_latest,
    save_snapshot,
    undo_count,
)
from letterhead_pages import apply_letterhead_pages  # noqa: E402
from body_images import apply_body_image, list_body_images  # noqa: E402
from table_areas import apply_table_area, list_table_areas  # noqa: E402
from removed_pages import (  # noqa: E402
    change_page,
    filter_docx_bytes,
    filter_docx_file,
    filter_pdf_bytes,
    filter_pdf_file,
    removed_indexes,
)
from v12server import FIELDS, GROUPS, V12, employees, model  # noqa: E402

INTERNAL_KEY = os.environ.get("FFD_INTERNAL_KEY", "")
PORT = int(os.environ.get("FFD_PORT", "5050"))
ROOT = Path(__file__).resolve().parent / "document-layout-studio" / "data"
ROOT.mkdir(exist_ok=True)

# Studio modules use app.ROOT — keep them on the same data dir
import app as studio_app  # noqa: E402

studio_app.ROOT = ROOT
import v12server as v12mod  # noqa: E402

v12mod.ROOT = ROOT


def _soffice_path() -> str | None:
    candidates = [
        shutil.which("soffice"),
        shutil.which("libreoffice"),
        r"C:\Program Files\LibreOffice\program\soffice.exe",
        r"C:\Program Files (x86)\LibreOffice\program\soffice.exe",
    ]
    return next((p for p in candidates if p and Path(p).exists()), None)


def _fill_tokens(text: str, values: dict) -> str:
    out = str(text or "")
    for k, v in (values or {}).items():
        out = out.replace("{{" + str(k) + "}}", str(v or ""))
    return out


def _stamp_run_pdf(pdf_path: Path, overlay: dict, values: dict) -> None:
    """Draw Gens header/footer (and optional page numbers) onto a generated PDF."""
    if not overlay or not pdf_path.exists():
        return
    hf = overlay.get("headerFooter") or {}
    header = hf.get("header") or {}
    footer = hf.get("footer") or {}
    if not header.get("enabled") and not footer.get("enabled"):
        return
    import fitz

    doc = fitz.open(pdf_path)
    mode = str(hf.get("pages") or "all")
    align_map = {"left": 0, "center": 1, "right": 2}
    try:
        for i, page in enumerate(doc):
            n = i + 1
            show = True
            if mode == "first":
                show = n == 1
            elif mode == "notFirst":
                show = n != 1
            if not show:
                continue
            w, h = page.rect.width, page.rect.height
            if header.get("enabled") and (header.get("text") or "").strip():
                off = float(header.get("offsetMm") or 8) * 2.83465
                rect = fitz.Rect(36, max(8, off), w - 36, max(8, off) + 28)
                fs = float(str(header.get("fontSize") or "10pt").replace("pt", "") or 10)
                page.insert_textbox(
                    rect,
                    _fill_tokens(header.get("text"), values),
                    fontsize=fs,
                    fontname="times-bold" if header.get("bold") else "times-roman",
                    align=align_map.get(header.get("align") or "center", 1),
                )
            if footer.get("enabled"):
                off = float(footer.get("offsetMm") or 8) * 2.83465
                text = _fill_tokens(footer.get("text") or "", values)
                if footer.get("pageNumber"):
                    pn = f"Page {n} of {len(doc)}"
                    text = (text + "  " + pn).strip() if text else pn
                if text:
                    rect = fitz.Rect(36, h - off - 28, w - 36, h - max(6, off - 4))
                    fs = float(str(footer.get("fontSize") or "10pt").replace("pt", "") or 10)
                    page.insert_textbox(
                        rect,
                        text,
                        fontsize=fs,
                        fontname="times-bold" if footer.get("bold") else "times-roman",
                        align=align_map.get(footer.get("align") or "center", 1),
                    )
        tmp = pdf_path.with_suffix(".stamped.pdf")
        doc.save(tmp)
        doc.close()
        tmp.replace(pdf_path)
    except Exception:
        try:
            doc.close()
        except Exception:
            pass
        raise


def _key_ok(handler) -> bool:
    if not INTERNAL_KEY:
        return True
    got = handler.headers.get("X-FFD-Key") or ""
    return secrets.compare_digest(got, INTERNAL_KEY)


def _engine_label(raw: str) -> str:
    raw = (raw or "lo").strip().lower()
    if raw in ("word", "microsoft word (windows)"):
        return "Microsoft Word (Windows)"
    return "LibreOffice"


class Gateway(V12):
    def _edit_body_image(self, ident):
        if not self.allowed():
            return self.send(b"Invalid host", status=403)
        try:
            n = int(self.headers.get("Content-Length", "0"))
            ct = self.headers.get("Content-Type", "")
            if not 0 < n <= MAX or not ct.startswith("multipart/form-data;"):
                raise ValueError("Upload limit 40 MB; multipart required.")
            msg = BytesParser(policy=default).parsebytes(
                b"Content-Type: " + ct.encode() + b"\r\nMIME-Version: 1.0\r\n\r\n" + self.rfile.read(n)
            )
            fields = {x.get_param("name", header="content-disposition"): x for x in msg.iter_parts()}

            def field(name, default_value=""):
                if name not in fields:
                    return default_value
                return (fields[name].get_payload(decode=True) or b"").decode("utf-8")

            if not secrets.compare_digest(field("token"), TOKEN):
                raise ValueError("Invalid session")
            p, r = record(ident)
            src = p / "master.docx"
            action = field("action").strip()
            media = field("imageId").strip()
            image = fields["image"].get_payload(decode=True) if "image" in fields else None
            nxt = p / "master.next.docx"
            outn = p / "output.next.pdf"
            result = apply_body_image(src, nxt, media, action, image, folder=p)
            try:
                render(nxt, outn, r["engine"])
            except Exception:
                nxt.unlink(missing_ok=True)
                outn.unlink(missing_ok=True)
                raise
            src.unlink(missing_ok=True)
            nxt.replace(src)
            pdf = p / "output.pdf"
            if pdf.exists():
                pdf.unlink()
            outn.replace(pdf)
            idx = p / "visual-index.json"
            if idx.exists():
                idx.unlink()
            mapping = p / "mapping.json"
            if mapping.exists():
                obj = json.loads(mapping.read_text(encoding="utf-8"))
                obj["source_sha256"] = sha(src)
                atomic(mapping, obj)
            nr = validate(src, pdf)
            r.update(nr)
            r["source_sha256"] = sha(src)
            atomic(p / "report.json", r)
            result.update(ok=True, sha=sha(src))
            return self.js(result)
        except Exception as error:
            return self.js({"error": str(error)}, 400)

    def _edit_table_area(self, ident):
        if not self.allowed():
            return self.send(b"Invalid host", status=403)
        try:
            field = self._form_fields()
            if not secrets.compare_digest(field("token"), TOKEN):
                raise ValueError("Invalid session")
            p, r = record(ident)
            src = p / "master.docx"
            if field("source_sha256") != sha(src):
                raise ValueError("Master changed. Reopen template.")
            index = int(field("index"))
            action = field("action").strip()
            cells = json.loads(field("cells")) if field("cells") else None
            location = None
            area = next((item for item in list_table_areas(p) if item["index"] == index), None)
            if area:
                location = {"box": area["box"], "page": area["page"]}
            nxt = p / "master.next.docx"
            outn = p / "output.next.pdf"
            result = apply_table_area(p, src, nxt, index, action, cells, location)
            try:
                render(nxt, outn, r["engine"])
            except Exception:
                nxt.unlink(missing_ok=True)
                outn.unlink(missing_ok=True)
                raise
            src.unlink(missing_ok=True)
            nxt.replace(src)
            pdf = p / "output.pdf"
            if pdf.exists():
                pdf.unlink()
            outn.replace(pdf)
            idx = p / "visual-index.json"
            if idx.exists():
                idx.unlink()
            mapping = p / "mapping.json"
            if mapping.exists():
                obj = json.loads(mapping.read_text(encoding="utf-8"))
                obj["source_sha256"] = sha(src)
                atomic(mapping, obj)
            nr = validate(src, pdf)
            r.update(nr)
            r["source_sha256"] = sha(src)
            atomic(p / "report.json", r)
            result.update(sha=sha(src))
            return self.js(result)
        except Exception as error:
            return self.js({"error": str(error)}, 400)

    def _change_spacing(self, ident):
        if not self.allowed():
            return self.send(b"Invalid host", status=403)
        try:
            n = int(self.headers.get("Content-Length", "0"))
            ct = self.headers.get("Content-Type", "")
            if not 0 < n <= MAX or not ct.startswith("multipart/form-data;"):
                raise ValueError("Invalid request")
            msg = BytesParser(policy=default).parsebytes(
                b"Content-Type: " + ct.encode() + b"\r\nMIME-Version: 1.0\r\n\r\n" + self.rfile.read(n)
            )
            fields = {x.get_param("name", header="content-disposition"): x for x in msg.iter_parts()}

            def field(name, default_value=""):
                if name not in fields:
                    return default_value
                return (fields[name].get_payload(decode=True) or b"").decode("utf-8")

            if not secrets.compare_digest(field("token"), TOKEN):
                raise ValueError("Invalid session")
            p, r = record(ident)
            src = p / "master.docx"
            if field("source_sha256") != sha(src):
                raise ValueError("Master changed. Reopen template.")
            selection = json.loads(field("selection"))
            nxt = p / "master.next.docx"
            outn = p / "output.next.pdf"
            kind = field("kind").strip()
            direction = int(field("direction"))
            part = str(selection.get("part") or "word/document.xml")
            if selection.get("blank") and kind == "move":
                result = move_paragraph(
                    src,
                    nxt,
                    part,
                    int(selection.get("index")),
                    field("move").strip(),
                    selection.get("start"),
                )
            elif selection.get("blank"):
                # Blank space is made of empty paragraphs. Change the height of every
                # empty paragraph inside the selected blank area.
                indexes = selection.get("indexes") or [selection.get("index")]
                indexes = [int(i) for i in indexes]
                import zipfile
                from xml.dom import minidom
                with zipfile.ZipFile(src) as archive:
                    paragraph_dom = minidom.parseString(archive.read(part if part in archive.namelist() else "word/document.xml"))
                paragraph_nodes = paragraph_dom.getElementsByTagNameNS("http://schemas.openxmlformats.org/wordprocessingml/2006/main", "p")
                empty = []
                for paragraph_index in indexes:
                    if 0 <= paragraph_index < len(paragraph_nodes):
                        text = "".join(
                            node.firstChild.data
                            for node in paragraph_nodes[paragraph_index].getElementsByTagNameNS("http://schemas.openxmlformats.org/wordprocessingml/2006/main", "t")
                            if node.firstChild is not None and node.firstChild.data
                        )
                        if not text.strip():
                            empty.append(paragraph_index)
                if empty:
                    indexes = empty
                current = src
                changed = False
                temps = []
                for n_index, paragraph_index in enumerate(indexes):
                    target = p / f"master.blank-{n_index}.docx"
                    temps.append(target)
                    result = change_paragraph_spacing(current, target, part, paragraph_index, "line", direction)
                    changed = changed or bool(result.get("changed"))
                    current = target
                if current != src:
                    shutil.copyfile(current, nxt)
                for temp in temps:
                    temp.unlink(missing_ok=True)
                result = {"changed": changed, "kind": kind}
            elif kind == "move":
                result = move_paragraph(
                    src,
                    nxt,
                    part,
                    int(selection.get("index")),
                    field("move").strip(),
                    selection.get("start"),
                )
            else:
                result = change_paragraph_spacing(
                    src,
                    nxt,
                    part,
                    int(selection.get("index")),
                    kind,
                    direction,
                )
            if not result.get("changed"):
                nxt.unlink(missing_ok=True)
                return self.js({"ok": True, "changed": False})
            try:
                render(nxt, outn, r["engine"])
            except Exception:
                nxt.unlink(missing_ok=True)
                outn.unlink(missing_ok=True)
                raise
            src.unlink(missing_ok=True)
            nxt.replace(src)
            pdf = p / "output.pdf"
            if pdf.exists():
                pdf.unlink()
            outn.replace(pdf)
            idx = p / "visual-index.json"
            if idx.exists():
                idx.unlink()
            mapping = p / "mapping.json"
            if mapping.exists():
                obj = json.loads(mapping.read_text(encoding="utf-8"))
                obj["source_sha256"] = sha(src)
                atomic(mapping, obj)
            nr = validate(src, pdf)
            r.update(nr)
            r["source_sha256"] = sha(src)
            atomic(p / "report.json", r)
            return self.js({"ok": True, "changed": True, "sha": sha(src)})
        except Exception as error:
            return self.js({"error": str(error)}, 400)

    def _change_removed_page(self, ident):
        if not self.allowed():
            return self.send(b"Invalid host", status=403)
        try:
            field = self._form_fields()
            if not secrets.compare_digest(field("token"), TOKEN):
                raise ValueError("Invalid session")
            p, _record = record(ident)
            try:
                page = int(field("page"))
            except ValueError:
                raise ValueError("Choose a valid page.")
            removed = change_page(p, page, field("action").strip())
            return self.js({"ok": True, "removedPages": removed})
        except Exception as error:
            return self.js({"error": str(error)}, 400)

    def do_GET(self):
        path = urlsplit(self.path).path
        parts = path.strip("/").split("/") if path != "/" else [""]
        if parts[0] == "file" and len(parts) == 3 and parts[2] in ("master.docx", "output.pdf"):
            try:
                p, _record = record(parts[1])
                fp = p / parts[2]
                if fp.exists() and removed_indexes(p):
                    data = fp.read_bytes()
                    if parts[2] == "master.docx":
                        data = filter_docx_bytes(p, data)
                        content_type = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    else:
                        data = filter_pdf_bytes(p, data)
                        content_type = "application/pdf"
                    return self.send(data, content_type, attachment=parts[2])
            except Exception:
                pass
        if parts[0] == "internal":
            if not _key_ok(self):
                return self.js({"error": "forbidden"}, 403)
            if len(parts) == 2 and parts[1] == "health":
                so = _soffice_path()
                return self.js(
                    {
                        "ok": True,
                        "token": TOKEN,
                        "port": PORT,
                        "templates": sum(1 for _ in records()),
                        "renderer": "LibreOffice",
                        "libreoffice": bool(so),
                        "wordCom": "optional",
                    }
                )
            if len(parts) == 3 and parts[1] == "report":
                p, r = record(parts[2])
                mapped_fields = []
                try:
                    mf = p / "mapping.json"
                    if mf.exists():
                        obj = json.loads(mf.read_text(encoding="utf-8"))
                        seen = set()
                        for x in obj.get("rows") or []:
                            if not isinstance(x, dict):
                                continue
                            name = str(x.get("name") or "").strip()
                            if not name or name in seen:
                                continue
                            seen.add(name)
                            orig = str(x.get("original") or "")
                            mapped_fields.append({"name": name, "original": orig[:120]})
                except Exception:
                    mapped_fields = []
                mapped_names = [x["name"] for x in mapped_fields]
                r = dict(r)
                r["hasMapping"] = bool(mapped_names) or (p / "mapping.json").exists()
                r["mappedNames"] = mapped_names
                r["mappedFields"] = mapped_fields
                return self.js(r)
            if len(parts) == 4 and parts[1] == "file":
                p, r = record(parts[2])
                fn = parts[3]
                types = {
                    "master.docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                    "output.pdf": "application/pdf",
                    "reference.pdf": "application/pdf",
                    "report.json": "application/json",
                    "original.doc": "application/msword",
                    "legacy-reference.pdf": "application/pdf",
                }
                if fn not in types:
                    return self.js({"error": "Invalid file"}, 400)
                fp = p / fn
                if not fp.exists():
                    return self.js({"error": "Not found"}, 404)
                data = fp.read_bytes()
                if fn == "master.docx":
                    data = filter_docx_bytes(p, data)
                elif fn == "output.pdf":
                    data = filter_pdf_bytes(p, data)
                return self.send(data, types[fn], attachment=fn)
            if len(parts) == 5 and parts[1] == "runfile":
                p, r = record(parts[2])
                j = p / "runs" / str(uuid.UUID(parts[3]))
                fn = parts[4]
                types = {
                    "generated.docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                    "generated.pdf": "application/pdf",
                    "result.json": "application/json",
                }
                if fn not in types:
                    return self.js({"error": "Invalid file"}, 400)
                fp = j / fn
                if not fp.exists():
                    return self.js({"error": "Not found"}, 404)
                return self.send(fp.read_bytes(), types[fn], attachment=fn)
            return self.js({"error": "Unknown internal GET"}, 404)

        # Per-template Gens employees for the visual editor
        if parts[0] == "designer" and len(parts) == 2:
            if not self.allowed():
                return self.send(b"Invalid host", status=403)
            p, r = record(parts[1])
            m = model(p)
            if not m["pages"]:
                raise ValueError("No printable pages")
            history = []
            for f in sorted((p / "runs").glob("*/result.json"), key=lambda x: x.stat().st_mtime, reverse=True)[:50]:
                a = json.loads(f.read_text(encoding="utf-8"))
                history.append(
                    {
                        "id": a["id"],
                        "name": a.get("employee_name", "Manual test"),
                        "created": a.get("created", ""),
                        "status": a.get("status", ""),
                    }
                )
            emp_file = p / "gens_employees.json"
            emps = json.loads(emp_file.read_text(encoding="utf-8")) if emp_file.exists() else []
            groups = {k: list(v) for k, v in GROUPS.items()}
            hr_groups = {
                "Employee / Job": [
                    "employee_name", "first_name", "last_name", "employee_id",
                    "designation", "department", "joining_date", "employment_type",
                    "contractual", "role", "reporting_manager", "branch",
                    "work_location", "shift_name", "shift_timing",
                ],
                "Salary": [
                    "basic_salary", "hra", "special_allowance", "gross_salary",
                    "gross_annual", "in_hand", "in_hand_monthly", "monthly_ctc",
                    "annual_ctc", "employee_pf", "employer_pf", "ctc_in_words",
                    "salary_table", "salary_annexure", "salary_annexure_table",
                ],
                "Bond / Service costs": [
                    "fixed_cost", "recruitment_cost", "training_cost", "salary_per_day",
                    "computer_time_per_day", "calendar_days_month", "working_days_month",
                ],
                "Personal": [
                    "gender", "gender_title", "relation", "father_name", "mother_name",
                    "date_of_birth", "age", "blood_group", "marital_status",
                    "nationality", "pan_no", "aadhaar_no",
                ],
                "Contact & Address": [
                    "email", "phone", "alternate_phone", "permanent_address",
                    "current_address", "city", "state", "pin_code", "country",
                ],
                "Guarantor": [
                    "guarantor_name", "guarantor_age", "guarantor_relation", "guarantor_address",
                ],
                "Company": ["company_name", "company_address", "hr_name", "issue_date"],
            }
            try:
                extra_file = p / "gens_hr_variables.json"
                if extra_file.exists():
                    extra = json.loads(extra_file.read_text(encoding="utf-8"))
                    if isinstance(extra, dict):
                        for group, items in extra.items():
                            if isinstance(items, list):
                                hr_groups.setdefault(group, [])
                                for item in items:
                                    name = str(item or "").strip()
                                    if name and name not in hr_groups[group]:
                                        hr_groups[group].append(name)
            except Exception:
                pass
            for group, items in hr_groups.items():
                groups.setdefault(group, [])
                for item in items:
                    if item not in groups[group]:
                        groups[group].append(item)
            labels = {
                "Employee_Name": "Employee name",
                "Employee_ID": "Employee ID",
                "Employee_Code": "Employee code",
                "Father_Name": "Father name",
                "Address": "Address",
                "Email": "Email",
                "Mobile": "Mobile",
                "Date_of_Birth": "Date of birth",
                "Designation": "Designation",
                "Department": "Department",
                "Joining_Date": "Joining date",
                "Work_Location": "Work location",
                "Reporting_Manager": "Reporting manager",
                "Letter_Date": "Issue date",
                "Monthly_Salary": "Monthly CTC",
                "Annual_CTC": "Annual CTC",
                "Basic_Salary": "Basic",
                "HRA": "HRA",
                "Allowance": "Special allowance",
                "Net_Salary": "In-hand monthly",
                "Fixed_Cost": "Fixed cost",
                "Recruitment_Cost": "Recruitment cost (60%)",
                "Training_Cost": "Training cost (40%)",
                "Salary_Per_Day": "Salary per day",
                "Computer_Time_Per_Day": "Computer time per day (50%)",
                "Company_Name": "Company name",
                "Company_Address": "Company address",
                "Authorized_Signatory": "HR / signatory",
                "employee_name": "Employee Name (first + last)",
                "first_name": "First Name",
                "last_name": "Last Name",
                "employee_id": "Employee ID / Code",
                "designation": "Designation",
                "department": "Department",
                "joining_date": "Joining Date",
                "employment_type": "Employment Type",
                "contractual": "Contractual Employee (Yes / No)",
                "role": "Role",
                "reporting_manager": "Reporting Person",
                "branch": "Branch",
                "work_location": "Work Location",
                "shift_name": "Shift Name",
                "shift_timing": "Shift Timing",
                "basic_salary": "Basic Salary (monthly)",
                "hra": "HRA (monthly)",
                "special_allowance": "Special / Misc Allowance (monthly)",
                "gross_salary": "Gross Remuneration (monthly)",
                "gross_annual": "Gross Remuneration (annual)",
                "in_hand": "In Hand Remuneration (annual)",
                "in_hand_monthly": "In Hand Remuneration (monthly)",
                "monthly_ctc": "Monthly CTC",
                "annual_ctc": "Annual CTC",
                "employee_pf": "Employee PF (monthly)",
                "employer_pf": "Employer PF (monthly)",
                "ctc_in_words": "Annual CTC in Words",
                "salary_table": "Salary Table",
                "salary_annexure": "Salary Annexure",
                "salary_annexure_table": "Salary Annexure table only",
                "fixed_cost": "Fixed cost (monthly CTC)",
                "recruitment_cost": "Recruitment cost (60% of monthly CTC)",
                "training_cost": "Training cost (40% of monthly CTC)",
                "salary_per_day": "Salary per day",
                "computer_time_per_day": "Computer time per day",
                "calendar_days_month": "Calendar days / month",
                "working_days_month": "Working days / month",
                "gender": "Gender",
                "gender_title": "Mr. / Ms.",
                "relation": "S/O or D/O",
                "father_name": "Father Name",
                "mother_name": "Mother Name",
                "date_of_birth": "Date of Birth",
                "age": "Age",
                "blood_group": "Blood Group",
                "marital_status": "Marital Status",
                "nationality": "Nationality",
                "pan_no": "PAN No",
                "aadhaar_no": "Aadhaar Number",
                "email": "Email",
                "phone": "Phone Number",
                "alternate_phone": "Alternate Phone Number",
                "permanent_address": "Permanent Address",
                "current_address": "Current Address",
                "city": "City",
                "state": "State",
                "pin_code": "PIN Code",
                "country": "Country",
                "guarantor_name": "Guarantor Name",
                "guarantor_age": "Guarantor Age",
                "guarantor_relation": "Guarantor Relation",
                "guarantor_address": "Guarantor Address",
                "company_name": "Company Name",
                "company_address": "Company Address",
                "hr_name": "HR Name",
                "issue_date": "Issue Date",
            }
            # Each variable is shown once. These HR names are the same variable as the
            # original names above them, and both names still fill the same employee value.
            duplicate_names = {
                "employee_name", "employee_id", "father_name", "permanent_address", "email",
                "phone", "date_of_birth", "designation", "department", "joining_date",
                "work_location", "reporting_manager", "issue_date", "monthly_ctc", "annual_ctc",
                "basic_salary", "hra", "special_allowance", "in_hand_monthly", "fixed_cost",
                "recruitment_cost", "training_cost", "salary_per_day", "computer_time_per_day",
                "calendar_days_month", "working_days_month", "company_name", "company_address",
                "hr_name",
            }
            left_order = [n for n in labels.keys() if n not in duplicate_names]
            ordered = {"Map variables": left_order}
            shown = set(left_order)
            shown_labels = {str(labels[n]).strip().lower() for n in left_order}
            for group, items in groups.items():
                rest = []
                for n in items:
                    if n in labels or n in duplicate_names or n in shown:
                        continue
                    label = str(n).replace("_", " ").strip().lower()
                    if label in shown_labels:
                        continue
                    rest.append(n)
                    shown.add(n)
                    shown_labels.add(label)
                if rest:
                    ordered[group] = rest
            all_names = list(dict.fromkeys(list(labels.keys()) + [n for items in groups.values() for n in items]))
            groups = ordered
            fields = all_names
            cfg = dict(
                labels=labels,
                history=history,
                id=r["id"],
                name=r["name"],
                token=TOKEN,
                sha=sha(p / "master.docx"),
                rows=[],
                model=m,
                fields=fields,
                groups=groups,
                employees=emps,
                legacy=r.get("legacy_conversion"),
                revisionCheck=r.get("revision_layout_check"),
                original_doc=(p / "original.doc").exists(),
                removedPages=removed_indexes(p),
                undoAvailable=undo_count(p) > 0,
            )
            try:
                cfg["bodyImages"] = list_body_images(p / "master.docx", p / "output.pdf")
            except Exception:
                cfg["bodyImages"] = []
            try:
                cfg["tableAreas"] = list_table_areas(p)
            except Exception:
                cfg["tableAreas"] = []
            try:
                cfg["rows"] = loadmap(p)
            except Exception:
                cfg["rows"] = []
            doc = (STUDIO / "designer.html").read_text(encoding="utf-8").replace("__CONFIG__", escjson(cfg))
            return self.send(doc.encode())
        return super().do_GET()

    def _form_fields(self):
        n = int(self.headers.get("Content-Length", "0"))
        ct = self.headers.get("Content-Type", "")
        if not 0 < n <= MAX or not ct.startswith("multipart/form-data;"):
            raise ValueError("Invalid request body")
        msg = BytesParser(policy=default).parsebytes(
            b"Content-Type: " + ct.encode() + b"\r\nMIME-Version: 1.0\r\n\r\n" + self.rfile.read(n)
        )
        fields = {x.get_param("name", header="content-disposition"): x for x in msg.iter_parts()}

        def field(name, default_value=""):
            if name not in fields:
                return default_value
            return (fields[name].get_payload(decode=True) or b"").decode("utf-8")

        return field

    def _save_visual_mapping(self, ident):
        if not self.allowed():
            return self.send(b"Invalid host", status=403)
        try:
            field = self._form_fields()
            if not secrets.compare_digest(field("token"), TOKEN):
                raise ValueError("Invalid session")
            p, _record = record(ident)
            src = p / "master.docx"
            # Replacing or removing a signature changes the file hash, while the mapped text stays the same.
            # The mapping is still checked against the current document text before it is saved.
            rows = validate_mapping(src, json.loads(field("mapping")))
            atomic(p / "mapping.json", {"source_sha256": sha(src), "rows": rows})
            return self.js({"saved": len(rows), "sha": sha(src)})
        except Exception as error:
            return self.js({"error": str(error)}, 400)

    def _generate_visual_document(self, ident):
        if not self.allowed():
            return self.send(b"Invalid host", status=403)
        cleanup = None
        try:
            field = self._form_fields()
            if not secrets.compare_digest(field("token"), TOKEN):
                raise ValueError("Invalid session")
            p, r = record(ident)
            src = p / "master.docx"
            rows = loadmap(p)
            if not rows:
                raise ValueError("Save mappings first.")
            chosen = field("employee").strip()
            candidates = []
            emp_file = p / "gens_employees.json"
            if emp_file.exists():
                stored = json.loads(emp_file.read_text(encoding="utf-8"))
                if isinstance(stored, list):
                    candidates.extend(x for x in stored if isinstance(x, dict))
            candidates.extend(x for x in employees() if isinstance(x, dict))
            employee = next(
                (
                    e for e in candidates
                    if chosen and chosen in {str(e.get("Gens_ID") or ""), str(e.get("Employee_ID") or "")}
                ),
                None,
            )
            if not employee:
                raise ValueError("Select valid employee.")
            values = json.loads(field("values"))
            if not isinstance(values, dict):
                raise ValueError("Mapped values do not match saved template.")
            names = list(dict.fromkeys(x["name"] for x in rows if x.get("name")))
            cleaned = {}
            missing = []
            for name in names:
                value = values.get(name)
                if value is None or (isinstance(value, str) and not value.strip()):
                    value = employee.get(name) if isinstance(employee, dict) else ""
                value = str(value or "").strip()
                if re.fullmatch(r"_+", value):
                    value = ""
                cleaned[name] = value
            jid = str(uuid.uuid4())
            job = p / "runs" / jid
            job.mkdir(parents=True)
            cleanup = job
            transform(src, job / "generated.docx", rows, cleaned)
            render(job / "generated.docx", job / "generated.pdf", r["engine"])
            result = dynamic_check(p / "output.pdf", job / "generated.pdf", rows, cleaned)
            filter_pdf_file(p, job / "generated.pdf")
            filter_docx_file(p, job / "generated.docx")
            with __import__("fitz").open(job / "generated.pdf") as generated_pdf:
                result["generated_pages"] = len(generated_pdf)
            result.update(
                id=jid,
                created=datetime.now().isoformat(timespec="seconds"),
                source_sha256=sha(src),
                employee_id=employee.get("Employee_ID") or chosen,
                employee_name=employee.get("Employee_Name") or "Employee",
            )
            atomic(job / "result.json", result)
            cleanup = None
            return self.js({"url": f"/run/{ident}/{jid}"})
        except Exception as error:
            if cleanup:
                shutil.rmtree(cleanup, ignore_errors=True)
            return self.js({"error": str(error)}, 400)

    def _undo_target(self):
        parts = urlsplit(self.path).path.strip("/").split("/")
        if not parts:
            return None, False
        if parts[0] == "visualundo" and len(parts) == 2:
            return parts[1], True
        editor_actions = {
            "visualimage", "visualtable", "visualspacing", "visualsave", "visualpage",
            "visualedit", "visualinplace", "visualhighlight", "revision", "openword", "mapping",
        }
        if parts[0] in editor_actions and len(parts) == 2:
            return parts[1], False
        if parts[0] == "internal" and len(parts) >= 3 and parts[1] in {"letterhead", "spacing"}:
            return parts[2], False
        return None, False

    def _undo(self, ident):
        if not self.allowed():
            return self.send(b"Invalid host", status=403)
        try:
            n = int(self.headers.get("Content-Length", "0"))
            ct = self.headers.get("Content-Type", "")
            if not 0 < n <= MAX or not ct.startswith("multipart/form-data;"):
                raise ValueError("Invalid request")
            msg = BytesParser(policy=default).parsebytes(
                b"Content-Type: " + ct.encode() + b"\r\nMIME-Version: 1.0\r\n\r\n" + self.rfile.read(n)
            )
            fields = {x.get_param("name", header="content-disposition"): x for x in msg.iter_parts()}
            token = ""
            if "token" in fields:
                token = (fields["token"].get_payload(decode=True) or b"").decode("utf-8")
            if not secrets.compare_digest(token, TOKEN):
                raise ValueError("Invalid session")
            p, r = record(ident)
            if not restore_latest(p):
                return self.js({"ok": True, "changed": False, "undoAvailable": False})
            src = p / "master.docx"
            mapping = p / "mapping.json"
            if mapping.exists():
                obj = json.loads(mapping.read_text(encoding="utf-8"))
                obj["source_sha256"] = sha(src)
                atomic(mapping, obj)
            idx = p / "visual-index.json"
            if idx.exists():
                idx.unlink()
            return self.js({
                "ok": True,
                "changed": True,
                "sha": sha(src),
                "undoAvailable": undo_count(p) > 0,
            })
        except Exception as error:
            return self.js({"error": str(error)}, 400)

    def do_POST(self):
        ident, is_undo = self._undo_target()
        if is_undo:
            return self._undo(ident)
        snapshot = None
        before = None
        folder = None
        if ident:
            try:
                folder, _ = record(ident)
                before = fingerprint(folder)
                snapshot = save_snapshot(folder)
            except Exception:
                snapshot = None
        try:
            return self._dispatch_post()
        finally:
            if snapshot is not None and folder is not None:
                try:
                    if fingerprint(folder) == before:
                        discard_snapshot(snapshot)
                except Exception:
                    pass

    def _dispatch_post(self):
        parts = urlsplit(self.path).path.strip("/").split("/")
        if parts[0] == "visualimage" and len(parts) == 2:
            return self._edit_body_image(parts[1])
        if parts[0] == "visualtable" and len(parts) == 2:
            return self._edit_table_area(parts[1])
        if parts[0] == "visualspacing" and len(parts) == 2:
            return self._change_spacing(parts[1])
        if parts[0] == "visualsave" and len(parts) == 2:
            return self._save_visual_mapping(parts[1])
        if parts[0] == "visualgenerate" and len(parts) == 2:
            return self._generate_visual_document(parts[1])
        if parts[0] == "visualpage" and len(parts) == 2:
            return self._change_removed_page(parts[1])
        if parts[0] != "internal":
            return super().do_POST()
        if not _key_ok(self):
            return self.js({"error": "forbidden"}, 403)
        n = int(self.headers.get("Content-Length", "0"))
        ct = self.headers.get("Content-Type", "")
        cleanup = None
        try:
            action = parts[1] if len(parts) > 1 else ""
            ident = parts[2] if len(parts) > 2 else None

            if action == "create":
                if not 0 < n <= MAX or not ct.startswith("multipart/form-data;"):
                    raise ValueError("Upload limit 40 MB; multipart required.")
                msg = BytesParser(policy=default).parsebytes(
                    b"Content-Type: " + ct.encode() + b"\r\nMIME-Version: 1.0\r\n\r\n" + self.rfile.read(n)
                )
                fields = {x.get_param("name", header="content-disposition"): x for x in msg.iter_parts()}

                def val(k):
                    return fields[k].get_payload(decode=True)

                name = " ".join(val("name").decode("utf-8").split())
                key = name.casefold()
                if not name or len(name) > 120:
                    raise ValueError("Enter a valid unique name")
                if any(r["name_key"] == key for r in records()):
                    raise ValueError("Template name already exists")
                doc = fields["doc"]
                data = val("doc")
                engine = _engine_label(val("engine").decode() if "engine" in fields else b"lo")
                ident = str(uuid.uuid4())
                p = ROOT / ident
                p.mkdir()
                cleanup = p
                src, legacy_ref = prepare_upload(p, data, doc.get_filename(), engine)
                ref = None
                if "ref" in fields:
                    ref_data = val("ref") or b""
                    # Optional: skip empty file inputs and non-PDF uploads so Word-only create still works.
                    if ref_data[:4] == b"%PDF":
                        ref = p / "reference.pdf"
                        ref.write_bytes(ref_data)
                out = p / "output.pdf"
                render(src, out, engine)
                r = validate(src, out, ref)
                if legacy_ref:
                    r["legacy_conversion"] = validate(src, out, legacy_ref)["reference_comparison"]
                r.update(id=ident, name=name, name_key=key, engine=engine, schema_version=3)
                (p / "report.json").write_text(json.dumps(r, indent=2), encoding="utf-8")
                cleanup = None
                return self.js(
                    {
                        "id": ident,
                        "name": name,
                        "status": r.get("status"),
                        "generated_pages": r.get("generated_pages"),
                        "engine": engine,
                    }
                )

            if action == "letterhead" and ident:
                if not 0 < n <= MAX or not ct.startswith("multipart/form-data;"):
                    raise ValueError("Upload limit 40 MB; multipart required.")
                msg = BytesParser(policy=default).parsebytes(
                    b"Content-Type: " + ct.encode() + b"\r\nMIME-Version: 1.0\r\n\r\n" + self.rfile.read(n)
                )
                fields = {x.get_param("name", header="content-disposition"): x for x in msg.iter_parts()}

                def field(k, default_value=""):
                    if k not in fields:
                        return default_value
                    return (fields[k].get_payload(decode=True) or b"").decode("utf-8")

                choice = field("action").strip()
                remove_footer = field("removeFooter", "1") not in ("0", "false", "False")
                image = fields["image"].get_payload(decode=True) if "image" in fields else None
                p, r = record(ident)
                src = p / "master.docx"
                nxt = p / "master.next.docx"
                outn = p / "output.next.pdf"
                result = apply_letterhead(src, nxt, p, choice, image, remove_footer)
                try:
                    render(nxt, outn, r["engine"])
                except Exception:
                    nxt.unlink(missing_ok=True)
                    outn.unlink(missing_ok=True)
                    raise
                src.unlink(missing_ok=True)
                nxt.replace(src)
                pdf = p / "output.pdf"
                if pdf.exists():
                    pdf.unlink()
                outn.replace(pdf)
                idx = p / "visual-index.json"
                if idx.exists():
                    idx.unlink()
                mf = p / "mapping.json"
                if mf.exists():
                    obj = json.loads(mf.read_text(encoding="utf-8"))
                    rows = obj.get("rows") or []
                    if remove_footer and choice in ("remove", "replace"):
                        rows = [row for row in rows if not str(row.get("part", "")).startswith("word/footer")]
                    obj["rows"] = rows
                    obj["source_sha256"] = sha(src)
                    atomic(mf, obj)
                nr = validate(src, pdf)
                r.update(nr)
                r["source_sha256"] = sha(src)
                atomic(p / "report.json", r)
                state_file = p / "gens-letterhead-pages.json"
                requested_pages = field("letterheadPages").strip()
                if choice != "remove" and (state_file.exists() or requested_pages in ("1", "2", "all")):
                    saved_pages = "all"
                    if state_file.exists():
                        try:
                            saved_pages = json.loads(state_file.read_text(encoding="utf-8")).get("pages") or "all"
                        except ValueError:
                            saved_pages = "all"
                    if requested_pages in ("1", "2", "all"):
                        saved_pages = requested_pages
                    if apply_letterhead_pages(p, saved_pages):
                        render(src, p / "output.pdf", r.get("engine") or "LibreOffice")
                        idx = p / "visual-index.json"
                        if idx.exists():
                            idx.unlink()
                result.update(ok=True, sha=sha(src), canRestore=(p / "master.original-letterhead.docx").exists())
                return self.js(result)

            if action == "employees" and ident:
                body = json.loads(self.rfile.read(n).decode("utf-8") or "{}")
                emps = body.get("employees") or []
                if not isinstance(emps, list) or len(emps) > 500:
                    raise ValueError("Invalid employees")
                p, r = record(ident)
                atomic(p / "gens_employees.json", emps)
                return self.js({"saved": len(emps)})

            if action == "generate" and ident:
                body = json.loads(self.rfile.read(n).decode("utf-8") or "{}")
                p, r = record(ident)
                src = p / "master.docx"
                map_err = ""
                rows = []
                try:
                    rows = loadmap(p)
                except Exception as e:
                    map_err = str(e)
                    rows = []
                values = body.get("values") or {}
                if not isinstance(values, dict):
                    raise ValueError("values must be an object")
                emp = body.get("employee") or {}
                if not isinstance(emp, dict):
                    emp = {}
                merged_in = dict(emp)
                merged_in.update(values)
                jid = str(uuid.uuid4())
                j = p / "runs" / jid
                j.mkdir(parents=True)
                cleanup = j
                if rows:
                    names = list(dict.fromkeys(x["name"] for x in rows if x.get("name")))
                    merged = dict(emp)
                    merged.update(values)
                    filled_map = {}
                    missing = []
                    for nme in names:
                        v = str(merged.get(nme) or emp.get(nme) or values.get(nme) or "").strip()
                        if re.fullmatch(r"_+", v):
                            v = ""
                        filled_map[nme] = v
                    transform(src, j / "generated.docx", rows, filled_map)
                    values = filled_map
                else:
                    token_vals = {str(k): str(v) for k, v in merged_in.items() if v is not None and str(v).strip()}
                    if not fill_tokens(src, j / "generated.docx", token_vals):
                        raise ValueError(
                            map_err
                            or "Save mappings first. Open Field mapper, select the Word text, assign a field, then Save."
                        )
                    rows = []
                render(j / "generated.docx", j / "generated.pdf", r["engine"])
                overlay = body.get("overlay") or {}
                merged = dict(emp)
                merged.update(values)
                try:
                    _stamp_run_pdf(j / "generated.pdf", overlay, merged)
                except Exception:
                    pass
                filter_pdf_file(p, j / "generated.pdf")
                filter_docx_file(p, j / "generated.docx")
                result = (
                    dynamic_check(p / "output.pdf", j / "generated.pdf", rows, values)
                    if rows
                    else {
                        "status": "GENERATED",
                        "pass": True,
                        "issues": [],
                        "scope": "Token fill without visual mapping.",
                    }
                )
                result.update(
                    id=jid,
                    created=datetime.now().isoformat(timespec="seconds"),
                    source_sha256=sha(src),
                    employee_id=emp.get("Employee_ID") or body.get("employeeId") or "",
                    employee_name=emp.get("Employee_Name") or body.get("employeeName") or "Employee",
                )
                import fitz
                with fitz.open(j / "generated.pdf") as generated_pdf:
                    result["generated_pages"] = len(generated_pdf)
                atomic(j / "result.json", result)
                cleanup = None
                return self.js({"id": jid, "url": f"/run/{ident}/{jid}", "status": result.get("status"), "pass": result.get("pass")})

            if action == "spacing" and ident:
                raw = self.rfile.read(n) if n else b"{}"
                settings = json.loads(raw.decode("utf-8") or "{}")
                p, r = record(ident)
                spacing_changed = apply_page_spacing(p, settings)
                changed = spacing_changed
                engine = r.get("engine") or "LibreOffice"
                pages_changed = False
                rendered_after_spacing = False
                if spacing_changed and "letterheadPages" in settings:
                    # Letterhead page selection uses the rendered page positions.
                    render(p / "master.docx", p / "output.pdf", engine)
                    rendered_after_spacing = True
                    idx = p / "visual-index.json"
                    if idx.exists():
                        idx.unlink()
                if "letterheadPages" in settings:
                    pages_changed = apply_letterhead_pages(
                        p,
                        str(settings.get("letterheadPages") or "all"),
                        bool(settings.get("letterheadBlank")),
                    )
                    if pages_changed:
                        changed = True
                if changed and not (rendered_after_spacing and not pages_changed):
                    render(p / "master.docx", p / "output.pdf", engine)
                    idx = p / "visual-index.json"
                    if idx.exists():
                        idx.unlink()
                if changed:
                    mf = p / "mapping.json"
                    if mf.exists():
                        obj = json.loads(mf.read_text(encoding="utf-8"))
                        obj["source_sha256"] = sha(p / "master.docx")
                        atomic(mf, obj)
                    nr = validate(p / "master.docx", p / "output.pdf")
                    r.update(nr)
                    r["source_sha256"] = sha(p / "master.docx")
                    atomic(p / "report.json", r)
                return self.js({"ok": True, "changed": changed, "sha": sha(p / "master.docx")})

            if action == "copy" and ident:
                raw = self.rfile.read(n) if n else b"{}"
                body = json.loads(raw.decode("utf-8") or "{}")
                name = " ".join(str(body.get("name") or "").split())
                if not name or len(name) > 120:
                    raise ValueError("Enter a valid template name")
                p, r = record(ident)
                nid = str(uuid.uuid4())
                np = ROOT / nid
                cleanup = np
                shutil.copytree(p, np, ignore=shutil.ignore_patterns("runs", "gens_draft.json"))
                nr = dict(r)
                nr.update(id=nid, name=name, name_key=name.casefold(), parent_id=ident)
                (np / "report.json").write_text(json.dumps(nr, indent=2), encoding="utf-8")
                cleanup = None
                return self.js({
                    "id": nid,
                    "name": name,
                    "status": nr.get("status"),
                    "generated_pages": nr.get("generated_pages"),
                    "engine": nr.get("engine"),
                })

            if action == "delete" and ident:
                if n:
                    self.rfile.read(n)
                p, r = record(ident)
                shutil.rmtree(p, ignore_errors=True)
                return self.js({"deleted": ident})

            raise ValueError("Unknown internal action")
        except Exception as e:
            if cleanup:
                shutil.rmtree(cleanup, ignore_errors=True)
            return self.js({"error": str(e)}, 400)


if __name__ == "__main__":
    server = HTTPServer(("127.0.0.1", PORT), Gateway)
    print(f"FFD gateway (Studio V1.2): http://127.0.0.1:{PORT}", flush=True)
    server.serve_forever()
