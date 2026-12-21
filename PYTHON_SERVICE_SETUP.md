# Python Free Formatting Document service

Vendored engine: `python-service/document-layout-studio/` (Document Layout Studio V1.2).  
Gateway (Node talks to this): `python-service/ffd_gateway.py`.

The original copy at `F:\Downloads\DocumentLayoutStudio-V1.2` is **not** modified. Do not expose port 5050 to the internet.

## Requirements

- Python **3.11+**
- **LibreOffice** installed — this is the **intended renderer** on the Gens host (Word COM is optional)
- Optional: licensed **Microsoft Word** on the same Windows machine (COM automation — local/interactive only)
- PyMuPDF (`requirements.txt`) — **AGPL licence still needs a legal check before production shipping**

## Install (once)

```bat
cd python-service
INSTALL_FFD.bat
```

Creates `python-service/.venv` and installs `PyMuPDF==1.26.7`.

## Run (keep this window open while using HRMS)

```bat
cd python-service
START_FFD.bat
```

Listens on **127.0.0.1:5050** only.

| Env | Default | Purpose |
|-----|---------|---------|
| `FFD_PORT` | `5050` | Gateway port |
| `FFD_INTERNAL_KEY` | `dev-ffd-local-key` | Shared secret with Node (`X-FFD-Key`) |
| `FFD_PYTHON_URL` | `http://127.0.0.1:5050` | Set in `backend/.env` for Node |
| `FFD_TIMEOUT_MS` | `180000` | Render timeout (Word/LO) |
| `FFD_PUBLIC_PREFIX` | `/api/ffd/proxy` | Path prefix rewritten into designer.html |

Match `FFD_INTERNAL_KEY` in `backend/.env` and `START_FFD.bat`.

## Data

Templates and generated files: `python-service/document-layout-studio/data/<uuid>/`  
(Postgres stores tenancy in `ffd_templates` / `ffd_runs`; Node never returns these paths to the browser.)

## Health check

After Node is up: `POST /api/ffd/health` (JWT). The Free Formatting screen shows a yellow banner if the service is down — run `START_FFD.bat`, then click **Retry**.

## Local Studio UI (optional debug)

`python-service/document-layout-studio/START.bat` still runs the original HTML app on :5050. Use **`START_FFD.bat`** (gateway) when Gens HRMS should connect.
