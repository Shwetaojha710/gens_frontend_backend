# GENS HRMS — Module functionalities and expected behaviour

> **What this file is.** A module-wise list of functionality that exists in this repo today, and the behaviour a user should see when they use it.  
> **What it is not.** It is not a wishlist. Where the code does something surprising, that coded outcome is the expected behaviour, and the gap is called out.  
> **Date:** 16 December 2026  
> **Audience:** product, QA, and developers who need “what should happen” without opening every controller.

Companion references (do not treat them as higher authority than the source):

| File | Use it for |
|------|------------|
| `PROJECT_CONTEXT.md` | Stack, guards, screen inventory, protected rules |
| `docs/gens-ai-knowledge-base/BUSINESS_RULES.md` | Rule IDs and source line areas |
| `docs/gens-ai-knowledge-base/COMPLETE_MODULE_CATALOG.md` | Models, APIs, limitations |
| `docs/gens-ai-knowledge-base/API_CATALOG.md` | Endpoint list |

**Evidence used for this file**

- Frontend routes re-read: `app.routes.ts`, `layout.routes.ts`, `employee-portal.routes.ts`, `recruitment.routes.ts`, `interviewer.routes.ts`, `superadmin.routes.ts`, `marketing.routes.ts`.
- Permission cache version re-read: `PERM_VERSION = 'v13'` in `frontend/src/app/services/permission.service.ts`.
- Behaviour statements below follow the as-implemented rules already traced in `BUSINESS_RULES.md` (controllers and helpers). They were not all re-audited line-by-line in this pass. If a statement and the code disagree, **the code wins** — update this file.

**How to read a row.** “Expected behaviour” is the outcome after a successful, permitted action. Failures usually come back as HTTP 200 with `status: false`; clients must read `status`, not only the HTTP code. Dates and “today” are Asia/Kolkata (`+05:30`), except the mobile punch date edge noted under Attendance.

---

## Surfaces

| Surface | Base path | Who | Guard |
|---------|-----------|-----|--------|
| Marketing site | `/Home`, `/features`, `/pricing`, … | Public | None |
| HR console | `/layout/*` | Admin, HR, and other web users who hold a `users` token | `AuthGuard` + `PermissionGuard` (`permKey`) |
| Employee portal | `/employee-portal/*` | Employees | `employeePortalGuard` (OTP → `webToken`) |
| Recruitment | `/recruitment/*` | Recruiters / HR | `PermissionGuard` (`rec.*`) |
| Interviewer | `/interview/*` | Panel interviewers | Panel OTP / panel token |
| Public job apply | `/:slug` | Candidates | `CandidateRouteGuard` |
| Superadmin | `/superadmin/*` | Platform operator | `SuperadminGuard` |

**Access behaviour that applies everywhere**

- HR routes with a `permKey` open only if `PermissionService.can` allows that key for the user’s role. User-specific permissions override the role matrix. An **unknown** key is **allowed**.
- The role matrix lives in the browser (`localStorage`, version `v13`) plus `user_permissions` overrides. Most HR modules are **not** re-checked on the server. Expense, assets, performance, and projects **do** re-check `admin | hr | superadmin` on their HR endpoints.
- Web login stores one token on the user row. A new login replaces it, so the previous web session stops working.
- Data is tenant-scoped by `tenantId` on the logged-in user. The active branch for HR web calls comes from the `branchid` header and is not validated against the user’s branch list.

---

## 1. Public site, plans, and company signup

**Purpose.** Let a prospect read the product, send a contact message, start a paid checkout, or register a company.

| Functionality | Where | Expected behaviour |
|---------------|--------|-------------------|
| Marketing pages | `/Home`, `/features`, `/solutions`, `/industries`, `/pricing`, `/about`, `/contact`, `/blog`, `/blog/:slug`, `/careers`, `/faqs`, `/terms`, `/privacy` | Pages render without login. |
| Contact form | Marketing contact + `POST /public/contact` | A submission is stored and appears in superadmin Contact inquiries. |
| Plan details | `GET /public/plan/:planId` | Returns safe plan fields for an active plan. |
| Razorpay checkout start | `/check-out`, `POST /public/razorpay/subscription-start` | Creates a Razorpay customer and subscription and returns the checkout key. Yearly plans use `total_count` 10, one-time plans use 1, otherwise 60. Free plans cannot check out. A completed payment is **not** confirmed by a webhook in this backend, and registration does **not** auto-create a subscription. |
| Company self-registration | `/company-reg`, `POST /company-register` | Requires company code, company name, admin email, and password. Duplicate company code or email is rejected (409). On success, one active tenant (`plan: basic`) and one `admin` user are created. No branch, prefix, attendance settings, or subscription row is created. |
| Privacy / delete-account | `/privacy-policy`, `/delete-account` | Public informational screens. |

---

## 2. Authentication and sessions

**Purpose.** Separate sign-in for HR web, mobile app, employee portal, interviewers, webcam/AI, and superadmin.

| Functionality | Who | Expected behaviour |
|---------------|-----|-------------------|
| HR / admin login | Web user | Email + password + **company code** (not the tenant UUID). Tenant must exist and be `active`. Password is compared as SHA-256 hex. Success returns an 8-hour JWT (`token`), a 30-day webcam JWT (`webcamtoken`), tenant info, branches, currency, logos, and `customPermissions`. Both tokens are stored on the user row. |
| Logout | Web / app | Web logout clears the user token. App logout with `source=web` clears only `webToken`; otherwise it clears the mobile token and device token. |
| Token check | Any client | `GET /check-token` reports whether the presented token still matches the stored token. |
| Update password | Public caller of `POST /update-password` | **Current behaviour:** email + new password + company code sets the password and returns a token. There is no old-password or OTP check. Treat this as a known gap, not a feature to copy. |
| Mobile OTP login | Employee app | Mobile number → 4-digit OTP by SMS, valid 5 minutes. Only `emp_status = approved` can finish login. Pending employees get a pending-approval message. The mobile JWT does not expire until logout. |
| Employee portal OTP | Portal | `POST /employee-portal/send-otp` then `verify-otp`. Success stores `webToken` and opens `/employee-portal`. |
| Self-registration (app) | New employee | `POST /RegisterAppEmp` creates the person as `emp_status = pending`. They cannot punch or use the app until HR approves them. |
| AI / webcam login | Face kiosk page | `POST /AIlogin` issues the webcam token used by face screens (`WebcamAdmin` checks `webcamtoken`). |
| Interviewer OTP | Panel user | `POST /send-otp` then `POST /verify-otp-login`. Panel APIs then use the panel-user guard. |
| Superadmin login | Platform operator | Separate screens `/superadmin/login`, forgot-password, reset-password. Login is against the system tenant and role `superadmin` only. |
| Fixed test OTPs | Test mobiles / interviewer | Mobile `8687651183` and the employee-portal test branch use OTP `6669` without a real SMS. Interviewer login uses fixed OTP `1234`. These are current code paths. |

