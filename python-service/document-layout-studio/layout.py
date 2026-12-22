"""DOCX mapping: preserve original ZIP parts and XML namespace prefixes."""
import zipfile, re, json, hashlib
from xml.dom import minidom, Node
from pathlib import Path
import fitz
W='http://schemas.openxmlformats.org/wordprocessingml/2006/main'
XML='http://www.w3.org/XML/1998/namespace'
PART=re.compile(r'word/(document|header\d+|footer\d+)\.xml$')
TOKEN=re.compile(r'\{\{([A-Za-z_][A-Za-z0-9_.-]{0,79})\}\}')
def sha(path): return hashlib.sha256(Path(path).read_bytes()).hexdigest()
def nodes(p):
    out=[]
    def walk(n):
        if n.nodeType!=Node.ELEMENT_NODE:return
        if n.namespaceURI==W and n.localName in ('p','del','instrText','fldSimple','ins','moveFrom','moveTo'):return
        if n.namespaceURI==W and n.localName in ('t','tab','br','cr'):
            out.append(n);return
        for c in n.childNodes:walk(c)
    for c in p.childNodes:walk(c)
    return out
def content(n):
    if n.localName in ('tab','br','cr'):return '\t' if n.localName=='tab' else '\n'
    return ''.join(c.data for c in n.childNodes if c.nodeType in (Node.TEXT_NODE,Node.CDATA_SECTION_NODE))
def paragraphs(src):
    result=[]
    with zipfile.ZipFile(src) as z:
        for part in sorted(n for n in z.namelist() if PART.fullmatch(n)):
            dom=minidom.parseString(z.read(part))
            for i,p in enumerate(dom.getElementsByTagNameNS(W,'p')):
                ns=nodes(p); t=''.join(map(content,ns))
                # No mapping across control characters, field codes, drawings, or tracked changes.
                blocked=any(p.getElementsByTagNameNS(W,x) for x in ('fldChar','instrText','fldSimple','drawing','object','del','ins','moveFrom','moveTo','sym','footnoteReference','endnoteReference','noBreakHyphen','softHyphen','ptab'))
                unsafe=any(p.getElementsByTagNameNS(W,x) for x in ('fldChar','instrText','fldSimple','object','del','ins','moveFrom','moveTo','sym','footnoteReference','endnoteReference','noBreakHyphen','softHyphen','ptab'))
                textbox=bool(p.getElementsByTagNameNS(W,'drawing')) and any(n.localName=='txbxContent' for n in p.getElementsByTagName('*'))
                in_cell = p.parentNode is not None and p.parentNode.nodeType == Node.ELEMENT_NODE and p.parentNode.localName == 'tc'
                if t:result.append({'part':part,'index':i,'text':t,'editable':not blocked or (textbox and not unsafe)})
                elif in_cell and part == 'word/document.xml' and not blocked:
                    result.append({'part':part,'index':i,'text':'','editable':True,'emptyCell':True})
    return result
def validate_mapping(src, rows):
    if not isinstance(rows,list) or len(rows)>150:raise ValueError('Maximum 150 mappings.')
    ps={(p['part'],p['index']):p for p in paragraphs(src)}
    clean=[]; ranges={}
    for r in rows:
        key=(r['part'],int(r['index'])); p=ps.get(key)
        if not p or not p['editable']:raise ValueError('This paragraph contains special Word controls; edit it in Word instead.')
        a,b=int(r['start']),int(r['end']); name=r['name'].strip()
        name=re.sub(r'\s+','_',name)
        if not re.fullmatch(r'[A-Za-z_][A-Za-z0-9_.-]{0,79}',name):raise ValueError('Variable names: letters, numbers, underscore, dot or dash; start with a letter/underscore.')
        paragraph_edit = name == 'Static_Edit' and r.get('paragraph') is True
        # Background removal can cover a whole paragraph, including its line breaks.
        highlight_selection = name == 'Highlight'
        blocked_chars = '\t' if paragraph_edit or highlight_selection else '\t\n'
        empty_cell = p.get('emptyCell') is True and r.get('emptyCell') is True and a == 0 and b == 0
        if empty_cell:
            if key in ranges:raise ValueError('Mappings overlap.')
            ranges.setdefault(key, []).append((0, 0))
            clean.append(dict(part=key[0],index=key[1],start=0,end=0,name=name,original='',emptyCell=True))
            continue
        if not 0<=a<b<=len(p['text']) or not p['text'][a:b].strip() or any(c in p['text'][a:b] for c in blocked_chars):raise ValueError('Select actual text.')
        if p['text'][a:b]!=r['original']:raise ValueError('Mapping is stale. Select the text again.')
        if any(a<y and b>x for x,y in ranges.get(key,[])):raise ValueError('Mappings overlap.')
        ranges.setdefault(key,[]).append((a,b))
        item=dict(part=key[0],index=key[1],start=a,end=b,name=name,original=p['text'][a:b])
        fmt=str(r.get('dateFormat') or '').strip()
        if fmt in DATE_FORMATS:item['dateFormat']=fmt
        if r.get('removeHighlight') in (True,'true','1',1):item['removeHighlight']=True
        if paragraph_edit:item['paragraph']=True
        clean.append(item)
    return clean

