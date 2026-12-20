"""Adaptive DCU table extraction. Unknown cells stay blank; no medical inference."""
import re, unicodedata, math, time
from pathlib import Path
from datetime import datetime,date,time as clock
import io,zipfile
from field_v6 import NUMERIC, valid, normal, variant, choose
from quality_v61 import cell_image, enhanced, meta_crops, agreed
KEYS=('name','position','weight','temp','spo2','bp','complaint','medicine','location','time')
ALIASES={
'name':['nama','nama abk','nama crew','nama awak kapal','nama lengkap','crew name','name','full name'],
'position':['jabatan','posisi','position','rank','designation','job title'],
'weight':['bb','b b','berat badan','berat','weight','body weight','bb kg'],
 'temp':['suhu','suhu tubuh','temperatur','temperature','body temperature','temp'],
 'spo2':['spo2','sp o2','sp02','sp 02','spo 2','s p o 2','saturasi','staturasi','saturasi oksigen','staturasi oksigen','oxygen saturation','oxygen','o2 saturation','sao2'],
 'bp':['td','t d','tensi','tekanan darah','blood pressure','bp'],
 'complaint':['keluhan','complaint','complaints','symptoms','gejala'],
 'medicine':['obat','vitamin','obat vitamin','obat vitamin yang dikonsumsi','medication','medicine','medications','obat yang dikonsumsi'],
 'location':['lokasi','lokasi pemeriksaan','tempat pemeriksaan','location','exam location','tempat'],
 'time':['waktu','waktu pemeriksaan','jam','jam pemeriksaan','time','exam time'],
 '_no':['no','nomor','number','no urut']}
META={'ship':['nama kapal','vessel name','ship name','vessel','kapal'],'date':['tanggal pemeriksaan','tanggal hari ini','tanggal','date','inspection date'],'location':['lokasi kapal','ship location','vessel location'],'pic':['pic dcu','pic pemeriksaan','petugas pemeriksaan','pic'],'captain':['nakhoda','nahkoda','juragan','captain','master']}
def clean(v):
    if v is None:return ''
    if isinstance(v,clock):return v.strftime('%H:%M')
    if isinstance(v,(date,datetime)):return v.strftime('%d/%m/%Y')
    return ' '.join(str(v).split())[:200]
def norm(s):
    s=unicodedata.normalize('NFKC',clean(s)).casefold()
    return ' '.join(re.sub(r'[^a-z0-9]+',' ',s).split())
def identify(s):
    v=norm(s)
    if not v:return None
    # Match exact aliases or a strictly limited unit/instruction suffix. Never substring-match arbitrary text.
    if any(x in v.split() for x in ('paraf','signature','ttd','tandatangan')):return None
    v=re.sub(r'\b(?:kg|kgs|mmhg|celcius|celsius|derajat|hh mm|hhmm|bpm|c)\b',' ',v)
    v=' '.join(v.split())
    for key,aliases in ALIASES.items():
        if v in aliases:return key
    for key,patterns in {'temp':r'(?:suhu|suhu tubuh|temperature|temp) [0-9 ]+', 'spo2':r'(?:saturasi oksigen|spo2|saturasi) [0-9 ]+', 'bp':r'(?:tekanan darah|tensi|bp) [0-9 ]+', 'complaint':r'keluhan tidak ada jika ada sebutkan'}.items():
        if re.fullmatch(patterns,v):return key
    return None

def mapping(headers):
    found={}; duplicates=set()
    for i,h in enumerate(headers):
        k=identify(h)
        if k in found:duplicates.add(k)
        elif k:found[k]=i
    return {k:v for k,v in found.items() if k not in duplicates}
def select_header(matrix,limit=12):
    best=None
    for i in range(min(limit,len(matrix))):
        for span in (1,2):
            if i+span>=len(matrix):continue
            n=max(len(x) for x in matrix[i:i+span]); headers=[' '.join(clean(r[j]) for r in matrix[i:i+span] if j<len(r) and clean(r[j])) for j in range(n)]
            m=mapping(headers); hits=len(set(m)&set(KEYS))
            if 'name' not in m or hits<2:continue
            # Favor more columns, then smaller span and earlier header.
            score=(hits, -span,-i)
            if best is None or score>best[0]:best=(score,i+span,m)
    return best

