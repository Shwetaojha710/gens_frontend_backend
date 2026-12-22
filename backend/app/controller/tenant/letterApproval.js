const crypto = require('crypto');
const { Op } = require('sequelize');
const Helper = require('../../helper/helper');
const LetterApproval = require('../../models/letterApproval');
const LetterData = require('../../models/letter_data');
const GeneratedDocument = require('../../models/generatedDocument');
const FfdRun = require('../../models/ffdRun');
const FfdTemplate = require('../../models/ffdTemplate');
const empPersonal = require('../../models/empPersonal');
const Designation = require('../../models/designation');
const Department = require('../../models/department');
const ffd = require('./freeFormattingDocument');
const { renderLetter, htmlToPdf, ensureHtmlDocument } = require('../../helper/letterApprovalRender');

const LETTER_NAMES = {
  appointment: 'Appointment Letter',
  offer: 'Offer Letter',
  nda: 'NDA',
  relieving: 'Relieving Letter',
  service: 'Service Agreement',
};

const SOURCE_LABELS = {
  letter: 'All Letters',
  generated: 'Generate Letter',
  ffd: 'Free Formatting Document',
};

function parseVariableValues(value) {
  if (!value) return {};
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const clean = {};
    Object.keys(parsed).forEach((key) => {
      if (parsed[key] == null) return;
      clean[key] = String(parsed[key]);
    });
    return clean;
  } catch (_) {
    return {};
  }
}

let tableReady = null;
function ensureTable() {
  if (!tableReady) {
    tableReady = LetterApproval.sync({ alter: false }).then(() =>
      require('../../connection/connection').query('ALTER TABLE letter_approvals ADD COLUMN IF NOT EXISTS "variableValues" TEXT;'),
    ).catch((err) => {
      tableReady = null;
      throw err;
    });
  }
  return tableReady;
}

function versionOf(value, content) {
  const stamp = value ? new Date(value).toISOString() : '';
  const hash = crypto.createHash('sha1').update(String(content ?? '')).digest('hex').slice(0, 16);
  return `${stamp}|${hash}`;
}

function canApprove(req) {
  return ['admin', 'hr', 'superadmin'].includes(String(req.users?.role || '').toLowerCase());
}

function latestBy(rows, keyOf) {
  const seen = new Set();
  const kept = [];
  for (const row of rows) {
    const key = keyOf(row);
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(row);
  }
  return kept;
}

async function employeeLookup(tenantId, ids) {
  const unique = [...new Set(ids.filter(Boolean).map(String))];
  if (!unique.length) return {};
  const employees = await empPersonal.findAll({
    where: { tenantId, id: { [Op.in]: unique } },
    raw: true,
  });
  const designationIds = [...new Set(employees.map((e) => e.designationId).filter(Boolean))];
  const departmentIds = [...new Set(employees.map((e) => e.departmentId).filter(Boolean))];
  const [designations, departments] = await Promise.all([
    designationIds.length
      ? Designation.findAll({ where: { tenantId, id: { [Op.in]: designationIds } }, attributes: ['id', 'name'], raw: true })
      : [],
    departmentIds.length
      ? Department.findAll({ where: { tenantId, id: { [Op.in]: departmentIds } }, attributes: ['id', 'name'], raw: true })
      : [],
  ]);
  const designationNames = Object.fromEntries(designations.map((d) => [String(d.id), d.name]));
  const departmentNames = Object.fromEntries(departments.map((d) => [String(d.id), d.name]));
  return Object.fromEntries(
    employees.map((e) => [
      String(e.id),
      {
        id: e.id,
        employeeName: `${e.firstName || ''} ${e.lastName || ''}`.trim(),
        empCode: e.empCode || '',
        designation: designationNames[String(e.designationId)] || '',
        department: departmentNames[String(e.departmentId)] || '',
        branchId: e.branchId || null,
        status: e.status,
        firstName: e.firstName,
        lastName: e.lastName,
      },
    ]),
  );
}

