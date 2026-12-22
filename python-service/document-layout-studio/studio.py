import json, html, os, uuid, shutil, secrets, subprocess, tempfile, hashlib, zipfile
from pathlib import Path
from email.parser import BytesParser
from email.policy import default
from urllib.parse import urlsplit
from layout import paragraphs, validate_mapping, transform, section_list, dynamic_check, sha, change_margins
from app import Handler, ROOT, TOKEN, page, H, MAX, records, render, validate
import app
from legacy import prepare_upload
def escjson(obj):return json.dumps(obj,ensure_ascii=True).replace('<','\\u003c').replace('>','\\u003e').replace('&','\\u0026')
def token():return f'<input type="hidden" name="token" value="{TOKEN}">'
def atomic(p,obj):
    t=p.with_suffix('.tmp');t.write_text(json.dumps(obj,indent=2,ensure_ascii=False),encoding='utf-8');t.replace(p)
def form(action,body,button):return f'<form method="post" action="{action}" enctype="multipart/form-data">{token()}{body}<button>{button}</button></form>'
def record(ident):
    ident=str(uuid.UUID(ident)); p=ROOT/ident
    return p,json.loads((p/'report.json').read_text(encoding='utf-8'))
def loadmap(p):
    f=p/'mapping.json'
    if not f.exists():return []
    obj=json.loads(f.read_text(encoding='utf-8'))
    # Letterhead or spacing changes can alter the file hash while the mapped text
    # stays at the same place. Keep those mappings when every mapped text still matches.
    return validate_mapping(p/'master.docx',obj['rows'])
def table_sections(src):
    def mm(v):
        try:return f'{int(v)*25.4/1440:.2f}'
        except:return 'Default'
    return '<div style="overflow:auto"><table><tr><th>Section</th><th>Top</th><th>Bottom</th><th>Left</th><th>Right</th><th>Header</th><th>Footer</th><th>First-page header/footer flag</th></tr>'+''.join('<tr><td>'+str(s['section'])+'</td>'+''.join('<td>'+mm(s[k])+'</td>' for k in ['top','bottom','left','right','header','footer'])+'<td>'+('Yes' if s['different_first_page'] else 'No')+'</td></tr>' for s in section_list(src))+'</table></div>'
