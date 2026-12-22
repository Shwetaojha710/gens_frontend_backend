const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');
const { pathToFileURL } = require('url');
const PdfPrinter = require('pdfmake');

const LetterData = require('../models/letter_data');
const empPersonal = require('../models/empPersonal');
const Designation = require('../models/designation');
const Department = require('../models/department');
const Tenant = require('../models/tenant');
const Basic = require('../models/basic');
const Allowance = require('../models/allowance');
const letterData = require('../controller/tenant/letter_data');

const printer = new PdfPrinter({
  Roboto: {
    normal: 'Helvetica',
    bold: 'Helvetica-Bold',
    italics: 'Helvetica-Oblique',
    bolditalics: 'Helvetica-BoldOblique',
  },
});

const TEMPLATE_DIR = path.join(__dirname, '../templates/letter-approval');

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function multiline(value) {
  return escapeHtml(value).replace(/\r\n|\r|\n/g, '<br>');
}

function readFile(name) {
  return fs.readFileSync(path.join(TEMPLATE_DIR, name), 'utf8');
}

function letterheadDataUrl(tenant) {
  if (tenant?.letterhead) {
    const uploaded = path.join(__dirname, '../../upload', tenant.letterhead);
    try {
      return `data:image/png;base64,${fs.readFileSync(uploaded).toString('base64')}`;
    } catch (_) {}
  }
  const candidates = [
    path.join(__dirname, '../../../frontend/assets/img/Letterhead-2.png'),
    path.join(__dirname, '../../../frontend/dist/gens-frontend/browser/assets/img/Letterhead-2.png'),
    path.join(__dirname, '../templates/letter-approval/Letterhead-2.png'),
  ];
  for (const file of candidates) {
    try {
      return `data:image/png;base64,${fs.readFileSync(file).toString('base64')}`;
    } catch (_) {}
  }
  return '';
}

function ordinal(dateStr) {
  if (!dateStr) return '___';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return escapeHtml(dateStr);
  const day = d.getDate();
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const suffix = day >= 11 && day <= 13 ? 'th' : day % 10 === 1 ? 'st' : day % 10 === 2 ? 'nd' : day % 10 === 3 ? 'rd' : 'th';
  return `${day}<sup style="font-size:0.65em;vertical-align:super;">${suffix}</sup> ${months[d.getMonth()]}, ${d.getFullYear()}`;
}

