import json,uuid,shutil,secrets,re,html,os,threading,webbrowser
from pathlib import Path
from datetime import datetime
from urllib.parse import urlsplit
from email.parser import BytesParser
from email.policy import default
from http.server import HTTPServer
import studio
from studio import Studio,record,loadmap,atomic,escjson
from app import ROOT,TOKEN,MAX,records,validate,render
from layout import validate_mapping,transform,dynamic_check,sha,paragraphs,remove_highlights
from visual import visual_model,png_page
GROUPS={'Employee':['Employee_Name','Employee_ID','Father_Name','Address','Email','Mobile','Date_of_Birth'],'Employment':['Designation','Department','Joining_Date','Work_Location','Reporting_Manager','Reference_Number','Letter_Date'],'Salary':['Monthly_Salary','Annual_CTC','Basic_Salary','HRA','Allowance','Net_Salary'],'Costing':['Fixed_Cost','Recruitment_Cost','Training_Cost','Salary_Per_Day','Computer_Time_Per_Day','Calendar_Days_Per_Month','Working_Days_Per_Month'],'Company':['Company_Name','Company_Address','Authorized_Signatory']}
FIELDS=[n for a in GROUPS.values() for n in a]
def money(n):
    n=int(round(float(n)));s=f'{abs(n):,}';return ('-' if n<0 else '')+s
def parse_money(s):
    if s is None:return None
    t=str(s).strip().replace(',','').replace('Rs.','').replace('₹','').strip()
    if not t:return None
    return float(t)
def costing_defaults(employee=None,recruitment=7500,training=5000,calendar_days=30,working_days=22):
    e=employee or {}
    rec=parse_money(e.get('Recruitment_Cost',recruitment))
    train=parse_money(e.get('Training_Cost',training))
    cal=parse_money(e.get('Calendar_Days_Per_Month',calendar_days)) or calendar_days
    work=parse_money(e.get('Working_Days_Per_Month',working_days)) or working_days
    monthly=parse_money(e.get('Monthly_Salary'))
    if monthly is None:monthly=parse_money(e.get('Salary_Per_Day',0))*cal if parse_money(e.get('Salary_Per_Day')) is not None else None
    salary_day=parse_money(e.get('Salary_Per_Day'))
    if salary_day is None and monthly is not None and cal:salary_day=monthly/cal
    computer=parse_money(e.get('Computer_Time_Per_Day'))
    if computer is None and salary_day is not None:computer=int(salary_day)//2
    fixed=parse_money(e.get('Fixed_Cost'))
    if fixed is None and rec is not None and train is not None:fixed=rec+train
    out={}
    if fixed is not None:out['Fixed_Cost']=money(fixed)
    if rec is not None:out['Recruitment_Cost']=money(rec)
    if train is not None:out['Training_Cost']=money(train)
    if salary_day is not None:out['Salary_Per_Day']=money(salary_day)
    if computer is not None:out['Computer_Time_Per_Day']=money(computer)
    out['Calendar_Days_Per_Month']=str(int(cal))
    out['Working_Days_Per_Month']=str(int(work))
    return out
SAMPLE=[
 {'Employee_ID':'DEMO001','Employee_Name':'Amit Sharma','Father_Name':'Rajesh Sharma','Designation':'Software Developer','Department':'Technology','Joining_Date':'01 January 2027','Work_Location':'Lucknow','Monthly_Salary':'12,990','Annual_CTC':'1,55,880','Address':'Lucknow, Uttar Pradesh','Recruitment_Cost':'7,500','Training_Cost':'5,000','Fixed_Cost':'12,500','Salary_Per_Day':'433','Computer_Time_Per_Day':'216','Calendar_Days_Per_Month':'30','Working_Days_Per_Month':'22'},
 {'Employee_ID':'DEMO002','Employee_Name':'Priya Singh','Father_Name':'Suresh Singh','Designation':'HR Executive','Department':'Human Resources','Joining_Date':'01 January 2027','Work_Location':'Lucknow','Monthly_Salary':'12,990','Annual_CTC':'1,55,880','Address':'Lucknow, Uttar Pradesh','Recruitment_Cost':'7,500','Training_Cost':'5,000','Fixed_Cost':'12,500','Salary_Per_Day':'433','Computer_Time_Per_Day':'216','Calendar_Days_Per_Month':'30','Working_Days_Per_Month':'22'}
]
def employees():
    f=ROOT/'employees.json'
    return json.loads(f.read_text(encoding='utf-8')) if f.exists() else SAMPLE
