"""Visual template editing over the actual rendered page, not HTML reconstruction."""
import fitz, hashlib, re, unicodedata, zipfile
from xml.dom import minidom, Node
from layout import paragraphs, validate_mapping
from collections import defaultdict

W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'

def _paragraph_text(p):
    return ''.join(
        ''.join(c.data for c in t.childNodes if c.nodeType in (Node.TEXT_NODE, Node.CDATA_SECTION_NODE))
        for t in p.getElementsByTagNameNS(W, 't')
    )

def _docx_tables(src):
    with zipfile.ZipFile(src) as z:
        dom = minidom.parseString(z.read('word/document.xml'))
    all_paragraphs = list(dom.getElementsByTagNameNS(W, 'p'))
    indexes = {id(p): i for i, p in enumerate(all_paragraphs)}
    tables = []
    for tbl in dom.getElementsByTagNameNS(W, 'tbl'):
        rows = []
        for tr in [c for c in tbl.childNodes if c.nodeType == Node.ELEMENT_NODE and c.localName == 'tr']:
            cells = []
            for tc in [c for c in tr.childNodes if c.nodeType == Node.ELEMENT_NODE and c.localName == 'tc']:
                paras = []
                for p in tc.getElementsByTagNameNS(W, 'p'):
                    paras.append({'index': indexes.get(id(p)), 'text': _paragraph_text(p)})
                cells.append(paras)
            rows.append(cells)
        if rows:
            tables.append(rows)
    return tables

def _segments(page):
    horizontal, vertical = [], []
    for drawing in page.get_drawings():
        for item in drawing.get('items') or []:
            if not item or item[0] != 'l':
                continue
            a, b = item[1], item[2]
            x0, y0, x1, y1 = float(a.x), float(a.y), float(b.x), float(b.y)
            if abs(y0 - y1) <= 1 and abs(x1 - x0) >= 20:
                horizontal.append((min(x0, x1), (y0 + y1) / 2, max(x0, x1)))
            elif abs(x0 - x1) <= 1 and abs(y1 - y0) >= 8:
                vertical.append(((x0 + x1) / 2, min(y0, y1), max(y0, y1)))
    return horizontal, vertical

def _unique(values, tolerance=1.5):
    out = []
    for value in sorted(values):
        if not out or abs(value - out[-1]) > tolerance:
            out.append(value)
    return out

def _pdf_grids(pdf):
    grids = []
    with fitz.open(pdf) as doc:
        for page_index, page in enumerate(doc):
            if page.rotation:
                continue
            horizontal, vertical = _segments(page)
            groups = []
            for x0, y, x1 in sorted(horizontal, key=lambda item: item[1]):
                placed = False
                for group in groups:
                    if abs(group['x0'] - x0) <= 4 and abs(group['x1'] - x1) <= 4:
                        group['ys'].append(y)
                        placed = True
                        break
                if not placed:
                    groups.append({'x0': x0, 'x1': x1, 'ys': [y]})
            for group in groups:
                ys = _unique(group['ys'])
                if len(ys) < 3:
                    continue
                top, bottom = ys[0], ys[-1]
                xs = _unique([
                    x for x, y0, y1 in vertical
                    if group['x0'] - 4 <= x <= group['x1'] + 4 and y0 <= top + 4 and y1 >= bottom - 4
                ])
                if len(xs) < 2:
                    continue
                grids.append({'page': page_index, 'xs': xs, 'ys': ys})
    return grids

