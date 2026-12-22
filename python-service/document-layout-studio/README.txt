DOCUMENT LAYOUT STUDIO V1.2 — local visual editor proof of concept
Upgrade:
1. Stop the existing server (Ctrl+C) and back up D:\DocumentLayoutStudio\data.
2. Extract this package to a SEPARATE directory such as D:\DocumentLayoutStudio-V1.2.
3. Run UPGRADE.bat there. Existing application files are backed up, data and .venv remain untouched.
4. Run D:\DocumentLayoutStudio\START.bat. Browser: http://localhost:5050.
Fresh install: INSTALL.bat then START.bat. Existing V1.1 library, mapping, generation, revisions and layouts remain accessible.
Rollback: Stop server and copy files from backup-before-v12-* back into the application directory; retain data.

VISUAL EDITOR
Open Visual editor for a template. Exact original PDF page image is the editing surface. Click a word or drag across existing text within the same Word paragraph; then drag a variable from the panel onto that selected text (or click the variable). Drop without a selection replaces the matching word. The blue/green mapping highlights are UI only and are not printed. Click Save Template. Find or remove saved mappings via the mapped-field list. Custom variable names are supported. The DOCX master retains its original text and mapping metadata is saved individually.
This is a browser-based visual field/text editor, not a full Word clone, rich-text layout editor, or HTML reconstruction. It uses PDF coordinates matched to the DOCX text; unmatched or ambiguous lines, rotated text, unsupported Word fields, tracked changes, and some tables may require V1.1 advanced assignment or desktop Word. New variable insertion into empty space and altering fonts/styles directly in the visual editor are not implemented. Edit selected text creates a new DOCX revision and PDF, not an in-place overwrite. Map again after revision. Full Word editing, page/section margins and revised upload are accessible via Word & layout settings.
Select an employee (DEMO records are fictitious); add local employees using the panel. Review/edit mapped values, then Save & generate DOCX + PDF. Every generation has a separate ID, DOCX and PDF with employee details in report; no master mutation. Existing HRMS database integration is not included.
Strict dynamic validation tests 144 DPI equality outside verified field footprints. Larger, ambiguous/repeated or moved fields may need manual review, including cases that visually look fine. PDF is available for inspection on a mismatch. Print actual size. Baseline cannot independently prove original layout unless supplied trusted reference PDF.
DOC / DOCX:
DOCX is preserved byte-for-byte at upload. True OLE Word .doc files are preserved separately; selected installed Word or LibreOffice renders original DOC then converts to editable DOCX and renders that too. Report compares the original DOC rendering with DOCX. Review if mismatch. Converted DOCX is the master, generated downloads are DOCX and PDF. Word 97-2003 encrypted, corrupted or unsupported DOC formats may fail. Use trusted files only; Word automation disables macros but files should still be trusted. Word COM and LibreOffice rendering on target Windows PC need local verification.
No new paid API, no separate document server. Local single-user only, do not expose to network. PyMuPDF AGPL/commercial licence must be reviewed before proprietary HRMS integration. Word desktop automation is appropriate only for interactive local testing, not unattended production service.
Tests: .venv\Scripts\python.exe TEST.py and .venv\Scripts\python.exe TEST_V12.py.
