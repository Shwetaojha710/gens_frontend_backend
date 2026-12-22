# Gens Free Formatting Bug Audit

Audit date: 21 December 2026

Source: `F:\Downloads\Gens Free Formating Functionality Bugs.docx`

The changes are local. They have not been uploaded to gens.demoquaeretech.in or gens.in. Existing template records were not deleted.

## Issue status

| Bug | Status | Root Cause | Files Changed | Action Taken |
|---|---|---|---|---|
| Word Upload | FIXED | The screenshot on gens.demoquaeretech.in shows `[Errno 2] No such file or directory: 'powershell.exe'`. Microsoft Word rendering starts `powershell.exe`, which is not available on the Linux demo server. | `python-service/document-layout-studio/engine.py`, `python-service/document-layout-studio/legacy.py` | If `powershell.exe` is missing, PDF rendering and legacy DOC conversion use LibreOffice. On Windows, where PowerShell and Microsoft Word are available, the Microsoft Word renderer is still used. A test that simulated the missing `powershell.exe` produced a PDF through LibreOffice. |
| Runtime Editing | FIXED | The outer **Save Template** button saved template details, but it did not apply text that was still being edited inside the document editor, and it did not save unsaved variable mappings. | `python-service/document-layout-studio/designer.html`, `frontend/src/app/master/free-formatting/free-formatting.component.ts` | Before the outer save completes, the page asks the editor to write pending text changes into the Word file and save unsaved mappings. If that step fails, the save reports an error. |
| Marked Functionality | FIXED | The screenshot marks **Variable name** containing `Manual Dropdown` and **Assign selected text**. Variable names containing spaces were rejected by the name rule, which allows letters, numbers, underscore, dot, and dash. | `python-service/document-layout-studio/studio.py`, `python-service/document-layout-studio/layout.py` | Spaces in a variable name are converted to underscores, so `Manual Dropdown` is assigned as `Manual_Dropdown`. A mapping check confirmed that conversion. Existing saved variable names were not renamed. |
| Back Navigation | FIXED | The outer **Back** button always returned to the Free Formatting Document list, including when the embedded page was **Word & layout settings**. | `frontend/src/app/master/free-formatting/free-formatting.component.ts`, `backend/app/controller/tenant/freeFormattingDocument.js` | The embedded page reports its address to the application. If **Word & layout settings** is open, **Back** returns to that document’s visual editor. From the visual editor, **Back** still returns to the list. |
| Customization | FIXED | The screenshot marks **Top space**, **Bottom space**, **Letterhead header height**, and **Letterhead footer height**. These values were stored with the template, but they were not written into the Word document, so the template did not change. | `python-service/document-layout-studio/page_spacing.py`, `python-service/ffd_gateway.py`, `backend/app/helper/ffdPythonClient.js`, `backend/app/controller/tenant/freeFormattingDocument.js`, `frontend/src/app/master/free-formatting/free-formatting.component.ts` | Saving a template applies the selected spacing to the Word section margins and refreshes the preview. The original margin values are kept, and choosing Auto restores them. Letterhead header and footer heights are applied when they differ from the default values 28 mm and 40 mm. On a copy of the saved template, selected values 10, 12, 37, and 45 mm were applied, a second save did not change them again, and Auto restored the original margins. |
| UI Responsiveness | NEEDS VERIFICATION | The report asks for a more modern and responsive interface across screen sizes. It does not identify one broken layout. Earlier work already added responsive rules for the editor, including layouts below 1100 px and 768 px. | None | The interface was not redesigned, because the earlier instructions say to preserve the existing UI and fix only confirmed layout issues. All screen sizes were not exercised in the signed-in application during this pass. |
| Duplicate Variables | ALREADY RESOLVED | The screenshot shows **Father name** and **Father Name** as two choices. | None during this fix; previously handled in `python-service/ffd_gateway.py` | The served variable list now shows `Father_Name` once. It contains 87 displayed variables and no repeated labels after ignoring case, spaces, underscores, dots, and dashes. Equivalent names remain accepted for existing mappings. |
| Row-wise Selection | FIXED | The address is one Word paragraph split across three visual rows. Those rows share the same paragraph identity, so dragging could cross from one row into another. The screenshot marks the three address rows together. | `python-service/document-layout-studio/designer.html` | A drag selection now stays on the visual row where it started. Clicking a mapped value still selects that mapped range. |
| Multiple Date Formats | ALREADY RESOLVED | The report asks for multiple date formats. | None | The editor has a **Date format** selector for a mapped date. Options include the format shown on the document, ordinal formats, day-month-year formats, `01/10/2024`, `01-10-2024`, and `October 1, 2024`. The selected format is saved with the mapping and used when a document is generated. |
| Save as New Template | FIXED | The screenshot shows the template name changed to `Temp. offer letter 4444` and the message “Template saved successfully”. On a saved template, the save button updates that same record, so a new list entry was not created. | `frontend/src/app/master/free-formatting/free-formatting.component.html`, `frontend/src/app/master/free-formatting/free-formatting.component.ts`, `frontend/src/app/master/free-formatting/free-formatting.service.ts`, `backend/app/controller/tenant/freeFormattingDocument.js`, `backend/app/routes/freeFormattingDocument.js`, `backend/app/helper/ffdPythonClient.js`, `python-service/ffd_gateway.py` | Added a **Save as new template** icon beside **Update Template**. It copies the document and its mappings into a new template with the entered name and adds that template to the list. The original template remains unchanged. The name must differ from the current name, and duplicate names are rejected. **Update Template** still updates the current template. A Python copy test created a separate copy with the document and mapping, and the temporary copy was removed afterward. The database list was not changed by that test. |