def empty_table_cells(src, pdf):
    tables = _docx_tables(src)
    grids = _pdf_grids(pdf)
    if not tables or not grids:
        return []
    text_lines = []
    with fitz.open(pdf) as doc:
        for page_index, page in enumerate(doc):
            for block in page.get_text('dict')['blocks']:
                if block.get('type') != 0:
                    continue
                for line in block['lines']:
                    text = ''.join(span['text'] for span in line['spans']).strip()
                    if text:
                        text_lines.append({'page': page_index, 'text': compact(text)[0], 'box': line['bbox']})

    result = []
    used_grids = set()
    for table in tables:
        row_count = len(table)
        col_count = max(len(row) for row in table)
        labels = []
        for row in table:
            label = ''
            for cell in row:
                label = ' '.join(p['text'] for p in cell).strip()
                if label:
                    break
            labels.append(compact(label)[0] if label else '')

        best = None
        for gi, grid in enumerate(grids):
            if gi in used_grids:
                continue
            if len(grid['ys']) - 1 != row_count or len(grid['xs']) - 1 != col_count:
                continue
            score = 0
            for ri, label in enumerate(labels):
                if not label:
                    continue
                top, bottom = grid['ys'][ri], grid['ys'][ri + 1]
                if any(
                    line['page'] == grid['page']
                    and line['text'] == label
                    and top - 2 <= (line['box'][1] + line['box'][3]) / 2 <= bottom + 2
                    and grid['xs'][0] - 4 <= line['box'][0] <= grid['xs'][-1] + 4
                    for line in text_lines
                ):
                    score += 1
            if score and (best is None or score > best[0]):
                best = (score, gi, grid)
        if not best:
            continue
        used_grids.add(best[1])
        grid = best[2]
        for ri, row in enumerate(table):
            label = next((
                ' '.join(p['text'] for p in cell).strip()
                for cell in row
                if ' '.join(p['text'] for p in cell).strip()
            ), '')
            for ci, cell in enumerate(row):
                if ci + 1 >= len(grid['xs']):
                    continue
                for paragraph in cell:
                    if paragraph['index'] is None or paragraph['text'].strip():
                        continue
                    result.append({
                        'page': grid['page'],
                        'part': 'word/document.xml',
                        'index': paragraph['index'],
                        'label': label,
                        'box': [
                            round(grid['xs'][ci] + 2, 2),
                            round(grid['ys'][ri] + 1, 2),
                            round(grid['xs'][ci + 1] - 2, 2),
                            round(grid['ys'][ri + 1] - 1, 2),
                        ],
                    })
                    break
    return result
def compact(s):
    chars=[]; indices=[]
    for i,c in enumerate(s):
        if c.isspace() or c in ('\u00ad','\u200b'):continue
        for n in unicodedata.normalize('NFKC',c):
            chars.append(n);indices.append(i)
    return ''.join(chars),indices