DATE_FORMATS={'same','ordinal_tight','ordinal_space','dd_month_yyyy','d_month_yyyy','dd_mm_yyyy','dd-mm-yyyy','month_d_yyyy'}
MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December']
MONTH_INDEX={m.lower():i+1 for i,m in enumerate(MONTHS)}
MONTH_INDEX.update({m[:3].lower():i+1 for i,m in enumerate(MONTHS)})

def ordinal_suffix(day):
    if 10 <= day % 100 <= 20:return 'th'
    return {1:'st',2:'nd',3:'rd'}.get(day % 10,'th')

def parse_date_value(value):
    from datetime import datetime
    text=str(value or '').strip().rstrip('.')
    if not text:return None
    text=re.sub(r'(?<=\d)(st|nd|rd|th)\b','',text,flags=re.I)
    text=re.sub(r'\s+',' ',text).strip()
    patterns=[
        (r'^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$', 'ymd'),
        (r'^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$', 'dmy'),
        (r'^(\d{1,2})\s+([A-Za-z]+),?\s+(\d{4})$', 'dMy'),
        (r'^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$', 'Mdy'),
    ]
    for pattern,kind in patterns:
        m=re.fullmatch(pattern,text)
        if not m:continue
        try:
            if kind=='ymd':return datetime(int(m.group(1)),int(m.group(2)),int(m.group(3)))
            if kind=='dmy':return datetime(int(m.group(3)),int(m.group(2)),int(m.group(1)))
            if kind=='dMy':
                month=MONTH_INDEX.get(m.group(2).lower())
                if not month:return None
                return datetime(int(m.group(3)),month,int(m.group(1)))
            month=MONTH_INDEX.get(m.group(1).lower())
            if not month:return None
            return datetime(int(m.group(3)),month,int(m.group(2)))
        except ValueError:
            return None
    return None

def detect_date_format(original):
    text=str(original or '').strip()
    if re.fullmatch(r'\d{1,2}(?:st|nd|rd|th)[A-Za-z]+,\s*\d{4}\.?',text,re.I):return 'ordinal_tight'
    if re.fullmatch(r'\d{1,2}\s+(?:st|nd|rd|th)\s+[A-Za-z]+,\s*\d{4}\.?',text,re.I):return 'ordinal_space'
    if re.fullmatch(r'\d{2}\s+[A-Za-z]+\s+\d{4}\.?',text):return 'dd_month_yyyy'
    if re.fullmatch(r'\d{1,2}\s+[A-Za-z]+\s+\d{4}\.?',text):return 'd_month_yyyy'
    if re.fullmatch(r'\d{1,2}/\d{1,2}/\d{4}\.?',text):return 'dd_mm_yyyy'
    if re.fullmatch(r'\d{1,2}-\d{1,2}-\d{4}\.?',text):return 'dd-mm-yyyy'
    if re.fullmatch(r'[A-Za-z]+\s+\d{1,2},\s*\d{4}\.?',text):return 'month_d_yyyy'
    return ''