async function collectDocuments(tenantId, branchId) {
  const letterWhere = { tenantId };
  if (branchId && branchId !== 'null') letterWhere.branchId = branchId;

  const [letters, generated, runs, templates] = await Promise.all([
    LetterData.findAll({ where: letterWhere, order: [['updatedAt', 'DESC']] }),
    GeneratedDocument.findAll({
      where: { tenantId },
      order: [['createdAt', 'DESC'], ['id', 'DESC']],
      attributes: { exclude: ['filledHtml'] },
    }),
    FfdRun.findAll({
      where: { tenantId },
      order: [['createdAt', 'DESC'], ['id', 'DESC']],
      attributes: { exclude: ['filledHtml'] },
    }),
    FfdTemplate.findAll({ where: { tenantId }, attributes: ['id', 'name'], raw: true }),
  ]);

  const templateNames = Object.fromEntries(templates.map((t) => [String(t.id), t.name]));
  const items = [];

  for (const row of latestBy(letters, (r) => `${r.employeeId}|${r.type}`)) {
    items.push({
      source: 'letter',
      sourceId: row.id,
      employeeId: row.employeeId,
      documentName: LETTER_NAMES[row.type] || row.type,
      letterType: row.type,
      generatedAt: row.updatedAt || row.createdAt,
      version: versionOf(row.updatedAt || row.createdAt, JSON.stringify(row.data || {})),
      branchId: row.branchId,
    });
  }

  for (const row of latestBy(generated, (r) => `${r.employeeId}|${r.templateId}`)) {
    items.push({
      source: 'generated',
      sourceId: row.id,
      employeeId: row.employeeId,
      documentName: row.templateName || 'Generated Letter',
      generatedAt: row.createdAt,
      version: versionOf(row.updatedAt || row.createdAt, `${row.templateId}|${row.createdAt}`),
      branchId: row.branchId,
    });
  }

  // Every Free Formatting generation is listed, including repeated generations of the same template.
  for (const row of runs) {
    items.push({
      source: 'ffd',
      sourceId: row.id,
      employeeId: row.employeeId,
      employeeName: row.employeeName || '',
      documentName: templateNames[String(row.templateId)] || 'Free Formatting Document',
      templateId: row.templateId,
      generatedAt: row.createdAt,
      version: versionOf(row.updatedAt || row.createdAt, `${row.pythonRunId || ''}|${row.status || ''}`),
      branchId: null,
    });
  }

  // Free Formatting documents created as templates are available for every employee,
  // including templates that have not been generated for that employee yet.
  const templateRows = await FfdTemplate.findAll({ where: { tenantId }, raw: true });
  const employees = await empPersonal.findAll({
    where: { tenantId },
    attributes: ['id', 'firstName', 'lastName', 'branchId', 'branchIds'],
    raw: true,
  });
  const generatedPairs = new Set(runs.filter((row) => row.employeeId).map((row) => `${row.templateId}|${row.employeeId}`));

  for (const template of templateRows) {
    if (String(template.activeStatus || 'active').toLowerCase() === 'inactive') continue;
    for (const employee of employees) {
      if (generatedPairs.has(`${template.id}|${employee.id}`)) continue;
      if (!templateAvailableForEmployee(template, employee)) continue;
      items.push({
        source: 'ffd',
        sourceId: templateDocumentId(template.id, employee.id),
        templateId: template.id,
        templateDocument: true,
        employeeId: employee.id,
        employeeName: `${employee.firstName || ''} ${employee.lastName || ''}`.trim(),
        documentName: template.name || 'Free Formatting Document',
        generatedAt: template.updatedAt || template.createdAt,
        version: versionOf(template.updatedAt || template.createdAt, `${template.id}|${employee.id}`),
        branchId: null,
      });
    }
  }

  return items;
}

