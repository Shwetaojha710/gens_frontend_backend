const fs = require('fs');
const crypto = require('crypto');
const Helper = require('../../helper/helper');
const { writeAudit, toPlain } = require('../../helper/auditLog');
const FfdTemplate = require('../../models/ffdTemplate');
const FfdRun = require('../../models/ffdRun');
const empPersonal = require('../../models/empPersonal');
const Designation = require('../../models/designation');
const Department = require('../../models/department');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');
const { pathToFileURL } = require('url');
const MasterComponents = require('../../models/master_components');
const { Op, fn, col, where } = require('sequelize');

const HR_VARIABLES = [
  'employee_name', 'first_name', 'last_name', 'employee_id',
  'designation', 'department', 'joining_date', 'employment_type',
  'contractual', 'role', 'reporting_manager', 'branch',
  'work_location', 'shift_name', 'shift_timing',
  'basic_salary', 'hra', 'special_allowance', 'gross_salary',
  'gross_annual', 'in_hand', 'in_hand_monthly', 'monthly_ctc',
  'annual_ctc', 'employee_pf', 'employer_pf', 'ctc_in_words',
  'salary_table', 'salary_annexure', 'salary_annexure_table',
  'fixed_cost', 'recruitment_cost', 'training_cost', 'salary_per_day',
  'computer_time_per_day', 'calendar_days_month', 'working_days_month',
  'gender', 'gender_title', 'relation', 'father_name', 'mother_name',
  'date_of_birth', 'age', 'blood_group', 'marital_status',
  'nationality', 'pan_no', 'aadhaar_no',
  'email', 'phone', 'alternate_phone', 'permanent_address',
  'current_address', 'city', 'state', 'pin_code', 'country',
  'guarantor_name', 'guarantor_age', 'guarantor_relation', 'guarantor_address',
  'company_name', 'company_address', 'hr_name', 'issue_date',
];

function salarySlug(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .replace(/_+/g, '_')
    .slice(0, 48);
}

async function writeHrVariables(pythonId, tenantId) {
  if (!pythonId) return;
  const salary = [];
  try {
    const masters = await timed(
      MasterComponents.findAll({
        where: { tenantId, status: 'active' },
        order: [['createdAt', 'ASC']],
        raw: true,
      }),
      2500,
    );
    const seen = new Set();
    for (const m of masters || []) {
      const name = String(m.component_name || '').trim();
      const slug = salarySlug(name);
      if (!name || !slug || seen.has(slug)) continue;
      seen.add(slug);
      salary.push(`sal_${slug}`, `sal_${slug}_annual`);
    }
  } catch (_) {}
  try {
    const dir = path.join(
      __dirname,
      '../../../../python-service/document-layout-studio/data',
      String(pythonId),
    );
    if (!fs.existsSync(dir)) return;
    fs.writeFileSync(
      path.join(dir, 'gens_hr_variables.json'),
      JSON.stringify({ Salary: salary }),
      'utf8',
    );
  } catch (_) {}
}
const py = require('../../helper/ffdPythonClient');
const { buildVariableMap, fillTemplate } = require('./documentTemplate');

function coerceId(v) {
  if (v == null || v === '') return '';
  if (typeof v === 'object') return String(v.id || v.employeeId || '').trim();
  return String(v).trim();
}

function timed(promise, ms) {
  const p = Promise.resolve(promise);
  p.catch(() => {});
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      const e = new Error('timeout');
      e.code = 'TIMEOUT';
      reject(e);
    }, ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

async function lightVars(tenantId, employeeId, hrName) {
  const emp = await empPersonal.findOne({ where: { id: employeeId, tenantId }, raw: true });
  if (!emp) return null;
  let designationName = '';
  let departmentName = '';
  try {
    if (emp.designationId) {
      const desig = await timed(
        Designation.findOne({ where: { id: emp.designationId, tenantId }, attributes: ['name'], raw: true }),
        2000,
      );
      if (desig?.name) designationName = desig.name;
    }
    if (emp.departmentId) {
      const dept = await timed(
        Department.findOne({ where: { id: emp.departmentId, tenantId }, attributes: ['name'], raw: true }),
        2000,
      );
      if (dept?.name) departmentName = dept.name;
    }
  } catch (_) {}
  const gender = String(emp.gender || '').toLowerCase();
  const isMale = gender === 'male';
  const isFemale = gender === 'female';
  return {
    employee_name: `${emp.firstName || ''} ${emp.lastName || ''}`.trim(),
    first_name: emp.firstName || '',
    last_name: emp.lastName || '',
    employee_id: emp.empCode || '',
    father_name: emp.fatherName || '',
    mother_name: emp.motherName || '',
    gender: emp.gender || '',
    gender_title: isMale ? 'Mr.' : isFemale ? 'Ms.' : '',
    relation: isMale ? 'S/O' : isFemale ? 'D/O' : '',
    permanent_address: emp.permanentAddress || emp.address || '',
    current_address: emp.currentAddress || '',
    city: emp.city || '',
    state: emp.state || '',
    pin_code: emp.pinCode || '',
    country: emp.country || '',
    alternate_phone: emp.alternateMobile || '',
    pan_no: emp.panNo || '',
    aadhaar_no: emp.adhaarNo || '',
    age: emp.age == null ? '' : String(emp.age),
    blood_group: emp.bloodGroup || '',
    marital_status: emp.martialStatus || '',
    nationality: emp.nationality || '',
    role: emp.role || '',
    contractual: emp.isContractual == null ? '' : emp.isContractual ? 'Yes' : 'No',
    guarantor_name: emp.guarantorName || '',
    guarantor_age: emp.guarantorAge == null ? '' : String(emp.guarantorAge),
    guarantor_relation: emp.guarantorRelation || '',
    guarantor_address: emp.guarantorAddress || '',
    email: emp.email || '',
    phone: emp.mobile || '',
    date_of_birth: emp.dateOfBirth || '',
    designation: designationName,
    department: departmentName,
    joining_date: emp.joiningDate || '',
    work_location: emp.city || emp.state || '',
    reporting_manager: '',
    issue_date: new Date(),
    monthly_ctc: '',
    annual_ctc: '',
    basic_salary: '',
    hra: '',
    special_allowance: '',
    in_hand_monthly: '',
    company_name: '',
    company_address: '',
    hr_name: hrName || '',
  };
}

async function employeeVars(tenantId, employeeId, hrName) {
  try {
    const vars = await timed(buildVariableMap(tenantId, employeeId, hrName, new Date()), 8000);
    if (vars) return vars;
  } catch (_) {}
  return lightVars(tenantId, employeeId, hrName);
}

async function mappedMeta(pythonId) {
  try {
    const report = await py.report(pythonId, 3000);
    const mappedFields = Array.isArray(report.mappedFields)
      ? report.mappedFields
          .filter((f) => f && f.name)
          .map((f) => ({ name: String(f.name), original: String(f.original || '') }))
      : [];
    const mappedNames = mappedFields.length
      ? mappedFields.map((f) => f.name)
      : Array.isArray(report.mappedNames)
        ? report.mappedNames.filter(Boolean).map(String)
        : [];
    return { mappedNames, mappedFields };
  } catch (_) {
    return { mappedNames: [], mappedFields: [] };
  }
}

async function mappedNamesFor(pythonId) {
  const meta = await mappedMeta(pythonId);
  return meta.mappedNames;
}

const tickets = new Map();
const TICKET_MS = 4 * 60 * 60 * 1000;
const PUBLIC_PREFIX = process.env.FFD_PUBLIC_PREFIX || '/api/ffd/proxy';
// Keep editor tickets across backend restarts. Otherwise an open editor loses its
// ticket and the iframe shows {"status":"expired","message":"Token not provided"}.
const ticketFile = path.join(os.tmpdir(), 'gens-ffd-tickets.json');

function loadTickets() {
  try {
    const saved = JSON.parse(fs.readFileSync(ticketFile, 'utf8'));
    const now = Date.now();
    for (const [ticket, row] of Object.entries(saved || {})) {
      if (row && row.tenantId && row.exp > now) tickets.set(ticket, row);
    }
  } catch (_) {}
}

function saveTickets() {
  try {
    const now = Date.now();
    const saved = {};
    for (const [ticket, row] of tickets.entries()) {
      if (row.exp > now) saved[ticket] = row;
      else tickets.delete(ticket);
    }
    fs.writeFileSync(ticketFile, JSON.stringify(saved), 'utf8');
  } catch (_) {}
}

loadTickets();

function issueTicket(tenantId) {
  const ticket = crypto.randomBytes(24).toString('hex');
  tickets.set(ticket, { tenantId, exp: Date.now() + TICKET_MS });
  saveTickets();
  return ticket;
}

function readTicket(req) {
  const t = req.query?.t || req.headers['x-ffd-ticket'] || req.cookies?.ffd_ticket;
  if (!t) return null;
  let row = tickets.get(String(t));
  if (!row) {
    loadTickets();
    row = tickets.get(String(t));
  }
  if (!row || row.exp < Date.now()) {
    tickets.delete(String(t));
    return null;
  }
  return { ticket: String(t), ...row };
}

function moneyIn(n) {
  const x = Math.round(Number(n) || 0);
  return x.toLocaleString('en-IN');
}

function fmtDate(v) {
  if (!v) return '';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return String(v);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' });
}