---

## 3. Organisation masters

**Purpose.** Reference data every other module reads: branches, departments, designations, employment types, prefixes, currencies, holiday types, document types, salary component order.

**Screens (HR):** `/layout/master/branch`, `department`, `designation`, `employment-type`, `documents`, `holiday-type`, `salary-component`, `pay-slip`, `currency`, `prefix`.

| Functionality | Expected behaviour |
|---------------|-------------------|
| Branch create / edit | Stores name, description, image, GPS latitude/longitude, and geofence `range` in metres. `range > 0` is what later blocks an out-of-range mobile punch. Status is `active` or `inactive`. |
| Copy branch masters | `copy-branch-master-data` clones master rows onto another branch. |
| Department | CRUD scoped to tenant and branch. Deleting a department cascades its designations when the FK is present. |
| Designation | Belongs to one department. Status `active` or `inactive`. |
| Employment type | `duration_type` is `full_paid` or `half_paid`. `half_paid` later halves the CTC used in payroll. |
| Prefix | One active prefix per branch. Employee codes are `prefix` + a zero-padded number (at least 4 digits). Creating an employee fails if the branch has no active prefix. |
| Currency | Tenant currency label for money display. There is no FX conversion. |
| Holiday type | Names holiday categories. A type whose name matches “restricted” makes those holidays Restricted Holidays (not free paid days). |
| Document types | Types employees can upload (ID proof, etc.). |
| Salary component master | Components with value type `fixed`, `percentage`, `basic_dependent`, or `is_special`, and component type `payable`, `deductible`, or `reimbursable`. |
| Pay-slip order | Controls the order of heads on the payslip. |
| Country / state / city | Reference dropdowns for addresses (country routes). |

---

## 4. Company settings, branding, and permissions

**Screens:** `/layout/master/brand-colors`, `company-logo`, `letterhead`, `handbook`, `app-config`, `insurance-policy`, `role-permission`, `user-permission`, `user-access`.

| Functionality | Expected behaviour |
|---------------|-------------------|
| Brand colours | Saved on the tenant and applied to the HR shell. |
| Company logo | Light and dark logos can be uploaded or removed. Portal and login use the stored URLs. |
| Letterhead | Uploaded file is the letterhead used when letters/PDFs are generated. |
| Handbook | Uploaded file is what employees open under portal Handbook. |
| Insurance policy file | Company-level policy file. Employees open it under portal Insurance policy. This is separate from per-employee insurance documents. |
| Company profile | Name and address update on the tenant. |
| App config | Per-branch mobile settings (for example photo quality). If the branch has no row, the default branch id `00000000-0000-0000-0000-000000000000` is the fallback. |
| Role permissions | Edits which roles see which sidebar modules. Keys must stay aligned with route `permKey`s. Saving bumps the client matrix; a version mismatch (`v13`) clears the old cache and reloads defaults. |
| User permissions | One override row per user in `user_permissions`. On the next login it is returned as `customPermissions` and wins over the role matrix. Delete removes the override. |
| Sidebar access | Same permission keys, used to show or hide the menu. Hiding a menu item is also supposed to block the route (`PermissionGuard`). |

---

## 5. Employee management

**Purpose.** System of record for people. Attendance, leave, and payroll all read this record.

**Screens:** `/layout/employee/list`, `documents`, `insurance`, `joining`, `add` (tabs below), `apply-leave`. Pending approvals also exist at `/pending-emp-list`.

**Add / edit tabs:** qualification, personal, experience, skills, salary, documents, bank details, assign leave, salary setup, NDA, service agreement, appointment letter, offer letter.

| Functionality | Expected behaviour |
|---------------|-------------------|
| Create employee (HR) | Requires the usual identity and job fields (name, mobile, email, branch, joining date, department, designation, employment type). Code is generated from the branch prefix (tenant-wide max + 1, up to 20 retries). Duplicate code in the tenant is rejected. Duplicate mobile or email in the same branch is rejected (rejected people are ignored). A pending self-registration with the same mobile or email returns 409. HR-created people are saved as `emp_status = approved`. Date of birth is parsed as `dd/mm/yyyy`. |
| Seat limit | If the tenant has an active subscription with a non-null `seats` and `endsAt` still in the future, active employees cannot exceed `seats`. No subscription row means **no limit**. |
| Self-register then approve | App registration stays `pending`. HR approves or rejects from the pending list / update. Approval generates `empCode` if it is blank and again rejects a branch mobile duplicate. Bulk approve is `POST /approve-all-pending-emp`. |
| List / search | Employee directory is tenant- and branch-scoped. AI enrolment list and the mobile employee list are separate endpoints. |
| Profile image | Upload stores the image and a hash used later by face enrolment. |
| Multi-branch access | `branchIds` lets a person work across branches. `assign-branches` edits that list. Team views on mobile use it. |
| Active / inactive and exit | `status` is `active` or `inactive`. `exitDate` marks leaving. Payroll counts days after `exitDate` as absent (“Left Employee”). There is no separate offboarding wizard; the relieving letter is blocked while assets are still allocated. |
| Work experience, bank, documents | Separate saves per tab. Document uploads must match a document type. |
| Insurance documents | Only types `e_insurance_card` and `insurance_policy` on the employee. |
| Contractual flag | `isContractual` and `hourlyRate` can be stored. Hourly rate is **not** used by payroll. Contractual day approval is a separate attendance screen and also does not change pay. |
| Shift and week-off on the person | `shift_id` stores the **shift name** (short text), not a shift UUID. `week_off_days` is a list of weekday names and is the second priority when resolving a week-off. |
| Delete employee | Hard delete. It manually removes attendance, bills, bill lines, leave applications, salary basics, allowances, bank, documents, and leave balances. It does **not** remove deductions, comp-off, assets, performance, projects, expenses, face data, or location logs. |
| Hire from recruitment | **Not implemented.** An offered candidate is not turned into an employee. HR creates the employee by hand. |