def visual_model(src,pdf):
    ps=paragraphs(src)
    corpus=[(p,*compact(p['text'])) for p in ps if p['editable']]
    found=[]
    pages=[]
    with fitz.open(pdf) as doc:
        for pi,page in enumerate(doc):
            pages.append({'width':page.rect.width,'height':page.rect.height})
            if page.rotation:continue
            for block in page.get_text('rawdict')['blocks']:
                if block.get('type')!=0:continue
                for line in block['lines']:
                    if abs(line['dir'][0]-1)>.01:continue
                    glyphs=[c for sp in line['spans'] for c in sp['chars']]
                    raw=''.join(c['c'] for c in glyphs)
                    # one code point per glyph is required for reliable text locations
                    if any(len(c['c'])!=1 for c in glyphs):continue
                    s,idx=compact(raw)
                    if not s:continue
                    candidates=[]
                    for p,t,di in corpus:
                        pos=t.find(s)
                        while pos>=0:
                            a0,b0=di[pos],di[pos+len(s)-1]+1
                            before=p['text'][a0-1] if a0 else ' '
                            after=p['text'][b0] if b0<len(p['text']) else ' '
                            # Avoid mapping automatic list numbers or pieces of unrelated words.
                            if (len(s)>=5 or s==t) and not (before.isalnum() and p['text'][a0].isalnum()) and not (after.isalnum() and p['text'][b0-1].isalnum()):
                                candidates.append((p,di[pos:pos+len(s)]))
                            pos=t.find(s,pos+1)
                            if len(candidates)>400:break
                        if len(candidates)>400:break
                    found.append({'page':pi,'raw':raw,'key':s,'idx':idx,'glyphs':glyphs,'candidates':candidates,'choice':candidates[0] if len(candidates)==1 else None})
    # Repeated copies of the same text, such as footer text stored twice, can still be edited.
    for x in found:
        if x['choice'] or not x['candidates']:
            continue
        texts={(c[0]['part'], c[0]['text']) for c in x['candidates']}
        if len(texts)==1:
            x['choice']=x['candidates'][0]
            x['duplicates']=[{'part':c[0]['part'],'index':c[0]['index']} for c in x['candidates']]
    # Repeated table values, such as salary amounts "00 000", appear many times.
    # Give each visible occurrence its own paragraph when the visible occurrences
    # and the matching paragraphs occur in the same order and have the same count.
    repeated = defaultdict(list)
    for x in found:
        if x['candidates'] and (not x['choice'] or x.get('duplicates')):
            repeated[x['key']].append(x)
    for key, occurrences in repeated.items():
        exact = []
        seen = set()
        for candidate in occurrences[0]['candidates']:
            paragraph = candidate[0]
            identity = (paragraph['part'], paragraph['index'])
            if identity in seen or paragraph['part'] != 'word/document.xml':
                continue
            if compact(paragraph['text'])[0] != key:
                continue
            seen.add(identity)
            exact.append(candidate)
        exact.sort(key=lambda candidate: candidate[0]['index'])
        if len(exact) == len(occurrences) and len(exact) > 1:
            for occurrence, candidate in zip(occurrences, exact):
                occurrence['choice'] = candidate
                occurrence.pop('duplicates', None)

    # Resolve repeated lines only within a pair of unambiguous document-body anchors.
    # Equal counts in the bounded range and matching occurrence order are required.
    unique=[i for i,x in enumerate(found) if x['choice'] and x['choice'][0]['part']=='word/document.xml']
    for j,k in zip(unique,unique[1:]):
        if k==j+1:continue
        a,b=found[j]['choice'],found[k]['choice']
        def loc(c):return (c[0]['index'],c[1][0])
        if loc(a)>=loc(b):continue
        groups=defaultdict(list)
        for x in found[j+1:k]:
            if not x['choice']:groups[x['key']].append(x)
        for key,ls in groups.items():
            cs=[c for c in ls[0]['candidates'] if c[0]['part']=='word/document.xml' and loc(a)<loc(c)<loc(b)]
            if len(cs)==len(ls):
                for x,c in zip(ls,sorted(cs,key=loc)):x['choice']=c
    lines=[]
    for x in found:
        if not x['choice']:continue
        p,di=x['choice']; gs=x['glyphs']; by={}
        for gi,si in zip(x['idx'],di):by.setdefault(gi,[]).append(si)
        chars=[]
        for gi,si in by.items():
            g=gs[gi];chars.append({'a':min(si),'b':max(si)+1,'box':[round(float(v),3) for v in g['bbox']]})
        if chars:
            line={'page':x['page'],'part':p['part'],'index':p['index'],'text':p['text'],'chars':chars}
            if x.get('duplicates'):
                line['duplicates']=x['duplicates']
            lines.append(line)
    try:
        empty_cells = empty_table_cells(src, pdf)
    except Exception:
        empty_cells = []
    return {'pages':pages,'lines':lines,'mapped_lines':len(lines),'total_lines':len(found),'emptyCells':empty_cells}
def png_page(pdf,index):
    with fitz.open(pdf) as doc:
        if not 0<=index<len(doc):raise ValueError('Invalid page')
        p=doc[index];scale=min(2,1800/max(p.rect.width,p.rect.height))
        return p.get_pixmap(matrix=fitz.Matrix(scale,scale),alpha=False).tobytes('png')
