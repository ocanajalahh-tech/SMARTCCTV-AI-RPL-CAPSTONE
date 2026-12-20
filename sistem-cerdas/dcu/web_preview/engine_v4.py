"""CAPSTONE_DCU_ENGINE_V4: register scans before reading fixed ROIs."""
import json, sys, re, math, zipfile, os, io
from pathlib import Path
from datetime import date, datetime, time
ROOT=Path(__file__).resolve().parent
ROI=json.loads((ROOT/'roi.json').read_text())
FIELDS=ROI['fields']; W=ROI['page_width']; H=ROI['page_height']
MODEL=ROOT.parent/'models/DCU_PILOT_V1_INFERENCE'
COLS=dict(zip('CDEFGHIJKL',['name','position','weight','temp','spo2','bp','complaint','medicine','location','time']))

def clean(v):
    if v is None: return ''
    if isinstance(v,time): return v.strftime('%H:%M')
    if isinstance(v,(date,datetime)): return v.strftime('%d/%m/%Y')
    return ' '.join(str(v).split())[:200]

def from_excel(path):
    from openpyxl import load_workbook
    with zipfile.ZipFile(path) as z:
        if len(z.infolist())>500 or sum(x.file_size for x in z.infolist())>32*1024*1024: raise ValueError('Excel terlalu besar setelah dekompresi.')
    wb=load_workbook(io.BytesIO(path.read_bytes()),read_only=True,data_only=True,keep_links=False)
    try:
        s=wb.active
        if (s.max_row or 0)>200 or (s.max_column or 0)>50 or clean(s['C7'].value).casefold()!='nama' or clean(s['D7'].value).casefold()!='jabatan': raise ValueError('Format Excel tidak cocok dengan Book1.')
        data={c.coordinate:clean(c.value) for row in s.iter_rows(min_row=1,max_row=33,min_col=1,max_col=13) for c in row if c.value is not None}
        return {k:data.get(k,'') for k in FIELDS}
    finally: wb.close()

def check_grid(im):
    import cv2, numpy as np
    a=np.asarray(im.convert('L')); _, bw=cv2.threshold(a,0,255,cv2.THRESH_BINARY_INV+cv2.THRESH_OTSU)
    sx=im.width/W; sy=im.height/H
    # Most long table lines must align with the fixed template; reject unregistered photographs.
    x0,x1=round(20*sx),round(821*sx)
    hits=0
    for y in [158,177,196,215,234,253,272,291,310,329,348,367,386,405,424,443]:
        yy=round(y*sy); tol=max(2,round(2.5*sy)); band=bw[max(0,yy-tol):yy+tol+1,x0:x1]
        if band.size and (band>0).mean(axis=1).max()>.65: hits+=1
    if hits<11: raise ValueError('Posisi tabel tidak sesuai template. Gunakan PDF asli atau foto landscape yang lurus, dipotong tepat pada tepi kertas.')

def image_cells(im):
    from PIL import Image
    import numpy as np
    from align_v4 import align
    im=align(im)
    from paddleocr import TextRecognition
    model=TextRecognition(model_name='latin_PP-OCRv5_mobile_rec',model_dir=str(MODEL),device='cpu',cpu_threads=1,enable_mkldnn=False)
    keys=[k for k in FIELDS if not (k.startswith('M') and k[1:].isdigit() and 10<=int(k[1:])<=24)]; crops=[]
    for key in keys:
        x0,y0,x1,y1=FIELDS[key]
        crop=im.crop(tuple(round(x*2) for x in (x0+1,y0+1,x1-1,y1-1)))
        crops.append(np.asarray(crop)[:,:,::-1].copy())
    values={}; scores={}
    for k,r in zip(keys,model.predict_iter(crops,batch_size=8)):
        text=clean(r['rec_text']); score=float(r['rec_score']); scores[k]=score if math.isfinite(score) else 0
        values[k]=text if scores[k]>=.65 else ''
    if len(values)!=len(keys): raise RuntimeError('Jumlah hasil inferensi berbeda.')
    return values,scores

def parse(path,kind):
    from PIL import Image,ImageOps
    Image.MAX_IMAGE_PIXELS=24_000_000
    if kind=='xlsx': cells=from_excel(path); scores={}; method='Excel langsung'
    elif kind=='pdf':
        import pymupdf as fitz
        with fitz.open(stream=path.read_bytes(),filetype="pdf") as d:
            if d.needs_pass or len(d)!=1: raise ValueError('Unggah PDF satu halaman tanpa kata sandi. Pisahkan PDF beberapa halaman terlebih dahulu.')
            p=d[0]
            if min(p.rect.width,p.rect.height)<50 or max(p.rect.width,p.rect.height)>14400: raise ValueError('Ukuran halaman PDF tidak didukung.')
            scale=min(3.0,2200/max(p.rect.width,p.rect.height))
            pix=p.get_pixmap(matrix=fitz.Matrix(scale,scale),alpha=False,colorspace=fitz.csRGB)
            im=Image.frombytes('RGB',(pix.width,pix.height),pix.samples)
            # Preserve the digital extraction path only for native unrotated template PDF.
            digital=False
            if not p.rotation and abs(p.rect.width-W)<=2 and abs(p.rect.height-H)<=2 and not p.get_images():
                try:
                    check_grid(im)
                    raw=p.get_text()
                    candidate={k:clean(p.get_textbox(fitz.Rect(v))) for k,v in FIELDS.items()}
                    digital='Daily Check Up' in raw and sum(bool(v) for v in candidate.values())>=100
                except ValueError: pass
            if digital: cells=candidate; scores={}; method='PDF digital langsung (template pilot)'
            else: cells,scores=image_cells(im); method='OCR PDF scan (DCU V4, koreksi otomatis)' 
    else:
        with Image.open(path) as im:
            if im.format not in ('JPEG','PNG'): raise ValueError('Gunakan JPG atau PNG.')
            if im.width*im.height>24_000_000: raise ValueError('Resolusi foto terlalu besar.')
            cells,scores=image_cells(ImageOps.exif_transpose(im)); method='OCR foto (DCU V4, koreksi otomatis)'
    rows=[]; review=[]
    for n in range(10,25):
        row={v:cells.get(k+str(n),'') for k,v in COLS.items()}
        for k,v in COLS.items():
            key=k+str(n)
            if key in scores and scores[key]<.85: review.append({'row':n-9,'field':v,'score':round(scores[key],3)})
        # Preserve raw strings, including incorrect OCR; user must verify every value.
        rows.append(row)
    return {'ok':True,'method':method,'metadata':{k:cells.get(v,'') for k,v in {'ship':'F2','date':'F3','location':'F4','pic':'C33','captain':'K33'}.items()},'rows':rows,'review':review,'requires_review':True}

def main():
    job=Path(sys.argv[1]); kind=sys.argv[2]; src=job/'upload'; result=job/'result.json'
    try: data=parse(src,kind)
    except ValueError as e: data={'ok':False,'error':str(e)[:200]}
    except Exception: data={'ok':False,'error':'Engine gagal membaca dokumen. Periksa log teknis/model dengan administrator.'}
    finally: src.unlink(missing_ok=True)
    tmp=job/'result.tmp'; tmp.write_text(json.dumps(data,ensure_ascii=False)); os.replace(tmp,result)
if __name__=='__main__': main()