**Letters on the employee profile** (NDA, appointment, offer, service agreement) are filled here and generated as PDFs. See §17. Relieving is blocked by open assets.

---

## 6. Attendance

**Purpose.** Record who was present, correct mistakes, and feed leave and payroll.

**Screens:** shift, week-off roster, date-wise attendance, holiday, logs, upload, regularize, weekend employees, manual comp-off, contractual approval, attendance salary master (`set.attmaster`).

| Functionality | Expected behaviour |
|---------------|-------------------|
| Attendance settings | One row per tenant + branch. `graceMinutes` (default 15) = minutes after shift start before a punch is late. `lateAllowanceMin` (default 3) = **how many late days in the month still count as a full day** (it is a count, not minutes). `halfDayThreshold` (default 45) = minutes late after which the day is a half day. `halfdayToAbsentMin` (default 4) = **minimum hours worked**; below that the day is absent. Create and update read different body field names for the half-day threshold (`lateToHalfdayMin` on create, `halfDayThreshold` on update). Payroll throws if this row is missing. |
| Shift master | One row per shift name per weekday. Shift kind is Day, Night, Afternoon, or General. Each row has start, end, working hours, and `is_week_off`. A duplicate shift name is rejected. Employees point at the shift by name. |
| Week-off resolution | For a given employee and date, in order: (1) roster cell `WO` = off, `WORKING` = working even if the shift says off; (2) the employee’s `week_off_days`; (3) the shift’s `is_week_off` for that weekday. Do not assume Saturday/Sunday. |
| Week-off roster | HR lists, saves, deletes, or uploads roster rows per employee and date. |
| Holiday calendar | Holiday name, date, type, status per branch. A non-restricted active holiday with no punch counts as a **full paid day** in payroll. A restricted holiday is **not** a free day; it can only be taken as restricted leave. |
| Mobile punch | Allowed only when `isofflineAtt` is true; otherwise 403. If the branch `range > 0` and the employee is not a location-tracked field user, the punch must fall inside that geofence (metres, haversine). First punch of the day is check-in. Every later punch overwrites check-out. Shift-window blocking (`isofflineAllTimeAtt`) is not enforced. A punch between 00:00 and 05:30 IST can be stored on the **previous calendar date** because the date is taken from UTC. |
| Shared punch helper | HR manual punch, portal punch, and AI face all call `recordAttendancePunch`. One attendance row per employee + date + tenant + branch. Requires tenant, branch, datetime, and IP. No geofence and no minimum gap inside this helper. An exit event with no prior check-in stores in and out as now. |
| Date-wise / logs / late / weekend lists | Date-wise shows the day’s grid. Logs show punch history. Late report = check-in minus (shift start + grace); week-off days are skipped. Weekend list shows people who worked a week-off. |
| Manual add / edit / bulk edit / delete | HR can write or remove attendance rows. Audited as attendance create/update/delete. |
| Bulk upload | Excel/CSV upload of attendance, plus a template download. The literals `WEEK_OFF` / `WO` in check-in are markers, not real punches, and payroll ignores them as punches. Leave can also be bulk-uploaded. |
| Regularisation | Employee requests corrected in/out for a date. HR approves or rejects. The request keeps the original in/out so a rejection or reversal can restore them. Who may approve, beyond “has an Admin token”, is not restricted in code. |
| Manual comp-off | Past dates only. Can target all employees. Expiry is **+3 months**. Starts `pending`. A duplicate employee+date is rejected. |
| Weekend comp-off credit | See Leave §8. Needs leave code `002`. |
| Contractual day approval | Lists contractual employees, compares punched hours with shift working hours (default 8), and stores approved or rejected. **Payroll ignores this decision and ignores `hourlyRate`.** |
| Dashboard working days | The HR dashboard’s “working days” count treats Saturday and Sunday as off and **ignores** the week-off resolver. Payroll does not. Numbers will disagree for non-Sat/Sun week-offs. |

---

## 7. AI face attendance

**Purpose.** Enrol faces and turn camera recognition into the same attendance punch as a mobile check-in.

**Screens:** `/layout/attendance/ai-face`, `camera-management`, `face-enrollment`, `recognition-logs`.

The recognition engine is an external service (`AI_FACE_SERVICE_URL`, default `http://127.0.0.1:8090`). It is not in this repo. Tables are created by `scripts/create-ai-face-tables.js`, not by server startup.

| Functionality | Expected behaviour |
|---------------|-------------------|
| Enrol | HR sends one or more images for an employee. The service returns embeddings. Each embedding is compared with existing ones using `matchThreshold`. A duplicate face is rejected. Embeddings are stored as binary. |
| Deactivate / list | An employee’s embeddings can be turned off. Enrolled list shows who has a face on file. |
| Processing config | Per tenant+branch. Defaults: match threshold 0.48, min face size 35, 2.5 fps, 30-second dedupe, 640 detection size, model `buffalo_l`, retention 90 days. Older stricter defaults are rewritten to these values when config is loaded. |
| Cameras | CRUD of cameras. RTSP URLs are stored encrypted. Test, preview, start, and stop call the external service. |
| Recognition punch | The service calls `POST /ai-face/internal/punch` with header `x-ai-service-key`. That call always records a punch (check-out keeps moving). A repeat inside `dedupeSeconds` is logged as `duplicate_skipped` but attendance is still updated. Unknown faces are logged via `/ai-face/internal/unknown`. |
| Dashboard and logs | Dashboard summarises recognition health. Logs list matched, skipped, and unknown events. |

