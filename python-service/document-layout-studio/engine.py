from pathlib import Path
import subprocess, tempfile, shutil, os, zipfile, hashlib, xml.etree.ElementTree as ET, threading, json
import fitz

def saved_pages(src):
    try:
        with zipfile.ZipFile(src) as z:
            root=ET.fromstring(z.read('docProps/app.xml'))
            return int(next(x.text for x in root if x.tag.endswith('}Pages')))
    except Exception: return None

def render(src,out,engine):
    if engine=='Microsoft Word (Windows)':
        script='''param([string]$Source,[string]$Target)
$ErrorActionPreference='Stop'
$word=New-Object -ComObject Word.Application
try {
 $word.Visible=$false; $word.DisplayAlerts=0; $word.AutomationSecurity=3
 $doc=$word.Documents.Open($Source,$false,$true)
 try {$doc.ExportAsFixedFormat($Target,17)} finally {$doc.Close(0)}
} finally {$word.Quit()}
'''
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)/'render.ps1'; p.write_text(script,encoding='utf-8')
            subprocess.run(['powershell.exe','-NoProfile','-ExecutionPolicy','Bypass','-File',str(p),str(src),str(out)],check=True,timeout=180,capture_output=True)
    else:
        candidates=[shutil.which('soffice'),shutil.which('libreoffice'),r'C:\Program Files\LibreOffice\program\soffice.exe',r'C:\Program Files (x86)\LibreOffice\program\soffice.exe']
        exe=next((p for p in candidates if p and Path(p).exists()),None)
        if not exe: raise RuntimeError('LibreOffice not found. Install LibreOffice or choose Microsoft Word.')
        with tempfile.TemporaryDirectory() as tmp:
            t=Path(tmp); subprocess.run([exe,'-env:UserInstallation='+ (t/'profile').as_uri(),'--headless','--convert-to','pdf','--outdir',tmp,str(src)],check=True,timeout=180,capture_output=True)
            shutil.copyfile(t/(src.stem+'.pdf'),out)
    if not out.exists(): raise RuntimeError('Renderer did not produce a PDF.')

def validate(src,out,reference=None):
    expected=saved_pages(src)
    with fitz.open(out) as pdf:
        result={'source_sha256':hashlib.sha256(src.read_bytes()).hexdigest(),'cached_word_pages':expected,'generated_pages':len(pdf),'page_count_matches_cached':None if expected is None else expected==len(pdf),'pages':[],'reference_comparison':None}
        for i,p in enumerate(pdf):
            result['pages'].append({'page':i+1,'width_pt':round(p.rect.width,2),'height_pt':round(p.rect.height,2),'fonts':sorted({f[3] for f in p.get_fonts()}),'text_characters':len(p.get_text())})
        if reference:
            with fitz.open(reference) as ref:
                checks=[]
                for i in range(min(len(ref),len(pdf))):
                    a,b=ref[i],pdf[i]; pa=a.get_pixmap(matrix=fitz.Matrix(2,2),alpha=False); pb=b.get_pixmap(matrix=fitz.Matrix(2,2),alpha=False)
                    same_size=abs(a.rect.width-b.rect.width)<0.1 and abs(a.rect.height-b.rect.height)<0.1
                    same_pixels=pa.width==pb.width and pa.height==pb.height and pa.samples==pb.samples
                    checks.append({'page':i+1,'dimensions_match':same_size,'pixels_identical_at_144dpi':same_pixels})
                ok=len(ref)==len(pdf) and all(x['dimensions_match'] and x['pixels_identical_at_144dpi'] for x in checks)
                result['reference_comparison']={'reference_pages':len(ref),'pages':checks,'pass':ok}
        result['status']='REFERENCE MATCH' if result['reference_comparison'] and result['reference_comparison']['pass'] else ('REFERENCE MISMATCH' if reference else 'UNVERIFIED LAYOUT - reference PDF required')
        return result