def format_date_like(value, original, choice=''):
    fmt=choice if choice in DATE_FORMATS and choice!='same' else detect_date_format(original)
    if not fmt:return value
    date=parse_date_value(value)
    if not date:return value
    day=date.day
    month=MONTHS[date.month-1]
    suffix=ordinal_suffix(day)
    original_text=str(original or '')
    suffix_match=re.search(r'\d\s*(st|nd|rd|th)',original_text,re.I)
    if suffix_match and suffix_match.group(1).isupper():suffix=suffix.upper()
    trailing='.' if original_text.rstrip().endswith('.') else ''
    if fmt=='ordinal_tight':out=f'{day}{suffix}{month}, {date.year}'
    elif fmt=='ordinal_space':out=f'{day} {suffix} {month}, {date.year}'
    elif fmt=='dd_month_yyyy':out=f'{day:02d} {month} {date.year}'
    elif fmt=='d_month_yyyy':out=f'{day} {month} {date.year}'
    elif fmt=='dd_mm_yyyy':out=f'{day:02d}/{date.month:02d}/{date.year}'
    elif fmt=='dd-mm-yyyy':out=f'{day:02d}-{date.month:02d}-{date.year}'
    elif fmt=='month_d_yyyy':out=f'{month} {day}, {date.year}'
    else:return value
    return out+trailing

def formatted_value(row, value):
    name=str(row.get('name') or '').lower()
    original=str(row.get('original') or '')
    choice=str(row.get('dateFormat') or '')
    is_date=choice in DATE_FORMATS or 'date' in name or bool(detect_date_format(original))
    if not is_date:return value
    return format_date_like(value, original, choice or 'same')

def run_of(node):
    while node is not None:
        if node.nodeType==Node.ELEMENT_NODE and node.namespaceURI==W and node.localName=='r':return node
        node=node.parentNode
    return None

def set_text(node, text):
    while node.firstChild:node.removeChild(node.firstChild)
    node.appendChild(node.ownerDocument.createTextNode(text))
    node.setAttributeNS(XML,'xml:space','preserve')

def remove_highlight_from_run(run):
    if run is None:return
    for rpr in [c for c in run.childNodes if c.nodeType==Node.ELEMENT_NODE and c.namespaceURI==W and c.localName=='rPr']:
        for child in list(rpr.childNodes):
            if child.nodeType==Node.ELEMENT_NODE and child.namespaceURI==W and child.localName in ('highlight','shd'):
                rpr.removeChild(child)

def split_run_text(text_node, start, end):
    """Split the run containing text_node so [start,end) of its text is its own run. Returns that run."""
    run=run_of(text_node)
    if run is None:return None
    text=content(text_node)
    start=max(0,min(start,len(text)));end=max(start,min(end,len(text)))
    if start==0 and end==len(text):return run
    parent=run.parentNode
    pieces=[]
    if start>0:pieces.append((text[:start],False))
    pieces.append((text[start:end],True))
    if end<len(text):pieces.append((text[end:],False))
    target=None
    for piece,selected in pieces:
        clone=run.cloneNode(True)
        texts=[n for n in clone.getElementsByTagNameNS(W,'t')]
        if texts:
            set_text(texts[0],piece)
            for extra in texts[1:]:
                set_text(extra,'')
        parent.insertBefore(clone,run)
        if selected:target=clone
    parent.removeChild(run)
    return target

def apply_superscript_ordinal(text_node, replacement):
    m=re.match(r'^(\d{1,2})(\s*)(st|nd|rd|th)(?=\s*[A-Za-z])',replacement,re.I)
    if not m:return
    run=run_of(text_node)
    if run is None:return
    full=content(text_node)
    offset=full.find(replacement)
    if offset<0:return
    suffix_start=offset+m.start(3)
    suffix_end=offset+m.end(3)
    # Keep any text before or after the replacement inside this node.
    doc=text_node.ownerDocument
    parent=run.parentNode
    segments=[
        (full[:offset+m.end(1)],False),
        (full[offset+m.end(1):suffix_start],False),
        (full[suffix_start:suffix_end],True),
        (full[suffix_end:],False),
    ]
    for piece,sup in segments:
        if piece=='' and not sup:continue
        clone=run.cloneNode(True)
        texts=clone.getElementsByTagNameNS(W,'t')
        if texts:set_text(texts[0],piece)
        if sup:
            rprs=[c for c in clone.childNodes if c.nodeType==Node.ELEMENT_NODE and c.namespaceURI==W and c.localName=='rPr']
            if rprs:rpr=rprs[0]
            else:
                rpr=doc.createElementNS(W,'w:rPr')
                clone.insertBefore(rpr,clone.firstChild)
            for child in list(rpr.childNodes):
                if child.nodeType==Node.ELEMENT_NODE and child.localName=='vertAlign':rpr.removeChild(child)
            va=doc.createElementNS(W,'w:vertAlign')
            va.setAttributeNS(W,'w:val','superscript')
            rpr.appendChild(va)
        else:
            for rpr in [c for c in clone.childNodes if c.nodeType==Node.ELEMENT_NODE and c.namespaceURI==W and c.localName=='rPr']:
                for child in list(rpr.childNodes):
                    if child.nodeType==Node.ELEMENT_NODE and child.localName=='vertAlign' and child.getAttributeNS(W,'val')=='superscript':
                        rpr.removeChild(child)
        parent.insertBefore(clone,run)
    parent.removeChild(run)

