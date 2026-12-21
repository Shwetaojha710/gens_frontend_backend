# PROJECT_CONTEXT.md — GENS HRMS

> **Canonical reference for AI-assisted and human development.**  
> Verified against source in this monorepo. **Do not invent behaviour.** Where source was not fully traced end-to-end, items are marked **Not verified**.  
> Repo: `gens_frontend_backend` · Backend package: `gens` (HRMS) · Frontend package: `gens-frontend` · Vendor/author in `backend/package.json`: Quaere  
> Document date: 16 December 2026  
> **Constraint:** This is the only project-context documentation file intended by this task. Do not treat older Word/generator scripts as authoritative over this file.

---

## Verification method

| Source | Used for |
|--------|----------|
| `frontend/package.json`, `backend/package.json` | Tech stack versions |
| `frontend/src/app/*.routes.ts`, `layout.routes.ts`, etc. | Screens, paths, `permKey` |
| `frontend/src/app/auth.guard.ts`, `permission.guard.ts`, `services/permission.service.ts` | Access rules |
| `backend/server.js`, `app/connection/connection.js` | Runtime mount, DB |
| `backend/app/routes/*.js` | HTTP contracts |
| `backend/app/models/*.js` | Fields, enums |
| `backend/app/middleware/auth.js` | Token / role middleware |
| `backend/app/helper/helper.js` (`applySandwichRule`) | Leave sandwich rules |

**Not verified** means: UI micro-steps inside a large component, payroll arithmetic formulas line-by-line, or every field on every model were not exhaustively audited in this pass.

---

## Table of contents