---

## 8. Leave

**Purpose.** Define leave types, give balances, accept applications, and decide paid vs unpaid when payroll runs.

**Screens:** HR `/layout/attendance/leaves`, `leave-ledger`, employee apply-leave `/layout/employee/apply-leave`, assign-leave tab on the employee, portal `/employee-portal/leave`, manual comp-off under attendance.

**Statuses:** `pending`, `recommended`, `approved`, `rejected`, `escalate`, `self_declined` (default `pending`).

**Duration:** `full`, `first_half`, `second_half`, `short_leave`.

| Functionality | Expected behaviour |
|---------------|-------------------|
| Leave type master | Stores name, code, paid flag, yearly allowance, carry-forward flags, encashable, gender (`male` / `female` / `all`), requires-approval (default true), apply-before days. **Apply and payroll actually use gender, requires-approval, apply-before days, and the name/code.** Paid, encashable, max carry-forward, yearly allowance, and the generic carry-forward flag are stored and shown, but not used in calculation. |
| Assign balance | One balance row per employee + type + year + month + branch. A second row returns “Already Data Exists”. `remaining = totalAssigned + carryForwarded − usedLeaves`. |
| Apply (HR on behalf, portal, or app) | Type must exist for the tenant and branch. Gender must match the restriction. Start date must be at least `applyBeforeDays` from today. An overlapping application is rejected unless the older one is `self_declined`. **Balance is not checked at apply time** (comp-off on mobile is the exception). If the type does not require approval, status becomes `approved` immediately; otherwise `pending`. |
| Day count | Inclusive dates. Each half-day boundary subtracts 0.5. One full day = 1, one half = 0.5. The **web** apply splits a range that crosses a month boundary into two applications. The **mobile** apply does not. `short_leave` is accepted by the enum; its exact day value is not fully specified in code. |
| Restricted holiday leave | If the code starts with `rh` or the name contains “restricted”, `fromDate` must be an active holiday whose type name matches “restricted”. |
| Recommend / approve / reject / escalate / self-decline | Status is written as sent. Approved stamps the approver, rejected stamps who cancelled, recommended stamps who recommended. Any status can be set from any status. **No balance changes on this step.** |
| Ledger | Computed when opened. There is no stored ledger table. |
| When balance actually moves | Approved paid leave increases `usedLeaves` **when salary is generated**, not when it is approved. Non-approved leave (pending, rejected, recommended, self-declined) is unpaid LOP in payroll. If approved days exceed remaining balance, the extra days are split off as unpaid. |
| Casual leave carry | Only types named `cl` or whose name contains `casual`. Next month’s row gets carry = previous remaining minus CL used, and a monthly credit of **1** during the first 3 months from the joining month, otherwise **2** (2 if joining date is missing). Other types are not carried. Renaming “Casual” breaks this. |
| Comp-off from weekend work | Requires a leave master with code `"002"`. Generating it creates a 1-day comp-off with **60-day** expiry, adds 1 to that month’s 002 balance, and marks the attendance row comp-off approved. Approving an already-pending comp-off adds +1 only if it was not already approved. |
| Using comp-off (mobile) | Needs `approval_status = approved` and `remainingDays` at least the days asked. Mobile apply decrements `usedDays` / `remainingDays` immediately. Expiry is not enforced (the check is commented out). Payroll decrements comp-off **again** when salary is generated. Revert salary does not put those days back. |

**Sandwich rule (payroll, not at apply time).** A non-working day (holiday or resolved week-off) sitting between two qualifying sides becomes an extra leave day of 1. Sides must be full-day anchors; a half-day does not bridge. If either side is an absent day with no approved leave, the sandwich day is unpaid / pending. If both sides are approved, the sandwich day is approved. If either side is recommended, the sandwich day is recommended. Otherwise it stays pending. Restricted-holiday leave is not sandwiched. The client can turn sandwich on or off per employee when generating salary (`applysandwitchleave`).

---

## 9. Payroll, appraisal, and arrears

**Purpose.** Turn the month’s attendance and leave into a payslip, then support increments and back-pay.

**Screens:** `/layout/payroll/full-time` (generate), `generated-salary`, `deduction-summary`, `employee-appraisal`, `appraisal-list`, `arrear-management`. Salary structure is also edited on the employee salary / salary-setup tabs. Employees see slips at `/employee-portal/salary`.

| Functionality | Expected behaviour |
|---------------|-------------------|
| Salary structure | Annual CTC lives on a Basic row (`dependent = CTC`), plus allowance and deduction rows, each with start date, end date, and active/inactive. Special components (`is_special`) are handled apart from the monthly proration. |
| Who enters a payroll run | Skipped if there is no active CTC row, if a bill already exists for that month, or if the employee has no real punch that month. Approved leave with zero punches can therefore be skipped. |
| Per-day rate | `(annual CTC / 12) / number of calendar days in the month`. `half_paid` employment type halves the CTC first. |
| Employment window | Days before `joiningDate` are not in the month. Days after `exitDate` are absent (“Left Employee”). |
| Day classification | Uses the week-off resolver, not Sat/Sun. Order: week-off counts as a full day unless sandwich makes it LOP; no punch or a broken punch follows leave (approved = full/half, anything else = LOP) or a normal holiday (= full day) or else absent; worked hours below `halfdayToAbsentMin` = absent unless approved leave overrides; check-in after shift start + `halfDayThreshold` = half day unless approved leave overrides; check-in after grace = late, and lates within `lateAllowanceMin` still pay as a full day, further lates pay as half; on-time in but out before shift end = half day unless approved leave; otherwise full day. Overnight shifts treat end as the next day. |
| Earned pay | `earned units = full days + 0.5 × half days`. Base = round(earned units × per-day). LOP = round(max(0, employment days − earned units) × per-day). |
| Calculate components | Prorates normal heads by payable days / days in month (and × 0.5 for half-paid). Special heads keep `finalAmount`. **This call also deactivates and recreates deduction rows named “Leave Deduction” and “Penalty”** using amounts the client sends. |
| Generate salary | The server saves the **array the screen sends** (`basePay`, component `pay_amount`, sandwich flag, leave counters). It does not recalculate. One transaction per employee. A month that already has a bill is skipped. Approved arrears for that payout month are marked paid. Audit `SALARY_GENERATE`. |
| Generated list | Lists bills already stored for the period. |
| Revert | Deletes the bill and its lines, deletes next month’s leave-balance row, and restores the previous month’s used/remaining from the stored previous values. It does **not** restore comp-off days and does **not** un-pay arrears. The bill lookup is not tenant-checked. |
| Deduction summary | Shows deduction heads for the period. There is **no PF, ESI, professional tax, or TDS** engine. Any statutory amount has to be a manual deduction component. |
| Payslip document | Bill details and `SubmitSalaryDoc` store a salary document. Employees open their own slips in the portal. |
| Appraisal | Needs a percent ≥ 0 and an effective date. Apply multiplies each payable head by `1 + percent/100` unless that head is in the closed list. Deductions are closed by default. Old rows end the day before the effective date and become inactive; new rows start on the effective date. Previous structure is kept in `employee_old_salary`. A percent that produces a zero increase is refused. Applied appraisals can be listed and updated (rows are versioned again). |
| Arrears | Window is from the effective month through the month before the implementation month. Payout month is the implementation month. Difference = revised salary − what was actually paid. Only a positive difference of at least 1 becomes arrear. Flow: `draft` → submit `pending` → `approved` or `rejected` → `paid` when payroll for the payout month is generated. Branch is required. |
| What payroll does **not** pick up | Expense claims marked “payroll”, asset recovery amounts, timesheet hours, contractual approvals, and `hourlyRate`. Those stay manual. |