def transform(src,dst,rows,values):
    rows=validate_mapping(src,rows)
    grouped={}
    for r in rows:
        v=formatted_value(r, values[r['name']])
        r['_output']=v
        v=v.replace('\r\n','\n').replace('\r','\n')
        if not isinstance(v,str) or len(v)>2000 or any(ord(c)<32 and c!='\n' for c in v):raise ValueError('Use text only, maximum 2000 characters.')
        if v==r['original'] and not r.get('removeHighlight'):continue
        grouped.setdefault(r['part'],{}).setdefault(r['index'],[]).append((r,v))
    with zipfile.ZipFile(src) as zin, zipfile.ZipFile(dst,'w') as zout:
        for item in zin.infolist():
            data=zin.read(item.filename)
            if item.filename in grouped:
                dom=minidom.parseString(data); ps=dom.getElementsByTagNameNS(W,'p')
                for idx, edits in grouped[item.filename].items():
                    ns=nodes(ps[idx])
                    for r,v in sorted(edits,key=lambda a:a[0]['start'],reverse=True):
                        if r.get('emptyCell') and not ns:
                            if not v:
                                continue
                            paragraph = ps[idx]
                            run = dom.createElementNS(W, 'w:r')
                            props = None
                            for child in paragraph.childNodes:
                                if child.nodeType == Node.ELEMENT_NODE and child.namespaceURI == W and child.localName == 'pPr':
                                    for prop in child.childNodes:
                                        if prop.nodeType == Node.ELEMENT_NODE and prop.namespaceURI == W and prop.localName == 'rPr':
                                            props = prop.cloneNode(True)
                            if props is not None:
                                run.appendChild(props)
                            text_node = dom.createElementNS(W, 'w:t')
                            text_node.setAttributeNS(XML, 'xml:space', 'preserve')
                            text_node.appendChild(dom.createTextNode(v))
                            run.appendChild(text_node)
                            paragraph.appendChild(run)
                            continue
                        a,b=r['start'],r['end']; pos=0; first=True
                        inserted=None
                        touched=[]
                        unchanged=v==r['original']
                        for n in ns:
                            s=content(n); end=pos+len(s)
                            if pos<b and end>a:
                                touched.append((n,max(0,a-pos),min(len(s),b-pos)))
                                if not unchanged and r.get('paragraph') and n.localName in ('br','cr'):
                                    if n.parentNode:n.parentNode.removeChild(n)
                                    continue
                                if not unchanged:
                                    left=max(0,a-pos); right=min(len(s),b-pos)
                                    new=s[:left]+(v if first else '')+s[right:]
                                    if first:inserted=n
                                    first=False
                                    while n.firstChild:n.removeChild(n.firstChild)
                                    if '\n' in new and n.localName=='t':
                                        parts=new.split('\n')
                                        n.appendChild(dom.createTextNode(parts[0]))
                                        n.setAttributeNS(XML,'xml:space','preserve')
                                        parent=n.parentNode; nxt=n.nextSibling
                                        for part in parts[1:]:
                                            br=dom.createElementNS(W,'w:br')
                                            t=dom.createElementNS(W,'w:t')
                                            t.setAttributeNS(XML,'xml:space','preserve')
                                            t.appendChild(dom.createTextNode(part))
                                            parent.insertBefore(br,nxt); parent.insertBefore(t,nxt)
                                    else:
                                        n.appendChild(dom.createTextNode(new)); n.setAttributeNS(XML,'xml:space','preserve')
                            pos=end
                        if r.get('removeHighlight'):
                            for n,left,right in reversed(touched):
                                if n.localName!='t' or not n.parentNode:continue
                                target=split_run_text(n,left,right) if unchanged else run_of(n)
                                if unchanged:
                                    remove_highlight_from_run(target)
                                else:
                                    remove_highlight_from_run(run_of(n))
                        if inserted is not None and inserted.parentNode and re.match(r'^\d{1,2}\s*(st|nd|rd|th)\s*[A-Za-z]',v,re.I):
                            apply_superscript_ordinal(inserted,v)
                data=dom.toxml(encoding='utf-8')
            zout.writestr(item,data)
    return rows