def clean_employee(obj):
    if not isinstance(obj,dict) or len(obj)>100:raise ValueError('Invalid employee record')
    out={}
    for k,v in obj.items():
        if not isinstance(k,str) or not re.fullmatch(r'[A-Za-z_][A-Za-z0-9_.-]{0,79}',k) or not isinstance(v,str) or len(v)>2000 or any(ord(c)<32 for c in v):raise ValueError('Invalid field name or value')
        out[k]=v.strip()
    if not out.get('Employee_ID') or not out.get('Employee_Name'):raise ValueError('Employee ID and name required')
    return out
def model(p):
    # Cache derived coordinates only, keyed to actual master and actual PDF bytes.
    path=p/'visual-index.json';key=sha(p/'master.docx')+sha(p/'output.pdf')+':3'
    if path.exists():
        d=json.loads(path.read_text(encoding='utf-8'))
        if d.get('key')==key:return d['model']
    d=visual_model(p/'master.docx',p/'output.pdf');atomic(path,{'key':key,'model':d});return d
class V12(Studio):
    def js(self,obj,status=200):return self.send(json.dumps(obj,ensure_ascii=False).encode(),'application/json',status)
    def do_GET(self):
        if not self.allowed():return self.send(b'Invalid host',status=403)
        parts=urlsplit(self.path).path.strip('/').split('/')
        try:
            if parts[0]=='designer' and len(parts)==2:
                p,r=record(parts[1]);m=model(p)
                if not m['pages']:raise ValueError('No printable pages')
                history=[]
                for f in sorted((p/'runs').glob('*/result.json'),key=lambda x:x.stat().st_mtime,reverse=True)[:50]:
                    a=json.loads(f.read_text(encoding='utf-8'));history.append({'id':a['id'],'name':a.get('employee_name','Manual test'),'created':a.get('created',''),'status':a.get('status','')})
                cfg=dict(history=history,id=r['id'],name=r['name'],token=TOKEN,sha=sha(p/'master.docx'),rows=loadmap(p),model=m,fields=FIELDS,groups=GROUPS,employees=employees(),legacy=r.get('legacy_conversion'),revisionCheck=r.get('revision_layout_check'),original_doc=(p/'original.doc').exists())
                doc=(Path(__file__).parent/'designer.html').read_text(encoding='utf-8').replace('__CONFIG__',escjson(cfg))
                return self.send(doc.encode())
            if parts[0]=='pageimage' and len(parts)==3:
                p,r=record(parts[1]);return self.send(png_page(p/'output.pdf',int(parts[2])),'image/png')
            return super().do_GET()
        except Exception as e:return self.send(studio.page('<h1>Unable to open editor</h1><p>'+html.escape(str(e))+'</p><a href="/">Templates</a>'),status=400)
    def do_POST(self):
        parts=self.path.strip('/').split('/')
        if parts[0] not in ('visualsave','visualgenerate','visualedit','visualinplace','employee','visualhighlight'):return super().do_POST()
        cleanup=None
        try:
            if not self.allowed() or len(parts)!=2:raise ValueError('Invalid request')
            n=int(self.headers.get('Content-Length','0'));ct=self.headers.get('Content-Type','')
            if not 0<n<=MAX or not ct.startswith('multipart/form-data;'):raise ValueError('Invalid request body')
            msg=BytesParser(policy=default).parsebytes(b'Content-Type: '+ct.encode()+b'\r\nMIME-Version: 1.0\r\n\r\n'+self.rfile.read(n))
            fields={x.get_param('name',header='content-disposition'):x for x in msg.iter_parts()}
            def val(k):return fields[k].get_payload(decode=True).decode('utf-8')
            if not secrets.compare_digest(val('token'),TOKEN):raise ValueError('Invalid session')
            p,r=record(parts[1]);src=p/'master.docx';id=r['id'];action=parts[0]
            if action=='employee':
                e=clean_employee(json.loads(val('data')));rows=employees()
                if any(x['Employee_ID'].casefold()==e['Employee_ID'].casefold() for x in rows):raise ValueError('Employee ID already exists.')
                rows.append(e);atomic(ROOT/'employees.json',rows);return self.js({'employees':rows})
            if action in ('visualsave','visualedit','visualinplace','visualhighlight') and val('source_sha256')!=sha(src):raise ValueError('Master changed. Reopen template.')
            if action=='visualhighlight':
                all_highlights=val('scope')=='all' if 'scope' in fields else False
                selection=None
                if not all_highlights:
                    selection=json.loads(val('selection'))
                    selection['name']='Highlight'
                    validate_mapping(src,[selection])
                nxt=p/'master.next.docx';outn=p/'output.next.pdf'
                removed=remove_highlights(src,nxt,selection,all_highlights)
                if not removed:
                    nxt.unlink(missing_ok=True)
                    return self.js({'ok':True,'removed':0,'sha':sha(src)})
                render(nxt,outn,r['engine'])
                src.unlink(missing_ok=True);nxt.replace(src)
                pdf=p/'output.pdf'
                if pdf.exists():pdf.unlink()
                outn.replace(pdf)
                idx=p/'visual-index.json'
                if idx.exists():idx.unlink()
                mf=p/'mapping.json'
                if mf.exists():
                    obj=json.loads(mf.read_text(encoding='utf-8'))
                    obj['source_sha256']=sha(src)
                    atomic(mf,obj)
                nr=validate(src,pdf)
                r.update(nr)
                r['source_sha256']=sha(src)
                atomic(p/'report.json',r)
                return self.js({'ok':True,'removed':removed,'sha':sha(src)})
            if action=='visualsave':
                rows=validate_mapping(src,json.loads(val('mapping')));atomic(p/'mapping.json',{'source_sha256':sha(src),'rows':rows});return self.js({'saved':len(rows)})
            if action=='visualgenerate':
                rows=loadmap(p)
                if not rows:raise ValueError('Save mappings first.')
                employee=next((e for e in employees() if e['Employee_ID']==val('employee')),None)
                if not employee:raise ValueError('Select valid employee.')
                values=json.loads(val('values'))
                if not isinstance(values,dict):raise ValueError('Mapped values do not match saved template.')
                names=list(dict.fromkeys(x['name'] for x in rows if x.get('name')))
                cleaned={}
                missing=[]
                for nme in names:
                    v=values.get(nme)
                    if v is None or (isinstance(v,str) and not v.strip()):
                        v=employee.get(nme) if isinstance(employee,dict) else ''
                    v=str(v or '').strip()
                    cleaned[nme]=v
                    if not v:missing.append(nme)
                if missing:raise ValueError('Complete all mapped values: '+', '.join(missing[:12]))
                values=cleaned
                jid=str(uuid.uuid4());j=p/'runs'/jid;j.mkdir(parents=True);cleanup=j
                transform(src,j/'generated.docx',rows,values);render(j/'generated.docx',j/'generated.pdf',r['engine']);result=dynamic_check(p/'output.pdf',j/'generated.pdf',rows,values)
                result.update(id=jid,created=datetime.now().isoformat(timespec='seconds'),source_sha256=sha(src),employee_id=employee['Employee_ID'],employee_name=employee['Employee_Name'])
                atomic(j/'result.json',result);cleanup=None;return self.js({'url':f'/run/{id}/{jid}'})
            if action=='visualinplace':
                row=json.loads(val('selection'));row['name']='Static_Edit'
                value=val('value')
                if not isinstance(value,str) or len(value)>2000:raise ValueError('Replacement is too long.')
                rows=validate_mapping(src,[row])
                # Keep identical repeated copies, such as duplicated footer text, in sync.
                ps=paragraphs(src)
                source=next((q for q in ps if q['part']==row['part'] and q['index']==int(row['index'])),None)
                edit_rows=[dict(row)]
                if source and row['part'].startswith('word/footer'):
                    for q in ps:
                        if q['part']!=row['part'] or q['index']==int(row['index']) or not q['editable']:
                            continue
                        if q['text']==source['text'] and q['text'][int(row['start']):int(row['end'])]==row.get('original'):
                            edit_rows.append({**row,'index':q['index']})
                rows=validate_mapping(src,edit_rows)
                nxt=p/'master.next.docx';outn=p/'output.next.pdf'
                transform(src,nxt,rows,{'Static_Edit':value})
                render(nxt,outn,r['engine'])
                src.unlink(missing_ok=True);nxt.replace(src)
                pdf=p/'output.pdf'
                if pdf.exists():pdf.unlink()
                outn.replace(pdf)
                idx=p/'visual-index.json'
                if idx.exists():idx.unlink()
                delta=len(value)-(row['end']-row['start'])
                try:
                    mf=p/'mapping.json'
                    maps=(json.loads(mf.read_text(encoding='utf-8')).get('rows') or []) if mf.exists() else []
                    kept=[]
                    for m in maps:
                        if m.get('part')!=row['part'] or int(m.get('index',-1))!=int(row['index']):
                            kept.append(m);continue
                        if m['start']>=row['end']:
                            m['start']+=delta;m['end']+=delta;kept.append(m)
                        elif m['start']==row['start'] and m['end']==row['end']:
                            if value.strip():
                                m['original']=value;m['end']=m['start']+len(value);kept.append(m)
                        elif m['start']<row['end'] and m['end']>row['start']:
                            pass
                    if mf.exists() or kept:
                        atomic(p/'mapping.json',{'source_sha256':sha(src),'rows':kept})
                except Exception:
                    pass
                nr=validate(src,pdf)
                r.update(nr)
                r['source_sha256']=sha(src)
                atomic(p/'report.json',r)
                return self.js({'ok':True,'sha':sha(src)})
            if action=='visualedit':
                name=' '.join(val('name').split());key=name.casefold()
                if not name or len(name)>120 or any(x['name_key']==key for x in records()):raise ValueError('Enter a unique version name.')
                row=json.loads(val('selection'));row['name']='Static_Edit'
                rows=validate_mapping(src,[row]);value=val('value')
                nid=str(uuid.uuid4());np=ROOT/nid;np.mkdir();cleanup=np;ns=np/'master.docx'
                transform(src,ns,rows,{'Static_Edit':value});render(ns,np/'output.pdf',r['engine'])
                nr=validate(ns,np/'output.pdf');nr.update(id=nid,name=name,name_key=key,engine=r['engine'],schema_version=3,parent_id=id,revision_layout_check=dynamic_check(p/'output.pdf',np/'output.pdf',rows,{'Static_Edit':value}))
                atomic(np/'report.json',nr);cleanup=None;return self.js({'url':'/designer/'+nid})
            raise ValueError('Invalid action')
        except Exception as e:
            if cleanup:shutil.rmtree(cleanup,ignore_errors=True)
            return self.js({'error':str(e)},400)
if __name__=='__main__':
    server=HTTPServer(('127.0.0.1',5050),V12)
    print('Document Layout Studio V1.2: http://localhost:5050',flush=True)
    if os.name=='nt':threading.Timer(.8,lambda:webbrowser.open('http://localhost:5050')).start()
    server.serve_forever()