---

## 10. Legacy reimbursement

**Purpose.** A simple claim: employee asks, HR decides. This is older than the expense module and shares the `reimbursements` table.

**Screens:** HR `/layout/payroll/reimbursement` (`pay.reimburse`). Portal `/employee-portal/reimbursement`. Mobile app has the same flow.

| Functionality | Expected behaviour |
|---------------|-------------------|
| Submit | Employee (or HR) creates a claim with an integer amount and optional files. Status starts `pending`. |
| Decide | Single step from `pending` or `recommended` to `approved`, `rejected`, or later `paid`. Managers can see team claims on mobile. |
| Payroll | Approving or marking paid does **not** add the amount to a payslip. |

New policy-based claims belong in §11. A legacy row is `kind = legacy`.

---

## 11. Expense claims

**Purpose.** Receipt-based claims with category limits, duplicate checks, and more than one approver.

**Screens:** HR `/layout/expense/dashboard`, `claims`, `policies` (policies are admin and superadmin only). Portal `/employee-portal/expenses`.

| Functionality | Expected behaviour |
|---------------|-------------------|
| Categories and rules | HR defines categories (limits, whether a receipt is required above an amount, block vs flag) and approval rules by amount range and priority. |
| Settings | Default levels (default `manager` then `finance`), finance approver employee ids, whether a flagged item forces an HR level (default yes), and claim prefix (default `EXP`). |
| Upload receipt | Employee uploads a file. OCR (Tesseract) fills `ocrData` with status `done`, `failed`, or `skipped`. |
| Validate and submit | Category must be active. Amount > 0. Date cannot be in the future. Receipt must belong to the employee and not already be on a claim. Over a category limit: `block` rejects, otherwise the item is flagged. Same file hash already claimed is an error. Same category + date + amount is flagged `possible_duplicate`. Same invoice number for the same merchant is flagged `duplicate_invoice`. |
| Claim number | `{prefix}-{YYMM}-{4-digit count}`. Two submits at the same moment can collide. Header amount is rounded to an integer; the claimed amount keeps decimals. |
| Approval chain | Levels tried in order: manager, skip-manager, HR, finance. Category rules match the category subtotal; generic rules match the claim total. Highest priority wins; category-specific wins a tie; levels from every matching category are merged. A level with nobody to approve (no manager, or the manager is the claimant) is skipped. If every level is skipped, the claim is **auto-approved**. |
| Act | Rejection needs a comment and ends the claim. On the portal, manager and skip-manager must be the reporting-line person, finance must be in `financeEmployeeIds`, and the portal cannot act as HR. Nobody approves their own claim. HR (`admin`, `hr`, `superadmin`) may act on HR and finance levels. Acting on a manager level needs `override: true` and is stored as an HR override. |
| Mark paid | Only from `approved`. Modes: bank transfer, UPI, cash, cheque, payroll. Bank transfer, UPI, and cheque need a reference. Payroll mode needs a payroll month and year, but salary generation **does not read it** — it is a label only. Status becomes `paid`. |
| Dashboard and report | Counts and a tabular report of claims. |

---

## 12. Assets

**Purpose.** Register company property, hand it to employees, and stop a relieving letter while something is still out.

**Screens:** `/layout/assets/dashboard`, `inventory`, `categories`, `clearance`, `scan/:token`, `assets/:id`. Portal `/employee-portal/assets`.

| Functionality | Expected behaviour |
|---------------|-------------------|
| Categories | Code prefix and whether the employee must acknowledge. |
| Register | Name required. Purchase date not in the future. Warranty end on or after purchase. Cost ≥ 0. Condition is `new`, `good`, `fair`, `poor`, or `damaged`. Quantity 1–200; quantity above 1 only when the item is not serialised. Serial number unique per tenant. Tag is `{category code}-{next number}` and keeps its prefix even if the category later changes. Each asset gets a random QR token. Scan URL is `/layout/assets/scan/{token}`. |
| Status change | Only to `available`, `retired`, or `lost`. Blocked while allocated (return it first) or in repair (close maintenance first). Retired and lost need a reason. |
| Allocate | Asset must be `available`. Employee must be active. Allocation date not in the future. Expected return on or after allocation. Acknowledgement starts `pending`, or `not_required` if the category says so. |
| Employee acknowledge | Only an active allocation. Action is `acknowledged` or `disputed`. A dispute needs a comment. Cannot acknowledge twice. |
| Return | Employee can request return once. HR receives it: return date not in the future and not before allocation; condition required unless lost; recovery amount ≥ 0; lost needs notes. Lost assets become `lost`. Others become `available` with the returned condition. **Recovery amount is not deducted in payroll.** |
| Maintenance | Cannot open for retired or lost assets. One open record at a time. Type is repair, service, upgrade, or inspection. Description required. Start date not in the future. Close date is between start and today; cost ≥ 0. |
| Clearance | Lists active allocations for an exiting employee. Generating a **relieving letter is blocked** while any allocation is still out, unless the request sends `overrideAssetClearance` (audited). |
| Dashboard | Counts pending acknowledgements, disputes, return requests, overdue returns, expiring warranties, and pending clearance. Warranty state is computed when the screen loads. |