function normalizedKey(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function plainAmount(value) {
  const text = String(value ?? '').trim();
  if (/^rs\.?\s*/i.test(text) && /\d/.test(text)) {
    return text.replace(/^rs\.?\s*/i, '').replace(/\s*\/-\s*$/, '').trim();
  }
  return text;
}

function pickMappedValue(name, src, bag) {
  const read = (obj, key) => {
    if (!obj || obj[key] == null) return '';
    const text = String(obj[key]).trim();
    if (/^_+$/.test(text)) return '';
    return plainAmount(text);
  };
  let v = read(src, name) || read(bag, name);
  if (v) return v;
  const lower = String(name).toLowerCase();
  const normalized = normalizedKey(name);
  for (const obj of [src, bag]) {
    if (!obj) continue;
    const match = Object.keys(obj).find((k) => (k.toLowerCase() === lower || normalizedKey(k) === normalized) && read(obj, k));
    if (match) {
      v = read(obj, match);
      if (v) return v;
    }
  }
  const salaryName = normalized.startsWith('sal') ? normalized.slice(3) : `sal${normalized}`;
  for (const obj of [src, bag]) {
    if (!obj) continue;
    const match = Object.keys(obj).find((k) => normalizedKey(k) === salaryName && normalizedKey(k).startsWith('sal') && read(obj, k));
    if (match && !normalized.startsWith('sal')) {
      v = read(obj, match);
      if (v) return v;
    }
  }
  const hrAliases = {
    employee_id: ['Employee_ID', 'emp_code', 'empCode'],
    emp_code: ['Employee_ID', 'employee_id', 'empCode'],
    empcode: ['Employee_ID', 'employee_id', 'empCode'],
    employee_code: ['Employee_Code', 'Employee_ID', 'employee_id', 'empCode'],
    employee_name: ['Employee_Name'],
    reference_number: ['Reference_Number', 'Employee_ID', 'employee_id'],
    serial_number: ['Reference_Number'],
    father_name: ['Father_Name', 'fatherName'],
    permanent_address: ['Address', 'permanentAddress'],
    email: ['Email'],
    phone: ['Mobile', 'mobile'],
    mobile: ['phone', 'Mobile'],
    alternate_phone: ['alternateMobile', 'alternate_phone'],
    alternatemobile: ['alternate_phone', 'alternateMobile'],
    aadhaar_no: ['adhaarNo', 'aadhaar_no'],
    adhaarno: ['aadhaar_no', 'adhaarNo'],
    marital_status: ['martialStatus', 'marital_status'],
    martialstatus: ['marital_status', 'martialStatus'],
    date_of_birth: ['Date_of_Birth', 'dateOfBirth'],
    designation: ['Designation'],
    department: ['Department'],
    joining_date: ['Joining_Date'],
    work_location: ['Work_Location'],
    reporting_manager: ['Reporting_Manager'],
    issue_date: ['Letter_Date'],
    monthly_ctc: ['Monthly_Salary'],
    annual_ctc: ['Annual_CTC'],
    monthly_salary: ['Monthly_Salary', 'monthly_ctc'],
    basic_salary: ['Basic_Salary'],
    hra: ['HRA'],
    special_allowance: ['Allowance'],
    allowance: ['Allowance', 'special_allowance', 'sal_misc_allowance'],
    in_hand_monthly: ['Net_Salary'],
    fixed_cost: ['Fixed_Cost'],
    recruitment_cost: ['Recruitment_Cost'],
    training_cost: ['Training_Cost'],
    salary_per_day: ['Salary_Per_Day'],
    computer_time_per_day: ['Computer_Time_Per_Day'],
    calendar_days_month: ['Calendar_Days_Per_Month'],
    working_days_month: ['Working_Days_Per_Month'],
    company_name: ['Company_Name'],
    company_address: ['Company_Address'],
    hr_name: ['Authorized_Signatory'],
  };
  for (const a of hrAliases[lower] || []) {
    v = read(src, a) || read(bag, a);
    if (v) return v;
  }
  const aliases = {
    emp_code: ['Employee_ID', 'employee_id'],
    employee_id: ['Employee_ID', 'emp_code'],
    employee_name: ['Employee_Name'],
    serial_number: ['Reference_Number'],
    Employee_ID: ['emp_code'],
    Employee_Name: ['employee_name'],
  };
  for (const a of aliases[name] || []) {
    v = read(src, a) || read(bag, a);
    if (v) return v;
  }
  if (String(name).toLowerCase() === 'year') return String(new Date().getFullYear());
  return '';
}

function parseMoneyAmount(value) {
  const text = String(value ?? '')
    .replace(/rs\.?/gi, '')
    .replace(/₹/g, '')
    .replace(/\/-/g, '')
    .replace(/,/g, '')
    .trim();
  const match = text.match(/-?\d+(?:\.\d+)?/);
  return match ? Number(match[0]) || 0 : 0;
}

function studioFieldsFromVars(vars) {
  const monthly = parseMoneyAmount(vars.monthly_ctc || vars.Monthly_Salary);
  const rec = monthly * 0.6;
  const train = monthly * 0.4;
  const cal = 30;
  const salaryDay = monthly ? monthly / cal : 0;
  return {
    Employee_Name: vars.employee_name || '',
    Employee_ID: vars.employee_id || '',
    Employee_Code: vars.employee_id || vars.empCode || '',
    Father_Name: vars.father_name || '',
    Address: vars.permanent_address || vars.current_address || '',
    Email: vars.email || '',
    Mobile: vars.phone || '',
    Date_of_Birth: fmtDate(vars.date_of_birth),
    Designation: vars.designation || '',
    Department: vars.department || '',
    Joining_Date: fmtDate(vars.joining_date),
    Work_Location: vars.work_location || '',
    Reporting_Manager: vars.reporting_manager || '',
    Reference_Number: vars.employee_id || '',
    Letter_Date: fmtDate(vars.issue_date),
    Monthly_Salary: vars.monthly_ctc || (monthly ? moneyIn(monthly) : ''),
    Annual_CTC: vars.annual_ctc || '',
    Basic_Salary: vars.basic_salary || '',
    HRA: vars.hra || '',
    Allowance: vars.special_allowance || '',
    Net_Salary: vars.in_hand_monthly || '',
    Fixed_Cost: monthly ? moneyIn(monthly) : '',
    Recruitment_Cost: moneyIn(rec),
    Training_Cost: moneyIn(train),
    Salary_Per_Day: salaryDay ? moneyIn(salaryDay) : '',
    Computer_Time_Per_Day: salaryDay ? moneyIn(Math.floor(Math.round(salaryDay) / 2)) : '',
    Calendar_Days_Per_Month: String(cal),
    Working_Days_Per_Month: '22',
    Company_Name: vars.company_name || '',
    Company_Address: vars.company_address || '',
    Authorized_Signatory: vars.hr_name || '',
  };
}

function injectBridge(html, ticket) {
  const prefix = PUBLIC_PREFIX;
  const bridge = `<script>
window.FFD=${JSON.stringify({ prefix, t: ticket || '' })};
function ffdUrl(path){
  var p=String(path||'/');
  if(p.charAt(0)!=='/') p='/'+p;
  var u=window.FFD.prefix+p;
  if(window.FFD.t) u+= (u.indexOf('?')>=0?'&':'?')+'t='+encodeURIComponent(window.FFD.t);
  return u;
}
document.addEventListener('click',function(e){
  var a=e.target&&e.target.closest?e.target.closest('a[href]'):null;
  if(!a)return;
  var target;
  try{target=new URL(a.getAttribute('href'),location.href);}catch(_){return;}
  var path=target.pathname;
  while(path.length>1 && path.charAt(path.length-1)==='/')path=path.slice(0,-1);
  if(path!=='/' && path!==window.FFD.prefix)return;
  e.preventDefault();
  var here=location.pathname.match(/\\/(?:designer|edit|view)\\/([0-9a-f-]{36})/i);
  var linked=document.documentElement.innerHTML.match(/\\/designer\\/([0-9a-f-]{36})/i);
  var id=(here&&here[1])||(linked&&linked[1]);
  if(id)location.href=ffdUrl('/designer/'+id);
},true);
function ffdReportLocation(){
  if(window.parent&&window.parent!==window)window.parent.postMessage({type:'ffd-location',path:location.pathname},'*');
}
ffdReportLocation();
window.addEventListener('pageshow',ffdReportLocation);
var _fetch=window.fetch;
window.fetch=function(url,opts){
  if(typeof url==='string' && url.charAt(0)==='/' && url.indexOf(window.FFD.prefix)!==0){
    url=ffdUrl(url);
  }
  return _fetch(url,opts);
};
</script>`;
  let s = String(html);
  s = s.replace("$('image').src='/pageimage/'+cfg.id+'/'+page", "$('image').src=ffdUrl('/pageimage/'+cfg.id+'/'+page)");
  s = s.replace("$('advanced').href='/edit/'+cfg.id", "$('advanced').href=ffdUrl('/edit/'+cfg.id)");
  s = s.replace("$('master').href='/file/'+cfg.id+'/master.docx'", "$('master').href=ffdUrl('/file/'+cfg.id+'/master.docx')");
  s = s.replace("$('library').href='/'", "$('library').href='#'");
  // Links to the standalone template library used to leave the embedded editor and
  // could land on the backend root, which responds with "Cannot GET /".
  // Send those links back to this document's visual editor instead.
  const designerMatch = s.match(/\/designer\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
  if (designerMatch) {
    const back = `/designer/${designerMatch[1]}`;
    s = s.replace(/(<a\b[^>]*\bhref=)(["'])\/\2/gi, `$1$2${back}$2`);
    // The original preview uses an unquoted link: <a href=/>← Template library</a>
    s = s.replace(/(<a\b[^>]*\bhref=)\/(?=[\s>])/gi, `$1"${back}"`);
  } else {
    s = s.replace(/(<a\b[^>]*\bhref=)(["'])\/\2/gi, '$1$2#$2');
    s = s.replace(/(<a\b[^>]*\bhref=)\/(?=[\s>])/gi, '$1"#"');
  }
  s = s.replace("a.href='/run/'+cfg.id+'/'+r.id", "a.href=ffdUrl('/run/'+cfg.id+'/'+r.id)");
  s = s.replace("a.href='/file/'+cfg.id+'/original.doc'", "a.href=ffdUrl('/file/'+cfg.id+'/original.doc')");
  s = s.replaceAll("location.href=r.url", "location.href=ffdUrl(r.url)");
  // Iframe navigation and embedded PDF requests cannot send the Angular Authorization header.
  // Keep the editor ticket on every link, form and frame so those requests stay signed in.
  s = s.replace(/(href|src|action)="\/(?!\/)([^"]*)"/g, (_match, attr, path) => {
    let url = `${prefix}/${path}`;
    if (ticket && !/[?&]t=/.test(url)) {
      url += `${url.includes('?') ? '&' : '?'}t=${encodeURIComponent(ticket)}`;
    }
    return `${attr}="${url}"`;
  });
  s = s.replace(/(href|src|action)='\/(?!\/)([^']*)'/g, (_match, attr, path) => {
    let url = `${prefix}/${path}`;
    if (ticket && !/[?&]t=/.test(url)) {
      url += `${url.includes('?') ? '&' : '?'}t=${encodeURIComponent(ticket)}`;
    }
    return `${attr}='${url}'`;
  });
  // Unquoted attributes such as action=/create and href=/designer/... also leave the proxy.
  s = s.replace(/(\s(?:href|src|action)=)\/(?!\/)([^\s>"']*)/gi, (_match, attr, path) => {
    let url = `${prefix}/${path}`;
    if (ticket && !/[?&]t=/.test(url)) {
      url += `${url.includes('?') ? '&' : '?'}t=${encodeURIComponent(ticket)}`;
    }
    return `${attr}"${url}"`;
  });
  if (s.includes('<script>')) s = s.replace('<script>', `${bridge}<script>`);
  else s = bridge + s;
  return s;
}

function publicRow(row, extra = {}) {
  const p = toPlain(row) || row;
  return {
    id: p.id,
    name: p.name,
    status: p.status,
    category: p.category || 'custom',
    activeStatus: p.activeStatus || 'active',
    pageCount: p.pageCount,
    hasMapping: !!p.hasMapping,
    engine: p.engine,
    originalName: p.originalName,
    branchIds: Array.isArray(p.branchIds) ? p.branchIds : [],
    assignAllBranches: p.assignAllBranches !== false,
    letterheadBlank: !!p.letterheadBlank,
    letterheadPages: p.letterheadPages || 'all',
    letterheadHeaderMm: p.letterheadHeaderMm ?? 28,
    letterheadFooterMm: p.letterheadFooterMm ?? 40,
    pageSize: p.pageSize || 'A4',
    topPaddingMm: p.topPaddingMm ?? null,
    bottomPaddingMm: p.bottomPaddingMm ?? null,
    includeSalaryAnnexure: !!p.includeSalaryAnnexure,
    headerFooter: p.headerFooter || null,
    defaultFontFamily: p.defaultFontFamily || 'Times New Roman',
    defaultFontSize: p.defaultFontSize || '12pt',
    bodyHtml: p.bodyHtml || '',
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    ...extra,
  };
}

exports.health = async (req, res) => {
  try {
    const data = await py.health();
    return Helper.response(
      true,
      'FFD service is running',
      {
        ok: true,
        templates: data.templates,
        renderer: data.renderer || 'LibreOffice',
        libreoffice: data.libreoffice !== false,
        wordCom: 'optional',
      },
      res,
      200,
    );
  } catch (error) {
    return Helper.response(false, error.message, { ok: false, code: error.code || 'FFD_DOWN' }, res, 200);
  }
};

exports.listTemplates = async (req, res) => {
  try {
    const tenantId = req.users?.tenantId;
    if (!tenantId) return Helper.response(false, 'Unauthorized', {}, res, 200);
    const rows = await FfdTemplate.findAll({
      where: { tenantId },
      order: [['createdAt', 'DESC']],
    });
    return Helper.response(true, 'OK', rows.map(publicRow), res, 200);
  } catch (error) {
    return Helper.response(false, error.message, {}, res, 500);
  }
};

const drafts = new Map();

function draftMetaPath(pythonId) {
  return path.join(
    __dirname,
    '../../../../python-service/document-layout-studio/data',
    String(pythonId),
    'gens_draft.json',
  );
}

function rememberDraft(pythonId, meta) {
  drafts.set(String(pythonId), meta);
  try {
    fs.writeFileSync(draftMetaPath(pythonId), JSON.stringify(meta), 'utf8');
  } catch (_) {}
}

function forgetDraft(pythonId) {
  drafts.delete(String(pythonId));
  try {
    const file = draftMetaPath(pythonId);
    if (fs.existsSync(file)) fs.unlinkSync(file);
  } catch (_) {}
}

function readDraft(pythonId) {
  const id = String(pythonId || '');
  if (drafts.has(id)) return drafts.get(id);
  try {
    const file = draftMetaPath(id);
    if (!fs.existsSync(file)) return null;
    const meta = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (meta && meta.tenantId) {
      drafts.set(id, meta);
      return meta;
    }
  } catch (_) {}
  return null;
}

function draftOwned(pythonId, tenantId) {
  const d = readDraft(pythonId);
  return !!d && d.tenantId === tenantId;
}

exports.createDraft = async (req, res) => {
  const tenantId = req.users?.tenantId;
  const doc = req.files?.doc?.[0];
  const ref = req.files?.ref?.[0];
  try {
    if (!tenantId) return Helper.response(false, 'Unauthorized', {}, res, 200);
    if (!doc) return Helper.response(false, 'Word document (.doc / .docx) is required', {}, res, 200);
    const previous = String(req.body?.previousPythonId || '').trim();
    if (previous && draftOwned(previous, tenantId)) {
      forgetDraft(previous);
      try {
        await py.deleteTemplate(previous);
      } catch (_) {}
    }
    const displayName = String(req.body?.name || '').trim() || String(doc.originalname || 'Template').replace(/\.(docx?)$/i, '');
    const pythonName = `${displayName.slice(0, 80)} [draft ${crypto.randomBytes(4).toString('hex')}]`;
    const engine = String(req.body?.engine || 'lo').trim();
    const refIsPdf =
      !!ref &&
      (String(ref.originalname || '').toLowerCase().endsWith('.pdf') || String(ref.mimetype || '').includes('pdf'));
    const created = await py.createTemplate({
      name: pythonName,
      engine,
      docPath: doc.path,
      docOriginalName: doc.originalname,
      refPath: refIsPdf ? ref.path : undefined,
      refOriginalName: refIsPdf ? ref.originalname : undefined,
    });
    rememberDraft(String(created.id), {
      tenantId,
      name: displayName,
      originalName: doc.originalname,
      engine: created.engine,
      status: created.status,
      pageCount: created.generated_pages,
      category: String(req.body?.category || 'custom').trim() || 'custom',
    });
    return Helper.response(
      true,
      'Uploaded for preview. Save the template to store it.',
      {
        pythonId: created.id,
        name: displayName,
        originalName: doc.originalname,
        engine: created.engine,
        status: created.status,
        pageCount: created.generated_pages,
        category: String(req.body?.category || 'custom').trim() || 'custom',
        draft: true,
      },
      res,
      200,
    );
  } catch (error) {
    return Helper.response(false, error.message, {}, res, 200);
  } finally {
    try {
      if (doc?.path) fs.unlinkSync(doc.path);
    } catch (_) {}
    try {
      if (ref?.path) fs.unlinkSync(ref.path);
    } catch (_) {}
  }
};

exports.commitDraft = async (req, res) => {
  try {
    const tenantId = req.users?.tenantId;
    const body = req.body || {};
    const pythonId = String(body.pythonId || '').trim();
    if (!tenantId) return Helper.response(false, 'Unauthorized', {}, res, 200);
    if (!draftOwned(pythonId, tenantId)) {
      return Helper.response(false, 'Upload a Word document before saving', {}, res, 200);
    }
    const draft = readDraft(pythonId);
    const linked = await FfdTemplate.findOne({ where: { pythonId, tenantId } });
    if (linked) {
      forgetDraft(pythonId);
      return Helper.response(true, 'Template saved', publicRow(linked), res, 200);
    }
    const name = String(body.name || draft.name || '').trim();
    if (!name || name.length > 120) return Helper.response(false, 'Enter a valid template name', {}, res, 200);
    const duplicate = await FfdTemplate.findOne({
      where: {
        tenantId,
        [Op.and]: [where(fn('LOWER', fn('TRIM', col('name'))), name.toLowerCase())],
      },
    });
    if (duplicate) {
      return Helper.response(false, 'Template name already exists. Duplicate name ka data save nahi hoga. Dusra naam use karein.', {}, res, 200);
    }
    const branchIds = Array.isArray(body.branchIds) ? body.branchIds.filter(Boolean) : [];
    const assignAll = body.assignAllBranches !== false && !branchIds.length;
    const row = await FfdTemplate.create({
      tenantId,
      branchId: req.users.branchId && req.users.branchId !== 'null' ? req.users.branchId : null,
      pythonId,
      name,
      originalName: draft.originalName,
      engine: draft.engine,
      status: draft.status,
      category: String(body.category || draft.category || 'custom').trim() || 'custom',
      activeStatus: body.activeStatus === 'inactive' ? 'inactive' : 'active',
      branchIds: assignAll ? null : branchIds,
      assignAllBranches: assignAll,
      letterheadBlank: !!body.letterheadBlank,
      letterheadPages: ['1', '2', 'all'].includes(String(body.letterheadPages)) ? String(body.letterheadPages) : 'all',
      letterheadHeaderMm: Number.isFinite(Number(body.letterheadHeaderMm)) ? Number(body.letterheadHeaderMm) : 28,
      letterheadFooterMm: Number.isFinite(Number(body.letterheadFooterMm)) ? Number(body.letterheadFooterMm) : 40,
      pageSize: String(body.pageSize || 'A4'),
      topPaddingMm: body.topPaddingMm === null || body.topPaddingMm === '' ? null : Number(body.topPaddingMm),
      bottomPaddingMm: body.bottomPaddingMm === null || body.bottomPaddingMm === '' ? null : Number(body.bottomPaddingMm),
      includeSalaryAnnexure: !!body.includeSalaryAnnexure,
      headerFooter: body.headerFooter && typeof body.headerFooter === 'object' ? body.headerFooter : null,
      defaultFontFamily: String(body.defaultFontFamily || 'Times New Roman').slice(0, 64),
      defaultFontSize: String(body.defaultFontSize || '12pt').slice(0, 16),
      bodyHtml: body.bodyHtml != null ? String(body.bodyHtml) : '',
      pageCount: draft.pageCount,
      hasMapping: false,
      createdBy: req.users.id,
    });
    forgetDraft(pythonId);
    try {
      await py.applySpacing(pythonId, {
        topPaddingMm: row.topPaddingMm,
        bottomPaddingMm: row.bottomPaddingMm,
        letterheadHeaderMm: row.letterheadHeaderMm,
        letterheadFooterMm: row.letterheadFooterMm,
        letterheadBlank: row.letterheadBlank,
        letterheadPages: row.letterheadPages || 'all',
      });
    } catch (spacingError) {
      return Helper.response(false, `Template saved, but page spacing could not be applied: ${spacingError.message}`, publicRow(row), res, 200);
    }
    await writeAudit({
      req,
      actionType: 'FFD_TEMPLATE_CREATE',
      referenceId: row.id,
      newValue: publicRow(row),
      remarks: `Free-format template created: ${name}`,
    });
    return Helper.response(true, 'Template saved', publicRow(row), res, 200);
  } catch (error) {
    return Helper.response(false, error.message, {}, res, 200);
  }
};

exports.discardDraft = async (req, res) => {
  try {
    const tenantId = req.users?.tenantId;
    const pythonId = String(req.body?.pythonId || '').trim();
    if (!tenantId) return Helper.response(false, 'Unauthorized', {}, res, 200);
    const linked = pythonId ? await FfdTemplate.findOne({ where: { pythonId, tenantId } }) : null;
    if (!linked && draftOwned(pythonId, tenantId)) {
      forgetDraft(pythonId);
      try {
        await py.deleteTemplate(pythonId);
      } catch (_) {}
    }
    return Helper.response(true, 'Draft discarded', {}, res, 200);
  } catch (error) {
    return Helper.response(false, error.message, {}, res, 200);
  }
};

exports.downloadDraftFile = async (req, res) => {
  try {
    const tenantId = req.users?.tenantId;
    const pythonId = String(req.params.pythonId || '');
    const kind = String(req.params.kind || 'pdf').toLowerCase();
    if (!tenantId || !draftOwned(pythonId, tenantId)) {
      return Helper.response(false, 'Draft not found', {}, res, 200);
    }
    const fn = kind === 'docx' ? 'master.docx' : 'output.pdf';
    const file = await py.getFile(pythonId, fn);
    if (file.status >= 400) return Helper.response(false, 'File not available', {}, res, 200);
    const inline = String(req.query.inline || '') === '1';
    res.setHeader('Content-Type', kind === 'pdf' ? 'application/pdf' : file.ct || 'application/octet-stream');
    res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${fn}"`);
    return res.send(file.buf);
  } catch (error) {
    return Helper.response(false, error.message, {}, res, 200);
  }
};

async function studioEmployeeList(tenantId) {
  const rows = await empPersonal.findAll({
    where: { tenantId },
    attributes: ['id', 'empCode', 'firstName', 'lastName', 'status'],
    order: [['firstName', 'ASC']],
    limit: 2000,
    raw: true,
  });
  return rows.map((emp) => ({
    Gens_ID: String(emp.id),
    Employee_ID: String(emp.empCode || emp.id),
    Employee_Name: `${emp.firstName || ''} ${emp.lastName || ''}`.trim() || String(emp.empCode || 'Employee'),
    Status: String(emp.status || 'active').toLowerCase() === 'inactive' ? 'inactive' : 'active',
  }));
}

async function saveStudioEmployees(pythonId, tenantId) {
  try {
    const employees = await timed(studioEmployeeList(tenantId), 4000);
    await py.setEmployees(pythonId, employees);
  } catch (_) {}
}

function usableValue(v) {
  if (v == null) return '';
  if (typeof v === 'object' && !(v instanceof Date)) return '';
  const text = v instanceof Date
    ? v.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' })
    : String(v).trim();
  if (!text || /^_+$/.test(text) || /<[a-z][\s\S]*>/i.test(text)) return '';
  return text;
}

async function dynamicEmployeeValues(tenantId, employeeId, hrName) {
  let vars = null;
  try {
    vars = await timed(lightVars(tenantId, employeeId, hrName), 3000);
  } catch (_) {}
  if (!vars) return null;
  let full = null;
  try {
    full = await timed(employeeVars(tenantId, employeeId, hrName), 6000);
  } catch (_) {}
  const merged = { ...vars };
  if (full) {
    Object.keys(full).forEach((k) => {
      const text = usableValue(full[k]);
      if (text) merged[k] = full[k] instanceof Date ? text : full[k];
    });
  }
  const employee = {};
  Object.keys(merged).forEach((k) => {
    const text = usableValue(merged[k]);
    if (text) employee[k] = text;
  });
  // Make the employee's stored columns available under their database names too.
  try {
    const record = await empPersonal.findOne({ where: { id: employeeId, tenantId }, raw: true });
    const hidden = new Set([
      'id', 'tenantId', 'branchId', 'branchIds', 'token', 'webToken', 'deviceId', 'deviceToken',
      'profileImage', 'profileImageHash', 'password', 'createdBy', 'updatedBy',
      'designationId', 'departmentId', 'reportingPersonId', 'empType',
    ]);
    if (record) {
      Object.keys(record).forEach((key) => {
        if (hidden.has(key)) return;
        const text = usableValue(record[key]);
        if (text && !employee[key]) employee[key] = text;
      });
    }
  } catch (_) {}
  const studio = studioFieldsFromVars(merged);
  Object.keys(studio).forEach((k) => {
    const text = usableValue(studio[k]);
    if (text) employee[k] = text;
  });
  const amount = (v) => parseMoneyAmount(v);
  let monthly = amount(merged.monthly_ctc || studio.Monthly_Salary || employee.Monthly_Salary);
  if (!monthly) monthly = amount(employee.Fixed_Cost || employee.fixed_cost);
  if (!monthly) {
    const rec = amount(employee.Recruitment_Cost || employee.recruitment_cost);
    const train = amount(employee.Training_Cost || employee.training_cost);
    if (rec && train) monthly = Math.round(rec + train);
    else if (rec) monthly = Math.round(rec / 0.6);
    else if (train) monthly = Math.round(train / 0.4);
  }
  if (monthly) {
    const shown = moneyIn(monthly);
    employee.Monthly_Salary = shown;
    employee.monthly_ctc = employee.monthly_ctc || shown;
    const costs = studioFieldsFromVars({ ...employee, monthly_ctc: monthly });
    ['Recruitment_Cost', 'Training_Cost', 'Fixed_Cost', 'Salary_Per_Day', 'Computer_Time_Per_Day'].forEach((key) => {
      if (!parseMoneyAmount(employee[key]) && parseMoneyAmount(costs[key])) employee[key] = costs[key];
    });
    const lowerCosts = {
      recruitment_cost: costs.Recruitment_Cost,
      training_cost: costs.Training_Cost,
      fixed_cost: costs.Fixed_Cost,
      salary_per_day: costs.Salary_Per_Day,
      computer_time_per_day: costs.Computer_Time_Per_Day,
    };
    Object.keys(lowerCosts).forEach((key) => {
      if (!parseMoneyAmount(employee[key]) && parseMoneyAmount(lowerCosts[key])) employee[key] = lowerCosts[key];
    });
  }
  if (!monthly) {
    ['Recruitment_Cost', 'Training_Cost', 'recruitment_cost', 'training_cost', 'Fixed_Cost', 'fixed_cost'].forEach((k) => {
      if (employee[k] === '0') delete employee[k];
    });
  }
  return employee;
}

exports.openDraftEditor = async (req, res) => {
  try {
    const tenantId = req.users?.tenantId;
    const pythonId = String(req.body?.pythonId || '').trim();
    if (!tenantId || !draftOwned(pythonId, tenantId)) {
      return Helper.response(false, 'Draft not found', {}, res, 200);
    }
    await saveStudioEmployees(pythonId, tenantId);
    await writeHrVariables(pythonId, tenantId);
    const ticket = issueTicket(tenantId);
    res.cookie('ffd_ticket', ticket, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: TICKET_MS,
    });
    const editorPath = `ffd/proxy/designer/${pythonId}?t=${encodeURIComponent(ticket)}`;
    return Helper.response(true, 'OK', { editorPath, ticket }, res, 200);
  } catch (error) {
    return Helper.response(false, error.message, {}, res, 200);
  }
};

exports.createTemplate = async (req, res) => {
  const tenantId = req.users?.tenantId;
  if (!tenantId) return Helper.response(false, 'Unauthorized', {}, res, 200);
  const name = String(req.body?.name || '').trim();
  const engine = String(req.body?.engine || 'lo').trim();
    const doc = req.files?.doc?.[0];
    const ref = req.files?.ref?.[0];
    if (!name) return Helper.response(false, 'Template name is required', {}, res, 200);
    if (!doc) return Helper.response(false, 'Word document (.doc / .docx) is required', {}, res, 200);
    const refIsPdf =
      !!ref &&
      (String(ref.originalname || '').toLowerCase().endsWith('.pdf') || String(ref.mimetype || '').includes('pdf'));
    try {
      const dup = await FfdTemplate.findOne({
        where: {
          tenantId,
          [Op.and]: [where(fn('LOWER', fn('TRIM', col('name'))), name.toLowerCase())],
        },
      });
      if (dup) return Helper.response(false, 'Template name already exists', {}, res, 200);
      const created = await py.createTemplate({
        name,
        engine,
        docPath: doc.path,
        docOriginalName: doc.originalname,
        refPath: refIsPdf ? ref.path : undefined,
        refOriginalName: refIsPdf ? ref.originalname : undefined,
      });
    const row = await FfdTemplate.create({
      tenantId,
      branchId: req.users.branchId && req.users.branchId !== 'null' ? req.users.branchId : null,
      pythonId: created.id,
      name,
      originalName: doc.originalname,
      engine: created.engine,
      status: created.status,
      category: String(req.body?.category || 'custom').trim() || 'custom',
      activeStatus: 'active',
      assignAllBranches: true,
      pageCount: created.generated_pages,
      hasMapping: false,
      createdBy: req.users.id,
    });
    await writeAudit({
      req,
      actionType: 'FFD_TEMPLATE_CREATE',
      referenceId: row.id,
      newValue: publicRow(row),
      remarks: `Free-format template created: ${name}`,
    });
    return Helper.response(true, 'Template created', publicRow(row), res, 200);
  } catch (error) {
    return Helper.response(false, error.message, {}, res, 200);
  } finally {
    try {
      if (doc?.path) fs.unlinkSync(doc.path);
    } catch (_) {}
    try {
      if (ref?.path) fs.unlinkSync(ref.path);
    } catch (_) {}
  }
};

exports.getTemplate = async (req, res) => {
  try {
    const tenantId = req.users?.tenantId;
    const id = req.body?.id;
    if (!tenantId) return Helper.response(false, 'Unauthorized', {}, res, 200);
    const row = await FfdTemplate.findOne({ where: { id, tenantId } });
    if (!row) return Helper.response(false, 'Template not found', {}, res, 200);
    const meta = await mappedMeta(row.pythonId);
    return Helper.response(true, 'OK', publicRow(row, meta), res, 200);
  } catch (error) {
    return Helper.response(false, error.message, {}, res, 500);
  }
};

exports.updateTemplate = async (req, res) => {
  try {
    const tenantId = req.users?.tenantId;
    const body = req.body || {};
    const id = body.id;
    if (!tenantId) return Helper.response(false, 'Unauthorized', {}, res, 200);
    const row = await FfdTemplate.findOne({ where: { id, tenantId } });
    if (!row) return Helper.response(false, 'Template not found', {}, res, 200);
    const name = String(body.name || row.name).trim();
    if (!name || name.length > 120) return Helper.response(false, 'Enter a valid template name', {}, res, 200);
    if (name.toLowerCase() !== String(row.name || '').trim().toLowerCase()) {
      const dup = await FfdTemplate.findOne({
        where: {
          tenantId,
          id: { [Op.ne]: row.id },
          [Op.and]: [where(fn('LOWER', fn('TRIM', col('name'))), name.toLowerCase())],
        },
      });
      if (dup) return Helper.response(false, 'Template name already exists', {}, res, 200);
    }
    const branchIds = Array.isArray(body.branchIds) ? body.branchIds.filter(Boolean) : [];
    const assignAll = body.assignAllBranches !== false && !branchIds.length;
    await row.update({
      name,
      category: String(body.category || 'custom').trim() || 'custom',
      activeStatus: body.activeStatus === 'inactive' ? 'inactive' : 'active',
      branchIds: assignAll ? null : branchIds,
      assignAllBranches: assignAll,
      letterheadBlank: !!body.letterheadBlank,
      letterheadPages: ['1', '2', 'all'].includes(String(body.letterheadPages)) ? String(body.letterheadPages) : 'all',
      letterheadHeaderMm: Number.isFinite(Number(body.letterheadHeaderMm)) ? Number(body.letterheadHeaderMm) : row.letterheadHeaderMm,
      letterheadFooterMm: Number.isFinite(Number(body.letterheadFooterMm)) ? Number(body.letterheadFooterMm) : row.letterheadFooterMm,
      pageSize: String(body.pageSize || 'A4'),
      topPaddingMm: body.topPaddingMm === null || body.topPaddingMm === '' ? null : Number(body.topPaddingMm),
      bottomPaddingMm: body.bottomPaddingMm === null || body.bottomPaddingMm === '' ? null : Number(body.bottomPaddingMm),
      includeSalaryAnnexure: !!body.includeSalaryAnnexure,
      headerFooter: body.headerFooter && typeof body.headerFooter === 'object' ? body.headerFooter : row.headerFooter,
      defaultFontFamily: String(body.defaultFontFamily || 'Times New Roman').slice(0, 64),
      defaultFontSize: String(body.defaultFontSize || '12pt').slice(0, 16),
      bodyHtml: body.bodyHtml != null ? String(body.bodyHtml) : row.bodyHtml,
      updatedBy: req.users.id,
    });
    try {
      await py.applySpacing(row.pythonId, {
        topPaddingMm: row.topPaddingMm,
        bottomPaddingMm: row.bottomPaddingMm,
        letterheadHeaderMm: row.letterheadHeaderMm,
        letterheadFooterMm: row.letterheadFooterMm,
        letterheadBlank: row.letterheadBlank,
        letterheadPages: row.letterheadPages || 'all',
      });
    } catch (spacingError) {
      return Helper.response(false, `Template updated, but page spacing could not be applied: ${spacingError.message}`, publicRow(row), res, 200);
    }
    await writeAudit({
      req,
      actionType: 'FFD_TEMPLATE_UPDATE',
      referenceId: row.id,
      newValue: publicRow(row),
      remarks: `Free-format template updated: ${name}`,
    });
    return Helper.response(true, 'Template updated', publicRow(row), res, 200);
  } catch (error) {
    return Helper.response(false, error.message, {}, res, 200);
  }
};

exports.saveAsNewTemplate = async (req, res) => {
  let copiedId = '';
  try {
    const tenantId = req.users?.tenantId;
    const body = req.body || {};
    if (!tenantId) return Helper.response(false, 'Unauthorized', {}, res, 200);
    const row = await FfdTemplate.findOne({ where: { id: body.id, tenantId } });
    if (!row) return Helper.response(false, 'Template not found', {}, res, 200);
    const name = String(body.name || '').trim();
    if (!name || name.length > 120) return Helper.response(false, 'Enter a valid template name', {}, res, 200);
    if (name.toLowerCase() === String(row.name || '').trim().toLowerCase()) {
      return Helper.response(false, 'Enter a different template name to save it as a new template.', {}, res, 200);
    }
    const dup = await FfdTemplate.findOne({
      where: {
        tenantId,
        [Op.and]: [where(fn('LOWER', fn('TRIM', col('name'))), name.toLowerCase())],
      },
    });
    if (dup) return Helper.response(false, 'Template name already exists. Duplicate name ka data save nahi hoga. Dusra naam use karein.', {}, res, 200);

    const copied = await py.copyTemplate(row.pythonId, name);
    copiedId = copied.id;
    const source = toPlain(row);
    const branchIds = Array.isArray(body.branchIds) ? body.branchIds.filter(Boolean) : source.branchIds;
    const created = await FfdTemplate.create({
      tenantId,
      branchId: source.branchId || null,
      pythonId: copied.id,
      name,
      originalName: source.originalName,
      engine: copied.engine || source.engine,
      status: copied.status || source.status,
      category: String(body.category || source.category || 'custom').trim() || 'custom',
      activeStatus: body.activeStatus === 'inactive' ? 'inactive' : (body.activeStatus === 'active' ? 'active' : source.activeStatus),
      branchIds: branchIds || null,
      assignAllBranches: body.assignAllBranches !== undefined ? body.assignAllBranches !== false : source.assignAllBranches,
      letterheadBlank: body.letterheadBlank !== undefined ? !!body.letterheadBlank : !!source.letterheadBlank,
      letterheadPages: ['1', '2', 'all'].includes(String(body.letterheadPages)) ? String(body.letterheadPages) : (source.letterheadPages || 'all'),
      letterheadHeaderMm: Number.isFinite(Number(body.letterheadHeaderMm)) ? Number(body.letterheadHeaderMm) : source.letterheadHeaderMm,
      letterheadFooterMm: Number.isFinite(Number(body.letterheadFooterMm)) ? Number(body.letterheadFooterMm) : source.letterheadFooterMm,
      pageSize: String(body.pageSize || source.pageSize || 'A4'),
      topPaddingMm: body.topPaddingMm === undefined ? source.topPaddingMm : (body.topPaddingMm === null || body.topPaddingMm === '' ? null : Number(body.topPaddingMm)),
      bottomPaddingMm: body.bottomPaddingMm === undefined ? source.bottomPaddingMm : (body.bottomPaddingMm === null || body.bottomPaddingMm === '' ? null : Number(body.bottomPaddingMm)),
      includeSalaryAnnexure: body.includeSalaryAnnexure !== undefined ? !!body.includeSalaryAnnexure : !!source.includeSalaryAnnexure,
      headerFooter: body.headerFooter && typeof body.headerFooter === 'object' ? body.headerFooter : source.headerFooter,
      defaultFontFamily: String(body.defaultFontFamily || source.defaultFontFamily || 'Times New Roman').slice(0, 64),
      defaultFontSize: String(body.defaultFontSize || source.defaultFontSize || '12pt').slice(0, 16),
      bodyHtml: body.bodyHtml != null ? String(body.bodyHtml) : source.bodyHtml,
      pageCount: copied.generated_pages || source.pageCount,
      hasMapping: !!source.hasMapping,
      createdBy: req.users.id,
    });
    copiedId = '';
    try {
      await py.applySpacing(created.pythonId, {
        topPaddingMm: created.topPaddingMm,
        bottomPaddingMm: created.bottomPaddingMm,
        letterheadHeaderMm: created.letterheadHeaderMm,
        letterheadPages: created.letterheadPages || 'all',
        letterheadFooterMm: created.letterheadFooterMm,
        letterheadBlank: created.letterheadBlank,
      });
    } catch (_) {}
    await writeAudit({
      req,
      actionType: 'FFD_TEMPLATE_CREATE',
      referenceId: created.id,
      newValue: publicRow(created),
      remarks: `Free-format template saved as new: ${name}`,
    });
    return Helper.response(true, 'New template saved', publicRow(created), res, 200);
  } catch (error) {
    if (copiedId) {
      try { await py.deleteTemplate(copiedId); } catch (_) {}
    }
    return Helper.response(false, error.message, {}, res, 200);
  }
};

exports.downloadTemplateFile = async (req, res) => {
  try {
    const tenantId = req.users?.tenantId;
    const id = req.params.id;
    const kind = String(req.params.kind || 'pdf').toLowerCase();
    if (!tenantId) return Helper.response(false, 'Unauthorized', {}, res, 200);
    const row = await FfdTemplate.findOne({ where: { id, tenantId } });
    if (!row) return Helper.response(false, 'Template not found', {}, res, 200);
    const fn = kind === 'docx' ? 'master.docx' : 'output.pdf';
    const file = await py.getFile(row.pythonId, fn);
    if (file.status >= 400) return Helper.response(false, 'File not available', {}, res, 200);
    const inline = String(req.query.inline || '') === '1';
    const safe = `${(row.name || 'template').replace(/[^\w\-]+/g, '_')}_${fn}`;
    res.setHeader('Content-Type', file.ct || 'application/octet-stream');
    res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${safe}"`);
    return res.send(file.buf);
  } catch (error) {
    return Helper.response(false, error.message, {}, res, 200);
  }
};

exports.deleteTemplate = async (req, res) => {
  try {
    const tenantId = req.users?.tenantId;
    const id = req.body?.id;
    if (!tenantId) return Helper.response(false, 'Unauthorized', {}, res, 200);
    const row = await FfdTemplate.findOne({ where: { id, tenantId } });
    if (!row) return Helper.response(false, 'Template not found', {}, res, 200);
    try {
      await py.deleteTemplate(row.pythonId);
    } catch (_) {}
    await FfdRun.destroy({ where: { tenantId, templateId: row.id } });
    await row.destroy();
    await writeAudit({
      req,
      actionType: 'FFD_TEMPLATE_DELETE',
      referenceId: id,
      oldValue: publicRow(row),
      remarks: `Free-format template deleted: ${row.name}`,
    });
    return Helper.response(true, 'Template deleted', {}, res, 200);
  } catch (error) {
    return Helper.response(false, error.message, {}, res, 500);
  }
};

exports.openEditor = async (req, res) => {
  try {
    const tenantId = req.users?.tenantId;
    const id = req.body?.id;
    if (!tenantId) return Helper.response(false, 'Unauthorized', {}, res, 200);
    const row = await FfdTemplate.findOne({ where: { id, tenantId } });
    if (!row) return Helper.response(false, 'Template not found', {}, res, 200);
    await saveStudioEmployees(row.pythonId, tenantId);
    await writeHrVariables(row.pythonId, tenantId);
    const ticket = issueTicket(tenantId);
    res.cookie('ffd_ticket', ticket, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: TICKET_MS,
    });
    const editorPath = `ffd/proxy/designer/${row.pythonId}?t=${encodeURIComponent(ticket)}`;
    return Helper.response(true, 'OK', { editorPath, ticket }, res, 200);
  } catch (error) {
    return Helper.response(false, error.message, {}, res, 200);
  }
};

exports.previewValues = async (req, res) => {
  try {
    const snap = req.body?.employee;
    if (snap && typeof snap === 'object') {
      return Helper.response(true, 'OK', { employee: snap, mapped: [] }, res, 200);
    }
    const tenantId = req.users?.tenantId;
    const employeeId = coerceId(req.body?.employeeId);
    if (!tenantId) return Helper.response(false, 'Unauthorized', {}, res, 200);
    if (!employeeId) return Helper.response(false, 'Select an employee', {}, res, 200);
    // Include the employee's saved salary structure, including component values
    // such as sal_medical_allowance and sal_misc_allowance_annual.
    const employee = await dynamicEmployeeValues(tenantId, employeeId, req.users?.name);
    if (!employee) return Helper.response(false, 'Employee not found', {}, res, 200);
    const clean = {};
    Object.keys(employee).forEach((k) => {
      let text = usableValue(employee[k]);
      if (!text) return;
      // Salary annexure cells contain the amount only, such as "00 000".
      if (/^rs\.?\s*/i.test(text) && /\d/.test(text)) {
        text = text.replace(/^rs\.?\s*/i, '').replace(/\s*\/-\s*$/, '').trim();
      }
      if (text) clean[k] = text;
    });
    return Helper.response(true, 'OK', { employee: clean, mapped: [] }, res, 200);
  } catch (error) {
    return Helper.response(false, error.message || 'Could not load employee', {}, res, 200);
  }
};

function runIdentity(run) {
  if (run.employeeId) return `id:${run.employeeId}`;
  return `name:${String(run.employeeName || '').trim().toLowerCase()}`;
}

async function removeGeneratedRunFiles(run) {
  if (run.pythonRunId) {
    const tmpl = await FfdTemplate.findOne({
      where: { id: run.templateId, tenantId: run.tenantId },
    });
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (tmpl?.pythonId && uuid.test(String(tmpl.pythonId)) && uuid.test(String(run.pythonRunId))) {
      const runDir = path.join(
        __dirname,
        '../../../../python-service/document-layout-studio/data',
        String(tmpl.pythonId),
        'runs',
        String(run.pythonRunId),
      );
      fs.rmSync(runDir, { recursive: true, force: true });
    }
  }
  fs.rmSync(path.join(os.tmpdir(), 'ffd-html-runs', String(run.id)), { recursive: true, force: true });
}

// Keep only the newest generated document for the same employee and the same template.
async function removeOlderDuplicateRuns(tenantId, templateId, employeeId, employeeName, keepId) {
  const where = { tenantId, templateId };
  if (employeeId) where.employeeId = employeeId;
  const rows = await FfdRun.findAll({ where, order: [['createdAt', 'DESC'], ['id', 'DESC']] });
  const identity = employeeId
    ? `id:${employeeId}`
    : `name:${String(employeeName || '').trim().toLowerCase()}`;
  const same = rows.filter((run) => runIdentity(run) === identity && String(run.id) !== String(keepId || ''));
  for (const run of same) {
    try {
      await removeGeneratedRunFiles(run);
    } catch (_) {}
    await run.destroy();
  }
  return same.length;
}

async function removeExistingDuplicateRuns(rows) {
  const seen = new Set();
  const kept = [];
  for (const run of rows) {
    const key = `${run.templateId}|${runIdentity(run)}`;
    if (seen.has(key)) {
      try {
        await removeGeneratedRunFiles(run);
      } catch (_) {}
      await run.destroy();
      continue;
    }
    seen.add(key);
    kept.push(run);
  }
  return kept;
}

exports.generate = async (req, res) => {
  try {
    const tenantId = req.users?.tenantId;
    const id = coerceId(req.body?.id);
    const employeeId = coerceId(req.body?.employeeId);
    const { values, overlay: overlayIn } = req.body || {};
    const previewOnly = req.body?.preview === true;
    if (!tenantId) return Helper.response(false, 'Unauthorized', {}, res, 200);
    if (!id || !employeeId) return Helper.response(false, 'Select an employee', {}, res, 200);
    const row = await FfdTemplate.findOne({ where: { id, tenantId } });
    if (!row) return Helper.response(false, 'Template not found', {}, res, 200);
    const src = values && typeof values === 'object' ? values : {};
    let employee = { ...src };
    try {
      const vars = await timed(lightVars(tenantId, employeeId, req.users?.name), 2500);
      if (vars) employee = { ...vars, ...studioFieldsFromVars(vars), ...src };
    } catch (_) {}
    try {
      const full = await timed(employeeVars(tenantId, employeeId, req.users?.name), 6000);
      if (full) {
        const clean = {};
        Object.keys(full).forEach((k) => {
          const v = full[k];
          if (v == null) return;
          if (typeof v === 'object' && !(v instanceof Date)) return;
          const text = v instanceof Date ? v.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' }) : String(v);
          if (/<[a-z][\s\S]*>/i.test(text)) return;
          clean[k] = text;
        });
        employee = { ...clean, ...employee, ...src };
      }
    } catch (_) {}
    if (!String(employee.Employee_Name || employee.Employee_ID || '').trim()) {
      return Helper.response(false, 'Employee values missing', {}, res, 200);
    }
    try {
      const record = await empPersonal.findOne({ where: { id: employeeId, tenantId }, raw: true });
      const hidden = new Set([
        'id', 'tenantId', 'branchId', 'branchIds', 'token', 'webToken', 'deviceId', 'deviceToken',
        'profileImage', 'profileImageHash', 'password', 'createdBy', 'updatedBy',
        'designationId', 'departmentId', 'reportingPersonId', 'empType',
      ]);
      if (record) {
        Object.keys(record).forEach((key) => {
          if (hidden.has(key)) return;
          const text = usableValue(record[key]);
          if (text && !usableValue(employee[key])) employee[key] = text;
        });
      }
    } catch (_) {}
    const meta = await mappedMeta(row.pythonId);
    const filled = {};
    const bag = { ...employee, ...src };
    // Calculated bond costs shown as 0 should use the amount calculated from monthly CTC.
    const monthlyForCosts = parseMoneyAmount(bag.monthly_ctc || bag.Monthly_Salary);
    if (monthlyForCosts) {
      const costs = studioFieldsFromVars({ ...bag, monthly_ctc: monthlyForCosts });
      const calculated = {
        Recruitment_Cost: costs.Recruitment_Cost,
        recruitment_cost: costs.Recruitment_Cost,
        Training_Cost: costs.Training_Cost,
        training_cost: costs.Training_Cost,
        Fixed_Cost: costs.Fixed_Cost,
        fixed_cost: costs.Fixed_Cost,
        Salary_Per_Day: costs.Salary_Per_Day,
        salary_per_day: costs.Salary_Per_Day,
        Computer_Time_Per_Day: costs.Computer_Time_Per_Day,
        computer_time_per_day: costs.Computer_Time_Per_Day,
      };
      Object.keys(calculated).forEach((key) => {
        if (!parseMoneyAmount(bag[key]) && parseMoneyAmount(calculated[key])) bag[key] = calculated[key];
        if (Object.prototype.hasOwnProperty.call(src, key) && !parseMoneyAmount(src[key]) && parseMoneyAmount(calculated[key])) {
          src[key] = calculated[key];
        }
      });
    }
    const keys = meta.mappedNames.length ? meta.mappedNames : Object.keys(bag);
    keys.forEach((n) => {
      filled[n] = pickMappedValue(n, src, bag);
    });
    // A mapped key without a database value stays blank and does not stop generation.
    keys.forEach((n) => {
      if (filled[n] == null || /^_+$/.test(String(filled[n]).trim())) filled[n] = '';
    });
    const htmlSource = String(overlayIn?.bodyHtml || row.bodyHtml || '').trim();
    // Word templates keep the uploaded layout. Generate those through the formatting service.
    if (htmlSource && !row.pythonId) {
      const merged = {
        ...employee,
        employee_name: employee.Employee_Name,
        employee_id: employee.Employee_ID,
        father_name: employee.Father_Name,
        email: employee.Email,
        phone: employee.Mobile,
        designation: employee.Designation,
        department: employee.Department,
      };
      const html = fillTemplate(htmlSource, merged);
      if (previewOnly) {
        return Helper.response(
          true,
          'Preview ready',
          { html, employeeName: employee.Employee_Name, mode: 'html', preview: true },
          res,
          200,
        );
      }
      const run = await FfdRun.create({
        tenantId,
        templateId: row.id,
        employeeId,
        pythonRunId: null,
        employeeName: employee.Employee_Name,
        status: 'html',
        filledHtml: html,
        createdBy: req.users.id,
      });
      await removeOlderDuplicateRuns(tenantId, row.id, employeeId, employee.Employee_Name, run.id);
      await writeAudit({
        req,
        actionType: 'FFD_GENERATE',
        referenceId: run.id,
        employeeId,
        newValue: { template: row.name, employee: employee.Employee_Name, mode: 'html' },
        remarks: `Generated free-format HTML letter from ${row.name}`,
      });
      return Helper.response(
        true,
        'Document generated',
        { id: run.id, status: run.status, employeeName: run.employeeName, html, mode: 'html' },
        res,
        200,
      );
    }

    const payload = {
      employee,
      employeeId,
      employeeName: employee.Employee_Name,
      values: filled,
      overlay: {
        letterheadBlank: overlayIn?.letterheadBlank ?? !!row.letterheadBlank,
        letterheadPages: overlayIn?.letterheadPages || row.letterheadPages || 'all',
        headerFooter: overlayIn?.headerFooter || row.headerFooter || null,
      },
    };
    const result = await py.generate(row.pythonId, payload);
    if (previewOnly) {
      const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      let pdf = null;
      try {
        const file = await py.getRunFile(row.pythonId, result.id, 'generated.pdf');
        if (file.status < 400 && isValidDocument(file.buf, 'pdf')) pdf = file.buf;
      } finally {
        if (uuid.test(String(row.pythonId)) && uuid.test(String(result.id || ''))) {
          const runDir = path.join(
            __dirname,
            '../../../../python-service/document-layout-studio/data',
            String(row.pythonId),
            'runs',
            String(result.id),
          );
          fs.rmSync(runDir, { recursive: true, force: true });
        }
      }
      if (!pdf) return Helper.response(false, 'Preview not available', {}, res, 200);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'inline; filename="preview.pdf"');
      res.setHeader('X-FFD-Preview', '1');
      return res.send(pdf);
    }
    const run = await FfdRun.create({
      tenantId,
      templateId: row.id,
      employeeId,
      pythonRunId: result.id,
      employeeName: employee.Employee_Name,
      status: result.status || 'generated',
      createdBy: req.users.id,
    });
    await removeOlderDuplicateRuns(tenantId, row.id, employeeId, employee.Employee_Name, run.id);
    await row.update({ hasMapping: true });
    await writeAudit({
      req,
      actionType: 'FFD_GENERATE',
      referenceId: run.id,
      employeeId,
      newValue: { template: row.name, employee: employee.Employee_Name },
      remarks: `Generated free-format document from ${row.name}`,
    });
    return Helper.response(
      true,
      'Document generated',
      { id: run.id, status: run.status, employeeName: run.employeeName },
      res,
      200,
    );
  } catch (error) {
    return Helper.response(false, error.message, {}, res, 200);
  }
};

