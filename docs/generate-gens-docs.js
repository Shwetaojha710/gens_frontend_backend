/**
 * Generates GENS HRMS Project Documentation as a Word file.
 * Run: node docs/generate-gens-docs.js
 */
const fs = require('fs');
const path = require('path');
const {
  Document,
  Packer,
  Paragraph,
  TextRun,
  Table,
  TableRow,
  TableCell,
  HeadingLevel,
  AlignmentType,
  BorderStyle,
  WidthType,
  LevelFormat,
  Header,
  Footer,
  PageNumber,
  ShadingType,
} = require('../backend/node_modules/docx');

const PAGE_W = 11906; // A4
const MARGIN = 851; // ~0.59"
const CONTENT_W = PAGE_W - MARGIN * 2;

const thin = { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' };
const borders = { top: thin, bottom: thin, left: thin, right: thin };
const noBorder = {
  top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
};

function p(text, opts = {}) {
  return new Paragraph({
    spacing: { after: opts.after ?? 120, before: opts.before ?? 0, line: opts.line },
    alignment: opts.align,
    ...opts.para,
    children: [
      new TextRun({
        text,
        font: 'Calibri',
        size: opts.size ?? 22,
        bold: opts.bold,
        italics: opts.italics,
        color: opts.color ?? '1E293B',
      }),
    ],
  });
}

function h1(text) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1,
    spacing: { before: 360, after: 160 },
    children: [new TextRun({ text, font: 'Calibri', size: 32, bold: true, color: '0F172A' })],
  });
}

function h2(text) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 280, after: 120 },
    children: [new TextRun({ text, font: 'Calibri', size: 26, bold: true, color: '1E3A5F' })],
  });
}

function h3(text) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_3,
    spacing: { before: 200, after: 80 },
    children: [new TextRun({ text, font: 'Calibri', size: 24, bold: true, color: '334155' })],
  });
}

function bullet(text, ref = 'bullets') {
  return new Paragraph({
    numbering: { reference: ref, level: 0 },
    spacing: { after: 60 },
    children: [new TextRun({ text, font: 'Calibri', size: 22, color: '1E293B' })],
  });
}

function cell(text, width, opts = {}) {
  return new TableCell({
    borders,
    width: { size: width, type: WidthType.DXA },
    shading: opts.header
      ? { type: ShadingType.CLEAR, fill: '1E3A5F' }
      : opts.fill
        ? { type: ShadingType.CLEAR, fill: opts.fill }
        : undefined,
    children: [
      new Paragraph({
        spacing: { after: 40, before: 40 },
        children: [
          new TextRun({
            text,
            font: 'Calibri',
            size: opts.size ?? 20,
            bold: !!opts.header || !!opts.bold,
            color: opts.header ? 'FFFFFF' : '1E293B',
          }),
        ],
      }),
    ],
  });
}

function table(headers, rows, widths) {
  const cols = widths || headers.map(() => Math.floor(CONTENT_W / headers.length));
  return new Table({
    width: { size: CONTENT_W, type: WidthType.DXA },
    columnWidths: cols,
    rows: [
      new TableRow({
        children: headers.map((h, i) => cell(h, cols[i], { header: true })),
      }),
      ...rows.map(
        (r, ri) =>
          new TableRow({
            children: r.map((c, i) =>
              cell(String(c), cols[i], { fill: ri % 2 === 0 ? 'F8FAFC' : 'FFFFFF' }),
            ),
          }),
      ),
    ],
  });
}

function hr() {
  return new Paragraph({
    spacing: { before: 120, after: 120 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: '94A3B8' } },
    children: [],
  });
}