function templateDocumentId(templateId, employeeId) {
  const hash = crypto.createHash('sha1').update(`ffd-template|${templateId}|${employeeId}`).digest();
  const bytes = Buffer.from(hash.subarray(0, 16));
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function templateAvailableForEmployee(template, employee) {
  if (template.assignAllBranches !== false) return true;
  const allowed = Array.isArray(template.branchIds) ? template.branchIds.map(String) : [];
  if (!allowed.length) return true;
  const employeeBranches = [employee.branchId, ...(Array.isArray(employee.branchIds) ? employee.branchIds : [])]
    .filter(Boolean)
    .map(String);
  return employeeBranches.some((id) => allowed.includes(id));
}

async function withApproval(tenantId, items, branchId) {
  const approvals = await LetterApproval.findAll({ where: { tenantId }, raw: true });
  const approvalMap = new Map(approvals.map((a) => [`${a.source}|${a.sourceId}`, a]));
  const employees = await employeeLookup(tenantId, items.map((item) => item.employeeId));

  return items
    .filter((item) => {
      if (!branchId || branchId === 'null' || item.source === 'letter') return true;
      const emp = employees[String(item.employeeId)];
      if (!emp?.branchId) return true;
      return String(emp.branchId) === String(branchId);
    })
    .map((item) => {
      const emp = employees[String(item.employeeId)] || {};
      const approval = approvalMap.get(`${item.source}|${item.sourceId}`);
      const overrides = parseVariableValues(approval?.variableValues);
      const currentVersion = Object.keys(overrides).length
        ? `${item.version}|vars:${crypto.createHash('sha1').update(JSON.stringify(overrides)).digest('hex').slice(0, 16)}`
        : item.version;
      item.version = currentVersion;
      const approved = !!approval && approval.status === 'approved' && approval.sourceVersion === currentVersion;
      const rejected = !!approval && approval.status === 'rejected' && approval.sourceVersion === currentVersion;
      return {
        source: item.source,
        sourceLabel: SOURCE_LABELS[item.source],
        sourceId: item.sourceId,
        employeeId: item.employeeId,
        employeeName: emp.employeeName || item.employeeName || (item.source === 'letter' ? 'Employee record unavailable' : ''),
        employeeMissing: item.source === 'letter' && !!item.employeeId && !employees[String(item.employeeId)],
        empCode: emp.empCode || '',
        designation: emp.designation || '',
        department: emp.department || '',
        documentName: item.documentName,
        letterType: item.letterType || null,
        generatedAt: item.generatedAt,
        status: approved ? 'approved' : rejected ? 'rejected' : 'generated',
        approved: approved,
        rejected: rejected,
        employeeStatus: emp.status || null,
        approvedAt: approved ? approval.approvedAt : null,
        approvedByName: approved ? approval.approvedByName : null,
        changedAfterApproval: !!approval && approval.status === 'approved' && approval.sourceVersion !== currentVersion,
        templateId: item.templateId || null,
        hasVariableChanges: Object.keys(overrides).length > 0,
        groupKey: `${item.source}|${item.documentName}`,
      };
    });
}

async function findDocument(tenantId, source, sourceId) {
  const items = await collectDocuments(tenantId, null);
  const item = items.find((candidate) => candidate.source === source && String(candidate.sourceId) === String(sourceId));
  if (!item) return null;
  const approval = await LetterApproval.findOne({ where: { tenantId, source, sourceId }, raw: true });
  const overrides = parseVariableValues(approval?.variableValues);
  if (Object.keys(overrides).length) {
    item.version = `${item.version}|vars:${crypto.createHash('sha1').update(JSON.stringify(overrides)).digest('hex').slice(0, 16)}`;
  }
  return item;
}

async function buildUsers(tenantId, branchId, items) {
  const where = { tenantId };
  if (branchId && branchId !== 'null') where.branchId = branchId;
  const employees = await empPersonal.findAll({
    where,
    raw: true,
    attributes: ['id', 'firstName', 'lastName', 'empCode', 'status', 'designationId', 'departmentId', 'branchId'],
  });
  const lookup = await employeeLookup(tenantId, [...employees.map((e) => e.id), ...items.map((item) => item.employeeId)]);
  const byEmployee = new Map();
  const listedIds = new Set(employees.map((e) => String(e.id)));
  const unmatched = [];

  for (const item of items) {
    const key = item.employeeId ? String(item.employeeId) : '';
    if (key && listedIds.has(key)) {
      if (!byEmployee.has(key)) byEmployee.set(key, []);
      byEmployee.get(key).push(item);
      continue;
    }
    if (key && lookup[key]) {
      // Employee exists in this company but belongs to another branch.
      continue;
    }
    const name = String(item.employeeName || '').trim().toLowerCase();
    const byName = name
      ? employees.find((e) => `${e.firstName || ''} ${e.lastName || ''}`.trim().toLowerCase() === name)
      : null;
    if (byName) {
      const id = String(byName.id);
      if (!byEmployee.has(id)) byEmployee.set(id, []);
      byEmployee.get(id).push(item);
    } else {
      unmatched.push(item);
    }
  }

  const users = employees.map((employee) => {
    const info = lookup[String(employee.id)] || {};
    const documents = (byEmployee.get(String(employee.id)) || []).slice().sort((a, b) => {
      const sourceOrder = { ffd: 0, letter: 1, generated: 2 };
      return (sourceOrder[a.source] ?? 9) - (sourceOrder[b.source] ?? 9)
        || String(a.documentName).localeCompare(String(b.documentName))
        || new Date(b.generatedAt).getTime() - new Date(a.generatedAt).getTime();
    });
    return {
      id: employee.id,
      employeeName: `${employee.firstName || ''} ${employee.lastName || ''}`.trim() || 'Unnamed employee',
      empCode: employee.empCode || '',
      designation: info.designation || '',
      department: info.department || '',
      status: String(employee.status || 'active').toLowerCase() === 'inactive' ? 'inactive' : 'active',
      documents,
      documentCount: documents.length,
      ffdCount: documents.filter((doc) => doc.source === 'ffd').length,
      waiting: documents.filter((doc) => doc.status === 'generated').length,
      approved: documents.filter((doc) => doc.status === 'approved').length,
      rejected: documents.filter((doc) => doc.status === 'rejected').length,
    };
  });

  if (unmatched.length) {
    users.push({
      id: 'unavailable',
      employeeName: 'Employee record unavailable',
      empCode: '',
      designation: '',
      department: '',
      status: 'unavailable',
      documents: unmatched,
      documentCount: unmatched.length,
      ffdCount: unmatched.filter((doc) => doc.source === 'ffd').length,
      waiting: unmatched.filter((doc) => doc.status === 'generated').length,
      approved: unmatched.filter((doc) => doc.status === 'approved').length,
      rejected: unmatched.filter((doc) => doc.status === 'rejected').length,
    });
  }

  users.sort((a, b) => {
    const order = { active: 0, inactive: 1, unavailable: 2 };
    return order[a.status] - order[b.status] || a.employeeName.localeCompare(b.employeeName);
  });

  return {
    users,
    userTotals: {
      users: employees.length,
      active: employees.filter((e) => String(e.status || 'active').toLowerCase() !== 'inactive').length,
      inactive: employees.filter((e) => String(e.status || '').toLowerCase() === 'inactive').length,
      withDocuments: users.filter((u) => u.documentCount > 0 && u.status !== 'unavailable').length,
    },
  };
}

exports.list = async (req, res) => {
  try {
    const tenantId = req.users?.tenantId;
    if (!tenantId) return Helper.response(false, 'Unauthorized', {}, res, 401);
    if (!canApprove(req)) return Helper.response(false, 'Unauthorized role', {}, res, 403);
    await ensureTable();
    const branchId = req.headers.branchid || req.users?.branchId || null;
    const items = await withApproval(tenantId, await collectDocuments(tenantId, branchId), branchId);
    items.sort((a, b) => String(a.documentName).localeCompare(String(b.documentName)) || String(a.employeeName).localeCompare(String(b.employeeName)));

    const groups = [];
    const byKey = new Map();
    for (const item of items) {
      if (!byKey.has(item.groupKey)) {
        const group = {
          key: item.groupKey,
          documentName: item.documentName,
          source: item.source,
          sourceLabel: item.sourceLabel,
          total: 0,
          generated: 0,
          approved: 0,
        };
        byKey.set(item.groupKey, group);
        groups.push(group);
      }
      const group = byKey.get(item.groupKey);
      group.total += 1;
      if (item.approved) group.approved += 1;
      else if (item.rejected) group.rejected = (group.rejected || 0) + 1;
      else group.generated += 1;
    }

    const userData = await buildUsers(tenantId, branchId, items);
    return Helper.response(true, 'Generated documents', {
      groups,
      items,
      users: userData.users,
      userTotals: userData.userTotals,
      totals: {
        documents: items.length,
        generated: items.filter((item) => item.status === 'generated').length,
        approved: items.filter((item) => item.approved).length,
        rejected: items.filter((item) => item.rejected).length,
        employees: new Set(items.map((item) => String(item.employeeId || item.employeeName))).size,
      },
    }, res, 200);
  } catch (error) {
    console.error('letter approval list', error);
    return Helper.response(false, error.message || 'Could not load generated documents', {}, res, 500);
  }
};

exports.approve = async (req, res) => {
  try {
    const tenantId = req.users?.tenantId;
    if (!tenantId) return Helper.response(false, 'Unauthorized', {}, res, 401);
    if (!canApprove(req)) return Helper.response(false, 'Only admin can approve documents', {}, res, 403);
    await ensureTable();
    const source = String(req.body?.source || '');
    const sourceId = String(req.body?.sourceId || '');
    const action = String(req.body?.action || 'approve');
    if (!SOURCE_LABELS[source] || !sourceId) {
      return Helper.response(false, 'Document is required', {}, res, 400);
    }
    const item = await findDocument(tenantId, source, sourceId);
    if (!item) return Helper.response(false, 'Generated document not found', {}, res, 404);

    const [row] = await LetterApproval.findOrCreate({
      where: { tenantId, source, sourceId },
      defaults: {
        tenantId,
        source,
        sourceId,
        employeeId: item.employeeId || null,
        documentName: item.documentName,
        status: 'generated',
      },
    });

    if (action === 'unapprove') {
      await row.update({ status: 'generated', approvedAt: null, approvedBy: null, approvedByName: null });
      return Helper.response(true, 'Approval removed', { status: 'generated' }, res, 200);
    }

    if (action === 'reject') {
      await row.update({
        status: 'rejected',
        sourceVersion: item.version,
        employeeId: item.employeeId || null,
        documentName: item.documentName,
        approvedBy: req.users?.id || null,
        approvedByName: req.users?.name || '',
        approvedAt: new Date(),
      });
      return Helper.response(true, 'Document rejected', { status: 'rejected' }, res, 200);
    }

    await row.update({
      status: 'approved',
      sourceVersion: item.version,
      employeeId: item.employeeId || null,
      documentName: item.documentName,
      approvedBy: req.users?.id || null,
      approvedByName: req.users?.name || '',
      approvedAt: new Date(),
    });
    return Helper.response(true, 'Document approved', {
      status: 'approved',
      approvedAt: row.approvedAt,
      approvedByName: row.approvedByName,
    }, res, 200);
  } catch (error) {
    console.error('letter approval', error);
    return Helper.response(false, error.message || 'Could not update approval', {}, res, 500);
  }
};

async function savedVariableValues(tenantId, source, sourceId) {
  const approval = await LetterApproval.findOne({ where: { tenantId, source, sourceId }, raw: true });
  return parseVariableValues(approval?.variableValues);
}

async function renderTemplateForEmployee(tenantId, item, values = {}) {
  let captured = null;
  let contentType = '';
  const fakeRes = {
    setHeader(name, value) {
      if (String(name).toLowerCase() === 'content-type') contentType = String(value);
    },
    status() { return this; },
    send(body) { captured = body; return this; },
    json(body) { captured = body; return this; },
  };

  try {
    await ffd.generate(
      {
        users: { tenantId, name: '' },
        body: { id: item.templateId, employeeId: item.employeeId, preview: true, values },
      },
      fakeRes,
    );
  } catch (error) {
    captured = null;
  }

  if (Buffer.isBuffer(captured) && captured.slice(0, 4).toString() === '%PDF') {
    return { contentType: 'application/pdf', body: captured, extension: 'pdf' };
  }

  captured = null;
  contentType = '';
  await ffd.downloadTemplateFile(
    { users: { tenantId }, params: { id: item.templateId, kind: 'pdf' }, query: { inline: '1' } },
    fakeRes,
  );
  if (Buffer.isBuffer(captured) && captured.slice(0, 4).toString() === '%PDF') {
    return { contentType: 'application/pdf', body: captured, extension: 'pdf' };
  }
  const message = captured && typeof captured === 'object' ? captured.message : '';
  throw new Error(message || `Document file is not available${contentType ? ` (${contentType})` : ''}`);
}

async function loadSourceFile(tenantId, source, sourceId, wantPdf) {
  if (source === 'letter') {
    const record = await LetterData.findOne({ where: { id: sourceId, tenantId } });
    if (!record) return null;
    const file = await renderLetter(record);
    if (wantPdf && file.extension === 'html') {
      return { contentType: 'application/pdf', body: await htmlToPdf(file.body.toString('utf8')), extension: 'pdf' };
    }
    return file;
  }

  if (source === 'generated') {
    const row = await GeneratedDocument.findOne({ where: { id: sourceId, tenantId } });
    if (!row) return null;
    let html = String(row.filledHtml || '');
    html = ensureHtmlDocument(html);
    if (wantPdf) {
      return { contentType: 'application/pdf', body: await htmlToPdf(html), extension: 'pdf' };
    }
    return { contentType: 'text/html; charset=utf-8', body: Buffer.from(html, 'utf8'), extension: 'html' };
  }

  if (source === 'ffd') {
    const run = await FfdRun.findOne({ where: { id: sourceId, tenantId } });
    if (!run) {
      const templateDocument = await findDocument(tenantId, 'ffd', sourceId);
      if (!templateDocument?.templateDocument) return null;
      return renderTemplateForEmployee(tenantId, templateDocument, await savedVariableValues(tenantId, source, sourceId));
    }
    const overrides = await savedVariableValues(tenantId, source, sourceId);
    if (Object.keys(overrides).length && run.employeeId && run.templateId) {
      try {
        const updated = await renderTemplateForEmployee(
          tenantId,
          { templateId: run.templateId, employeeId: run.employeeId },
          overrides,
        );
        if (updated) return updated;
      } catch (_) {}
    }
    let captured = null;
    let statusCode = 200;
    const fakeRes = {
      setHeader() {},
      status(code) {
        statusCode = code;
        return this;
      },
      send(body) {
        captured = body;
        return this;
      },
      json(body) {
        captured = body;
        return this;
      },
    };
    await ffd.downloadRun(
      { users: { tenantId }, params: { id: sourceId, kind: 'pdf' } },
      fakeRes,
    );
    if (Buffer.isBuffer(captured) && captured.slice(0, 4).toString() === '%PDF') {
      return { contentType: 'application/pdf', body: captured, extension: 'pdf' };
    }
    if (run.filledHtml) {
      const html = ensureHtmlDocument(run.filledHtml);
      if (wantPdf) return { contentType: 'application/pdf', body: await htmlToPdf(html), extension: 'pdf' };
      return { contentType: 'text/html; charset=utf-8', body: Buffer.from(html, 'utf8'), extension: 'html' };
    }
    const message = captured && typeof captured === 'object' ? captured.message : '';
    throw new Error(message || `Document file is not available (${statusCode})`);
  }
  return null;
}

function sendFile(res, file, name, download) {
  const safe = String(name || 'document').replace(/[^\w\-]+/g, '_').replace(/^_|_$/g, '') || 'document';
  res.setHeader('Content-Type', file.contentType);
  res.setHeader('Content-Disposition', `${download ? 'attachment' : 'inline'}; filename="${safe}.${file.extension}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (file.extension === 'html') {
    res.setHeader('Content-Security-Policy', "default-src 'none'; img-src data: blob: https: http:; style-src 'unsafe-inline'; font-src data:;");
  }
  return res.send(file.body);
}

const DEFAULT_VARIABLES = [
  ['Employee_Name', 'Employee name'],
  ['Employee_ID', 'Employee ID'],
  ['Employee_Code', 'Employee code'],
  ['Father_Name', 'Father name'],
  ['Address', 'Address'],
  ['Email', 'Email'],
  ['Mobile', 'Mobile'],
  ['Date_of_Birth', 'Date of birth'],
  ['Designation', 'Designation'],
  ['Department', 'Department'],
  ['Joining_Date', 'Joining date'],
  ['Work_Location', 'Work location'],
  ['Reporting_Manager', 'Reporting manager'],
  ['Letter_Date', 'Issue date'],
  ['Monthly_Salary', 'Monthly CTC'],
  ['Annual_CTC', 'Annual CTC'],
  ['Basic_Salary', 'Basic'],
  ['HRA', 'HRA'],
  ['Allowance', 'Special allowance'],
  ['Net_Salary', 'In-hand monthly'],
  ['Fixed_Cost', 'Fixed cost'],
  ['Recruitment_Cost', 'Recruitment cost (60%)'],
  ['Training_Cost', 'Training cost (40%)'],
  ['Salary_Per_Day', 'Salary per day'],
  ['Computer_Time_Per_Day', 'Computer time per day (50%)'],
  ['Company_Name', 'Company name'],
  ['Company_Address', 'Company address'],
  ['Authorized_Signatory', 'HR / signatory'],
];

function captureResponse() {
  const res = {
    body: null,
    status() { return this; },
    setHeader() {},
    send(body) { this.body = body; return this; },
    json(body) { this.body = body; return this; },
  };
  return res;
}

function normalizedVariable(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function valueForVariable(key, bag) {
  const usable = (value) => value != null && String(value).trim() && !/^_+$/.test(String(value).trim()) && !/<[a-z][\s\S]*>/i.test(String(value));
  if (usable(bag[key])) return String(bag[key]).trim();
  const normalized = normalizedVariable(key);
  const same = Object.keys(bag).find((name) => normalizedVariable(name) === normalized && usable(bag[name]));
  if (same) return String(bag[same]).trim();
  if (!normalized.startsWith('sal')) {
    const salary = Object.keys(bag).find((name) => normalizedVariable(name) === `sal${normalized}` && usable(bag[name]));
    if (salary) return String(bag[salary]).trim();
  }
  const aliases = {
    employeecode: ['Employee_ID', 'employee_id', 'empCode'],
    employeeid: ['Employee_ID', 'employee_id', 'empCode'],
    empcode: ['Employee_ID', 'employee_id', 'empCode'],
    employeename: ['Employee_Name', 'employee_name'],
    fathername: ['Father_Name', 'father_name'],
    address: ['Address', 'permanent_address'],
  };
  for (const alias of aliases[normalized] || []) {
    if (usable(bag[alias])) return String(bag[alias]).trim();
  }
  return '';
}

async function ffdContext(tenantId, source, sourceId) {
  if (source !== 'ffd') return null;
  const item = await findDocument(tenantId, source, sourceId);
  if (!item) return null;
  let templateId = item.templateId;
  let employeeId = item.employeeId;
  if (!templateId) {
    const run = await FfdRun.findOne({ where: { id: sourceId, tenantId } });
    templateId = run?.templateId;
    employeeId = employeeId || run?.employeeId;
  }
  if (!templateId || !employeeId) return null;
  return { item, templateId, employeeId };
}

exports.variables = async (req, res) => {
  try {
    const tenantId = req.users?.tenantId;
    if (!tenantId) return Helper.response(false, 'Unauthorized', {}, res, 401);
    if (!canApprove(req)) return Helper.response(false, 'Unauthorized role', {}, res, 403);
    await ensureTable();
    const source = String(req.params.source || '');
    const sourceId = String(req.params.id || '');
    const context = await ffdContext(tenantId, source, sourceId);
    if (!context) return Helper.response(false, 'Variables are available for Free Formatting documents linked to an employee', {}, res, 404);

    const templateRes = captureResponse();
    await ffd.getTemplate({ users: { tenantId }, body: { id: context.templateId } }, templateRes);
    const templateData = templateRes.body?.data || {};
    const mappedNames = Array.isArray(templateData.mappedNames) ? templateData.mappedNames.filter(Boolean).map(String) : [];
    const originals = {};
    (Array.isArray(templateData.mappedFields) ? templateData.mappedFields : []).forEach((field) => {
      if (field?.name) originals[String(field.name)] = String(field.original || '');
    });

    const valuesRes = captureResponse();
    await ffd.previewValues(
      { users: { tenantId, name: req.users?.name || '' }, body: { employeeId: context.employeeId } },
      valuesRes,
    );
    const employeeValues = valuesRes.body?.data?.employee || {};
    const overrides = await savedVariableValues(tenantId, source, sourceId);

    const labels = Object.fromEntries(DEFAULT_VARIABLES);
    const keys = mappedNames.length ? [...new Set(mappedNames)] : DEFAULT_VARIABLES.map(([key]) => key);
    Object.keys(overrides).forEach((key) => {
      if (!keys.includes(key)) keys.push(key);
    });

    const fields = keys.map((key) => ({
      key,
      label: labels[key] || key.replace(/_/g, ' '),
      original: originals[key] || '',
      value: Object.prototype.hasOwnProperty.call(overrides, key)
        ? overrides[key]
        : valueForVariable(key, employeeValues),
      changed: Object.prototype.hasOwnProperty.call(overrides, key),
    }));

    return Helper.response(true, 'Document variables', {
      fields,
      mapped: mappedNames.length > 0,
      documentName: context.item.documentName,
    }, res, 200);
  } catch (error) {
    console.error('letter approval variables', error);
    return Helper.response(false, error.message || 'Could not load document variables', {}, res, 500);
  }
};

exports.saveVariables = async (req, res) => {
  try {
    const tenantId = req.users?.tenantId;
    if (!tenantId) return Helper.response(false, 'Unauthorized', {}, res, 401);
    if (!canApprove(req)) return Helper.response(false, 'Only admin can update document variables', {}, res, 403);
    await ensureTable();
    const source = String(req.body?.source || '');
    const sourceId = String(req.body?.sourceId || '');
    const context = await ffdContext(tenantId, source, sourceId);
    if (!context) return Helper.response(false, 'Document not found', {}, res, 404);

    const incoming = req.body?.values && typeof req.body.values === 'object' && !Array.isArray(req.body.values)
      ? req.body.values
      : {};
    const values = {};
    Object.keys(incoming).slice(0, 300).forEach((key) => {
      if (!/^[A-Za-z0-9_. -]{1,120}$/.test(key)) return;
      values[key] = String(incoming[key] ?? '').slice(0, 2000);
    });

    const [row] = await LetterApproval.findOrCreate({
      where: { tenantId, source, sourceId },
      defaults: {
        tenantId,
        source,
        sourceId,
        employeeId: context.employeeId,
        documentName: context.item.documentName,
        status: 'generated',
      },
    });
    const previous = parseVariableValues(row.variableValues);
    const changed = JSON.stringify(previous) !== JSON.stringify(values);
    const update = {
      variableValues: Object.keys(values).length ? JSON.stringify(values) : null,
      employeeId: context.employeeId,
      documentName: context.item.documentName,
    };
    if (changed && row.status === 'approved') {
      update.status = 'generated';
      update.approvedAt = null;
      update.approvedBy = null;
      update.approvedByName = null;
    }
    await row.update(update);
    return Helper.response(true, changed && row.previous('status') === 'approved'
      ? 'Variables saved. Approve the document again.'
      : 'Variables saved', { saved: true }, res, 200);
  } catch (error) {
    console.error('letter approval save variables', error);
    return Helper.response(false, error.message || 'Could not save document variables', {}, res, 500);
  }
};

exports.file = async (req, res) => {
  try {
    const tenantId = req.users?.tenantId;
    if (!tenantId) return Helper.response(false, 'Unauthorized', {}, res, 401);
    if (!canApprove(req)) return Helper.response(false, 'Unauthorized role', {}, res, 403);
    const source = String(req.params.source || '');
    const sourceId = String(req.params.id || '');
    const item = await findDocument(tenantId, source, sourceId);
    if (!item) return Helper.response(false, 'Generated document not found', {}, res, 404);
    const file = await loadSourceFile(tenantId, source, sourceId, req.query.format === 'pdf');
    if (!file) return Helper.response(false, 'Document not found', {}, res, 404);
    return sendFile(res, file, `${item.documentName}_${item.employeeName || ''}`, req.query.download === '1');
  } catch (error) {
    console.error('letter approval file', error);
    return Helper.response(false, error.message || 'Could not open document', {}, res, 500);
  }
};

async function approvedForEmployee(tenantId, employeeId) {
  await ensureTable();
  const employee = await empPersonal.findOne({ where: { id: employeeId, tenantId }, raw: true });
  if (!employee) return { active: false, items: [] };
  if (employee.status !== 'active') return { active: false, items: [] };
  const items = await withApproval(tenantId, await collectDocuments(tenantId, null), null);
  return {
    active: true,
    items: items
      .filter((item) => item.approved && String(item.employeeId) === String(employeeId))
      .map((item) => ({
        source: item.source,
        sourceId: item.sourceId,
        sourceLabel: item.sourceLabel,
        documentName: item.documentName,
        generatedAt: item.generatedAt,
        approvedAt: item.approvedAt,
        status: 'approved',
        filePath: `approved-documents/${item.source}/${item.sourceId}/file`,
      })),
  };
}

exports.employeeList = async (req, res) => {
  try {
    const tenantId = req.users?.tenantId;
    const employeeId = req.users?.id;
    if (!tenantId || !employeeId) return Helper.response(false, 'Unauthorized', {}, res, 401);
    const result = await approvedForEmployee(tenantId, employeeId);
    return Helper.response(true, 'Approved documents', result, res, 200);
  } catch (error) {
    console.error('employee approved documents', error);
    return Helper.response(false, error.message || 'Could not load approved documents', {}, res, 500);
  }
};

exports.employeeFile = async (req, res) => {
  try {
    const tenantId = req.users?.tenantId;
    const employeeId = req.users?.id;
    if (!tenantId || !employeeId) return Helper.response(false, 'Unauthorized', {}, res, 401);
    const source = String(req.params.source || '');
    const sourceId = String(req.params.id || '');
    const result = await approvedForEmployee(tenantId, employeeId);
    const item = result.items.find((row) => row.source === source && String(row.sourceId) === sourceId);
    if (!item) return Helper.response(false, 'Approved document not found', {}, res, 404);
    const file = await loadSourceFile(tenantId, source, sourceId, req.query.format === 'pdf');
    if (!file) return Helper.response(false, 'Document not found', {}, res, 404);
    return sendFile(res, file, item.documentName, req.query.download === '1');
  } catch (error) {
    console.error('employee approved document file', error);
    return Helper.response(false, error.message || 'Could not open document', {}, res, 500);
  }
};

exports.approvedForEmployee = approvedForEmployee;