function shortDate(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return escapeHtml(dateStr);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function dateWithOrdinal(dateStr, joiner) {
  if (!dateStr) return '';
  const raw = String(dateStr);
  const d = new Date(raw.includes('T') ? raw : `${raw}T00:00:00`);
  if (Number.isNaN(d.getTime())) return '';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'];
  const day = d.getDate();
  const suffix = day >= 11 && day <= 13 ? 'th' : day % 10 === 1 ? 'st' : day % 10 === 2 ? 'nd' : day % 10 === 3 ? 'rd' : 'th';
  return `${day}<sup class="ord-sup">${suffix}</sup>${joiner}${months[d.getMonth()]}, ${d.getFullYear()}`;
}

function numToWords(amount) {
  if (!amount) return 'zero';
  const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const n2w = (n) => {
    if (n < 20) return a[n];
    if (n < 100) return b[Math.floor(n / 10)] + (n % 10 ? ' ' + a[n % 10] : '');
    if (n < 1000) return a[Math.floor(n / 100)] + ' hundred' + (n % 100 ? ' and ' + n2w(n % 100) : '');
    if (n < 100000) return n2w(Math.floor(n / 1000)) + ' thousand' + (n % 1000 ? ' ' + n2w(n % 1000) : '');
    if (n < 10000000) return n2w(Math.floor(n / 100000)) + ' lakh' + (n % 100000 ? ' ' + n2w(n % 100000) : '');
    return n2w(Math.floor(n / 10000000)) + ' crore' + (n % 10000000 ? ' ' + n2w(n % 10000000) : '');
  };
  return n2w(Math.floor(amount));
}

function pageHtml(type, body, bgImage) {
  const pageStyle = bgImage
    ? `background-image:url('${bgImage}');background-size:100% 100%;background-repeat:no-repeat;`
    : '';
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(type)} letter</title>
<style>
  *{box-sizing:border-box;}
  @page{margin:0;size:A4;}
  body{margin:0;font-family:"Times New Roman",serif;font-size:12px;color:#000;background:#fff;}
  .page{width:21cm;min-height:29.7cm;padding:100px 60px 60px;${pageStyle}}
  .page--plain{padding:15mm 20mm;}
  table{width:100%;border-collapse:collapse;}
  th,td{border:1px solid #000;padding:4px 6px;}
  .no-border td{border:none;}
  ol,ul{padding-left:20px;}
  li{margin-bottom:6px;font-size:12px;}
  p{margin:8px 0;text-align:justify;}
  h3{text-align:center;font-weight:bold;}
  sup{font-size:0.7em;vertical-align:super;}
  @media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact;}}
</style></head><body><div class="page ${type === 'appointment' ? 'page--plain' : ''}">${body}</div></body></html>`;
}

function offerBody(emp, data, tenant) {
  const parentPrefix = String(emp.gender || '').toLowerCase() === 'female' ? 'D/O' : 'S/O';
  const name = escapeHtml(`${emp.firstName || ''} ${emp.lastName || ''}`.trim());
  return `
<table class="no-border" style="margin-top:20px;font-size:11px;">
  <tr>
    <td><b>Ref: Quaere/Emp/Offer/${escapeHtml(data.refNo || '')}</b></td>
    <td style="text-align:right"><b>Dated: ${ordinal(data.offerDate)}</b></td>
  </tr>
</table>
<div style="margin:30px 0;line-height:1.8;font-size:11px;">
  <b>${name}</b><br>${parentPrefix} ${escapeHtml(emp.fatherName || '')}<br>${multiline(emp.permanentAddress || emp.address || '')}
</div>
<p style="margin:20px 0;font-weight:bold;font-size:11px;">Dear ${escapeHtml(emp.firstName || '')},</p>
<div style="font-size:11px;line-height:1.6;">
  <p>With reference to your application and subsequent interview with us, we are pleased to offer you employment in our Company as <b>${escapeHtml(data.designation || emp.designation || '')}</b> in the <b>${escapeHtml(data.department || emp.department || '')}</b> at our Head Office - ${escapeHtml(tenant.companyAddress || '')}, as per the mutually agreed terms and conditions discussed with you at the time of interview.</p>
  <p>You are requested to report for joining on or before <b>${ordinal(emp.joiningDate || data.joiningDate)}</b>.</p>
  <p>You are advised to submit the following documents at the time of joining:</p>
  <ol>
    <li>Three Latest passport size color photographs.</li>
    <li>Self-attested copy of address proof &amp; ID proof.</li>
    <li>One set of all credentials (mark sheet of 10th &amp; 12th and pass certificate with Degree/Diploma).</li>
    <li>Salary proof from previous Company.</li>
    <li>Relieving Letter/ No dues/ Clearance Certificate from all previous employers.</li>
    <li>Two references of immediate reporting person (one of current employer &amp; one of previous employer).</li>
  </ol>
  <p>This offer would automatically stand revoked in the event of not reporting at the date specified above and / or you not complying with any other terms &amp; conditions of employment or in case of a negative reference check received. At the time of joining, the formal appointment letter, containing detailed terms &amp; conditions, will be issued to you.</p>
  <p>We take this opportunity to welcome you to our Company and look forward to a long and mutually beneficial association with you.</p>
  <p>Please confirm your acceptance of this offer by signing and returning a copy of this letter to us.</p>
</div>
<table class="no-border" style="margin-top:40px;font-size:11px;">
  <tr>
    <td style="width:50%;vertical-align:top;"><p>Thanks &amp; Regards</p><br><br><p><b>Human Resource Dept</b></p></td>
    <td style="width:50%;text-align:right;vertical-align:top;"><p>Agreed &amp; Accepted</p><p style="margin-top:40px;"><b>${name}</b></p></td>
  </tr>
</table>`;
}

function appointmentBody(emp, data, tenant) {
  const joiningDate = data.joiningDate || emp.joiningDate || '';
  const fmtJoining = shortDate(joiningDate);
  const designation = escapeHtml(data.designation || emp.designation || '');
  const salaryTable = data.salaryTable || null;
  const ctc = Number(data.ctc || 0);
  const name = escapeHtml(`${emp.firstName || ''} ${emp.lastName || ''}`.trim());
  const fmt = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
  const signature = data.signature
    ? `<div style="margin-top:8px;"><img src="${escapeHtml(data.signature)}" style="height:60px;border:1px solid #ccc;" alt="Employee Signature"/><br><small style="color:#555;">Digitally signed by ${name}</small></div>`
    : '<p>(Signature of Employee)</p>';
  const annexure = salaryTable ? `
<div style="page-break-before:always;"></div>
<h4 style="text-align:center;"><u>Annexure "A"</u></h4>
<p><b>Cost to Company Details</b></p>
<p>In continuation to our appointment letter dated ${fmtJoining}, the breakup of your salary will be as follows:</p>
<h4 style="text-align:center;font-size:12px;"><u>Salary Annexure</u></h4>
<table>
  <tr><th>Particulars</th><th>Annual</th><th>Monthly</th></tr>
  <tr><td><b>Gross Remuneration</b></td><td>${fmt(salaryTable.totalEarning)}</td><td>${fmt(salaryTable.totalEarning / 12)}</td></tr>
  ${(salaryTable.earnings || []).map((item) => `<tr><td>${escapeHtml(item.name || item.component_name || '')}</td><td>${fmt(item.finalAmount)}</td><td>${fmt(item.finalAmount / 12)}</td></tr>`).join('')}
  <tr><td><b>Parts of Benefits</b></td><td></td><td></td></tr>
  ${(salaryTable.deductions || []).map((item) => `<tr><td>${escapeHtml(item.component_name || item.name || '')}</td><td>${fmt(item.finalAmount)}</td><td>${fmt(item.finalAmount / 12)}</td></tr>`).join('')}
  <tr><td><b>In Hand Remuneration</b></td><td>${fmt(salaryTable.netSalary)}</td><td>${fmt(salaryTable.netSalary / 12)}</td></tr>
  <tr><td><b>Total Cost to the Company (Annual)</b></td><td>${fmt(ctc)}</td><td>${fmt(ctc / 12)}</td></tr>
  <tr><td colspan="3"><b>Annual Cost to Company (In Words) - ${numToWords(ctc)}</b></td></tr>
</table>
<p>Regards</p><p>Authorized Signatory</p><p>For ${escapeHtml(tenant.companyName || '')}</p>` : '';

  return `
<h3 style="text-align:center;text-decoration:underline;">APPOINTMENT LETTER</h3>
<table class="no-border">
  <tr>
    <td style="vertical-align:top;">
      <p style="margin:0;font-weight:bold;">${name}</p>
      <p style="margin:0;font-weight:bold;">${String(emp.gender || '').toLowerCase() === 'female' ? 'D/O' : 'S/O'} ${escapeHtml(emp.fatherName || '')}</p>
      <p style="margin:0;font-weight:bold;">${multiline(emp.permanentAddress || emp.address || '')}</p>
    </td>
    <td style="text-align:right;vertical-align:top;">
      <p style="margin:0;font-weight:bold;">Date: ${fmtJoining}</p>
      <p style="margin:0;font-weight:bold;">Ref No: ${escapeHtml(data.ref_no || '')}</p>
    </td>
  </tr>
</table>
<p>Dear ${name},</p>
<p>The management takes great pride in informing you that you have been appointed as <b>${designation}</b> in our company presently posted at ${escapeHtml(tenant.companyAddress || '')}, w.e.f ${fmtJoining}. You will be required to sign our NDA, Service Agreement and Separation Policy.</p>
<p>Your appointment shall be subject to the following terms and conditions:</p>
<ol>
  <li>That your probation will be of three months that can be extended based on your performance and confirmation will be written no deemed confirmation shall be effective on your employment.</li>
  <li>That before completion of probation either party can terminate the employment without notice.</li>
  <li>Your resignation will become effective and final upon acceptance by the Management not withstanding that the communication of the acceptance of resignation has reached you or not. However, it will be the prerogative of the Management to accept or not your resignation. In case of any misconduct on your part, your services can be terminated with immediate effect without assigning any reason and without giving to you any notice or notice pay in lieu of notice or any other claim, compensation or damages.</li>
  <li>Your employment with the Company may be terminated after giving a notice of minimum 90 days (depend upon the position in company) or salary in lieu thereof. You are bound to give 90 days notice before leaving the services of the Company.</li>
  <li>That you will be paid monthly emoluments of Rs. ${fmt(ctc)}/- inclusive of Basic, and other allowances per month, subject to deduction of any statutory or other deductions (cost to company) as attached as Annexure "A".</li>
  <li>That the bifurcation of your salary into various heads is at the sole discretion of the Management. The Management is further empowered to re-structure your salary at any time in future at its sole discretion.</li>
  <li>That your increments will be based upon your all round performance and professional efficiency. Increments are neither automatic nor a right.</li>
  <li>That you are liable to be transferred to any other location, establishment, outlet, unit, branch, subsidiary, associate, office, department, post or place etc.</li>
  <li>That you will devote whole time to the business of the Company and shall diligently and efficiently carry out the duties entrusted to you by the Company from time to time.</li>
  <li>That you will be governed by the rules, regulations, service conditions, employee hand-book, notices, circulars and instructions as are in force at present and as may be amended from time to time.</li>
</ol>
<p>In case the terms and conditions as mentioned above are acceptable to you, please sign on each page of the duplicate copy of this letter in token of your acceptance of them.</p>
<p>We welcome you to the Quaere family and wish you good luck.</p>
<p>Sincerely,</p><br>
<p><b>Auth Signatory</b></p>
<p>${escapeHtml(tenant.companyName || '')}</p>
<br>
<p><b>Acceptance:</b></p>
<p>I, <b>${name}</b>, have carefully read and understood the terms and conditions of my appointment as mentioned herein above, and I agree and undertake to abide by them.</p>
<br>
${signature}
${annexure}`;
}

function relievingBody(emp, data) {
  const name = escapeHtml(`${emp.firstName || ''} ${emp.lastName || ''}`.trim());
  const female = String(emp.gender || '').toLowerCase() === 'female';
  return `
<table class="no-border" style="margin-bottom:20px;">
  <tr>
    <td><b>Ref: Quaere/Emp/Relieving/${escapeHtml(data.refNo || '')}</b></td>
    <td style="text-align:right"><b>Dated: ${ordinal(data.relievingDate)}</b></td>
  </tr>
</table>
<div style="margin:20px 0;line-height:1.8;">
  ${name}<br>${female ? 'D/O' : 'S/O'} <b>${escapeHtml(emp.fatherName || '')}</b><br>${multiline(emp.permanentAddress || emp.address || '')}
</div>
<div style="margin:30px 0 20px;">Subject: <b><u>Relieving Cum Experience Letter</u></b></div>
<div style="margin:20px 0;font-weight:bold;">Dear ${female ? 'Ms.' : 'Mr.'} ${name},</div>
<p>You are hereby relieved from the services of the company by the closing hours of ${ordinal(data.relievingDate)}.</p>
<p>We wish to place on record that you had been under the employment from ${ordinal(data.joiningDate || emp.joiningDate)} to ${ordinal(data.relievingDate)} with the current position as ${escapeHtml(data.designation || emp.designation || '_______________')}.</p>
<p>All the dues will be paid to you as Full &amp; Final Settlement.</p>
<p>We thank you for your contribution to the Company and wish you all success in your future endeavors.</p>
<div style="margin-top:60px;">With warm regards,<br><br><br><b>Human Resource Department</b><br>Date: ${ordinal(new Date().toISOString())}</div>`;
}

function pdfBuffer(definition) {
  return new Promise((resolve, reject) => {
    const doc = printer.createPdfKitDocument(definition);
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.end();
  });
}

async function loadLetterContext(record) {
  const [emp, tenant] = await Promise.all([
    empPersonal.findOne({ where: { id: record.employeeId, tenantId: record.tenantId }, raw: true }),
    Tenant.findOne({
      where: { id: record.tenantId },
      attributes: ['companyName', 'companyAddress', 'letterhead'],
      raw: true,
    }),
  ]);
  const employee = emp || {
    id: record.employeeId,
    firstName: '',
    lastName: '',
    fatherName: '',
    permanentAddress: '',
    address: '',
    gender: '',
    empCode: '',
    joiningDate: record.data?.joiningDate || '',
  };
  const [designation, department] = await Promise.all([
    employee.designationId ? Designation.findOne({ where: { id: employee.designationId, tenantId: record.tenantId }, raw: true }) : null,
    employee.departmentId ? Department.findOne({ where: { id: employee.departmentId, tenantId: record.tenantId }, raw: true }) : null,
  ]);
  return {
    emp: {
      ...employee,
      firstName: employee.firstName || '',
      lastName: employee.lastName || '',
      designation: designation?.name || record.data?.designation || '',
      department: department?.name || record.data?.department || '',
    },
    designation,
    department,
    tenant: tenant || {},
  };
}

function calcAge(dob) {
  if (!dob) return '____';
  let birthDate;
  const raw = String(dob).trim();
  if (raw.includes('/')) {
    const [dd, mm, yyyy] = raw.split('/');
    birthDate = new Date(Number(yyyy), Number(mm) - 1, Number(dd));
  } else {
    birthDate = new Date(raw.includes('T') ? raw : `${raw}T00:00:00`);
  }
  if (Number.isNaN(birthDate.getTime())) return '____';
  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  const m = today.getMonth() - birthDate.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) age--;
  return age >= 0 ? age : '____';
}

async function salaryForService(record, emp) {
  const [basics, allowances] = await Promise.all([
    Basic.findAll({
      where: { tenantId: record.tenantId, employeeId: record.employeeId, status: 'active' },
      raw: true,
    }),
    Allowance.findAll({
      where: { tenantId: record.tenantId, employeeId: record.employeeId, status: 'active' },
      raw: true,
    }),
  ]);
  const toMonthly = (item) => Math.round(Number(item.finalAmount || item.calculated_amount || 0) / 12);
  const rows = [
    ...basics.map((item) => ({ name: item.component_name || item.name || 'Basic', amount: toMonthly(item) })),
    ...allowances.map((item) => ({ name: item.component_name || item.name || 'Allowance', amount: toMonthly(item) })),
  ].filter((row) => Number(row.amount) > 0);
  const ctc = Math.round(Number(basics[0]?.finalCTC || 0) / 12);
  return { rows, ctc };
}

function stripAngular(html) {
  let content = html.replace(/<!--[\s\S]*?-->/g, '');
  const start = content.search(/<div id="(?:nda-doc|service-agreement-doc)"/);
  if (start >= 0) content = content.slice(start);
  return content;
}

function replaceInputs(html, values) {
  return html.replace(/<input\b[^>]*>/gi, (tag) => {
    const model = tag.match(/\[\(ngModel\)\]="([^"]+)"/);
    if (!model) return '';
    const key = model[1];
    let value = '';
    if (key.startsWith('form.')) value = values.form?.[key.slice(5)];
    else if (key.startsWith('personalDetails.')) value = values.personalDetails?.[key.slice(16)];
    if (value == null || value === '') value = '________';
    if (/type="date"/.test(tag) && value !== '________') {
      const d = new Date(`${String(value).slice(0, 10)}T00:00:00`);
      if (!Number.isNaN(d.getTime())) {
        value = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
      }
    }
    return `<span class="print-field-value" style="font-weight:bold;">${escapeHtml(value)}</span>`;
  });
}

async function renderNda(record, ctx) {
  let html = stripAngular(readFile('nda.html'));
  const css = readFile('nda.css');
  const data = record.data || {};
  const emp = ctx.emp;
  const gender = String(emp.gender || '');
  const designation = data.designation || emp.designation || '';
  html = html.replace(
    /<span \*ngIf="personalDetails\.gender=='Male'"> S\/O <\/span>\s*<span \*ngIf="personalDetails\.gender=='Female'"> D\/O <\/span>/,
    gender === 'Male' ? ' S/O ' : gender === 'Female' ? ' D/O ' : ' ',
  );
  const datePreview = data.date ? `(${dateWithOrdinal(data.date, ' ')})` : '';
  html = html.replace(
    /<span \*ngIf="personalDetails\.date"[^>]*>\s*<\/span>/,
    datePreview ? `<span class="nda-date-preview" style="font-weight: normal; margin-left: 6px;">${datePreview}</span>` : '',
  );
  html = replaceInputs(html, {
    personalDetails: { date: data.date || '', place: data.place || '' },
  });
  const title = gender.trim().toLowerCase() === 'male' ? 'Mr.' : 'Ms.';
  const values = {
    'personalDetails?.firstName': emp.firstName || '',
    'personalDetails?.lastName': emp.lastName || '',
    'personalDetails?.fatherName': emp.fatherName || '',
    'personalDetails?.permanentAddress': emp.permanentAddress || '',
    'tenant?.companyName': ctx.tenant.companyName || '',
    companyAddress: ctx.tenant.companyAddress || '',
    getTitle: title,
    designation: designation || '_______________',
  };
  html = html.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, expr) => {
    const key = expr.trim();
    if (key === 'getTitle()') return escapeHtml(values.getTitle);
    if (key === 'designation || \'_______________\'' || key.startsWith('designation')) return escapeHtml(values.designation);
    if (Object.prototype.hasOwnProperty.call(values, key)) return escapeHtml(values[key]);
    return '';
  });
  const bg = letterheadDataUrl(ctx.tenant);
  const background = bg
    ? `.nda-first-page{background-image:url('${bg}');background-size:100% 100%;background-repeat:no-repeat;}`
    : '';
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>NDA</title><style>
@page { size: A4; margin: 12mm 18mm; }
body { font-family: 'Times New Roman', Times, serif; font-size: 10pt; margin: 0; }
${css}
${background}
.form-control{display:none}
</style></head><body>${html}</body></html>`;
}