def pack(matrix,start,m,scores=None,metadata=None,method='Adaptive V5',conflicts=None):
    rows=[];review=[]
    for idx,r in enumerate(matrix[start:],start):
        def get(k):return clean(r[m[k]]) if k in m and m[k]<len(r) else ''
        row={k:get(k) for k in KEYS}; num=get('_no'); name=row['name']
        # Skip blank/template instruction/summary rows; never join rows based on guesses.
        if not name and not (num.isdigit() and any(row.values())):continue
        if norm(name) in ('pic dcu','pic pemeriksaan','nakhoda juragan','signature','paraf'):break
        if norm(name) in ('nama','name','total','jumlah','jumlah awak kapal','pic'):continue
        if not any(row[k] for k in KEYS if k!='name') and not num.isdigit():continue
        if len(rows)>=150:raise ValueError('Maksimal 150 baris. Pisahkan dokumen.')
        rows.append(row)
        for k in KEYS:
            c=m.get(k); s=scores.get((idx,c),0) if scores is not None and c is not None else (1 if c is not None else 0)
            if not row[k] or s<.85 or (idx,c) in (conflicts or set()):review.append({'row':len(rows),'field':k,'score':round(s,3)})
    if not rows:raise ValueError('Judul tabel ditemukan, tetapi baris data belum dapat dipetakan. Gunakan scan lebih jelas.')
    return {'ok':True,'method':method,'metadata':{k:clean((metadata or {}).get(k)) for k in META},'rows':rows,'review':review,'requires_review':True}

def meta_lines(lines):
    result={}
    for l in lines:
        if ':' not in l:continue
        k,v=l.split(':',1)
        for dest,aliases in META.items():
            if norm(k) in aliases and clean(v):result.setdefault(dest,clean(v))
    return result

def read_excel(path):
    from openpyxl import load_workbook
    with zipfile.ZipFile(path) as z:
        if len(z.infolist())>500 or sum(x.file_size for x in z.infolist())>32*1024**2:raise ValueError('Excel terlalu besar.')
    wb=load_workbook(io.BytesIO(path.read_bytes()),read_only=True,data_only=True,keep_links=False)
    try:
        s=wb.active
        if (s.max_row or 0)>250 or (s.max_column or 0)>50:raise ValueError('Ukuran tabel Excel melebihi batas.')
        a=[[clean(c) for c in r] for r in s.iter_rows(values_only=True)]
        h=select_header(a,30)
        if not h:raise ValueError('Judul Nama dan minimal satu kolom DCU tidak ditemukan.')
        md={}
        for r in a[:h[1]-1]:
            vals=[x for x in r if x and x!=':']
            if len(vals)>=2:
                md.update(meta_lines([vals[0]+':'+vals[1]]))
            elif vals:md.update(meta_lines(vals))
        return pack(a,h[1],h[2],metadata=md,method='Excel langsung (Adaptive V5)')
    finally:wb.close()

def read_digital(page):
    # Only text actually present inside native PDF table cells is returned.
    best=None
    for strategy in ('lines','text'):
        try:tables=page.find_tables(strategy=strategy).tables
        except Exception:continue
        for t in tables[:20]:
            if t.row_count>180 or t.col_count>35:continue
            a=t.extract();h=select_header(a)
            if not h:continue
            try:
                md=meta_lines(page.get_text(clip=page.rect.__class__(0,0,page.rect.width,t.bbox[1])).splitlines())
                # Adjacent native text blocks (label : value), without borrowing crew cells.
                words=page.get_text('words',clip=page.rect.__class__(0,0,page.rect.width,t.bbox[1])); groups=[]
                for w in sorted(words,key=lambda x:((x[1]+x[3])/2,x[0])):
                    cy=(w[1]+w[3])/2
                    if not groups or abs(groups[-1][0]-cy)>3:groups.append((cy,[w]))
                    else:groups[-1][1].append(w)
                md.update(meta_lines([' '.join(w[4] for w in sorted(g,key=lambda x:x[0])) for _,g in groups]))
                d=pack(a,h[1],h[2],metadata=md,method='PDF digital (Adaptive V5)')
            except ValueError:continue
            rank=(len(set(h[2])&set(KEYS)),len(d['rows']))
            if best is None or rank>best[0]:best=(rank,d)
        if best:return best[1]
    return None