def edit_page(p,r):
    id=r['id']; base='/file/'+id+'/'; rows=loadmap(p); ps=paragraphs(p/'master.docx')
    links=f'<a href="/">← Library</a> · <a href="/designer/{id}">Visual editor</a> · <a href="/view/{id}">Original preview</a>'
    versions=[v for v in records() if v.get('parent_id')==id]
    history=''.join(f'<li><a href="/edit/{v["id"]}">{H(v["name"])}</a></li>' for v in versions)
    if r.get('parent_id'):history+=f'<li><a href="/edit/{r["parent_id"]}">Parent version</a></li>'
    openword=form('/openword/'+id,'<small>Opens a separate editable copy using the default DOCX app on this Windows PC (Microsoft Word if configured). Save it in Word, then upload that DOCX as a revision. The master will not change.</small>','Open editable DOCX in desktop app') if os.name=='nt' else '<p>Direct Word access is available on Windows. Download a copy to edit.</p>'
    revised=form('/revision/'+id,'<label>Unique revised template name</label><input name="name" required maxlength="120" placeholder="'+H(r['name']+' - Revised')+'"><label>Revised Word file</label><input name="doc" type="file" accept=".doc,.docx" required><label>Independent reference PDF (optional)</label><input name="ref" type="file" accept=".pdf">','Save new revision & render')
    genlinks=''
    for job in sorted((p/'runs').glob('*/result.json'),key=lambda x:x.stat().st_mtime,reverse=True):
        j=json.loads(job.read_text(encoding='utf-8'));genlinks+=f'<li><a href="/run/{id}/{j["id"]}">{H(j["created"])} · {H(j.get("employee_name","Manual test"))} · {H(j["status"])}</a></li>'
    section_options=''.join(f'<option value="{x["section"]}">Section {x["section"]}</option>' for x in section_list(p/'master.docx'))
    margin_form=form('/margins/'+id,'<label>New version name</label><input name="name" required maxlength="120"><label>Word section</label><select name="section">'+section_options+'</select><p>Enter only the settings to change, in millimeters. Blank = preserve original.</p>'+''.join(f'<label>{k.title()} (mm)</label><input type="number" name="{k}" min="0" max="100" step=".01">' for k in ('top','bottom','header','footer')),'Create layout revision &amp; preview')
    return page(f'''{links}<h1>{H(r['name'])}</h1><section><h2>Word master &amp; revisions</h2><a class="btn" href="{base}master.docx">Download original DOCX</a>{openword}{revised}<ul>{history or '<li>No linked revisions yet.</li>'}</ul></section>
<section><h2>Page layout &amp; print settings</h2><div class="status">Original section settings preserved — no automatic changes</div><p>Margins in mm. Sections are not necessarily individual pages. For first-page-only space, use a section break in Word and set margins on each section. Different First Page controls header/footer content, not body margins. Save and upload a revision to validate the new layout. For pre-printed paper, leave the reserved area blank in Word and print the PDF at actual size.</p>{table_sections(p/'master.docx')}<details><summary>Customize existing section margins</summary>{margin_form}<p>To add a new first-page-only section, edit in Word and upload a revised document. A layout revision requires new approval.</p></details></section>
<section><h2>Assign variables</h2><p>Choose a paragraph, select the exact text inside it, type a variable name and click Assign. This is a text mapping panel, not a Word layout editor. Original positions are shown in the PDF preview.</p><div class="grid"><div><label>Search document text</label><input id="search" placeholder="Search name, date, salary…"><label>Paragraph / table cell / header / footer</label><select id="para" size="7"></select><label>Select text in this box</label><textarea id="txt" readonly style="width:100%;min-height:120px;padding:12px"></textarea><label>Variable name</label><input id="var" placeholder="Employee_Name"><button type="button" id="assign">Assign selected text</button><p id="notice" role="status"></p></div><div><iframe src="{base}output.pdf" title="Original printable layout" style="height:420px"></iframe></div></div>
{form('/mapping/'+id,'<input type="hidden" name="mapping" id="mapping"><div id="rows"></div>','Save variable mapping')}
</section><section><h2>Generate test document</h2><p>Uses the saved mapping, not unsaved selections. The original master remains unchanged. New text must fit within the original footprint for automatic pass; repeated or ambiguous values may require review.</p>{form('/generate/'+id,''.join(f'<label>{H(n)}</label><input name="v_{H(n)}" required maxlength="2000" value="{H(next(x["original"] for x in rows if x["name"]==n),quote=True)}">' for n in dict.fromkeys(x['name'] for x in rows)) or '<p>Save at least one variable first.</p>','Generate editable DOCX &amp; PDF') if rows else '<p>No saved mappings yet.</p>'}<ul>{genlinks}</ul></section>
<script>
const ps={escjson(ps)}, rows={escjson(rows)}, $=x=>document.getElementById(x);
function list(){{const q=$('search').value.toLowerCase(); $('para').replaceChildren();ps.forEach((p,i)=>{{if(!p.text.toLowerCase().includes(q))return;let o=new Option((p.editable?'':'[Word only] ')+p.part.replace('word/','')+' #'+(p.index+1)+' — '+p.text.slice(0,100),i);$('para').add(o)}});pick()}}
function pick(){{const p=ps[$('para').value];$('txt').value=p?p.text:'';$('assign').disabled=!p||!p.editable}}
function draw(){{$('mapping').value=JSON.stringify(rows);const box=$('rows');box.replaceChildren();rows.forEach((r,i)=>{{const div=document.createElement('div');div.style.padding='8px';div.style.borderBottom='1px solid #ddd';div.textContent=r.name+' ← '+r.original+' · '+r.part+' #'+(r.index+1)+' ';const b=document.createElement('button');b.type='button';b.textContent='Remove';b.onclick=()=>{{rows.splice(i,1);draw()}};div.append(b);box.append(div)}});if(!rows.length)box.textContent='No variables assigned.'}}
$('search').oninput=list;$('para').onchange=pick;$('assign').onclick=()=>{{const p=ps[$('para').value],t=$('txt'),a=Array.from(t.value.slice(0,t.selectionStart)).length,b=Array.from(t.value.slice(0,t.selectionEnd)).length,name=$('var').value.trim().replace(/\\s+/g,'_');const old=Array.from(p.text).slice(a,b).join('');if(!old.trim()||/[\\t\\n]/.test(old)||!(/^[A-Za-z_][A-Za-z0-9_.-]{{0,79}}$/).test(name)){{$('notice').textContent='Select single-line text and enter a valid variable name.';return}}if(rows.some(r=>r.part===p.part&&r.index===p.index&&a<r.end&&b>r.start)){{$('notice').textContent='Selection overlaps a mapped field.';return}}rows.push({{part:p.part,index:p.index,start:a,end:b,name:name,original:old}});draw();$('notice').textContent='Assigned. Click Save variable mapping.'}};list();draw();
</script>''')
def result_page(p,r,job):
    id=r['id']; jid=job['id']; base=f'/runfile/{id}/{jid}/'
    issues=''.join('<li>'+H(x)+'</li>' for x in job['issues'])
    return page(f'''<a href="/designer/{id}">← Visual editor</a> · <a href="/edit/{id}">Template history</a><h1>Generated document {H(job.get("employee_name",""))}</h1><section><div class="status">{H(job['status'])}</div><p>Baseline pages: {job['baseline_pages']} · Generated pages: {job['generated_pages']}</p><p>{H(job['scope'])}</p><p>Original reference: {H(r['status'])}. A baseline pass does not independently verify the original Word layout.</p><ul>{issues}</ul><a class="btn" href="{base}generated.docx">Download editable DOCX</a><a class="btn" href="{base}generated.pdf" download>Download PDF for {'printing' if job['pass'] else 'inspection'}</a><a class="btn" href="{base}result.json">Validation report</a></section><div class="grid"><section><h2>Original baseline</h2><iframe src="/file/{id}/output.pdf" title="Original PDF"></iframe></section><section><h2>Dynamic PDF</h2><iframe src="{base}generated.pdf" title="Dynamic PDF"></iframe></section></div>''')
