from http.server import HTTPServer, BaseHTTPRequestHandler
from pathlib import Path
from email.parser import BytesParser
from email.policy import default
from urllib.parse import urlsplit
import json, uuid, html, shutil, os, zipfile, secrets, webbrowser, threading
from engine import render, validate
from legacy import prepare_upload
ROOT=Path(__file__).resolve().parent/'data'; ROOT.mkdir(exist_ok=True)
def _session_token():
    # Keep the editor session across service restarts, so an open page can still save and generate.
    path = ROOT / '.session-token'
    try:
        saved = path.read_text(encoding='ascii').strip()
        if len(saved) == 48 and all(c in '0123456789abcdef' for c in saved):
            return saved
    except OSError:
        pass
    token = secrets.token_hex(24)
    try:
        path.write_text(token, encoding='ascii')
    except OSError:
        pass
    return token

TOKEN=_session_token()
H=html.escape
MAX=40*1024*1024
CSS='''*{box-sizing:border-box}body{margin:0;background:#f3f6fa;color:#172b43;font:15px system-ui}header{background:white;border-bottom:1px solid #dce4ed;padding:20px 5%;display:flex;justify-content:space-between}main{max-width:1150px;margin:32px auto;padding:0 20px}h1{font-size:28px}h2{font-size:20px}section{background:white;border:1px solid #dce4ed;border-radius:12px;padding:24px;margin:20px 0}label{display:block;font-weight:600;margin:16px 0 6px}input,select{width:100%;padding:12px;border:1px solid #b8c6d6;border-radius:6px;background:white}button,.btn{display:inline-block;background:#1259ab;color:white;padding:12px 18px;border:0;border-radius:6px;text-decoration:none;font:inherit;cursor:pointer;margin:12px 6px 0 0}a{color:#1259ab}small,p{line-height:1.6}table{width:100%;border-collapse:collapse}td,th{text-align:left;padding:12px;border-bottom:1px solid #e4eaf0}iframe{width:100%;height:650px;border:1px solid #cbd5e1}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:14px}.status{padding:12px;background:#edf3fa;border-radius:6px;font-weight:600}.error{color:#9b2525}pre{white-space:pre-wrap;overflow-wrap:anywhere}'''
def page(body): return ('<!doctype html><html><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Document Layout Studio</title><style>'+CSS+'</style></head><body><header><strong>DOCUMENT LAYOUT STUDIO / V1.2</strong><span>Local workspace · No AI</span></header><main>'+body+'</main></body></html>').encode()
def records():
    for p in sorted(ROOT.glob('*/report.json'),key=lambda p:p.stat().st_mtime,reverse=True):
        yield json.loads(p.read_text(encoding='utf-8'))
def home():
    rows=''.join(f'<tr><td><a href="/view/{r["id"]}">{H(r["name"])}</a> · <a href="/designer/{r["id"]}">Visual editor</a></td><td>{r["generated_pages"]}</td><td>{H(r["status"])}</td></tr>' for r in records())
    return page(f'''<h1>Preserve your original document layout</h1><p>Upload a Word document, render it without reconstructing its layout, and verify the result against an independently exported reference PDF.</p><section><h2>Create template</h2><form method=post action=/create enctype=multipart/form-data onsubmit="this.querySelector('button').disabled=true;this.querySelector('button').textContent='Rendering…'\"><input type=hidden name=token value="{TOKEN}"><label>Unique template name</label><input name=name required maxlength=120 placeholder="e.g. Appointment Template 1"><label>Original Word document (.doc / .docx)</label><input type=file name=doc accept=".doc,.docx" required><label>Reference PDF (optional, export from original Word independently)</label><input type=file name=ref accept=.pdf><label>Rendering engine</label><select name=engine><option value=word>Microsoft Word (Windows, licensed desktop installation)</option><option value=lo>LibreOffice (installed separately)</option></select><button>Generate &amp; validate</button></form><p><small>Without a reference PDF, exact visual spacing cannot be verified. Original upload is preserved; legacy DOC is converted to DOCX and compared.</small></p></section><section><h2>Saved templates</h2><table><tr><th>Name</th><th>Pages</th><th>Validation</th></tr>{rows or '<tr><td colspan=3>No templates yet.</td></tr>'}</table></section>''')