def section_list(src):
    with zipfile.ZipFile(src) as z: dom=minidom.parseString(z.read('word/document.xml'))
    out=[]
    for i,s in enumerate(dom.getElementsByTagNameNS(W,'sectPr')):
        if s.parentNode.namespaceURI==W and s.parentNode.localName=='sectPrChange':continue
        m=s.getElementsByTagNameNS(W,'pgMar'); size=s.getElementsByTagNameNS(W,'pgSz')
        get=lambda n,k:n[0].getAttributeNS(W,k) if n else ''
        out.append(dict(section=i+1,top=get(m,'top'),bottom=get(m,'bottom'),left=get(m,'left'),right=get(m,'right'),header=get(m,'header'),footer=get(m,'footer'),width=get(size,'w'),height=get(size,'h'),different_first_page=bool(s.getElementsByTagNameNS(W,'titlePg'))))
    return out
def dynamic_check(baseline,output,rows,values):
    """Strict conservative check: only changed field rectangles may differ; no enlargement beyond 1 pt."""
    issues=[]; checks=[]
    with fitz.open(baseline) as a, fitz.open(output) as b:
        if len(a)!=len(b):issues.append('Page count changed.')
        masks={}
        pairs={}
        for r in rows:
            old,new=r['original'],r.get('_output',formatted_value(r,values[r['name']]))
            if old!=new:pairs[(old,new)]=pairs.get((old,new),0)+1
        for (old,new),count in pairs.items():
            if not new.strip():issues.append('Empty field: visual verification requires manual review.');continue
            # An empty table cell has no original text to locate on the page.
            if not str(old or '').strip():
                continue
            hits=lambda pdf,s:[(i,x) for i,p in enumerate(pdf) for x in (p.search_for(s) or [])]
            x,y=hits(a,old),hits(b,new)
            if len(x)!=count or len(y)!=count:
                issues.append(f'Field match ambiguous: {old!r}. Review manually.');continue
            for (i,r),(j,t) in zip(x,y):
                # Permit right-aligned numeric fields as well as left aligned ones, but never larger footprint.
                if i!=j or t.x0<r.x0-1 or t.x1>r.x1+1 or abs(t.y0-r.y0)>1 or abs(t.y1-r.y1)>1:
                    issues.append(f'Field moved or exceeded original space: {old!r}.');continue
                masks.setdefault(i,[]).append(fitz.Rect(min(r.x0,t.x0)-1,min(r.y0,t.y0)-1,max(r.x1,t.x1)+1,max(r.y1,t.y1)+1))
        for i in range(min(len(a),len(b))):
            p,q=a[i],b[i]; same_size=p.rect==q.rect
            same=False
            if same_size:
                pa=p.get_pixmap(matrix=fitz.Matrix(2,2),alpha=False); pb=q.get_pixmap(matrix=fitz.Matrix(2,2),alpha=False)
                aa,bb=bytearray(pa.samples),bytearray(pb.samples)
                for r in masks.get(i,[]):
                    x0=max(0,int(r.x0*2)); x1=min(pa.width,int(r.x1*2)+1); y0=max(0,int(r.y0*2)); y1=min(pa.height,int(r.y1*2)+1)
                    for y in range(y0,y1):
                        start=y*pa.stride+x0*pa.n; end=y*pa.stride+x1*pa.n
                        aa[start:end]=bb[start:end]
                same=aa==bb
            checks.append({'page':i+1,'size_same':same_size,'outside_field_pixels_same':same})
            if not same:issues.append(f'Page {i+1}: visual difference outside verified field regions or page size changed.')
        return {'status':'PASS - strict baseline layout check' if not issues else 'REVIEW REQUIRED - layout not verified','pass':not issues,'baseline_pages':len(a),'generated_pages':len(b),'issues':issues,'pages':checks,'scope':'144 DPI equality outside verified field rectangles; longer or ambiguous fields require review. Baseline is rendered PDF, not necessarily independent reference.'}
