const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const BASE = (process.env.FFD_PYTHON_URL || 'http://127.0.0.1:5050').replace(/\/$/, '');
const KEY = process.env.FFD_INTERNAL_KEY || 'dev-ffd-local-key';
const TIMEOUT_MS = Number(process.env.FFD_TIMEOUT_MS || 180000);

function internalHeaders(extra = {}) {
  return { 'X-FFD-Key': KEY, ...extra };
}

let activeBase = BASE;

function localFallbackBase(base) {
  try {
    const parsed = new URL(base);
    if (!['127.0.0.1', 'localhost'].includes(parsed.hostname)) return null;
    if (!parsed.port || parsed.port === '5050') return `${parsed.protocol}//${parsed.hostname}:5051`;
  } catch (_) {}
  return null;
}

async function requestPython(base, pathname, { method, headers, body, timeout }) {
  const url = `${base}${pathname.startsWith('/') ? pathname : `/${pathname}`}`;
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), timeout);
  try {
    const h = { ...headers };
    if (pathname.startsWith('/internal')) h['X-FFD-Key'] = KEY;
    const res = await fetch(url, { method, headers: h, body, signal: ac.signal });
    const buf = Buffer.from(await res.arrayBuffer());
    const ct = res.headers.get('content-type') || '';
    return { status: res.status, headers: res.headers, buf, ct, url };
  } finally {
    clearTimeout(t);
  }
}

async function ffdFetch(pathname, { method = 'GET', headers = {}, body, timeout = TIMEOUT_MS } = {}) {
  const options = { method, headers, body, timeout };
  try {
    const result = await requestPython(activeBase, pathname, options);
    // A different local service can answer on the default port and reject this key.
    if (result.status === 403) {
      const fallback = localFallbackBase(activeBase);
      if (fallback && fallback !== activeBase) {
        try {
          const alternate = await requestPython(fallback, pathname, options);
          if (alternate.status !== 403) {
            activeBase = fallback;
            return alternate;
          }
        } catch (_) {}
      }
    }
    return result;
  } catch (err) {
    if (err?.name === 'AbortError') {
      const e = new Error('Document formatting service timed out');
      e.code = 'FFD_TIMEOUT';
      throw e;
    }
    const fallback = localFallbackBase(activeBase);
    if (fallback && fallback !== activeBase) {
      try {
        const alternate = await requestPython(fallback, pathname, options);
        activeBase = fallback;
        return alternate;
      } catch (_) {}
    }
    const e = new Error(
      'Document formatting service is not running. Start python-service/START_FFD.bat',
    );
    e.code = 'FFD_DOWN';
    e.cause = err;
    throw e;
  }
}

async function ffdJson(pathname, opts = {}) {
  const r = await ffdFetch(pathname, opts);
  let data = {};
  try {
    data = JSON.parse(r.buf.toString('utf8'));
  } catch {
    data = { error: r.buf.toString('utf8').slice(0, 400) };
  }
  if (r.status >= 400) {
    const e = new Error(data.error || data.message || 'Python service error');
    e.status = r.status;
    e.data = data;
    throw e;
  }
  return data;
}

async function health() {
  return ffdJson('/internal/health', { timeout: 5000 });
}