exports.listRuns = async (req, res) => {
  try {
    const tenantId = req.users?.tenantId;
    const templateId = req.body?.templateId;
    if (!tenantId) return Helper.response(false, 'Unauthorized', {}, res, 200);
    const where = { tenantId };
    if (templateId) where.templateId = templateId;
    const rows = await FfdRun.findAll({ where, order: [['createdAt', 'DESC'], ['id', 'DESC']] });
    const unique = await removeExistingDuplicateRuns(rows);
    const visible = unique.slice(0, 200);
    const templateIds = [...new Set(visible.map((r) => r.templateId).filter(Boolean))];
    const templates = templateIds.length
      ? await FfdTemplate.findAll({
          where: { tenantId, id: { [Op.in]: templateIds } },
          attributes: ['id', 'name'],
          raw: true,
        })
      : [];
    const names = Object.fromEntries(templates.map((t) => [String(t.id), t.name]));
    return Helper.response(
      true,
      'OK',
      visible.map((r) => ({ ...toPlain(r), templateName: names[String(r.templateId)] || '' })),
      res,
      200,
    );
  } catch (error) {
    return Helper.response(false, error.message, {}, res, 500);
  }
};

function sofficePath() {
  const candidates = [
    process.env.LIBREOFFICE_PATH,
    'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
    'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe',
    'soffice',
  ].filter(Boolean);
  return candidates.find((p) => p === 'soffice' || fs.existsSync(p)) || 'soffice';
}