---

## 13. Projects and timesheets

**Purpose.** Clients, projects, who is staffed, weekly time, and utilisation. Time does not become salary.

**Screens:** HR `/layout/project/projects`, `projects/:id`, `clients`, `timesheets`, `reports`. Portal `/employee-portal/timesheet` and `projects/:id`.

| Functionality | Expected behaviour |
|---------------|-------------------|
| Settings | Working weekdays (default Monday–Friday) and hours per day (default 8), plus a reconciliation tolerance (default 0.5 h). |
| Clients and projects | Project billing type is time & material, fixed, or non-billable. Status is planned, active, on hold, completed, or cancelled. Default bill and cost rates sit on the project. |
| Allocation | Percent is an integer 1–100. End date on or after start. Rates ≥ 0. An employee is on a project once; edit the existing row to change them. Only active employees. |
| Tasks | Title required. Status todo, in progress, or done. Estimate ≥ 0. One level of subtasks only. Assignee must be a project member. A task that already has time cannot be deleted; mark it done. |
| Billable hours | Hours count as billable only when the project is not non-billable, the allocation is billable, and the task is billable. |
| Time entry | Date cannot be in the future (IST). Hours > 0, ≤ 24, at most 2 decimals. Project must be active and the date inside the project. Employee must be allocated that day. Task must belong to the project. The day’s total across projects cannot exceed 24 h. The week must be draft or rejected to edit. |
| Timer | One running timer per employee. Stopping a run under a minute discards it. The saved entry is capped so the day stays ≤ 24 h. An entry with a running timer cannot be edited. A week cannot be submitted while a timer is running. |
| Timesheet week | One sheet per employee per ISO week (Monday start). Flow: `draft` → `submitted` → `approved` or `rejected`. Rejected can be edited and submitted again. Submit needs total hours > 0. Approver is the employee’s reporting person. Rejection needs a reason. |
| Reports | Utilisation, project, client, and attendance reconciliation. They count submitted and approved weeks (or approved only when asked) and ignore entries that still have a running timer. Capacity = working days × hours per day. Reconciliation flags time logged on full-day approved leave, time with no attendance, time over attendance plus tolerance, and a past working day with attendance but no timesheet. It uses project settings weekdays and holidays, **not** the shift week-off resolver. |

---

## 14. Performance

**Purpose.** Cycles, goals, self review, manager review, 360 feedback, and an approval chain. A rating does **not** change salary. Increments stay in Payroll appraisal.

**Screens:** HR `/layout/performance/dashboard`, `cycles`, `reviews`, `review/:id`, `history`. Portal `/employee-portal/performance` and `performance/review/:id`.

| Functionality | Expected behaviour |
|---------------|-------------------|
| Cycle | Type quarterly, half-yearly, annual, or custom. Deadlines for goals, self review, feedback, and manager review. Status `draft` → `active` when launched → `closed`. Optional department scope. Default approval level is HR; skip-manager can be added. Competencies ship with a default list (communication, teamwork, and similar). |
| Review stages | `goal_setting` → `self_review` → `manager_review` → `in_approval` → `approved`. |
| Goals | OKR needs at least one key result with a title and target. KPI needs a target value. Lock-goals moves a review to self review **only if weights total exactly 100%**; otherwise that review is skipped with the actual total. HR can skip the self-review stage. Progress can still be updated after lock. |
| Achievement | KPI is actual/target × 100, or target/actual when lower is better (actual ≤ 0 ⇒ 120). Clamped 0–120. Target 0 and actual ≥ 0 ⇒ 100. Missing numbers ⇒ 0. OKR achievement is the weighted average of key results. |
| Ratings | Goal rating = achievement / 20, clamped between 1 and 5 (100% ⇒ 5.0). Final rating mixes goal, manager, and 360 using cycle weights (default 50 / 30 / 20). A missing part is dropped and the rest are re-weighted, so a score exists before every phase is done. |
| Bands | Performance band 3 if rating ≥ 4, band 2 if ≥ 3, else band 1. Manager picks potential 1, 2, or 3. Nine-box label comes from that pair (for example 3,3 = Star; 1,1 = Underperformer). Labels: ≥ 4.5 Outstanding, ≥ 3.75 Exceeds, ≥ 3 Meets, ≥ 2 Needs improvement, else Unsatisfactory. |
| 360 feedback | At least one reviewer, not the employee themselves, and a real employee. Relationship is manager, peer, or direct report. Scores 1–5. The employee does not see reviewer names on their own review. |
| Manager review | Rating 1–5 and potential 1, 2, or 3. |
| Approval | Each level is stored. Rejection needs comments and sends the review back to manager review. Approval moves to the next level that has someone (skip-manager is skipped if there is none). After the last level the review is `approved`. |

---

## 15. Reports and AI insights

**Screens:** `/layout/reports/employee`, `payroll`, `salary-register`, `attendance` (late; perm `rep.late`), `tracking-report`. AI: `/layout/ai-insights/attendance`, `payroll`, `leave`, `performance`, `attrition`, `recruitment`.