async function createTemplate({ name, engine, docPath, docOriginalName, refPath, refOriginalName }) {
  const boundary = `----ffd${Date.now()}`;
  const chunks = [];
  const pushField = (n, v) => {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${n}"\r\n\r\n${v}\r\n`,
      ),
    );
  };
  const pushFile = (n, filePath, filename) => {
    const data = fs.readFileSync(filePath);
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${n}"; filename="${filename.replace(/"/g, '')}"\r\nContent-Type: application/octet-stream\r\n\r\n`,
      ),
    );
    chunks.push(data);
    chunks.push(Buffer.from('\r\n'));
  };
  pushField('name', name);
  pushField('engine', engine || 'lo');
  pushFile('doc', docPath, docOriginalName || path.basename(docPath));
  if (refPath) pushFile('ref', refPath, refOriginalName || path.basename(refPath));
  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  const body = Buffer.concat(chunks);
  return ffdJson('/internal/create', {
    method: 'POST',
    headers: internalHeaders({
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
      'Content-Length': String(body.length),
    }),
    body,
  });
}

async function report(pythonId, timeout = 4000) {
  return ffdJson(`/internal/report/${pythonId}`, { timeout });
}

async function setEmployees(pythonId, employees) {
  const body = JSON.stringify({ employees });
  return ffdJson(`/internal/employees/${pythonId}`, {
    method: 'POST',
    headers: internalHeaders({ 'Content-Type': 'application/json' }),
    body,
    timeout: 4000,
  });
}

async function generate(pythonId, payload) {
  const body = JSON.stringify(payload || {});
  return ffdJson(`/internal/generate/${pythonId}`, {
    method: 'POST',
    headers: internalHeaders({ 'Content-Type': 'application/json' }),
    body,
    timeout: 90000,
  });
}

async function updateLetterhead(pythonId, { action, removeFooter, image, filename, letterheadPages }) {
  const boundary = `----ffdlh${Date.now()}`;
  const chunks = [];
  const pushField = (n, v) => {
    chunks.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${n}"\r\n\r\n${v}\r\n`));
  };
  pushField('action', action);
  pushField('removeFooter', removeFooter ? '1' : '0');
  if (letterheadPages) pushField('letterheadPages', letterheadPages);
  if (image && image.length) {
    const safeName = String(filename || 'letterhead.png').replace(/"/g, '');
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="image"; filename="${safeName}"\r\nContent-Type: application/octet-stream\r\n\r\n`,
      ),
    );
    chunks.push(image);
    chunks.push(Buffer.from('\r\n'));
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  const body = Buffer.concat(chunks);
  return ffdJson(`/internal/letterhead/${pythonId}`, {
    method: 'POST',
    headers: internalHeaders({
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
      'Content-Length': String(body.length),
    }),
    body,
    timeout: 180000,
  });
}

async function applySpacing(pythonId, settings) {
  const body = JSON.stringify(settings || {});
  return ffdJson(`/internal/spacing/${pythonId}`, {
    method: 'POST',
    headers: internalHeaders({ 'Content-Type': 'application/json' }),
    body,
  });
}

async function copyTemplate(pythonId, name) {
  const body = JSON.stringify({ name });
  return ffdJson(`/internal/copy/${pythonId}`, {
    method: 'POST',
    headers: internalHeaders({ 'Content-Type': 'application/json' }),
    body,
  });
}

async function deleteTemplate(pythonId) {
  return ffdJson(`/internal/delete/${pythonId}`, { method: 'POST', headers: internalHeaders() });
}

async function getFile(pythonId, filename) {
  return ffdFetch(`/internal/file/${pythonId}/${filename}`, { headers: internalHeaders(), timeout: 15000 });
}

async function getRunFile(pythonId, runId, filename) {
  return ffdFetch(`/internal/runfile/${pythonId}/${runId}/${filename}`, {
    headers: internalHeaders(),
  });
}

async function proxyRaw(reqPath, { method, headers, body, timeout } = {}) {
  const u = new URL(reqPath, 'http://127.0.0.1');
  const pathname = u.pathname + (u.search || '');
  const h = { ...headers };
  delete h.host;
  delete h.Host;
  delete h.connection;
  delete h['content-length'];
  h.Host = new URL(activeBase).host;
  return ffdFetch(pathname, { method, headers: h, body, timeout });
}

module.exports = {
  BASE,
  health,
  createTemplate,
  report,
  setEmployees,
  generate,
  updateLetterhead,
  applySpacing,
  copyTemplate,
  deleteTemplate,
  getFile,
  getRunFile,
  proxyRaw,
};