function runSoffice(args) {
  return new Promise((resolve, reject) => {
    execFile(sofficePath(), args, { timeout: 90000, windowsHide: true }, (error, stdout, stderr) => {
      if (error) reject(new Error(stderr || error.message));
      else resolve(stdout);
    });
  });
}

async function convertHtmlRun(run, kind) {
  const html = String(run.filledHtml || '').trim();
  if (!html) throw new Error('Generated document content is missing');
  const cacheDir = path.join(os.tmpdir(), 'ffd-html-runs', String(run.id));
  fs.mkdirSync(cacheDir, { recursive: true });
  const target = path.join(cacheDir, kind === 'docx' ? 'document.docx' : 'document.pdf');
  if (fs.existsSync(target) && fs.statSync(target).size > 100) {
    const cached = fs.readFileSync(target);
    if (kind === 'docx' ? cached.slice(0, 2).toString() === 'PK' : cached.slice(0, 4).toString() === '%PDF') {
      return cached;
    }
  }
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'ffd-html-'));
  const source = path.join(work, 'document.html');
  const profile = path.join(work, 'profile');
  const page = `<!doctype html><html><head><meta charset="utf-8"><style>@page{size:A4;margin:16mm}body{font-family:'Times New Roman',serif;font-size:12pt}</style></head><body>${html}</body></html>`;
  fs.writeFileSync(source, page, 'utf8');
  try {
    const format = kind === 'docx' ? 'docx:MS Word 2007 XML' : 'pdf';
    await runSoffice([
      '--headless',
      '--norestore',
      `-env:UserInstallation=${pathToFileURL(profile).href}`,
      '--convert-to',
      format,
      '--outdir',
      work,
      source,
    ]);
    const produced = path.join(work, kind === 'docx' ? 'document.docx' : 'document.pdf');
    if (!fs.existsSync(produced)) throw new Error(`Could not create ${kind.toUpperCase()}`);
    const buf = fs.readFileSync(produced);
    const valid = kind === 'docx' ? buf.slice(0, 2).toString() === 'PK' : buf.slice(0, 4).toString() === '%PDF';
    if (!valid) throw new Error(`Could not create a valid ${kind.toUpperCase()}`);
    fs.writeFileSync(target, buf);
    return buf;
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

function isValidDocument(buf, kind) {
  if (!buf || buf.length < 5) return false;
  if (kind === 'docx') return buf.slice(0, 2).toString() === 'PK';
  return buf.slice(0, 4).toString() === '%PDF';
}

exports.downloadRun = async (req, res) => {
  try {
    const tenantId = req.users?.tenantId;
    const id = req.params.id;
    const kind = String(req.params.kind || 'pdf').toLowerCase() === 'docx' ? 'docx' : 'pdf';
    if (!tenantId) return Helper.response(false, 'Unauthorized', {}, res, 200);
    const run = await FfdRun.findOne({ where: { id, tenantId } });
    if (!run) return Helper.response(false, 'Document not found', {}, res, 200);
    const tmpl = await FfdTemplate.findOne({ where: { id: run.templateId, tenantId } });
    if (!tmpl) return Helper.response(false, 'Template not found', {}, res, 200);
    const fn = kind === 'docx' ? 'generated.docx' : 'generated.pdf';
    let buf = null;
    if (run.pythonRunId) {
      const file = await py.getRunFile(tmpl.pythonId, run.pythonRunId, fn);
      if (file.status < 400 && isValidDocument(file.buf, kind)) buf = file.buf;
    }
    if (!buf && run.filledHtml) buf = await convertHtmlRun(run, kind);
    if (!buf) return Helper.response(false, 'File not available', {}, res, 404);
    const docName = String(tmpl.name || '').replace(/[^\w\-]+/g, '_').replace(/^_|_$/g, '');
    const empName = String(run.employeeName || 'document').replace(/[^\w\-]+/g, '_').replace(/^_|_$/g, '');
    const safe = `${[docName, empName].filter(Boolean).join('_')}.${kind}`;
    const ct = kind === 'docx'
      ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      : 'application/pdf';
    res.setHeader('Content-Type', ct);
    res.setHeader('Content-Disposition', `attachment; filename="${safe}"`);
    return res.send(buf);
  } catch (error) {
    return Helper.response(false, error.message, {}, res, 500);
  }
};

exports.deleteRun = async (req, res) => {
  try {
    const tenantId = req.users?.tenantId;
    const id = req.body?.id;
    if (!tenantId) return Helper.response(false, 'Unauthorized', {}, res, 200);
    const run = await FfdRun.findOne({ where: { id, tenantId } });
    if (!run) return Helper.response(false, 'Document not found', {}, res, 200);
    if (run.pythonRunId) {
      const tmpl = await FfdTemplate.findOne({ where: { id: run.templateId, tenantId } });
      const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      if (tmpl?.pythonId && uuid.test(String(tmpl.pythonId)) && uuid.test(String(run.pythonRunId))) {
        const runDir = path.join(
          __dirname,
          '../../../../python-service/document-layout-studio/data',
          String(tmpl.pythonId),
          'runs',
          String(run.pythonRunId),
        );
        fs.rmSync(runDir, { recursive: true, force: true });
      }
    }
    fs.rmSync(path.join(os.tmpdir(), 'ffd-html-runs', String(run.id)), { recursive: true, force: true });
    await run.destroy();
    await writeAudit({
      req,
      actionType: 'FFD_RUN_DELETE',
      referenceId: id,
      employeeId: run.employeeId,
      oldValue: { employee: run.employeeName, templateId: run.templateId },
      remarks: `Generated free-format document deleted: ${run.employeeName || id}`,
    });
    return Helper.response(true, 'Document deleted', {}, res, 200);
  } catch (error) {
    return Helper.response(false, error.message, {}, res, 500);
  }
};

exports.updateLetterhead = async (req, res) => {
  try {
    const tenantId = req.users?.tenantId;
    if (!tenantId) return Helper.response(false, 'Unauthorized', {}, res, 401);

    const action = String(req.body?.action || '').trim();
    if (!['remove', 'replace', 'restore'].includes(action)) {
      return Helper.response(false, 'Choose remove, replace or restore for the letterhead', {}, res, 400);
    }
    if (action === 'replace' && !req.file) {
      return Helper.response(false, 'Choose a letterhead image to upload', {}, res, 400);
    }

    const templateId = String(req.body?.id || '').trim();
    const requestedPythonId = String(req.body?.pythonId || '').trim();
    let pythonId = '';
    if (templateId && templateId !== 'new') {
      const row = await FfdTemplate.findOne({ where: { id: templateId, tenantId } });
      if (row) pythonId = row.pythonId;
    }
    if (!pythonId && requestedPythonId) {
      const row = await FfdTemplate.findOne({ where: { pythonId: requestedPythonId, tenantId } });
      if (row || draftOwned(requestedPythonId, tenantId)) pythonId = requestedPythonId;
    }
    if (!pythonId) return Helper.response(false, 'Upload a Word document first', {}, res, 404);

    const removeFooter = !['0', 'false'].includes(String(req.body?.removeFooter ?? '1'));
    const requestedPages = String(req.body?.letterheadPages || '').trim();
    const letterheadPages = ['1', '2', 'all'].includes(requestedPages) ? requestedPages : '';
    const result = await py.updateLetterhead(pythonId, {
      action,
      removeFooter,
      image: req.file?.buffer,
      filename: req.file?.originalname,
      letterheadPages,
    });
    if (letterheadPages && templateId && templateId !== 'new') {
      const saved = await FfdTemplate.findOne({ where: { id: templateId, tenantId } });
      if (saved && saved.letterheadPages !== letterheadPages) {
        await saved.update({ letterheadPages });
      }
    }
    const messages = {
      remove: 'Letterhead removed from this document',
      replace: 'Letterhead updated on this document',
      restore: 'Original letterhead restored',
    };
    return Helper.response(true, messages[action], result, res, 200);
  } catch (error) {
    return Helper.response(false, error.message || 'Letterhead could not be updated', {}, res, 200);
  }
};

exports.proxy = async (req, res) => {
  try {
    const ticket = readTicket(req);
    const tenantId = ticket?.tenantId || req.users?.tenantId;
    if (!tenantId) {
      return res.status(401).send('Sign in required');
    }
    const rest = req.params[0] || '';
    const pyPath = `/${rest}`;
    const parts = rest.split('/').filter(Boolean);
    if (parts[0] === 'gens-employee-values' && parts[1]) {
      const employeeId = coerceId(parts[1]);
      if (!employeeId) return res.status(400).json({ error: 'Invalid employee' });
      const employee = await dynamicEmployeeValues(tenantId, employeeId, req.users?.name);
      if (!employee) return res.status(404).json({ error: 'Employee not found' });
      res.setHeader('Cache-Control', 'no-store');
      return res.json({ employee });
    }
    let pythonId = null;
    if (parts[0] === 'designer' || parts[0] === 'edit' || parts[0] === 'view' || parts[0] === 'pageimage' || parts[0] === 'file' || parts[0] === 'visualsave' || parts[0] === 'visualgenerate' || parts[0] === 'visualedit' || parts[0] === 'visualinplace' || parts[0] === 'visualhighlight' || parts[0] === 'visualimage' || parts[0] === 'visualspacing' || parts[0] === 'visualundo' || parts[0] === 'employee' || parts[0] === 'openword' || parts[0] === 'revision' || parts[0] === 'mapping' || parts[0] === 'generate' || parts[0] === 'margins') {
      pythonId = parts[1];
    } else if (parts[0] === 'run' || parts[0] === 'runfile') {
      pythonId = parts[1];
    }
    if (pythonId) {
      const owned = await FfdTemplate.findOne({ where: { pythonId, tenantId } });
      if (!owned && !draftOwned(pythonId, tenantId)) return res.status(403).send('Forbidden');
    }
    if (req.method === 'GET' && parts[0] === 'designer' && pythonId) {
      // Refresh the dropdown so active and inactive employees stay separated by current status.
      await saveStudioEmployees(pythonId, tenantId);
    }
    const headers = {};
    const skip = new Set(['host', 'connection', 'content-length', 'authorization']);
    Object.keys(req.headers).forEach((k) => {
      if (!skip.has(k.toLowerCase())) headers[k] = req.headers[k];
    });
    let body;
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      body = req.body && Buffer.isBuffer(req.body) ? req.body : undefined;
      if (!body && req.readable) {
        const chunks = [];
        for await (const c of req) chunks.push(c);
        body = Buffer.concat(chunks);
      }
    }
    const out = await py.proxyRaw(pyPath, { method: req.method, headers, body });
    let buf = out.buf;
    const ct = out.ct || '';
    if (/text\/html/i.test(ct)) {
      buf = Buffer.from(injectBridge(buf.toString('utf8'), ticket?.ticket || ''), 'utf8');
    } else if (/application\/json/i.test(ct)) {
      try {
        const obj = JSON.parse(buf.toString('utf8'));
        if (obj && typeof obj.url === 'string' && obj.url.startsWith('/')) {
          const t = ticket?.ticket;
          obj.url = `${PUBLIC_PREFIX}${obj.url}${t ? `?t=${encodeURIComponent(t)}` : ''}`;
          buf = Buffer.from(JSON.stringify(obj));
        }
      } catch (_) {}
    }
    res.status(out.status);
    res.setHeader('Content-Type', ct || 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-store');
    return res.send(buf);
  } catch (error) {
    return res.status(502).send(error.message || 'Proxy error');
  }
};

exports._tickets = tickets;
exports._readTicket = readTicket;
