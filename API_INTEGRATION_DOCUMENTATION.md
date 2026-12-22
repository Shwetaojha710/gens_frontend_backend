# Free Formatting Document — API (Node gateway)

All JSON routes use existing JWT **`Admin`** middleware (`Authorization: Bearer`).  
Python on `127.0.0.1:5050` is **not** called from the browser.

Prefix: `{apiUrl}` e.g. `http://host:3002/api/`

| Method | Path | Body | Notes |
|--------|------|------|--------|
| POST | `ffd/health` | `{}` | `{ ok, templates }` or message if Python is down |
| POST | `ffd/templates/list` | `{}` | Tenant templates (no filesystem paths) |
| POST | `ffd/templates/get` | `{ id }` | One template |
| POST | `ffd/templates` | `multipart`: `name`, `engine` (`lo`\|`word`), `category?`, `doc`, optional `ref` | Max 40 MB; `.doc`/`.docx` + optional `.pdf` |
| POST | `ffd/templates/update` | JSON: name, category, activeStatus, branches, letterhead, headerFooter, page settings | Saves HR-template-style metadata |
| GET | `ffd/templates/:id/file/:kind` | `kind` = `pdf` \| `docx`; `?inline=1` for preview | Master Word / rendered PDF |
| POST | `ffd/templates/delete` | `{ id }` | Drops DB rows and Python folder |
| POST | `ffd/open-editor` | `{ id, employees? }` | Returns `{ editorPath, ticket }` for iframe |
| POST | `ffd/preview-values` | `{ id, employeeId }` | Gens employee → Studio field map + `mapped` names |
| POST | `ffd/generate` | `{ id, employeeId, values? }` | Creates `ffd_runs` row |
| POST | `ffd/runs/list` | `{ templateId? }` | Generation history |
| GET | `ffd/download/:id/:kind` | `kind` = `pdf` \| `docx` | Attachment stream |
| * | `ffd/proxy/*` | Studio paths | Ticket `?t=` or JWT; HTML URLs rewritten |

## Proxy

Iframe `src` = `{apiUrl}{editorPath}` (includes `?t=`).  
Designer `fetch('/')` calls are rewritten to `/api/ffd/proxy/...`.  
Ticket is tenant-scoped, 4 hours.

## Errors

Python down → message *Start python-service/START_FFD.bat*.  
Timeouts default 180s. Validation errors from Studio are returned in `message`.