class Studio(Handler):
    def redirect(self,url):
        self.send_response(303);self.send_header('Location',url);self.end_headers()
    def do_GET(self):
        if not self.allowed():return self.send(b'Invalid host',status=403)
        parts=urlsplit(self.path).path.strip('/').split('/')
        try:
            if parts[0]=='edit' and len(parts)==2:
                p,r=record(parts[1]);return self.send(edit_page(p,r))
            if parts[0] in ('run','runfile') and len(parts) in (3,4):
                p,r=record(parts[1]);j=p/'runs'/str(uuid.UUID(parts[2]));result=json.loads((j/'result.json').read_text(encoding='utf-8'))
                if parts[0]=='run' and len(parts)==3:return self.send(result_page(p,r,result))
                fn=parts[3];types={'generated.docx':'application/vnd.openxmlformats-officedocument.wordprocessingml.document','generated.pdf':'application/pdf','result.json':'application/json'}
                if fn not in types:raise ValueError('Unknown file')
                return self.send((j/fn).read_bytes(),types[fn],attachment=fn if fn!='generated.pdf' else None)
            return super().do_GET()
        except Exception as e:return self.send(page('<h1>Unable to open</h1><p>'+H(str(e))+'</p><a href="/">Library</a>'),status=400)
    def do_POST(self):
        parts=self.path.strip('/').split('/')
        if parts[0]=='create':return super().do_POST()
        cleanup=None
        try:
            if not self.allowed() or len(parts)!=2:raise ValueError('Invalid request')
            n=int(self.headers.get('Content-Length','0'));ct=self.headers.get('Content-Type','')
            if not 0<n<=MAX or not ct.startswith('multipart/form-data;'):raise ValueError('Invalid upload')
            msg=BytesParser(policy=default).parsebytes(b'Content-Type: '+ct.encode()+b'\r\nMIME-Version: 1.0\r\n\r\n'+self.rfile.read(n))
            fs={x.get_param('name',header='content-disposition'):x for x in msg.iter_parts()}
            def raw(k):return fs[k].get_payload(decode=True)
            def val(k):return raw(k).decode('utf-8')
            if not secrets.compare_digest(val('token'),TOKEN):raise ValueError('Invalid session')
            p,r=record(parts[1]);id=r['id'];src=p/'master.docx'
            if parts[0]=='mapping':
                rows=validate_mapping(src,json.loads(val('mapping')));atomic(p/'mapping.json',{'source_sha256':sha(src),'rows':rows});return self.redirect('/edit/'+id)
            if parts[0]=='openword':
                if os.name!='nt':raise ValueError('Windows only')
                copy=p/'Editable-Word-Copy.docx'
                if not copy.exists():shutil.copyfile(src,copy)
                os.startfile(str(copy),'open')
                return self.send(page(f'<h1>Editable copy opened</h1><p>Save the revised document in Word, then upload <strong>{H(str(copy))}</strong> as a new revision. Original master is unchanged.</p><a href="/edit/{id}">Return to template</a>'))
            if parts[0]=='generate':
                rows=loadmap(p)
                if not rows:raise ValueError('Save mappings first')
                values={x['name']:val('v_'+x['name']) for x in rows}
                jid=str(uuid.uuid4());j=p/'runs'/jid;j.mkdir(parents=True);cleanup=j
                transform(src,j/'generated.docx',rows,values);render(j/'generated.docx',j/'generated.pdf',r['engine']); result=dynamic_check(p/'output.pdf',j/'generated.pdf',rows,values)
                from datetime import datetime
                result.update(id=jid,created=datetime.now().isoformat(timespec='seconds'),source_sha256=sha(src));atomic(j/'result.json',result);cleanup=None
                return self.redirect(f'/run/{id}/{jid}')
            if parts[0] in ('revision','margins'):
                name=' '.join(val('name').split());key=name.casefold()
                if not name or len(name)>120 or any(x['name_key']==key for x in records()):raise ValueError('Enter a unique template name')
                nid=str(uuid.uuid4());np=ROOT/nid;np.mkdir();cleanup=np;ns=np/'master.docx';ref=None;legacy_ref=None
                if parts[0]=='margins':
                    idx=int(val('section'))
                    if idx not in [x['section'] for x in section_list(src)]:raise ValueError('Invalid section')
                    changes={k:val(k) for k in ('top','bottom','header','footer') if val(k).strip()}
                    if not changes:raise ValueError('Enter at least one new margin')
                    change_margins(src,ns,{idx:changes})
                else:
                    ns,legacy_ref=prepare_upload(np,raw('doc'),fs['doc'].get_filename(),r['engine'])
                if 'ref' in fs and fs['ref'].get_filename():
                    ref=np/'reference.pdf';ref.write_bytes(raw('ref'))
                render(ns,np/'output.pdf',r['engine']);nr=validate(ns,np/'output.pdf',ref);
                if legacy_ref:nr['legacy_conversion']=validate(ns,np/'output.pdf',legacy_ref)['reference_comparison']
                nr.update(id=nid,name=name,name_key=key,engine=r['engine'],schema_version=2,parent_id=id);atomic(np/'report.json',nr);cleanup=None;return self.redirect('/edit/'+nid)
            raise ValueError('Invalid action')
        except Exception as e:
            if cleanup:shutil.rmtree(cleanup,ignore_errors=True)
            return self.send(page('<h1>Unable to complete action</h1><p class="error">'+H(str(e))+'</p><a href="/">Return to library</a>'),status=400)
if __name__=='__main__':
    from http.server import HTTPServer
    import threading,webbrowser
    server=HTTPServer(('127.0.0.1',5050),Studio)
    print('Document Layout Studio V1.1: http://localhost:5050',flush=True)
    if os.name=='nt':threading.Timer(.8,lambda:webbrowser.open('http://localhost:5050')).start()
    server.serve_forever()