class Handler(BaseHTTPRequestHandler):
    def send(self,data,typ='text/html; charset=utf-8',status=200,attachment=None):
        self.send_response(status); self.send_header('Content-Type',typ); self.send_header('Content-Length',str(len(data))); self.send_header('X-Content-Type-Options','nosniff'); self.send_header('Cache-Control','no-store'); self.send_header('Referrer-Policy','no-referrer'); self.send_header('Content-Security-Policy',"frame-ancestors 'self'")
        if attachment:self.send_header('Content-Disposition',f'attachment; filename="{attachment}"')
        self.end_headers(); self.wfile.write(data)
    def allowed(self):
        # Production runs this service on port 5051 so it does not share the demo service port.
        port = os.environ.get('FFD_PORT', '5050').strip() or '5050'
        allowed_hosts = {'localhost:5050', '127.0.0.1:5050', f'localhost:{port}', f'127.0.0.1:{port}'}
        return self.headers.get('Host') in allowed_hosts
    def do_GET(self):
        if not self.allowed(): return self.send(b'Invalid host',status=403)
        path=urlsplit(self.path).path.split('/')
        try:
            if path==['','']:return self.send(home())
            if len(path) not in (3,4) or path[1] not in ('view','file'):raise ValueError('Invalid path')
            ident=str(uuid.UUID(path[2])); p=ROOT/ident; r=json.loads((p/'report.json').read_text(encoding='utf-8'))
            if path[1]=='file' and len(path)==4:
                fn=path[3]; types={'master.docx':'application/vnd.openxmlformats-officedocument.wordprocessingml.document','output.pdf':'application/pdf','reference.pdf':'application/pdf','report.json':'application/json','original.doc':'application/msword','legacy-reference.pdf':'application/pdf'}
                if fn not in types:raise ValueError('Invalid file')
                return self.send((p/fn).read_bytes(),types[fn],attachment=fn if fn in ('master.docx','report.json','original.doc') else None)
            base='/file/'+ident+'/'; ref=(p/'reference.pdf').exists(); comparison=r.get('reference_comparison'); checks=''
            if comparison: checks=''.join(f'<tr><td>{x["page"]}</td><td>{x["dimensions_match"]}</td><td>{x["pixels_identical_at_144dpi"]}</td></tr>' for x in comparison['pages'])
            self.send(page(f'''<a href=/>← Template library</a><h1>{H(r['name'])}</h1><section><div class=status>{H(r['status'])}</div><p>Word saved page count (may be stale): {r['cached_word_pages']} · Generated pages: {r['generated_pages']} · Engine: {H(r['engine'])}</p><a class=btn href="/designer/{ident}">Visual editor</a><a class=btn href="{base}output.pdf" download>Download printable PDF</a><a class=btn href="{base}master.docx">Original DOCX</a><a class=btn href="{base}report.json">Validation report</a><p>PDF is available for inspection even if validation fails. Print at actual size (100%) after approval.</p>{'<table><tr><th>Page</th><th>Dimensions match</th><th>Pixels match at 144 DPI</th></tr>'+checks+'</table>' if comparison else '<p>Reference not supplied; exact layout remains unverified.</p>'}</section><div class=grid><section><h2>Generated PDF</h2><iframe title="Generated PDF" src="{base}output.pdf"></iframe></section>{'<section><h2>Reference PDF</h2><iframe title="Reference PDF" src="'+base+'reference.pdf"></iframe></section>' if ref else ''}</div><section><h2>Technical report</h2><pre>{H(json.dumps(r,indent=2))}</pre></section>'''))
        except Exception:self.send(page('<h1>Not found</h1><a href=/>Return to library</a>'),status=404)
    def do_POST(self):
        p=None
        try:
            if not self.allowed() or self.path!='/create':raise ValueError('Invalid request')
            n=int(self.headers.get('Content-Length','0')); ct=self.headers.get('Content-Type','')
            if not 0<n<=MAX or not ct.startswith('multipart/form-data;'):raise ValueError('Upload limit: 40 MB total; multipart required.')
            msg=BytesParser(policy=default).parsebytes(b'Content-Type: '+ct.encode()+b'\r\nMIME-Version: 1.0\r\n\r\n'+self.rfile.read(n)); fields={x.get_param('name',header='content-disposition'):x for x in msg.iter_parts()}
            def val(k):return fields[k].get_payload(decode=True)
            if not secrets.compare_digest(val('token').decode(),TOKEN):raise ValueError('Invalid session')
            name=' '.join(val('name').decode('utf-8').split()); key=name.casefold()
            if not name or len(name)>120:raise ValueError('Enter a valid unique name')
            if any(r['name_key']==key for r in records()):raise ValueError('Template name already exists')
            doc=fields['doc']; data=val('doc')
            engine={'word':'Microsoft Word (Windows)','lo':'LibreOffice'}[val('engine').decode()]
            ident=str(uuid.uuid4()); p=ROOT/ident; p.mkdir()
            src,legacy_ref=prepare_upload(p,data,doc.get_filename(),engine); ref=None
            # Reference PDF is optional. Only accept real PDF content; ignore empty file inputs.
            if 'ref' in fields:
                ref_name=(fields['ref'].get_filename() or '').strip()
                ref_data=val('ref') or b''
                if ref_name or ref_data:
                    looks_pdf=ref_name.lower().endswith('.pdf') or ref_data[:4]==b'%PDF'
                    if not looks_pdf or not ref_data:
                        raise ValueError('Reference must be a .pdf file, or leave the Reference PDF field empty.')
                    ref=p/'reference.pdf'; ref.write_bytes(ref_data)
            out=p/'output.pdf'; render(src,out,engine); r=validate(src,out,ref);
            if legacy_ref: r['legacy_conversion']=validate(src,out,legacy_ref)['reference_comparison']
            r.update(id=ident,name=name,name_key=key,engine=engine,schema_version=3); (p/'report.json').write_text(json.dumps(r,indent=2),encoding='utf-8'); self.send_response(303); self.send_header('Location','/designer/'+ident); self.end_headers()
        except Exception as e:
            if p:shutil.rmtree(p,ignore_errors=True)
            self.send(page('<h1>Unable to create template</h1><p class=error>'+H(str(e))+'</p><a href=/>Return and try again</a>'),status=400)
if __name__=='__main__':
    server=HTTPServer(('127.0.0.1',5050),Handler); print('Document Layout Studio: http://localhost:5050',flush=True)
    if os.name=='nt':threading.Timer(0.8,lambda:webbrowser.open('http://localhost:5050')).start()
    server.serve_forever()
