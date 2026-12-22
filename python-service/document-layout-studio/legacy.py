from pathlib import Path
import subprocess, tempfile, shutil, zipfile, io
from engine import render,validate
MAGIC=bytes.fromhex('D0CF11E0A1B11AE1')
def verify_docx(data):
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        if sum(i.file_size for i in z.infolist())>150*1024*1024 or 'word/document.xml' not in z.namelist():raise ValueError('Invalid or oversized DOCX.')
        if any('vbaproject' in n.lower() for n in z.namelist()):raise ValueError('Macro-enabled documents not supported.')
def convert_doc(src,dst,engine):
    if engine=='Microsoft Word (Windows)':
        script="""param([string]$Source,[string]$Target)
$ErrorActionPreference='Stop'
$word=New-Object -ComObject Word.Application
try {
 $word.Visible=$false; $word.DisplayAlerts=0; $word.AutomationSecurity=3
 $doc=$word.Documents.Open($Source,$false,$true)
 try {$format=12; $doc.SaveAs2([ref]$Target,[ref]$format)} finally {$doc.Close(0)}
} finally {$word.Quit()}
"""
        with tempfile.TemporaryDirectory() as d:
            ps=Path(d)/'convert.ps1';ps.write_text(script,encoding='utf-8')
            try:
                subprocess.run(['powershell.exe','-NoProfile','-ExecutionPolicy','Bypass','-File',str(ps),str(src),str(dst)],check=True,timeout=180,capture_output=True)
            except FileNotFoundError:
                convert_doc(src,dst,'LibreOffice')
                return
    else:
        candidates=[shutil.which('soffice'),shutil.which('libreoffice'),r'C:\Program Files\LibreOffice\program\soffice.exe',r'C:\Program Files (x86)\LibreOffice\program\soffice.exe']
        exe=next((p for p in candidates if p and Path(p).exists()),None)
        if not exe:raise RuntimeError('LibreOffice not found.')
        with tempfile.TemporaryDirectory() as d:
            t=Path(d);subprocess.run([exe,'-env:UserInstallation='+(t/'profile').as_uri(),'--headless','--convert-to','docx','--outdir',d,str(src)],check=True,timeout=180,capture_output=True);shutil.copyfile(t/(src.stem+'.docx'),dst)
    verify_docx(dst.read_bytes())
def prepare_upload(folder,data,filename,engine):
    src=folder/'master.docx';suffix=Path(filename or '').suffix.lower()
    if suffix=='.docx':
        verify_docx(data);src.write_bytes(data);return src,None
    if suffix!='.doc' or not data.startswith(MAGIC):raise ValueError('Select a genuine Word DOC or DOCX file (not renamed PDF/RTF).')
    orig=folder/'original.doc';orig.write_bytes(data)
    render(orig,folder/'legacy-reference.pdf',engine)
    convert_doc(orig,src,engine)
    return src,folder/'legacy-reference.pdf'