| Functionality | Expected behaviour |
|---------------|-------------------|
| Employee report | Tabular extract of employees for the tenant/branch filters. |
| Payroll report | Tabular extract of generated pay. |
| Salary register | Register-style extract of salary bills. |
| Late attendance report | Same late calculation as Attendance (grace-aware, week-offs skipped). |
| Tracking / visit report | Visit list from location logs (see §16). |
| Other module reports | Expense, project utilisation, performance history, and asset clearance are inside those modules, not under `/layout/reports`. |
| AI insight screens | Six screens exist and are permission-gated (`ai.*`). They are presentation screens. There is no separate analytics engine identified behind them in the backend; treat numbers on those pages as whatever that screen computes from existing HR data. |

There is no scheduled report job. Exports are whatever each screen downloads (Excel/PDF) at click time.

---

## 16. Location tracking

**Purpose.** Field employees drop GPS points; HR sees live position and visit history.

**Screens:** `/layout/tracking`, `/layout/tracking/live` (login required, **no** `permKey`). Report: `/layout/reports/tracking-report`.

| Functionality | Expected behaviour |
|---------------|-------------------|
| Who is tracked | Only employees with `isLocation` set. |
| Ingest | App posts one point or an offline batch. Points without latitude/longitude are dropped. Device id and OS are stored. |
| Pinned visit | A point becomes `pinned` (and keeps place and purpose) when it is within **50 m** of the employee’s latest pinned point **and** no pinned point with the same place and purpose exists in the **last 1 hour**. Otherwise it stays `normal`. Address comes from reverse geocode. |
| HR views | Employee list, live map, history, and visit report. `POST /snap-to-roads` can snap a path (Admin token). |
| Remark | HR or the app can update visit remark, purpose, and client details on a point. |

---

## 17. HR letters and document templates

**Purpose.** Two ways to produce employee letters: fixed letter types (PDF) and an HTML template editor.

**Screens:** `/layout/master/document-templates` (`master.docs`), `/layout/employee/generate-letter`, `/layout/employee/all-letters` (`emp-mgmt.letters`), plus NDA / appointment / offer / service tabs on the employee.

| Functionality | Expected behaviour |
|---------------|-------------------|
| Fixed letters | Types: NDA, appointment, relieving, offer, service. HR saves the letter fields, can fetch them, see stats, generate one PDF, or generate all PDFs. PDFs are written under `uploads/pdfs` and downloaded via `GET /download/:file`. Relieving generation is refused while assets are still allocated, unless asset clearance is explicitly overridden (audited). |
| Template list | Create, edit, list, get, delete HTML templates. `branchIds` null or `[]` means **all branches**. Status active/inactive. Optional letterhead blank page, top padding, which pages carry the letterhead, header/footer millimetres, page size, default font, and “include salary annexure”. |
| Variables and preview | Variable catalogue is served by the template API. Preview fills the HTML with sample or selected employee data and does not have to save a generated copy. |
| Generate and history | Saving a generated letter stores filled HTML plus a data snapshot against the employee and template. List, open, and delete generated copies. |
| Print structure | Text boxes in the editor use CSS classes `.hr-tb-row`, `.hr-tb-canvas`, `.hr-tb`, `.hr-tb-text`. Those classes are what print layout depends on. |
| Offer letter in recruitment | A separate typed offer record with its own PDF (see §19). It is not the same row as `generated_documents`. |

Employees can open their own documents from `/employee-portal/documents`.

---

## 18. Dashboard, notifications, and audit

| Functionality | Where | Expected behaviour |
|---------------|--------|-------------------|
| HR dashboard | `/layout/dashboard` | Role-aware counts and an attendance chart, department-wise attendance, team-wise attendance, and today’s attendance. Working-day math uses Saturday/Sunday as off (see Attendance). |
| Header notifications | HR shell + `/layout/notifications` | Lists events (for example a leave application). Read state is per user. Mark-read stores a read row. |
| Push | Mobile | Leave apply sends an FCM message to the reporting manager when a device token exists. |
| Portal notifications | `/employee-portal/notifications` | The employee’s own notification list and mark-read. |
| Audit list | `POST /audit/list` | Reads the `log` table. Writes never block the business action; a failed audit is swallowed. Shifts, week-off roster, face enrolment, bank, employee documents, recruitment, and location updates are **not** in this log. Asset returns go to `as_events` instead. |

---

## 19. Recruitment and interviewer panel

**Purpose.** Post a job, collect applications, score them, run interviews, and issue an offer. Hiring does not create an employee.

**Recruiter screens:** `/recruitment/recruitment-dashboard`, `jobs/job-requirement`, `jobs/posting-sourcing`, `application-list`, `offered-candidate-list`, `offers/offer-letter`, `user` (panel users), `master/interview-round`, `master/round-type`, `master/department`, `master/designation`.

**Interviewer screens:** `/interview/interviewer-dashboard`, `interviews`, `candidates`, `feedback`, `calendar`.

**Candidate:** public `/:slug?job_id=&token=`.

| Functionality | Expected behaviour |
|---------------|-------------------|
| Job requirement | Starts as `draft`. Publish builds a public URL with job id and token, and an optional expiry. Saving the link again regenerates it. Skills come from the skills master. |
| Public apply | Resume file is required. Job status must be `open` (any case), otherwise “Applications are closed”. Candidate is matched by email **globally**, not per tenant, and a repeat email **overwrites** the candidate profile. Same phone already applied to this job, or the same email already applied, returns 409. Success creates an application at stage `candidate_applied`, status `submitted`, ATS status `queued`, and sends a confirmation email. |
| ATS score | After save, the backend calls an external scoring URL. Success stores scores, sets stage `ats_screening` / status `screening`. Failure stores zeros and `ats_status = failed`. **Final score = round((ATS score + manual score) / 2).** Manual defaults to 0, so an unscored application is halved. |
| Manual score / stage | Saving a manual score recomputes that average. Shortlist sets stage `shortlisted`. Stage can also be set to any string; there is no state machine. An application can be edited only while stage is `candidate_applied`. |
| Interview rounds | Tenant masters of rounds and round types, reorderable. Scheduling a candidate’s rounds sets the application to `interview_scheduled`. An interviewer can be assigned and emailed. Round status is pending, scheduled, completed, or cancelled. |
| Feedback | Stores rating (default 0), recommendation (default `hold`), strengths, concerns, notes. Recommendation `rejected` sets the application to `rejected` and stops. Otherwise, when **every round that has an interviewer** has feedback, the stage becomes `offered` even if the recommendation was `hold`. Until then the stage is `interview_in_progress`. |
| Offer letter | A standalone form (name, guardian, gender, designation, department, dates, reference) and a PDF. Duplicate check and fetch-by-phone exist. It is not linked to the application row and does not create an employee. |
| Panel user | HR creates the interviewer. They log in on `/interview`, see only their interviews, and save feedback. |

