# Free Formatting Document — Phase 1 integration

## What shipped

Gens HRMS remains the only user-facing app. Document Layout Studio V1.2 is the formatting engine, vendored under `python-service/document-layout-studio/` (original `F:\Downloads\DocumentLayoutStudio-V1.2` untouched).

Phase 1 UI (Master → **Free Formatting Document**):

1. List / upload Word templates  
2. Generate DOCX+PDF for a **Gens employee**  
3. Visual editor = same-origin **proxy** of Studio `designer.html` (not an Angular rewrite)

HR Templates (Quill HTML) is unchanged.

## Architecture

```
Angular (/layout/master/free-formatting)
  → Node /api/ffd/* (JWT Admin)
    → python-service/ffd_gateway.py (127.0.0.1:5050, X-FFD-Key)
      → Studio engine.py / layout.py / visual.py
```

## Files (additive)

| Area | Path |
|------|------|
| Python | `python-service/ffd_gateway.py`, `INSTALL_FFD.bat`, `START_FFD.bat` |
| Models | `backend/app/models/ffdTemplate.js`, `ffdRun.js` |
| API | `backend/app/routes/freeFormattingDocument.js`, `controller/tenant/freeFormattingDocument.js`, `helper/ffdPythonClient.js`, `middleware/uploadFfd.js` |
| UI | `frontend/src/app/master/free-formatting/*` |
| Menu | `navigation.ts`, `layout.routes.ts`, `permission.service.ts` (`master.freeFormat`, `PERM_VERSION` v14) |

## Explicit non-changes

- No edits to document-template editor algorithms beyond exporting `buildVariableMap` for employee field fill  
- No change to `document_templates` / `generated_documents` / `letter_data`  
- Python Studio modules not renamed; algorithms not rewritten  

## Follow-ups (not Phase 1)

- Rebuild visual mapper in Angular  
- Legal review of PyMuPDF AGPL before production shipping (still required)  
- Optional `FFD_INTERNAL_KEY` in production `backend/.env`

## How to try it

1. `python-service\INSTALL_FFD.bat` then `START_FFD.bat` (keep that window open)  
2. Start Gens Node + Angular as usual  
3. Master → Free Formatting Document. If the yellow banner says the service is down, start `START_FFD.bat` and click Retry.  
4. Upload a `.docx` (LibreOffice renderer) → Visual editor → map variables → Generate for an employee  