1. [Project Overview & Tech Stack](#1-project-overview--tech-stack)
2. [Architecture & Folder Structure](#2-architecture--folder-structure)
3. [Auth, Roles & Permissions](#3-auth-roles--permissions)
4. [Existing Modules — Working Functionality](#4-existing-modules--working-functionality)
5. [Complete Module-wise Screen Inventory](#5-complete-module-wise-screen-inventory)
6. [Data Models & Status Contracts](#6-data-models--status-contracts)
7. [API Contracts (verified routes)](#7-api-contracts-verified-routes)
8. [Protected Rules (“Do Not Break”)](#8-protected-rules-do-not-break)
9. [Backward Compatibility & Update Protocol](#9-backward-compatibility--update-protocol)
10. [Open / Not verified items](#10-open--not-verified-items)

---

## 1. Project Overview & Tech Stack

### 1.1 Purpose (from product surface + `backend/package.json` description `"HRMS"`)

GENS is a multi-tenant HRMS used to manage employees, attendance, leave, payroll, letters/templates, assets, expenses, projects/timesheets, performance, recruitment/interview flows, employee self-service, location tracking, AI face attendance, and platform superadmin (including WhatsApp AI agent routes under `/superadmin`).

### 1.2 Tech stack (verified from package.json)

| Layer | Verified stack |
|-------|----------------|
| Frontend | Angular `^19.2.0`, TypeScript `~5.7.2`, Bootstrap `^5.3.3`, Tailwind `^3.4.14`, Quill `^2.0.3`, ApexCharts, Firebase (`@angular/fire` / `firebase`), RxJS, Leaflet, docx/jspdf/html2pdf/pdfmake, MediaPipe |
| Backend | Node.js app, Express `^5.1.0`, Sequelize `^6.37.7`, `pg`, JWT (`jsonwebtoken`), Multer, Nodemailer, Razorpay, Firebase Admin, pdfmake/docx, Tesseract, dotenv, cors, cookie-parser |
| Database | PostgreSQL via Sequelize (`dialect: 'postgres'` in `connection.js`) |
| Config | `backend/.env` (`DB_*`, `SERVER_PORT`, …); `frontend/src/environments/environment*.ts` (`apiUrl`, chat URLs, firebase object present) |

### 1.3 Runtime ports / API base (verified)

- Backend listen: `process.env.SERVER_PORT || 9000` (`server.js`).
- Frontend `environment.ts` sets `apiUrl` to a host ending in `/api/` (local IP values change per machine — treat as environment-specific).
- Every file under `backend/app/routes/` is mounted on **both** `/api` and `/` (`server.js`).

---

## 2. Architecture & Folder Structure

### 2.1 Request flow (verified)

```
Angular SPA (ng serve, typically :4200)
  → HTTP to environment.apiUrl (…/api/)
  → Express (SERVER_PORT)
  → route modules in app/routes/
  → controllers (auth / tenant / superadmin)
  → Sequelize models → PostgreSQL (DB_SCHEMA)
```

**Static mounts (verified — `server.js`):** root `upload/`, `/upload`, `/uploads`, `GET /download/:file` → `uploads/pdfs/:file`, `/upload/ai-face` ← `AI_FACE_SNAPSHOTS_DIR` or default `C:\face_attendance\data\snapshots` (if exists), `/attendance/facedata` ← `faceDataDir()` from `helper/faceData`.

**DB connection (verified — `connection.js`):** Postgres; pool max 10 / min 0 / acquire 30000 / idle 5000 / evict 1000; `timezone: '+05:30'`; env `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_DATABASE`, `DB_PORT`, `DB_SCHEMA` from `backend/.env`.

### 2.2 Key folders (verified)

| Path | Role |
|------|------|
| `frontend/src/app/app.routes.ts` | Top-level lazy routes |
| `frontend/src/app/layout/` | HR shell + `layout.routes.ts` |
| `frontend/src/app/employee/` | Employee management UI |
| `frontend/src/app/attendance/` | Attendance / leave admin UI |
| `frontend/src/app/payroll/` | Salary UI |
| `frontend/src/app/master/` | Masters + document-template editor |
| `frontend/src/app/employee-portal/` | Employee self-service |
| `frontend/src/app/recruitment/` | Recruitment UI |
| `frontend/src/app/interviewer/` | Interviewer UI |
| `frontend/src/app/superadmin/` | Platform admin UI |
| `frontend/src/app/services/` | Shared services (`master.service.ts`, `permission.service.ts`, …) |
| `backend/server.js` | Entry |
| `backend/app/connection/` | Sequelize |
| `backend/app/routes/` | HTTP routers (41 files present) |
| `backend/app/controller/` | Business handlers |
| `backend/app/models/` | Sequelize models |
| `backend/app/middleware/` | `auth.js`, uploads, face, AI agent |
| `backend/app/helper/` | Shared logic (incl. sandwich rule) |

### 2.3 Application surfaces (verified from `app.routes.ts`)

| Base path | Guard | Audience |
|-----------|-------|----------|
| `/layout/*` | `AuthGuard` + per-route `PermissionGuard` | HR / admin users |
| `/employee-portal/*` | `employeePortalGuard` | Employees |
| `/recruitment/*` | `PermissionGuard` on children | Recruiters |
| `/interview/*` | (OTP flow via web routes) | Interviewers |
| `/superadmin/*` | `SuperadminGuard` | Platform superadmin |
| `/login`, `/company-reg`, marketing, `/:slug` | Mixed / public | Public / candidates |

---

## 3. Auth, Roles & Permissions

### 3.1 Frontend AuthGuard (verified — `auth.guard.ts`)

- Allows navigation if `localStorage.getItem('token')` is truthy.
- Else stores `returnUrl` in `sessionStorage` and navigates to `login`.

### 3.2 PermissionGuard (verified — `permission.guard.ts`)

- Reads `route.data.permKey`.
- If no `permKey` → allow.
- Role from `localStorage.user.role` (default `'hr'` on parse failure).
- Calls `PermissionService.can(permKey, role)`.
- On deny: Notyf error; redirect to `redirectTo` or smart defaults (`/landing-home`, recruitment dashboard, or `/layout/dashboard`).

### 3.3 PermissionService.can (verified — `permission.service.ts`)

- Priority: **user-specific** custom permissions (`custom_user_permissions`) → **role-based** (`app_role_permissions`).
- Role cache version key: `app_role_permissions_version`; code constant `PERM_VERSION = 'v13'`. If version mismatches, service clears old role cache and reloads defaults/merged matrix.
- `checkInSections`: if key found on section or child, require `roles.includes(role)`.
- **Unknown key → `return true` (allow).** Do not assume unknown keys are denied.

### 3.4 Backend middleware (verified — `middleware/auth.js`)

| Middleware | Identity source | Token field | Allowed roles |
|------------|-----------------|-------------|---------------|
| `Admin` | `users` table | `user.token` must equal Bearer token | `admin`, `hr`, `superadmin`, `employee` |
| `WebcamAdmin` | `users` | `user.webcamtoken` | same roles |
| `SuperAdmin` | `users` | `user.token` | **only** `superadmin` |
| `AppAdmin` | `empPersonal` | `token` (mobile) **or** `webToken` (web) | employee app/portal identity |

Also sets `req.users` with `tenantId`, and for Admin/WebcamAdmin optional `branchId` from header `branchid` / `branchId`.

### 3.5 User role enum (verified — `models/users.js`)

`role`: `admin` | `hr` | `employee` | `superadmin` (default `employee`).  
`status`: `active` | `inactive`.

---

## 4. Existing Modules — Working Functionality

For each major module: purpose, features (from routes/APIs), workflow (screen-level), business rules (only if coded), APIs/models, expected behaviour, permissions.

---

### 4.1 Employee Management (HR)

| | |
|--|--|
| **Purpose** | Create/maintain employees, documents, insurance overview, HR letters, joining, leave-on-behalf |
| **Features (verified screens)** | List, documents overview, all-letters, generate-letter, insurance, joining, add/edit multi-tab profile, HR apply-leave |
| **User workflow (screen-level)** | Login → `/layout/employee/list` → open add/edit tabs (personal, qualification, experience, skills, salary, documents, bank, assign-leave, salary-setup, NDA, service-agreement, appointment/offer letters). Letters: Master templates → Generate Letter → save/list/delete generated. |
| **Business rules (verified)** | `emp_status` default `"pending"`; `status` active/inactive; approve pending via `POST /approve-all-pending-emp`. Detailed pending-approval UI rules beyond API existence: **Not verified**. |
| **APIs** | `empPer.js`: `/createEmp`, `/getEmp`, `/updateEmp`, `/deleteEmp`, `/get-emp-list`, `/approve-all-pending-emp`, `/assign-branches`, `/uploadImage`, … |
| **Models** | `empPersonal` (Sequelize model name `empPersonal` / table usage via describe in code — exact DB table name pluralization: **Not verified** without live DB) |
| **Expected behaviour** | Tenant-scoped CRUD via `Admin` middleware; face/profile upload via `faceUpload` on create/register |
| **Permissions** | `emp-mgmt`, `emp-mgmt.letters`, `emp-mgmt.insurance`, `emp-mgmt.add`, `emp-mgmt.leave` |

---

### 4.2 Attendance (HR + App)

| | |
|--|--|
| **Purpose** | Shifts, week-off roster, date-wise attendance, logs, upload, regularization, weekend/comp-off/contractual, AI face |
| **Features** | See §5 inventory for every `/layout/attendance/*` route |
| **User workflow** | Configure shift/settings → employees punch (app `/mark-attendance`) or HR uploads/edits → regularization create (app) / approve (HR) |
| **Business rules** | Attendance settings endpoints exist; overnight/grace classification lives in controllers/helpers — **formula details Not verified line-by-line** in this document. Week-off must not assume Sat/Sun only (see sandwich helper comment). |
| **APIs** | `attendance.js` (list in §7); app: `/mark-attendance`, regularization routes in `app.js` |
| **Models** | `attendance` model fields include `tenantId`, `branchId`, `employeeId`, `date`/`month`/`year`, check-in/out times, geo/images, `is_present`, … |
| **Permissions** | `att.*`, `set.attmaster` as in `layout.routes.ts` |

---

### 4.3 Leave

| | |
|--|--|
| **Purpose** | Leave types, assignment/balances, applications, ledger, comp-off |
| **Features** | HR leaves UI + leave ledger; portal leave; app leave APIs |
| **User workflow** | Assign balances → apply (`pending`) → recommend/approve/reject/escalate/self_decline → ledger updates |
| **Business rules (verified in `helper.js`)** | See §8 (`applySandwichRule` + `adjustLeaveRecords`). Duration/status enums in model. `leave_master.genderRestriction`: `male`\|`female`\|`all` (default `all`). |
| **APIs** | `leave.js` (Admin); `app.js` AppAdmin leave routes |
| **Models** | `leave_application`, `leave_balance` (+ leave master model file exists as `leaveMaster.js`) |
| **Permissions** | `att.leaves`, `att.leaveLedger`, `emp-mgmt.leave` |

**Status values (`leave_application.status`, verified):**  
`pending` | `recommended` | `approved` | `rejected` | `escalate` | `self_declined` (default `pending`).

**Duration (`duration_type` / `to_duration_type`, verified):**  
`full` | `first_half` | `second_half` | `short_leave` (default `full`).

---

### 4.4 Payroll

| | |
|--|--|
| **Purpose** | Calculate attendance-based pay inputs, generate salary, list/revert, deductions, reimbursement (also on attendance routes), appraisal, arrears |
| **Features** | `/layout/payroll/*` screens + `salary.js` APIs |
| **User workflow** | Setup components → calculate attendance/components → generate salary → list; revert via `/revert-Salary` |
| **Business rules** | Endpoints verified; **numeric payroll formulas Not verified** in this pass — treat as protected until audited |
| **APIs** | See §7 salary |
| **Models** | `salarydoc` (`status` active/inactive), plus allowance/deduction/basic/component masters |
| **Permissions** | `pay.generate`, `pay.list`, `pay.deduction`, `pay.reimburse`, `pay.appraisal`, `pay.appraisalList`, `pay.arrear` |

---

### 4.5 Roles & Permissions (settings)

| | |
|--|--|
| **Purpose** | Configure which roles/users see which sidebar modules and can open routes |
| **Features** | `master/role-permission`, `user-permission`, `user-access` |
| **User workflow** | Admin sets role defaults and/or per-user overrides → stored client-side keys + backend `user_permissions` via master APIs |
| **Business rules** | Sidebar `permKey` must match route `permKey`. `PermissionService` unknown key = allow |
| **APIs** | `/get-tenant-users`, `/save-user-permission`, `/get-user-permission`, `/delete-user-permission` |
| **Models** | `user_permissions` table (`userPermission.js`: `userId` unique, `tenantId`, `permissions` TEXT long) |
| **Permissions** | `set.roleperm`, `set.userperm`, `set.sidebaraccess` |

---

### 4.6 Document templates & HR letters

| | |
|--|--|
| **Purpose** | Editable letter templates; generate filled letters per employee |
| **Features** | `/layout/master/document-templates`; `/layout/employee/generate-letter`; `/layout/employee/all-letters` |
| **User workflow** | Create/edit template HTML → preview → generate for employee → list/get/delete generated |
| **Business rules** | `branchIds` null/`[]` = all branches (model comment). Letterhead/top padding fields on model. Text-box CSS classes `.hr-tb-row` / `.hr-tb-canvas` / `.hr-tb` / `.hr-tb-text` used in frontend editor (preserve for print). |
| **APIs** | Backend: all `hr-template-*` in `documentTemplate.js` (Admin). Frontend: `MasterService` methods `getHrTemplateVariables`, `listHrTemplates`, `getHrTemplate`, `createHrTemplate`/`updateHrTemplate`, `deleteHrTemplate`, `previewHrTemplate`, `saveHrGenerated`, `listHrGenerated`, `getHrGenerated`, `deleteHrGenerated` (paths under `environment.apiUrl`). Document-template screen also calls `BranchDD`, `getLetterhead`, `getComponent`, `uploadLetterhead`. |
| **Models** | `document_templates`, `generated_documents` |
| **Permissions** | `master.docs` (templates), `emp-mgmt.letters` (generate/list) |

### 4.6.1 Frontend API client note (verified — `master.service.ts`)

- HTTP API `baseUrl` = `environment.apiUrl` with fallback string `http://192.168.23.11:3001/api/` (environment-specific; do not treat fallback as production).
- Separate `getBaseUrl()` builds asset/image roots from `localStorage` (`base_url` / `PORT`) — **not** the same as the POST API `baseUrl`.

### 4.6.2 Free Formatting Document (Phase 1)

Complementary to HR Templates: keeps original DOCX bytes and maps variables onto Word text (Document Layout Studio V1.2). Does **not** use `document_templates.bodyHtml`.

| | |
|--|--|
| **UI** | `/layout/master/free-formatting` (list/upload/generate); `/layout/master/free-formatting/editor/:id` (same-origin proxy of Studio `designer.html`) |
| **permKey** | `master.freeFormat` (`PERM_VERSION` v14) |
| **Backend** | `ffd/*` in `backend/app/routes/freeFormattingDocument.js` (`Admin`) |
| **Python** | `python-service/ffd_gateway.py` wrapping vendored Studio; bind `127.0.0.1:5050` |
| **Models** | `ffd_templates`, `ffd_runs` (new tables only) |
| **Docs** | `PYTHON_SERVICE_SETUP.md`, `API_INTEGRATION_DOCUMENTATION.md`, `FEATURE_INTEGRATION_REPORT.md` |

---

### 4.7 Masters & branding

Verified screens under `/layout/master/*`: designation, department, employment-type, document types, document-templates, holiday-type, salary-component, pay-slip order, branch, insurance-policy, currency, prefix, brand-colors, company-logo, letterhead, handbook, app-config, role/user/sidebar permissions.

APIs partially under `master.js` (components, brand, app-config, letterhead, handbook, insurance, logos, user permissions). Other masters use dedicated route files (`department.js`, `designation.js`, `shift.js`, …).

---

### 4.8 Assets / Project / Expense / Performance

| Module | HR routes (permKeys) | Portal routes | Backend route files |
|--------|----------------------|---------------|---------------------|
| Assets | `assets/*` (`asset.*`) | `/employee-portal/assets` | `asset.js` |
| Project | `project/*` (`proj.*`, `ptContext: hr`) | timesheet, `projects/:id` (`ptContext: portal`) | `project.js` |
| Expense | `expense/*` (`exp.*`) | `/employee-portal/expenses` | `expense.js` |
| Performance | `performance/*` (`perf.*`, `pmContext: hr`) | performance + review (`pmContext: portal`) | `performance.js` |

**Detailed claim/approval state machines:** **Not verified** beyond route/model file existence (`expense_*`, `pm_*`, `as_*`, `pt_*` models synced in `server.js` with `alter: false`).

---

### 4.9 Reports, AI Insights, Tracking

- Reports: `/layout/reports/*` with `rep.*` permKeys; backend `report.js` exists.
- AI Insights: `/layout/ai-insights/*` with `ai.*` permKeys.
- Tracking: `/layout/tracking`, `/layout/tracking/live` — **no `permKey`** (still behind `AuthGuard` on `/layout`). App tracking APIs under `app.js`.

---

### 4.10 Employee Portal

OTP: `POST /employee-portal/send-otp`, `POST /employee-portal/verify-otp` (`employeePortal.js`).  
Self-service screens listed in §5. Many operational APIs are on `app.js` with `AppAdmin` (employee identity).

---

### 4.11 Recruitment & Interviewer

- Recruitment routes + `rec.*` permKeys in `recruitment.routes.ts`.
- Interviewer routes under `/interview/*` (dashboard, interviews, candidates, feedback, calendar).
- Auth helpers: `POST /send-otp`, `POST /verify-otp-login` (`web.js`).
- Additional API detail: `frontend/docs/recruitment-api-contract.md` exists (secondary reference; prefer source routes).

---

### 4.12 Superadmin

Routes under `/superadmin/*` including companies, plans, landing, contact-inquiries, users, and AI agent sub-routes (`ai-agent/dashboard|crm|config|knowledge|leads|demos|handoffs|conversations|analytics`). Backend: `superadmin.js`, `aiAgent.js`.

---

## 5. Complete Module-wise Screen Inventory

> Verified from route config files. **Expected behaviour** = what the route is for; deep UI behaviour inside each component file is **Not verified** unless noted.

### 5.0 Surfaces

| Surface | Base | Route file |
|---------|------|------------|
| HR | `/layout` | `layout.routes.ts` |
| Portal | `/employee-portal` | `employee-portal.routes.ts` |
| Recruitment | `/recruitment` | `recruitment.routes.ts` |
| Interview | `/interview` | `interviewer.routes.ts` |
| Superadmin | `/superadmin` | `superadmin.routes.ts` |

### 5.1 HR console (`/layout/...`)

| Module | Path | permKey | Purpose / expected |
|--------|------|---------|-------------------|
| Dashboard | `dashboard` | `dashboard` | HR dashboard |
| Notifications | `notifications` | _(none)_ | Notifications UI |
| Emp list | `employee/list` | `emp-mgmt` | Employee directory |
| Emp documents | `employee/documents` | `emp-mgmt` | Documents overview |
| All letters | `employee/all-letters` | `emp-mgmt.letters` | Generated letters list |
| Generate letter | `employee/generate-letter` | `emp-mgmt.letters` | Fill/save/print letters |
| Insurance | `employee/insurance` | `emp-mgmt.insurance` | Insurance overview |
| Joining | `employee/joining` | `emp-mgmt.add` | Joining flow |
| Add employee + tabs | `employee/add` + children | `emp-mgmt.add` | Multi-step profile (qual, personal, exp, skills, salary, docs, bank, assign-leave, salary-setup, nda, service-agreement, appointment-letter, offer-letter) |
| HR apply leave | `employee/apply-leave` | `emp-mgmt.leave` | Apply leave for employee |
| Shift | `attendance/shift` | `att.shift` | Shift master |
| Week-off roster | `attendance/week-off-roster` | `att.shift` | Employee week-off roster |
| Date-wise | `attendance/date-wise-attendance` | `att.datewise` | Date-wise attendance |
| Holiday | `attendance/holiday` | `att.holiday` | Holidays |
| Logs | `attendance/logs` | `att.logs` | Attendance logs |
| Leaves | `attendance/leaves` | `att.leaves` | Leave applications HR |
| Leave ledger | `attendance/leave-ledger` | `att.leaveLedger` | Leave ledger |
| Upload | `attendance/upload-attendance` | `att.upload` | Bulk upload |
| Regularize | `attendance/regularize` | `att.regularize` | Regularization admin |
| Weekend list | `attendance/weekend-emp-list` | `att.weekend` | Weekend employees |
| Comp-off | `attendance/add-comp-off` | `att.compoff` | Manual comp-off |
| Contractual | `attendance/contractual-approval` | `att.contractual` | Contractual approvals |
| AI face | `attendance/ai-face` | `att.aiFace` | AI face dashboard |
| Cameras | `attendance/camera-management` | `att.aiCameras` | Camera management |
| Face enroll | `attendance/face-enrollment` | `att.aiEnroll` | Face enrollment |
| Recognition logs | `attendance/recognition-logs` | `att.aiLogs` | Recognition logs |
| Att salary master | `attendance/salary-master` | `set.attmaster` | Attendance salary settings |
| Generate salary | `payroll/full-time` | `pay.generate` | Generate full-time salary |
| Generated salary | `payroll/generated-salary` | `pay.list` | Generated list |
| Deduction summary | `payroll/deduction-summary` | `pay.deduction` | Deductions |
| Reimbursement | `payroll/reimbursement` | `pay.reimburse` | Reimbursement admin |
| Appraisal | `payroll/employee-appraisal` | `pay.appraisal` | Appraisal |
| Appraisal list | `payroll/appraisal-list` | `pay.appraisalList` | Appraisal list |
| Arrear | `payroll/arrear-management` | `pay.arrear` | Arrears |
| Assets | `assets/dashboard\|inventory\|categories\|clearance\|scan/:token\|:id` | `asset.*` | Asset module |
| Projects | `project/projects`, `:id`, `clients`, `timesheets`, `reports` | `proj.*` | Projects/timesheets |
| Expense | `expense/dashboard\|claims\|policies` | `exp.*` | Expenses |
| Performance | `performance/dashboard\|cycles\|reviews\|review/:id\|history` | `perf.*` | Performance |
| Reports | `reports/employee\|payroll\|salary-register\|attendance\|tracking-report` | `rep.*` | Reports |
| AI insights | `ai-insights/attendance\|payroll\|leave\|performance\|attrition\|recruitment` | `ai.*` | AI insight screens |
| Tracking | `tracking`, `tracking/live` | _(none)_ | Tracking UIs |
| Masters | `master/designation\|department\|employment-type\|documents\|document-templates\|holiday-type\|salary-component\|pay-slip\|branch\|insurance-policy` | `master.*` | Masters |
| Settings | `master/currency\|prefix\|brand-colors\|company-logo\|letterhead\|handbook\|app-config\|role-permission\|user-permission\|user-access` | `set.*` | Settings/permissions |

### 5.2 Employee portal

| Path | Purpose |
|------|---------|
| `dashboard` | Portal home |
| `attendance` | Own attendance |
| `leave` | Own leave |
| `salary` | Own salary/payslips |
| `holidays` | Holidays |
| `profile` | Profile |
| `reports` | Self reports |
| `regularization` | Request regularization |
| `reimbursement` | Submit reimbursements |
| `documents` | Own documents |
| `handbook` | Handbook |
| `insurance-policy` | Company insurance policy |
| `e-insurance-card` | E-insurance card |
| `assets` | Assigned assets |
| `timesheet` | Time entry |
| `projects/:id` | Project detail (`ptContext: portal`) |
| `expenses` | Expense claims |
| `performance`, `performance/review/:id` | Reviews (`pmContext: portal`) |
| `notifications` | Notifications |

### 5.3 Recruitment (`rec.*` permKeys)

`recruitment-dashboard`, `jobs/job-requirement`, `jobs/posting-sourcing`, `application-list`, `offered-candidate-list`, `offers/offer-letter`, `user`, `master/interview-round`, `master/round-type`, `master/department`, `master/designation`, plus legacy `department`/`designation` compat routes.

### 5.4 Interviewer

`interviewer-dashboard`, `interviews`, `candidates`, `feedback`, `calendar`.

### 5.5 Superadmin

`dashboard`, `companies`, `companies/:companyId/dashboard`, `plans`, `landing`, `contact-inquiries`, `users`, AI agent subtree listed in §4.12.

---

## 6. Data Models & Status Contracts

### 6.1 `user` (`users.js`)

- Fields: `id` UUID, `tenantId`, `branchId`, `name`, `email` (unique compositeIndex), `password`, `role`, `status`, `token`, `webcamtoken`, `createdBy`, `updatedBy`
- `role`: `admin`|`hr`|`employee`|`superadmin`
- `status`: `active`|`inactive`

### 6.2 `user_permission` / table `user_permissions`

- `userId` unique, `tenantId`, `permissions` TEXT('long'), timestamps

### 6.3 `empPersonal` (selected verified fields)

- `gender` ENUM Male/Female/Other
- `martialStatus` ENUM Single/Married/Divorced/Separated/Widowed
- `bloodGroup` ENUM A+/A-/…/O-
- `emp_status` default `"pending"` (type not ENUM in grep — string default)
- `status` ENUM active/inactive default active
- Also: branchIds, week_off_days, shift_id, tokens, contractual flags, profileImageHash (see model file for full list)

### 6.4 `leave_application`

- Status ENUM: pending, recommended, approved, rejected, escalate, self_declined
- Duration ENUM: full, first_half, second_half, short_leave
- Fields: employeeId, leaveTypeId, compOffId, fromDate, toDate, days, reason, approverId, recommendedId, canceledId, appliedOn, tenantId, createdBy, updatedBy, branchId

### 6.5 `leave_balance`

- totalAssigned, usedLeaves, carryForwarded, remainingLeaves, prevremainingLeaves, prevusedLeaves, year, month, employeeId, leaveTypeId, tenantId, branchId

### 6.5b `leave_master` (verified — `leaveMaster.js`)

- Fields include: `leaveName`, `leaveCode`, `isPaid` (default true), `allowedPerYear`, `carryForward`, `maxCarryForward` (default 0), `enCashable` (default false), `requiresApproval` (default true), `applyBeforeDays` (default 0), `description`, tenant/branch, createdBy/updatedBy
- **ENUM:** `genderRestriction` `'male'|'female'|'all'` (default `'all'`)

### 6.6 `salarydoc`

- year, month, amounts/cheque fields (see model), `status` active|inactive

### 6.7 `document_templates`

- tenantId, branchId, branchIds (JSONB; null/[] = all branches per comment), name, category, bodyHtml, letterheadBlank, topPaddingMm, letterheadPages, letterheadHeaderMm, letterheadFooterMm, pageSize, defaultFontFamily/Size, headerFooter JSONB, includeSalaryAnnexure, status active|inactive

### 6.8 `generated_documents`

- tenantId, branchId, employeeId, templateId, templateName, filledHtml, dataSnapshot JSON, createdBy

### 6.9 `attendance`

- Key fields (verified): `tenantId`, `branchId`, `empType`, `shift_id`, `employeeId`, `ip_address` (required), `date`/`month`/`year`, check-in/out times, lat/long, check-in/out images, `is_present` (default false), `is_comp_off_approve` (default false). **No ENUMs in model file.**

### 6.9b Org masters (verified)

| Model define | Notable fields / enums |
|--------------|------------------------|
| `tenant` | companyName, companyCode (unique), logos/letterhead/handbook/insurancePolicy, `plan` default `'basic'`, `brandColors` JSONB, `status` active\|inactive |
| `branch` | name, description, latitude, longitude, range, image, `status` active\|inactive |
| `department` | name, tenantId, branchId, `status` active\|inactive |
| `designation` | name, `department` UUID FK → departments (CASCADE), `status` active\|inactive |
| `shift` | `shift` ENUM Day/Night/Afternoon/General; `day_of_week` Mon–Sun; `startTime`/`endTime`/`workingHours`; `is_week_off` default false; `status` active\|inactive |

### 6.10 Other module tables

Models exist for assets (`as_*`), expense (`expense_*`), projects (`pt_*`), performance (`pm_*`), AI face/cameras, AI agent (`ai_agent_*`), etc. They are registered for `sync({ alter: false })` in `server.js`. **Per-field contracts for those modules: Not verified in this pass.**

**Table name note:** Only `user_permissions` sets explicit `tableName`. Others rely on Sequelize pluralization; runtime describe references seen in code include `"empPersonals"`, `"tenants"` — treat physical names as environment-dependent unless `tableName` is set.

---

## 7. API Contracts (verified routes)

> All also available under `/api` prefix. Most HR routes use `Admin`. Employee app/portal uses `AppAdmin`.

### 7.1 Auth — `web.js`

| Method | Path | Middleware |
|--------|------|------------|
| POST | `/login` | — |
| POST | `/update-password` | — |
| POST | `/app-login` | — |
| GET | `/check-token` | — |
| POST | `/verify-otp` | — |
| POST | `/AIlogin` | — |
| POST | `/logout` | Admin |
| POST | `/app-logout` | AppAdmin |
| POST | `/snap-to-roads` | Admin |
| POST | `/company-register` | logo upload |
| POST | `/send-otp` | interviewer login |
| POST | `/verify-otp-login` | interviewer verify |

### 7.2 Employees — `empPer.js`

POST: `/createEmp`, `/RegisterAppEmp`, `/check-tenant`, `/getEmp`, `/getEmpForwebcam` (WebcamAdmin), `/updateEmp`, `/deleteEmp`, `/uploadImage`, `/getUploadImage`, `/get-emp-list`, `/get-ai-emp-list` (WebcamAdmin), `/app-emp-list`, `/approve-all-pending-emp`, `/checkEmpByMobile`, `/assign-branches`

### 7.3 Attendance — `attendance.js`

POST: `/attendance-setting`, `/get-attendance-setting`, `/update-attendance-setting`, `/get-emp-attendance`, `/get-late-attendance`, `/get-weekend-attendance`, `/get-date-wise-attendance`, `/get-attendance-year`, `/add-attendance`, `/upload-attendance`, `/upload-leave`, `/download`, `/update-attendance`, `/bulk-update-attendance`, `/update-emp-attendance`, `/delete-attendance`, holiday CRUD, reimbursement CRUD/status, `/create-manually-comp-off`, `/list-manually-comp-off`, `/contractual-attendance-list`, `/contractual-approve`  
GET: `/contractual-employees`

### 7.4 Leave — `leave.js`

POST: `/create-leave`, `/get-leaves`, `/update-leaves`, `/delete-leaves`, `/assign-leave`, `/update-assign-leave`, `/delete-assign-leave`, `/get-leave-type-dd`, `/get-leave-by-emp`, `/get-leave-ledger`, `/apply-leave`, `/update-applied-leave`, `/update-apply-leave-status`, `/get-applied-leaves`, `/generate-comp-off-leave`, `/approve-comp-off-leave`

### 7.5 Salary — `salary.js`

POST: `/calculate-attendance`, `/calculate-salary-component`, `/employee-monthly-leave-attendance-details`, `/generate-Salary`, `/generate-Salary-list`, `/revert-Salary`, `/setup-salary`, `/update-salary`, `/get-active-salary-component`, `/getComponentDD`, `/getBillDetails`, `/SubmitSalaryDoc`

### 7.6 Master — `master.js`

POST: component CRUD, brand colors get/save, app-config get/save, letterhead get/upload, handbook get/upload, insurance policy get/upload, tenant users + user-permission CRUD, company profile get/update, company logo get/upload/remove, `/get-app-company-logo` (AppAdmin)

### 7.7 Document templates — `documentTemplate.js`

POST (all Admin): `/hr-template-variables`, `/hr-template-create`, `/hr-template-update`, `/hr-template-list`, `/hr-template-get`, `/hr-template-delete`, `/hr-template-preview`, `/hr-template-save-generated`, `/hr-template-generated-list`, `/hr-template-generated-get`, `/hr-template-generated-delete`

### 7.7b Free Formatting Document — `freeFormattingDocument.js`

POST (Admin): `/ffd/health`, `/ffd/templates`, `/ffd/templates/list`, `/ffd/templates/get`, `/ffd/templates/delete`, `/ffd/open-editor`, `/ffd/preview-values`, `/ffd/generate`, `/ffd/runs/list`  
GET (Admin): `/ffd/download/:id/:kind`  
Proxy (ticket or Admin): `/ffd/proxy/*` → Python Studio on 127.0.0.1:5050

### 7.8 Employee portal auth — `employeePortal.js`

POST: `/employee-portal/send-otp`, `/employee-portal/verify-otp`

### 7.9 App / portal operations — `app.js` (sample verified)

AppAdmin: employee details, app config, daily/monthly attendance, team attendance, apply/update leaves, leave lists, holidays, bills, notifications, regularization create/list, track location*, `/mark-attendance`, reimbursements, letter docs/signatures/PDFs, handbook, insurance policy, …  
Also some Admin routes for pending regularize list / update-status.

### 7.10 Other route files present (contracts not fully expanded here)

`emp.js`, `shift.js`, `department.js`, `designation.js`, `weekOff.js`, `aiFace.js`, `asset.js`, `expense.js`, `project.js`, `performance.js`, `appraisal.js`, `arrear.js`, `report.js`, `job.js`, `candidate.js`, `interview.js`, `letter_data.js`, `employeeInsurance.js`, `superadmin.js`, `aiAgent.js`, `public.js`, `api.js`, `audit.js`, country/bank/document/workExp/basic/allowance/deduction, and dated backup `app_6_10_2026.js`.

**Full path listing for every file:** Not verified in this single document pass beyond files listed above — open the specific `routes/*.js` before changing.

---

## 8. Protected Rules (“Do Not Break”)

Change only with **explicit human approval** and regression tests.

### 8.1 Access control

1. Keep `AuthGuard` on `/layout` and `PermissionGuard` + matching `permKey` on protected children (`layout.routes.ts` comment: sidebar-off ≡ route-blocked).
2. Do not rename `permKey` strings without migrating stored permission configs / `user_permissions`.
3. Remember: `PermissionService.can` **allows unknown keys**.
4. Backend: preserve token-equality checks (single-session behaviour) in `Admin` / `AppAdmin` / `WebcamAdmin` / `SuperAdmin`.
5. Preserve tenant scoping via `req.users.tenantId` patterns in controllers (**controller-level audit Not verified for every handler**).

### 8.2 Leave sandwich / LOP (`helper.js`) — verified

**`Helper.applySandwichRule`:**
1. Caller must pass holidays + shift week-offs — **do not hardcode Sat/Sun**.
2. Non-working day between qualifying sides can insert sandwich day (`isSandwich: true`, `days: 1`).
3. Side lookup requires `isAbsentAnchor` and not half-day; comments: approved leave / half-day / punch are not absent sides.
4. Status: absent-anchor involvement → `"pending"`; both sides `"approved"` → `"approved"`; either `"recommended"` → `"recommended"`; else `"pending"`.
5. `leavestatus`: `"approved"` only if sandwich status approved; else `"unpaid"`.
6. Half-day (`first_half`/`second_half`) does not bridge like full-day.

**`Helper.adjustLeaveRecords` (also protected):**
1. Non-approved statuses (pending / rejected / recommended / self_declined) → `leavestatus = "unpaid"`, `isLopLeave = true`.
2. When approved usage exceeds `remainingLeaves`, excess is split into unpaid (`isBalanceExceededUnpaid: true`).
3. Sandwich / absent anchors skipped in a final unpaid fallback path (see helper around that block before editing).
4. Preserve `leave_application` status & duration enums and `leave_master.genderRestriction`.

### 8.3 Attendance / payroll

1. Do not silently change `/calculate-attendance`, `/calculate-salary-component`, `/generate-Salary`, `/revert-Salary` without approval and finance QA.
2. Preserve dual client surfaces: HR Admin APIs vs AppAdmin `/mark-attendance` and portal.

### 8.4 Document templates

1. Preserve `hr-template-*` API shapes and `bodyHtml` / `filledHtml` storage.
2. Preserve `.hr-tb-*` structure expected by editor/print CSS.
3. `branchIds` null/[] means all branches (model comment).
4. Free Formatting Document is a **separate** stack (`ffd_*` tables + Python Studio). Do not store DOCX mappings in `document_templates.bodyHtml`. Do not expose `127.0.0.1:5050` to browsers.

---

### 8.5 Database sync

1. `server.js` uses `sync({ alter: false })` intentionally — comment warns `alter: true` exhausts Postgres locks (53200). **Do not re-enable alter:true casually.**

---

## 9. Backward Compatibility & Update Protocol

### 9.1 Compatibility rules

1. Prefer **additive** API fields and optional model columns with defaults.
2. Do not rename/remove enum values used by UI (`leave_application.status`, duration types, `users.role`, active/inactive statuses) without migration + dual support.
3. Keep dual mount `/api` + `/` and frontend `apiUrl` trailing `/api/` convention.
4. Keep mobile/portal `AppAdmin` routes working when changing leave/attendance.
5. Keep stored template HTML renderable after Quill/editor changes.
6. Keep permission keys stable or migrate `user_permissions` + localStorage role maps.

### 9.2 Before changing existing code

| Step | Required action |
|------|-----------------|
| 1 | List files, endpoints, tables touched |
| 2 | State impact on HR UI, portal, mobile app, payroll, letters |
| 3 | Flag any §8 protected rule involvement → get explicit approval |
| 4 | Prefer feature flags / optional params |
| 5 | Test: login+perm deny, one attendance punch path, one leave approve path, one salary generate/list path if touched, letter preview if templates touched |
| 6 | Update **this `PROJECT_CONTEXT.md`** with verified deltas only |
| 7 | Commit only when the user asks |

### 9.3 Safe checklist

- [ ] Tenant/branch behaviour preserved  
- [ ] permKeys unchanged or migrated  
- [ ] Leave enums + sandwich behaviour preserved  
- [ ] Admin vs AppAdmin middleware still correct  
- [ ] Salary calculate/generate/revert untouched or approved  
- [ ] Template HTML / hr-tb classes preserved  
- [ ] No `alter: true` sync without approval  
- [ ] `PROJECT_CONTEXT.md` updated with verified facts only  

---

## 10. Open / Not verified items

Mark these before relying on them in code changes:

| Item | Status |
|------|--------|
| Exact PostgreSQL physical table names for every Sequelize model | Partially verified: only `user_permissions` has explicit `tableName`; others pluralized (e.g. describe refs `empPersonals`, `tenants`) |
| Full payroll arithmetic beyond leave helpers | Not verified |
| Every call site / order of `applySandwichRule` vs `adjustLeaveRecords` in salary/attendance controllers | Not verified — re-read callers before changing |
| Overnight punch grace exact minutes in all code paths | Not verified (exists in app/salary controllers — re-read before change) |
| Every expense/performance/asset/project status enum | Not verified |
| Every route in all 41 route files | Partially verified (core HR listed; others by filename only) |
| Recruitment/interview end-to-end status machines | Not verified (see also `frontend/docs/recruitment-api-contract.md`) |
| AI agent WhatsApp webhook full contract | Not verified beyond route/model presence |
| Production nginx / deployment topology | Not verified (inferred from dual mount comments only) |
| Full `DEFAULT_PERMISSIONS` matrix contents inside `permission.service.ts` | Not verified line-by-line (version `v13` confirmed; open file before editing defaults) |

---

## Appendix A — Backend route files on disk

`allowance.js`, `aiAgent.js`, `aiFace.js`, `api.js`, `app.js`, `app_6_10_2026.js`, `appraisal.js`, `arrear.js`, `asset.js`, `attendance.js`, `audit.js`, `bank.js`, `basic.js`, `candidate.js`, `country.js`, `deduction.js`, `department.js`, `designation.js`, `document.js`, `documentTemplate.js`, `documentType.js`, `emp.js`, `empPer.js`, `employeeInsurance.js`, `employeePortal.js`, `expense.js`, `interview.js`, `job.js`, `leave.js`, `letter_data.js`, `master.js`, `performance.js`, `project.js`, `public.js`, `report.js`, `salary.js`, `shift.js`, `superadmin.js`, `web.js`, `weekOff.js`, `workExp.js`.

---

## Appendix B — Frontend environment keys (names only)

Verified key names in `environment.ts`: `production`, `apiUrl`, `python_apiUrl`, `chatApiUrl`, `websitechatApiUrl`, `transcribeApiUrl`, `aiHrmsApiUrl`, `firebase` (object). **Do not commit new secrets; treat values as environment-specific.**

---

*End of PROJECT_CONTEXT.md. Prefer source files over memory. If not verified here, open the code before changing it.*