def deskew(rgb):
    import cv2,numpy as np
    g=cv2.cvtColor(rgb,cv2.COLOR_RGB2GRAY); b=cv2.Canny(g,60,180)
    lines=cv2.HoughLinesP(b,1,np.pi/180,90,minLineLength=max(80,int(rgb.shape[1]*.18)),maxLineGap=20)
    if lines is None:return rgb
    angles=[]
    for x,y,X,Y in np.asarray(lines).reshape(-1, 4):
        a=math.degrees(math.atan2(Y-y,X-x));a=(a+90)%180-90
        if abs(a)<=20:angles.append(a)
    if len(angles)<3:return rgb
    a=float(np.median(angles))
    if abs(a)<.4:return rgb
    h,w=rgb.shape[:2];M=cv2.getRotationMatrix2D((w/2,h/2),a,1)
    # Extend canvas rather than clipping the corners.
    W=int(h*abs(M[0,1])+w*abs(M[0,0]));H=int(h*abs(M[0,0])+w*abs(M[0,1]));M[:,2]+=[(W-w)/2,(H-h)/2]
    return cv2.warpAffine(rgb,M,(W,H),borderValue=(255,255,255))

def masks(rgb):
    import cv2,numpy as np
    g=cv2.cvtColor(rgb,cv2.COLOR_RGB2GRAY); h,w=g.shape
    b=cv2.adaptiveThreshold(g,255,cv2.ADAPTIVE_THRESH_GAUSSIAN_C,cv2.THRESH_BINARY_INV,31,13)
    hor=cv2.morphologyEx(b,cv2.MORPH_OPEN,cv2.getStructuringElement(cv2.MORPH_RECT,(max(20,w//35),1)))
    ver=cv2.morphologyEx(b,cv2.MORPH_OPEN,cv2.getStructuringElement(cv2.MORPH_RECT,(1,max(20,h//30))))
    return hor,ver

def peaks(a,threshold):
    import numpy as np
    v=np.flatnonzero(a>=threshold);out=[]
    for grp in np.split(v,np.where(np.diff(v)>1)[0]+1):
        if len(grp):out.append(int(round(float(grp.mean()))))
    return out

def grids(rgb):
    import cv2,numpy as np
    h,w=rgb.shape[:2]; hor,ver=masks(rgb); both=cv2.dilate(cv2.bitwise_or(hor,ver),np.ones((3,3),np.uint8))
    cs,_=cv2.findContours(both,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)
    for c in sorted(cs,key=cv2.contourArea,reverse=True)[:5]:
        x,y,W,H=cv2.boundingRect(c)
        if W<.25*w or H<.10*h or W*H<.055*w*h:continue
        x0=max(x-3,0);y0=max(y-3,0);x1=min(x+W+3,w);y1=min(y+H+3,h)
        hh=hor[y0:y1,x0:x1];vv=ver[y0:y1,x0:x1]
        xs=[p+x0 for p in peaks((vv>0).mean(axis=0),.48)];ys=[p+y0 for p in peaks((hh>0).mean(axis=1),.48)]
        if not (3<=len(xs)<=36 and 3<=len(ys)<=152):continue
        if min(np.diff(xs))<12 or min(np.diff(ys))<9:continue
        # Verify grid intersections, rejecting chart-like and disconnected lines.
        hit=sum(bool(both[max(0,Y-4):Y+5,max(0,X-4):X+5].any()) for Y in ys for X in xs)
        if hit/(len(xs)*len(ys))<.85:continue
        yield xs,ys

def crop(rgb,x0,y0,x1,y1,header=False):
    import numpy as np,cv2
    dx=max(2,min(5,(x1-x0)//12));dy=max(2,min(4,(y1-y0)//10))
    a=rgb[y0+dy:y1-dy,x0+dx:x1-dx]
    if a.size==0:return []
    if not header:return [a[:,:,::-1].copy()]
    # Recognizer expects a single line; split multi-line headers by ink projection.
    g=cv2.cvtColor(a,cv2.COLOR_RGB2GRAY);_,b=cv2.threshold(g,0,255,cv2.THRESH_BINARY_INV+cv2.THRESH_OTSU)
    active=np.flatnonzero((b>0).sum(axis=1)>=max(2,int(a.shape[1]*.015)))
    if len(active)==0:return []
    spans=np.split(active,np.where(np.diff(active)>3)[0]+1)
    if len(spans)>5:return [a[:,:,::-1].copy()]
    return [a[max(0,int(s[0])-2):min(a.shape[0],int(s[-1])+3),: ,::-1].copy() for s in spans if len(s)>=2]

def tight_text(bgr):
    # Keep all ink within the cell, including punctuation; remove unused whitespace.
    import cv2,numpy as np
    g=cv2.cvtColor(bgr,cv2.COLOR_BGR2GRAY)
    _,mask=cv2.threshold(g,0,255,cv2.THRESH_BINARY_INV+cv2.THRESH_OTSU)
    pts=cv2.findNonZero(mask)
    if pts is None:return bgr
    x,y,w,h=cv2.boundingRect(pts)
    a=bgr[y:y+h,x:x+w].copy()
    if min(a.shape[:2])<2:return bgr
    pad=max(3,round(h*.15))
    return cv2.copyMakeBorder(a,pad,pad,pad,pad,cv2.BORDER_CONSTANT,value=(255,255,255))

def recognize(model,crops):
    out=[]
    if not crops:return out
    for r in model.predict_iter(crops,batch_size=8):
        s=float(r['rec_score']);s=s if math.isfinite(s) else 0.
        out.append((clean(r['rec_text']) if s>=.65 else '',s))
    if len(out)!=len(crops):raise RuntimeError('Jumlah hasil OCR berbeda.')
    return out

def known_header(rgb):
    # V4 grid registration alone is insufficient: compare ink of EACH printed header
    # to the actual canonical reference before allowing fixed-coordinate fallback.
    import cv2,numpy as np,json
    root=Path(__file__).resolve().parent
    ref=cv2.imread(str(root/'reference_v4.png'))
    if ref is None or ref.shape[:2]!=rgb.shape[:2]:return False
    fields=json.loads((root/'roi.json').read_text())['fields']
    kernel=np.ones((3,3),np.uint8)
    for k in 'CDEFGHIJKL':
        x0,_,x1,_=fields[k+'10']; region=(slice(240,312),slice(round(x0*2)+5,round(x1*2)-5))
        a=(cv2.cvtColor(rgb[region],cv2.COLOR_RGB2GRAY)<150).astype('uint8');b=(cv2.cvtColor(ref[region],cv2.COLOR_BGR2GRAY)<150).astype('uint8')
        if min(a.sum(),b.sum())<25 or not .72<=a.sum()/b.sum()<=1.38:return False
        if (a&cv2.dilate(b,kernel)).sum()/a.sum()<.94 or (b&cv2.dilate(a,kernel)).sum()/b.sum()<.94:return False
    return True

def scan_metadata(rgb,xs,ys,header_model,model=None):
    result={}
    for parts in meta_crops(rgb,xs[0],ys[0],xs[-1]):
        vals=recognize(header_model,[tight_text(c) for c in parts])
        line,score=vals[0]
        if score>=.78:result.update(meta_lines([line]))
        if len(vals)==3:
            label,lq=vals[1]; value,vq=vals[2]
            for dest,aliases in META.items():
                if dest=='captain':continue
                if norm(label.rstrip(':')) in aliases and lq>=.78 and vq>=.70 and value:
                    result.setdefault(dest,clean(value.lstrip(': ')))
    return result

def read_scan(im,model_dir,original=None):
    import cv2,numpy as np
    from paddleocr import TextRecognition
    from PIL import Image
    from align_v4 import align
    cv2.setNumThreads(1)
    im=im.convert('RGB');im.thumbnail((2200,2200));rgb=np.asarray(im);candidates=[]
    try:
        aligned=np.asarray(align(im));candidates.append(aligned)
        if original is not None and known_header(aligned):
            import engine_v4
            result=engine_v4.parse(*original);result['method']+=' | template terverifikasi';return result
    except (ValueError,cv2.error,ArithmeticError):pass
    # Generic scans: deskew, try each quarter-turn. Known V4 registration tried first.
    candidates.extend(deskew(np.ascontiguousarray(np.rot90(rgb,k))) for k in (0,2,1,3))
    model=None;header_model=None;started=time.monotonic();attempts=0
    for a in candidates:
        for xs,ys in grids(a):
            if attempts>=6 or time.monotonic()-started>55:break
            attempts+=1; cols=len(xs)-1; head=min(2,len(ys)-2)
            if head<1:continue
            mat=[['']*cols for _ in range(head)];cs=[];loc=[]
            for i in range(head):
                for j in range(cols):
                    for c in crop(a,xs[j],ys[i],xs[j+1],ys[i+1],True):cs.append(c);loc.append((i,j))
            if len(cs)>100:continue
            if header_model is None:
                base_dir=model_dir.parent/'DCU_BASE_LATIN_INFERENCE'
                header_model=TextRecognition(model_name='latin_PP-OCRv5_mobile_rec',model_dir=str(base_dir),device='cpu',cpu_threads=1,enable_mkldnn=False)
            for (i,j),(s,conf) in zip(loc,recognize(header_model,[tight_text(c) for c in cs])):
                if conf>=.78 and s:mat[i][j]=clean(mat[i][j]+' '+s)
            # Debug only in explicit synthetic smoke test mode; never logs real uploads.
            import os
            if os.environ.get('DCU_SYNTHETIC_SMOKE')=='1':print('Header OCR:',mat,flush=True)
            # Append placeholder body row so select_header can consider last header line.
            h=select_header(mat+[['']*cols],limit=head)
            if not h:continue
            start,m=h[1],h[2]; body=len(ys)-1-start
            if body*len(m)>300:raise ValueError('Tabel scan terlalu panjang untuk satu proses. Pisahkan menjadi beberapa dokumen (maksimal 300 sel terbaca).')
            mat=mat[:start]+[['']*cols for _ in range(body)]; cs=[];loc=[];scores={}
            for i in range(start,len(ys)-1):
                for j in sorted(set(m.values())):
                    for c in crop(a,xs[j],ys[i],xs[j+1],ys[i+1]):cs.append(c);loc.append((i,j))
            # Original recognizer is a printed-text baseline; fine-tuned recognizer
            # is consulted for small tables and uncertain cells. Conflicts need review.
            cleaned=[cell_image(c) for c in cs];cs=[c for c,_ in cleaned];blank={i for i,(_,b) in enumerate(cleaned) if b}
            active=[i for i in range(len(cs)) if i not in blank]
            base=[('',0.) for _ in cs]
            for i,val in zip(active,recognize(header_model,[tight_text(cs[i]) for i in active])):base[i]=val
            conflicts=set()
            idxs=[i for i,(v,q) in enumerate(base) if i not in blank and (len(cs)<=110 or not v or q<.90)]
            if idxs:
                if model is None:model=TextRecognition(model_name='latin_PP-OCRv5_mobile_rec',model_dir=str(model_dir),device='cpu',cpu_threads=1,enable_mkldnn=False)
                alt=recognize(model,[cs[i] for i in idxs])
                for i,(v,q) in zip(idxs,alt):
                    bv,bq=base[i]
                    if v and bv and v!=bv:conflicts.add(loc[i])
                    if v and (not bv or q>bq+.10):base[i]=(v,q)
            # Bounded retry of uncertain numeric fields, not all cells. Keep original
            # recognition for text and preserve the review flag on model conflicts.
            keys={col:key for key,col in m.items()}
            retry=[i for i,(v,q) in enumerate(base) if i not in blank and (not v or q<.85 or loc[i] in conflicts or (keys.get(loc[i][1]) in NUMERIC and not valid(keys[loc[i][1]],v)))]
            retry.sort(key=lambda i:(0 if keys[loc[i][1]] in NUMERIC and not valid(keys[loc[i][1]],base[i][0]) else 1 if keys[loc[i][1]] in NUMERIC else 2,base[i][1]))
            retry=retry[:36]
            if retry and time.monotonic()-started<52:
                if model is None:model=TextRecognition(model_name='latin_PP-OCRv5_mobile_rec',model_dir=str(model_dir),device='cpu',cpu_threads=1,enable_mkldnn=False)
                imgs=[enhanced(tight_text(cs[i])) for i in retry]
                ra=recognize(header_model,imgs);rb=recognize(model,imgs)
                for i,aa,bb in zip(retry,ra,rb):
                    base[i],uncertain=agreed(keys[loc[i][1]],base[i],aa,bb,normal,valid)
                    if uncertain:conflicts.add(loc[i])
            metadata={}
            if time.monotonic()-started<72:
                metadata=scan_metadata(a,xs,ys,header_model,model)
            for (i,j),(s,conf) in zip(loc,base):mat[i][j]=s;scores[i,j]=conf
            try:return pack(mat,start,m,scores,metadata=metadata,method='OCR tabel dinamis (Adaptive V6.1)',conflicts=conflicts)
            except ValueError:continue
    raise ValueError('Tabel belum dikenali. Pastikan judul Nama dan minimal satu kolom DCU terlihat, garis tabel jelas, dan halaman tidak terpotong.')