async function main() {
  const doc = new Document({
    styles: {
      default: {
        document: {
          styles: [
            {
              id: 'Normal',
              name: 'Normal',
              run: { font: 'Calibri', size: 22, color: '1E293B' },
            },
          ],
        },
        heading1: {
          run: { font: 'Calibri', size: 32, bold: true, color: '0F172A' },
          paragraph: { spacing: { before: 360, after: 160 }, keepNext: true },
        },
        heading2: {
          run: { font: 'Calibri', size: 26, bold: true, color: '1E3A5F' },
          paragraph: { spacing: { before: 280, after: 120 }, keepNext: true },
        },
        heading3: {
          run: { font: 'Calibri', size: 24, bold: true, color: '334155' },
          paragraph: { spacing: { before: 200, after: 80 }, keepNext: true },
        },
      },
    },
    numbering: {
      config: [
        {
          reference: 'bullets',
          levels: [
            {
              level: 0,
              format: LevelFormat.BULLET,
              text: '•',
              alignment: AlignmentType.LEFT,
              style: { paragraph: { indent: { left: 720, hanging: 360 } } },
            },
          ],
        },
        {
          reference: 'setup',
          levels: [
            {
              level: 0,
              format: LevelFormat.DECIMAL,
              text: '%1.',
              alignment: AlignmentType.LEFT,
              style: { paragraph: { indent: { left: 720, hanging: 360 } } },
            },
          ],
        },
      ],
    },
    sections: [
      {
        properties: {
          page: {
            size: { width: PAGE_W, height: 16838 },
            margin: { top: MARGIN, right: MARGIN, bottom: MARGIN, left: MARGIN },
          },
        },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: 'GENS HRMS — Project Documentation',
                    font: 'Calibri',
                    size: 18,
                    color: '64748B',
                    italics: true,
                  }),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({ text: 'Quaere  ·  Page ', font: 'Calibri', size: 18, color: '64748B' }),
                  new TextRun({ children: [PageNumber.CURRENT], font: 'Calibri', size: 18, color: '64748B' }),
                  new TextRun({ text: ' of ', font: 'Calibri', size: 18, color: '64748B' }),
                  new TextRun({ children: [PageNumber.TOTAL_PAGES], font: 'Calibri', size: 18, color: '64748B' }),
                ],
              }),
            ],
          }),
        },
        children: [
          // Cover
          new Paragraph({
            spacing: { before: 1200 },
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({ text: 'GENS', font: 'Calibri', size: 72, bold: true, color: '0F172A' }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 200 },
            children: [
              new TextRun({
                text: 'Human Resource Management System',
                font: 'Calibri',
                size: 28,
                color: '1E3A5F',
              }),
            ],
          }),
          hr(),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 80 },
            children: [
              new TextRun({
                text: 'Project Documentation',
                font: 'Calibri',
                size: 36,
                bold: true,
                color: '0F172A',
              }),
            ],
          }),
          p('Repository: gens_frontend_backend', {
            align: AlignmentType.CENTER,
            size: 22,
            color: '64748B',
            after: 40,
          }),
          p('Author / Vendor: Quaere', {
            align: AlignmentType.CENTER,
            size: 22,
            color: '64748B',
            after: 40,
          }),
          p('Document date: 16 December 2026', {
            align: AlignmentType.CENTER,
            size: 22,
            color: '64748B',
            after: 600,
          }),
          p(
            'This document describes the architecture, modules, setup, and conventions for the GENS HRMS full-stack application (Angular frontend + Node/Express backend + PostgreSQL).',
            { align: AlignmentType.CENTER, size: 20, color: '475569', after: 400 },
          ),

          // 1
          h1('1. Overview'),
          p(
            'GENS is a multi-tenant Human Resource Management System. The monorepo contains an Angular SPA, a Node.js/Express REST API, and PostgreSQL persistence via Sequelize.',
          ),
          p(
            'Core capabilities include employee lifecycle, attendance and leave, payroll, recruitment, HR letter templates, assets, expenses, projects/timesheets, performance management, AI face attendance, employee self-service portal, and a WhatsApp AI agent (superadmin).',
          ),
          table(
            ['Layer', 'Technology'],
            [
              ['Frontend', 'Angular 19, Bootstrap 5, Tailwind, Quill, ApexCharts, Firebase'],
              ['Backend', 'Node.js, Express 5, Sequelize 6, JWT, Multer, Nodemailer, Razorpay'],
              ['Database', 'PostgreSQL (schema via DB_SCHEMA)'],
              ['Auth', 'JWT + cookies; role/permission guards; OTP for selected flows'],
            ],
            [2800, CONTENT_W - 2800],
          ),

          // 2
          h1('2. Repository Structure'),
          p('gens_frontend_backend/', { bold: true, after: 60 }),
          bullet('frontend/ — Angular app (gens-frontend)'),
          bullet('frontend/src/app/ — Features, routes, services, guards'),
          bullet('frontend/src/environments/ — apiUrl, Firebase, chat URLs'),
          bullet('backend/ — Express API (gens)'),
          bullet('backend/server.js — Entry point; mounts all routes'),
          bullet('backend/app/connection/ — Sequelize → PostgreSQL'),
          bullet('backend/app/controller/ — auth, tenant, superadmin, public'),
          bullet('backend/app/routes/ — One router file per domain'),
          bullet('backend/app/models/ — 110+ Sequelize models'),
          bullet('backend/app/middleware/ — auth, uploads, face, AI agent'),
          bullet('backend/app/helper/ — Business logic helpers'),
          bullet('backend/upload/ & uploads/ — Static files'),
          bullet('backend/.env — DB, port, secrets (not committed)'),

          // 3
          h1('3. Architecture'),
          p(
            'The browser runs the Angular app (typically port 4200). It calls the Express API (SERVER_PORT / often 3002) with JWT or cookies. The API talks to PostgreSQL through Sequelize. Static assets are served from /upload, /uploads, face snapshot directories, and attendance facedata.',
          ),
          h3('Key design points'),
          bullet('Multi-tenancy: companies register as tenants; data is scoped by tenant/branch.'),
          bullet(
            'Permissions: sidebar permKey matches PermissionGuard on /layout/* routes (sidebar-off ≡ route-blocked).',
          ),
          bullet(
            'Dual route mount: every router is mounted at both /api and / so local and nginx-stripped paths work.',
          ),

          // 4
          h1('4. Frontend'),
          h2('4.1 Entry and configuration'),
          bullet('Routes: frontend/src/app/app.routes.ts (lazy-loaded areas)'),
          bullet('HR shell: /layout/* → layout.routes.ts + PermissionGuard'),
          bullet('API base: frontend/src/environments/environment.ts → apiUrl'),
          bullet('Shared HTTP: services/master.service.ts and feature services'),
          bullet('Auth: auth.guard.ts, aut.interceptor.ts, permission.guard.ts'),

          h2('4.2 Major route areas'),
          table(
            ['Path', 'Audience', 'Purpose'],
            [
              ['/, marketing', 'Public', 'Landing / marketing'],
              ['/login', 'HR admins', 'Tenant login'],
              ['/layout/*', 'HR (AuthGuard)', 'Full HR console'],
              ['/employee-portal/*', 'Employees', 'Self-service portal'],
              ['/recruitment/*', 'Recruiters / applicants', 'Jobs, offers, ATS'],
              ['/interview/*', 'Interviewers', 'OTP login + feedback'],
              ['/superadmin/*', 'Platform admin', 'Tenants, plans, AI agent'],
              ['/:slug', 'Candidates', 'Public career page'],
            ],
            [2800, 2600, CONTENT_W - 5400],
          ),

          h2('4.3 HR console modules (/layout)'),
          table(
            ['Module', 'Examples'],
            [
              ['Dashboard', 'KPIs, notifications'],
              [
                'Employee',
                'List, joining, profile tabs, documents, insurance, generate / all letters',
              ],
              [
                'Attendance',
                'Shift, date-wise, week-off roster, holiday, logs, leaves, ledger, upload, regularize, AI face / cameras / enrollment / logs',
              ],
              ['Payroll', 'Generate, list, deductions, reimbursement, appraisal, arrears'],
              ['Assets', 'Dashboard, inventory, categories, clearance, QR scan'],
              ['Project', 'Clients, projects, timesheets, reports'],
              ['Expense', 'Dashboard, claims, policies'],
              ['Performance', 'Cycles, reviews, history'],
              ['Reports', 'Employee, payroll, salary register, attendance, tracking'],
              [
                'AI Insights',
                'Attendance, payroll, leave, performance, attrition, recruitment',
              ],
              ['Tracking', 'Live location'],
              [
                'Master / Settings',
                'Designation, department, document types, document templates, salary components, branch, logo/letterhead, handbook, app-config, role/user permissions',
              ],
            ],
            [2400, CONTENT_W - 2400],
          ),

          h2('4.4 Employee portal'),
          p(
            'Routes under /employee-portal include dashboard, attendance, leave, salary, holidays, profile, reports, regularization, reimbursement, documents, handbook, insurance, assets, timesheet, and related self-service screens.',
          ),

          h2('4.5 Notable UI libraries'),
          bullet('Quill 2 — document templates / HR letters (text boxes hr-tb-*)'),
          bullet('ApexCharts — dashboards'),
          bullet('html2pdf / jsPDF / pdfmake / docx — exports'),
          bullet('MediaPipe — face-related client features'),
          bullet('Firebase — messaging / client config'),
          bullet('Leaflet — maps / tracking'),

          // 5
          h1('5. Backend'),
          h2('5.1 Entry'),
          bullet('File: backend/server.js'),
          bullet('Port: process.env.SERVER_PORT (default 9000; local often 3002)'),
          bullet('Loads .env, CORS with credentials, large JSON body (100mb)'),
          bullet('Auto-loads every file in app/routes/ on both /api and /'),

          h2('5.2 Authentication (web routes)'),
          table(
            ['Method', 'Path', 'Notes'],
            [
              ['POST', '/login', 'HR web login'],
              ['POST', '/app-login', 'Mobile app'],
              ['POST', '/verify-otp', 'OTP verification'],
              ['POST', '/AIlogin', 'AI-related login'],
              ['POST', '/company-register', 'Tenant signup + logo upload'],
              ['POST', '/logout', 'Requires Admin middleware'],
              ['GET', '/check-token', 'Session check'],
              ['POST', '/send-otp, /verify-otp-login', 'Interviewer flow'],
            ],
            [1600, 3600, CONTENT_W - 5200],
          ),
          p('Middleware: Admin, AppAdmin in middleware/auth.'),

          h2('5.3 Route domains'),
          p(
            'Examples under backend/app/routes/: web, master, emp, empPer, attendance, leave, weekOff, salary, documentTemplate, letter_data, employeePortal, candidate, interview, job, asset, expense, project, performance, aiFace, aiAgent, superadmin, report, appraisal, arrear, public.',
          ),
          p(
            'Controllers live mainly under controller/tenant/, plus auth/ and superadmin/.',
          ),

          h2('5.4 Data model (high level)'),
          bullet(
            'Core HR: tenant, users, branch, empPersonal, department, designation, employmentType, documents, bankAccnt',
          ),
          bullet(
            'Attendance / leave: attendance, shift, holiday, leaveMaster, leaveBalance, leave_application, leaveLedger, comp_off, attendance_regularization, employeeWeekOffRoster',
          ),
          bullet(
            'Payroll: basic, allowance, deductions, salarydoc, salary_order, reimbursement, arrear',
          ),
          bullet(
            'Letters: documentTemplate, generatedDocument, letter_data, offer_letter',
          ),
          bullet(
            'Recruitment: job_requirement, candidate, application, interview rounds / feedback / ATS',
          ),
          bullet(
            'Modules: as_* (assets), expense_*, pt_* (projects/timesheets), pm_* (performance), AI face/cameras, ai_agent_* (WhatsApp agent)',
          ),
          p('Associations: models/associations.js, models/index.js.'),

          h2('5.5 Integrations'),
          bullet('Firebase Admin'),
          bullet('Razorpay'),
          bullet('Nodemailer'),
          bullet('WhatsApp Cloud + AI agent helpers'),
          bullet('Tesseract / receipt OCR'),
          bullet('Google Maps snap-to-roads'),
          bullet('IFSC lookup'),
          bullet('Optional external AI face snapshot directory'),

          // 6
          h1('6. Document Templates and HR Letters'),
          table(
            ['Component', 'Role'],
            [
              [
                'master/document-templates',
                'Quill editor: letterhead, text boxes, lists, placeholders',
              ],
              [
                'employee/generate-letter',
                'Fill template per employee, preview/print, list/delete generated letters',
              ],
              [
                'Backend documentTemplate + generatedDocument',
                'Persist templates and generated letters',
              ],
            ],
            [3600, CONTENT_W - 3600],
          ),
          p(
            'Placeholders such as {{employee_name}}, {{issue_date:...}}, and {{field:Ref No}} are merged at generate/print time. Text boxes use CSS classes hr-tb-row, hr-tb-canvas, and hr-tb for free placement and print parity.',
          ),

          // 7
          h1('7. Local Setup'),
          h2('7.1 Backend'),
          p('cd backend', { bold: true, after: 40 }),
          p('npm install', { after: 40 }),
          p('Create backend/.env with DB_* and SERVER_PORT', { after: 40 }),
          p('npm run seed   (optional: init-default-tenant)', { after: 40 }),
          p('npm run dev   (nodemon server.js)', { after: 120 }),
          p(
            'Typical .env keys: DB_HOST, DB_USER, DB_PASSWORD, DB_DATABASE, DB_PORT, DB_SCHEMA, SERVER_PORT, plus JWT / mail / WhatsApp / Razorpay as needed.',
          ),

          h2('7.2 Frontend'),
          p('cd frontend', { bold: true, after: 40 }),
          p('npm install', { after: 40 }),
          p('Set apiUrl in src/environments/environment.ts to your API', { after: 40 }),
          p('ng serve --host 0.0.0.0 --port 4200', { after: 40 }),
          p('or: npm start', { after: 120 }),
          p('Production builds:', { bold: true, after: 40 }),
          bullet('npm run build:prod'),
          bullet('npm run build:prodtesting'),

          // 8
          h1('8. Security and Access Model'),
          bullet('AuthGuard — /layout requires logged-in HR user'),
          bullet(
            'PermissionGuard — data.permKey must match user permissions (same keys as sidebar)',
          ),
          bullet('employeePortalGuard — employee portal session'),
          bullet('SuperadminGuard — platform admin area'),
          bullet('CandidateRouteGuard — public slug career pages'),
          p(
            'Do not commit real .env or production secrets. Rotate any keys that appear in committed environment*.ts if the repository is shared broadly.',
            { after: 160 },
          ),

          // 9
          h1('9. Developer Conventions'),
          bullet(
            'Prefer lazy loadComponent for new HR pages under layout.routes.ts with a permKey',
          ),
          bullet('API calls via services + environment.apiUrl (trailing /api/ style)'),
          bullet('Tenant controllers in backend/app/controller/tenant/'),
          bullet(
            'New tables: Sequelize model + optional sync({ alter: false }) in server.js — avoid alter: true on shared Postgres',
          ),
          bullet(
            'Letter/template HTML: preserve .hr-tb-row / .hr-tb-canvas / .hr-tb structure for print parity',
          ),

          // 10
          h1('10. Product Surfaces'),
          table(
            ['Surface', 'Users'],
            [
              ['Marketing / landing', 'Prospects'],
              ['Company registration', 'New tenants'],
              ['HR /layout', 'HR / admins'],
              ['Employee portal', 'Staff'],
              ['Recruitment + interview', 'Talent pipeline'],
              ['Mobile app-login', 'Field / app users'],
              ['Superadmin', 'Quaere ops (tenants, AI agent)'],
            ],
            [4000, CONTENT_W - 4000],
          ),

          // 11
          h1('11. Quick Reference — Important Files'),
          table(
            ['File', 'Why it matters'],
            [
              ['frontend/src/app/app.routes.ts', 'Top-level application map'],
              ['frontend/src/app/layout/layout.routes.ts', 'Full HR menu and routes'],
              ['frontend/src/environments/environment.ts', 'API endpoints'],
              ['backend/server.js', 'Server bootstrap'],
              ['backend/app/connection/connection.js', 'Database pool'],
              ['backend/app/routes/*.js', 'HTTP API surface'],
              ['backend/app/models/', 'Schema / ORM models'],
            ],
            [4800, CONTENT_W - 4800],
          ),

          hr(),
          p('— End of document —', {
            align: AlignmentType.CENTER,
            color: '64748B',
            italics: true,
            after: 80,
          }),
          p('Generated for internal use. Contact Quaere for production deployment specifics.', {
            align: AlignmentType.CENTER,
            size: 18,
            color: '94A3B8',
          }),
        ],
      },
    ],
  });

  const outPath = path.join(__dirname, 'GENS_HRMS_Project_Documentation.docx');
  const buffer = await Packer.toBuffer(doc);
  fs.writeFileSync(outPath, buffer);
  console.log('Wrote', outPath);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