def remove_highlights(src,dst,selection=None,all_highlights=False):
    """Remove Word highlight/shading from the selected text, or from the whole document."""
    removed=0
    selection_key=None
    if selection:
        selection_key=(selection['part'],int(selection['index']),int(selection['start']),int(selection['end']))
    with zipfile.ZipFile(src) as zin, zipfile.ZipFile(dst,'w') as zout:
        for item in zin.infolist():
            data=zin.read(item.filename)
            if PART.fullmatch(item.filename) and (all_highlights or (selection_key and item.filename==selection_key[0])):
                dom=minidom.parseString(data)
                if all_highlights:
                    for tag in ('highlight','shd'):
                        for node in list(dom.getElementsByTagNameNS(W,tag)):
                            if node.parentNode and node.parentNode.localName=='rPr':
                                node.parentNode.removeChild(node);removed+=1
                else:
                    ps=dom.getElementsByTagNameNS(W,'p')
                    idx=selection_key[1]
                    if idx<len(ps):
                        a,b=selection_key[2],selection_key[3]
                        pos=0
                        targets=[]
                        for n in nodes(ps[idx]):
                            s=content(n);end=pos+len(s)
                            if n.localName=='t' and pos<b and end>a:
                                targets.append((n,max(0,a-pos),min(len(s),b-pos)))
                            pos=end
                        for n,left,right in reversed(targets):
                            run=split_run_text(n,left,right)
                            if run is not None:
                                before=len(run.getElementsByTagNameNS(W,'highlight'))+len(run.getElementsByTagNameNS(W,'shd'))
                                remove_highlight_from_run(run)
                                removed+=before
                data=dom.toxml(encoding='utf-8')
            zout.writestr(item,data)
    return removed

def fill_tokens(src,dst,values):
    """Replace {{Field}} placeholders in Word XML. Returns True if any token was substituted."""
    values = {str(k): str(v if v is not None else '') for k, v in (values or {}).items()}
    replaced = False
    def sub_xml(raw):
        nonlocal replaced
        text = raw.decode('utf-8')
        def repl(m):
            nonlocal replaced
            k = m.group(1)
            if k not in values:
                return m.group(0)
            replaced = True
            v = values[k]
            return v.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;').replace('"', '&quot;')
        return TOKEN.sub(repl, text).encode('utf-8')
    with zipfile.ZipFile(src) as zin, zipfile.ZipFile(dst, 'w') as zout:
        for item in zin.infolist():
            data = zin.read(item.filename)
            if PART.fullmatch(item.filename):
                data = sub_xml(data)
            zout.writestr(item, data)
    return replaced

def change_margins(src,dst,changes):
    """Update only existing section margins, leaving headers/footer parts and all other ZIP parts untouched."""
    with zipfile.ZipFile(src) as zin, zipfile.ZipFile(dst,'w') as zout:
        for item in zin.infolist():
            data=zin.read(item.filename)
            if item.filename=='word/document.xml':
                dom=minidom.parseString(data)
                sections=dom.getElementsByTagNameNS(W,'sectPr')
                for idx,values in changes.items():
                    s=sections[int(idx)-1]; m=s.getElementsByTagNameNS(W,'pgMar')
                    if not m:raise ValueError('Section has no explicit margins. Customize it in Word.')
                    for k,v in values.items():
                        if k not in ('top','bottom','header','footer'):raise ValueError('Invalid margin')
                        v=float(v)
                        if not 0<=v<=100:raise ValueError('Margins must be 0–100 mm.')
                        m[0].setAttributeNS(W,(m[0].prefix or 'w')+':'+k,str(round(v*1440/25.4)))
                data=dom.toxml(encoding='utf-8')
            zout.writestr(item,data)
