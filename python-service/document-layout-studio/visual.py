"""Visual template editing over the actual rendered page, not HTML reconstruction."""
import fitz, hashlib, re, unicodedata
from layout import paragraphs, validate_mapping
from collections import defaultdict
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
    return {'pages':pages,'lines':lines,'mapped_lines':len(lines),'total_lines':len(found)}
def png_page(pdf,index):
    with fitz.open(pdf) as doc:
        if not 0<=index<len(doc):raise ValueError('Invalid page')
        p=doc[index];scale=min(2,1800/max(p.rect.width,p.rect.height))
        return p.get_pixmap(matrix=fitz.Matrix(scale,scale),alpha=False).tobytes('png')