---

## 20. Employee portal (self-service map)

Login: `/employee-portal/login`. Register: `/employee-portal/register` (lands as pending until HR approves). After OTP, every screen below is the employee’s own data.

| Screen | Expected behaviour |
|--------|-------------------|
| Dashboard | Own summary for the day / period. |
| Attendance | Own punches. Punch uses the same rules as mobile (geofence, first in / later out) when the portal calls mark-attendance. |
| Leave | Apply, see balances and status. Same apply checks as §8. Web apply splits a cross-month range into two requests. |
| Salary | Own generated slips only. Cannot generate or revert payroll. |
| Holidays | Branch holiday list, including which are restricted. |
| Profile | Own personal details. |
| Reports | Own attendance / related extracts exposed to the employee. |
| Regularisation | Create a correction request. It stays pending until HR acts on the HR regularise screen. |
| Reimbursement | Legacy claim submit and status (§10). |
| Documents | Own uploaded documents and generated letters they are allowed to see. |
| Handbook | Company handbook file. |
| Insurance policy | Company policy file. |
| E-insurance card | The employee’s `e_insurance_card` document. |
| Assets | Holdings, acknowledge or dispute, request return (§12). |
| Timesheet | Log time, run a timer, submit the week (§13). |
| Project detail | The projects they are allocated to. |
| Expenses | Receipt upload, validate, submit, cancel own draft, and act when they are someone’s approver (§11). |
| Performance | Own goals, self review, and feedback they were asked to give (§14). |
| Notifications | Own alerts and mark-read. |

---

## 21. Superadmin and WhatsApp AI agent

**Purpose.** Operate the SaaS platform, and run the WhatsApp sales agent. This is not a tenant HR user.

**Screens:** `/superadmin/dashboard`, `companies`, `companies/:companyId/dashboard`, `plans`, `landing`, `contact-inquiries`, `users`, and `ai-agent/` (dashboard, CRM, config, knowledge, leads, demos, handoffs, conversations, analytics).

| Functionality | Expected behaviour |
|---------------|-------------------|
| Platform dashboard | Counts tenants, users, and subscriptions expiring within 30 days. |
| Companies | List, activate or deactivate, edit tenant fields, open a company snapshot. Deactivating a tenant blocks that tenant’s login (active-tenant check). The tenant `plan` text is not tied to the plan master. |
| Subscriptions | Upsert with required start and end. Empty seats means unlimited. History is kept. This is manual; Razorpay success does not write it. |
| Plans | CRUD and active/inactive. Inactive plans cannot be sold. A Razorpay plan id, when used, comes from plan metadata. |
| Users | List and update platform-visible users. |
| Landing CMS | Edit marketing JSON content by slug. The public site reads `/public/landing`. |
| Contact inquiries | Inbox of public contact submissions. |
| WhatsApp webhook | `GET/POST /whatsapp/webhook` verifies and receives WhatsApp events for the agent. |
| Agent config | Superadmin reads and saves bot configuration. |
| Knowledge | List, upload, toggle, and delete knowledge the bot can use. |
| Leads | List, open, create, update, and send outreach. |
| Conversations | List and open threads, start a thread, toggle AI on or off, assign a human, send a human reply, ask the AI as the customer, or hand over. |
| Handoffs | List handoffs and resolve them. |
| Demos | List demo bookings and update them. |
| Inbox wipe | Clears the agent inbox (destructive; superadmin only). |
| Simulate | Superadmin can simulate an inbound message without WhatsApp. |
| Analytics / CRM dashboard | Aggregates of leads, conversations, and demos for the agent. |

Module entitlements per tenant (`platform_modules` / `tenant_module_access`) are **not** implemented. A tenant is not switched off module-by-module.

---

## 22. Cross-module behaviour (what should stay consistent)

| From | To | Expected link |
|------|----|----------------|
| Branch geofence, prefix, employment type | Employee, attendance, payroll | Punch radius, employee code, half-paid CTC |
| Employee shift name, week-off days, reporting person | Attendance, leave, expense, projects, performance | Who is off, who approves |
| Attendance + holidays + roster | Leave, payroll, project reconciliation, dashboard | Payroll and project reports use the resolver; the dashboard working-day count does not |
| Approved leave | Payroll | Balance drops at salary generation, not at approval |
| Generated bills | Arrears and payroll reports | Arrears read what was paid; reports read bills |
| Open asset allocations | Relieving letter | Letter is blocked until return or an audited override |
| Expense, timesheets, contractual hours, recruitment offers | Payroll / employee master | **No automatic link** |

---

## 23. Known gaps (so “expected” is not confused with “ideal”)

These are current behaviour. A test that assumes the opposite will fail against this build.

1. Comp-off days can be reduced on mobile apply **and** again when salary is generated. Revert does not restore them. Expiry is not enforced on mobile apply.
2. Generate-salary stores the amounts the screen sends. It does not recompute from attendance.
3. Leave can be applied and approved with no balance check. Over-draw becomes unpaid only at payroll.
4. No PF, ESI, professional tax, or TDS calculation.
5. Dashboard working days assume Saturday and Sunday off.
6. Missing attendance settings makes payroll calculation fail.
7. Public update-password does not ask for the old password. Test OTPs `6669` and `1234` exist. Mobile JWTs do not expire.
8. Deleting an employee does not delete every related row.
9. Razorpay checkout does not activate a subscription by itself.
10. Recruitment does not create an employee, and candidate email is global across tenants.
11. Expense “pay via payroll”, asset recovery, timesheet hours, and contractual hourly rate do not change a payslip.

---

*End of module functionality list. If a screen is added or a rule changes, update the matching section here and in `PROJECT_CONTEXT.md`.*