## Totals

- Total reported bugs: 10
- Total already resolved bugs: 2
- Total fixed bugs: 7
- Total pending bugs: 0
- Total issues requiring verification: 1

## Modified files

- `python-service/document-layout-studio/engine.py`
- `python-service/document-layout-studio/legacy.py`
- `python-service/document-layout-studio/layout.py`
- `python-service/document-layout-studio/studio.py`
- `python-service/document-layout-studio/designer.html`
- `python-service/document-layout-studio/page_spacing.py` (new)
- `python-service/ffd_gateway.py`
- `backend/app/controller/tenant/freeFormattingDocument.js`
- `backend/app/helper/ffdPythonClient.js`
- `backend/app/routes/freeFormattingDocument.js`
- `frontend/src/app/master/free-formatting/free-formatting.component.ts`
- `frontend/src/app/master/free-formatting/free-formatting.component.html`
- `frontend/src/app/master/free-formatting/free-formatting.service.ts`
- `GENS_FREE_FORMATTING_BUG_AUDIT.md`

## Regression checks performed

- Syntax checks passed for the changed Node.js and Python files.
- The editor script in `designer.html` parsed successfully.
- The restarted local Python service served the pending-edit handler and the row-selection check.
- The settings page served the variable-name conversion that replaces spaces with underscores.
- `Manual Dropdown` was accepted by mapping validation and stored as `Manual_Dropdown`, using a copy of the template document.
- Page spacing was applied, repeated, and restored on a copy of the template document. The saved template document was not modified by that test.
- Missing PowerShell was simulated, and rendering with the Microsoft Word option produced a PDF through LibreOffice.
- Copying a template through the Python service created a new folder containing the document and mapping. That temporary copy was deleted.
- The database template list still contains the existing template `Temp. offer letter (1) (3)`.
- The Angular development server reported that the page reload was sent after the duplicate method error was removed.
- The served variable list showed Father Name once.

The signed-in browser flows for upload, editing, back navigation, save as new template, and responsive layouts were not completed end to end in this pass.

## Remaining risks

- These fixes are local and are not live on gens.demoquaeretech.in.
- On a server without Microsoft Word, a Microsoft Word upload is rendered by LibreOffice. The rendered layout can differ slightly from Microsoft Word.
- Letterhead header or footer height equal to the default 28 mm or 40 mm keeps the document’s original header or footer distance.
- **Save as new template** is a separate button. **Update Template** continues to update the existing template, including a changed name.
- UI responsiveness remains unverified across all device sizes.