async function renderService(record, ctx) {
  let html = stripAngular(readFile('service.html'));
  const css = readFile('service.css');
  const emp = ctx.emp;
  const data = record.data || {};
  const form = {
    serialNumber: '11 AB',
    representativeName: 'Sanjay Sharma',
    representativeTitle: 'Senior Vice President',
    suretyName: emp.guarantorName || '',
    suretyRelation: emp.guarantorRelation || 'elder sister',
    suretyAge: emp.guarantorAge ?? '',
    location: 'Lucknow',
    coverServiceMonths: 24,
    servicePeriodMonths: 18,
    ftMonths: 6,
    ctc: 0,
    fixedCost: 0,
    recruitmentCost: 0,
    trainingCost: 0,
    salaryPerDay: 0,
    computerTimePerDay: 0,
  };
  const {
    ctc, basic, hra, misc, medical, conveyance, education,
    performanceBonus, salaryPerDay, computerTimePerDay,
    fixedCost, recruitmentCost, trainingCost,
    ...rest
  } = data;
  Object.assign(form, rest);
  const salary = await salaryForService(record, emp);
  if (salary.ctc) form.ctc = salary.ctc;
  if (form.ctc) {
    const amount = Number(form.ctc) || 0;
    form.fixedCost = Math.round(amount);
    form.recruitmentCost = Math.round(amount * 0.6);
    form.trainingCost = Math.round(amount * 0.4);
    form.salaryPerDay = Math.round(amount / 30);
    form.computerTimePerDay = Math.floor(form.salaryPerDay / 2);
  }

  const salaryRows = salary.rows.length
    ? salary.rows.map((row, i) => `<tr><td>${i + 1}.</td><td>${escapeHtml(row.name)}</td><td>${escapeHtml(row.amount)}/-</td></tr>`).join('')
    : '';
  html = html.replace(
    /<tr \*ngFor="let row of salaryComponents; let i = index">[\s\S]*?<\/tr>/,
    salaryRows,
  );
  html = html.replace(
    /<tr \*ngIf="!salaryComponents\?\.length">[\s\S]*?<\/tr>/,
    salary.rows.length ? '' : '<tr><td colspan="3">No salary components found</td></tr>',
  );
  html = html.replace(
    /<span \[innerHTML\]="formatJoiningDateHtml\(personalDetails\?\.joiningDate\)"><\/span>/,
    `<span>${dateWithOrdinal(emp.joiningDate, ' of ') || '____ of ____, ____'}</span>`,
  );
  html = replaceInputs(html, { form });

  const genderKey = String(emp.gender || '').trim().toLowerCase();
  const employeeName = `${emp.firstName || ''} ${emp.lastName || ''}`.trim();
  const address = emp.permanentAddress || emp.address || '________________________________';
  const company = ctx.tenant.companyName || 'Quaere Etechnologies Pvt. Ltd.';
  let companyAddress = String(ctx.tenant.companyAddress || '').trim();
  if (!/cyber\s*tower/i.test(companyAddress)) {
    companyAddress = '7th Floor, Cyber Tower, Vibhuti Khand, Gomti Nagar, Lucknow, Uttar Pradesh 226010';
  }
  const joining = emp.joiningDate ? new Date(emp.joiningDate) : new Date();
  const year = Number.isNaN(joining.getTime()) ? new Date().getFullYear() : joining.getFullYear();
  const employeeAge = emp.dateOfBirth ? calcAge(emp.dateOfBirth) : (emp.age != null && emp.age !== '' ? emp.age : '____');
  const values = {
    "personalDetails?.empCode || '________'": emp.empCode || '________',
    year,
    "tenant?.companyName || 'Quaere Etechnologies Pvt. Ltd.'": company,
    companyAddress,
    'getTitle()': genderKey === 'male' ? 'Mr.' : 'Ms.',
    employeeName,
    'getRelation()': genderKey === 'male' ? ' S/O' : ' D/O',
    fatherName: emp.fatherName || '____________',
    employeeAge,
    employeeAddress: address,
    guarantorName: emp.guarantorName || form.suretyName || '____________________',
    guarantorRelation: emp.guarantorRelation || form.suretyRelation || '____________',
    guarantorAge: emp.guarantorAge != null && emp.guarantorAge !== '' ? emp.guarantorAge : (form.suretyAge !== '' && form.suretyAge != null ? form.suretyAge : '____'),
    guarantorAddress: emp.guarantorAddress || address,
    designation: emp.designation || emp.Designation || 'Trainee – Software Engineer',
    'form.fixedCost': form.fixedCost,
    'form.trainingCost': form.trainingCost,
    'form.recruitmentCost': form.recruitmentCost,
  };
  html = html.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, expr) => {
    const key = expr.replace(/\s+/g, ' ').trim();
    if (Object.prototype.hasOwnProperty.call(values, key)) return escapeHtml(values[key]);
    return '';
  });
  const printStyles = `
    @page { size: A4; margin: 12mm 18mm; }
    body { margin: 0; font-family: 'Times New Roman', Times, serif; font-size: 10pt; line-height: 1.55; color: #000; background: #fff; }
    .page { width: 100%; page-break-after: always; break-after: page; }
    .page:last-child { page-break-after: auto; break-after: auto; }
  `;
  const bg = letterheadDataUrl(ctx.tenant);
  const background = bg
    ? `.page--first{background-image:url('${bg}');background-size:100% auto;background-repeat:no-repeat;}`
    : '';
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Service Agreement</title><style>
${css}
${printStyles}
${background}
</style></head><body>${html}</body></html>`;
}

async function renderLetter(record) {
  const ctx = await loadLetterContext(record);
  const data = record.data || {};
  if (record.type === 'nda') {
    return { contentType: 'text/html; charset=utf-8', body: Buffer.from(await renderNda(record, ctx), 'utf8'), extension: 'html' };
  }
  if (record.type === 'service') {
    return { contentType: 'text/html; charset=utf-8', body: Buffer.from(await renderService(record, ctx), 'utf8'), extension: 'html' };
  }
  if (['offer', 'appointment', 'relieving'].includes(record.type) && typeof letterData.buildLetterDoc === 'function') {
    const bg = record.type === 'appointment' ? null : letterheadDataUrl(ctx.tenant) || null;
    const built = letterData.buildLetterDoc(record.type, ctx.emp, data, ctx.designation, ctx.department, ctx.tenant, bg);
    if (built?.doc) {
      return { contentType: 'application/pdf', body: await pdfBuffer(built.doc), extension: 'pdf' };
    }
  }
  let body = '';
  if (record.type === 'offer') body = offerBody(ctx.emp, data, ctx.tenant);
  if (record.type === 'appointment') body = appointmentBody(ctx.emp, data, ctx.tenant);
  if (record.type === 'relieving') body = relievingBody(ctx.emp, data);
  const bg = record.type === 'offer' || record.type === 'relieving' ? letterheadDataUrl(ctx.tenant) : '';
  return {
    contentType: 'text/html; charset=utf-8',
    body: Buffer.from(pageHtml(record.type, body, bg), 'utf8'),
    extension: 'html',
  };
}

function sofficePath() {
  const candidates = [
    process.env.LIBREOFFICE_PATH,
    'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
    'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe',
    '/usr/bin/soffice',
    '/usr/bin/libreoffice',
    'soffice',
  ].filter(Boolean);
  return candidates.find((item) => item === 'soffice' || fs.existsSync(item)) || 'soffice';
}

function htmlToPdf(html) {
  return new Promise((resolve, reject) => {
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'letter-approval-'));
    const source = path.join(work, 'document.html');
    const profile = path.join(work, 'profile');
    let content = String(html || '');
    if (!/<html[\s>]/i.test(content)) {
      content = `<!doctype html><html><head><meta charset="utf-8"><style>@page{size:A4;margin:16mm}body{font-family:'Times New Roman',serif;font-size:12pt}</style></head><body>${content}</body></html>`;
    }
    fs.writeFileSync(source, content, 'utf8');
    execFile(
      sofficePath(),
      ['--headless', '--norestore', `-env:UserInstallation=${pathToFileURL(profile).href}`, '--convert-to', 'pdf', '--outdir', work, source],
      { timeout: 90000, windowsHide: true },
      (error, stdout, stderr) => {
        try {
          const produced = path.join(work, 'document.pdf');
          if (error || !fs.existsSync(produced)) {
            reject(new Error(stderr || error?.message || 'Could not create PDF'));
            return;
          }
          const buf = fs.readFileSync(produced);
          if (buf.slice(0, 4).toString() !== '%PDF') {
            reject(new Error('Could not create a valid PDF'));
            return;
          }
          resolve(buf);
        } finally {
          fs.rmSync(work, { recursive: true, force: true });
        }
      },
    );
  });
}

function ensureHtmlDocument(html) {
  const content = String(html || '');
  if (/<html[\s>]/i.test(content)) return content;
  return `<!doctype html><html><head><meta charset="utf-8"><style>@page{size:A4;margin:16mm}body{font-family:'Times New Roman',serif;font-size:12pt}</style></head><body>${content}</body></html>`;
}

module.exports = {
  renderLetter,
  htmlToPdf,
  ensureHtmlDocument,
  LetterData,
};
