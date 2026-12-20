"""Verified Capstone DCU records. Never persists uploaded files or raw OCR drafts."""
import hashlib, json, re, uuid
from datetime import date
from django.db import connection, transaction, DatabaseError
from django.middleware.csrf import get_token
from django.utils import timezone
from django.views.decorators.csrf import csrf_protect
from django.views.decorators.http import require_http_methods, require_GET
from .capstone_dcu_preview import guard, reply, err

FIELDS=('name','position','weight','temp','spo2','bp','complaint','medicine','location','time')
R='capstone_dcu_report_v7'; D='capstone_dcu_row_v7'

def clean(v,limit=255):
    if not isinstance(v,str) or len(v)>limit or any(ord(c)<32 for c in v):raise ValueError('Data teks tidak valid atau terlalu panjang.')
    return v.strip()

def validate(d):
    if not isinstance(d,dict) or d.get('confirmed') is not True:raise ValueError('Verifikasi dokumen terlebih dahulu.')
    key=clean(d.get('request_key',''),36)
    if not re.fullmatch(r'[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}',key):raise ValueError('ID penyimpanan tidak valid.')
    m=d.get('metadata'); rows=d.get('rows')
    if not isinstance(m,dict) or not isinstance(rows,list) or not 1<=len(rows)<=150:raise ValueError('Jumlah baris harus 1–150.')
    ship=clean(m.get('ship','')); location=clean(m.get('location','')); day=clean(m.get('date',''),10)
    if not ship:raise ValueError('Nama kapal wajib diisi.')
    try:
        if not re.fullmatch(r'\d{4}-\d{2}-\d{2}',day):raise ValueError()
        date.fromisoformat(day)
    except ValueError:raise ValueError('Tanggal pemeriksaan tidak valid.')
    source=clean(d.get('source_name',''))
    if not source or '/' in source or '\\' in source:raise ValueError('Nama dokumen tidak valid.')
    out=[]
    for i,r in enumerate(rows,1):
        if not isinstance(r,dict):raise ValueError('Baris tidak valid.')
        vals=[clean(r.get(f,''),500 if f in ('complaint','medicine') else 255) for f in FIELDS]
        if not vals[0]:raise ValueError(f'Nama awak pada baris {i} wajib diisi.')
        # Blank measurements are allowed. Require recognizable syntax, never invent values.
        for f,v in zip(FIELDS,vals):
            if v in ('','-','—'):continue
            if f in ('weight','temp','spo2') and not re.fullmatch(r'\d{1,4}(?:[.,]\d{1,3})?%?' if f=='spo2' else r'\d{1,4}(?:[.,]\d{1,3})?',v):raise ValueError(f'Baris {i}: format {f} belum benar. Koreksi atau kosongkan jika tidak terbaca.')
            if f=='bp' and not re.fullmatch(r'\d{1,3}\s*/\s*\d{1,3}',v):raise ValueError(f'Baris {i}: tekanan darah harus angka/angka atau kosong.')
            if f=='time' and not re.fullmatch(r'(?:[01]\d|2[0-3]):[0-5]\d',v):raise ValueError(f'Baris {i}: waktu harus HH:MM atau kosong.')
        out.append(vals)
    return key,ship,day,location,source,out

@csrf_protect
@require_http_methods(['GET','POST'])
def records(request):
    deny=guard(request)
    if deny is not None:return deny
    owner=request.user.pk
    if request.method=='GET':
        try:
            offset=int(request.GET.get('offset','0'))
            if offset<0 or offset>100000:raise ValueError()
        except ValueError:return err('Halaman tidak valid.',400)
        try:
            with connection.cursor() as c:
                c.execute(f'SELECT r.id,r.ship,r.exam_date,r.location,r.source_name,r.created_at,(SELECT COUNT(*) FROM {D} d WHERE d.report_id=r.id) FROM {R} r WHERE r.owner_id=%s ORDER BY r.created_at DESC,r.id DESC LIMIT 51 OFFSET %s',[owner,offset]); data=c.fetchall()
            keys=('id','ship','date','location','source_name','created_at','count')
            return reply({'ok':True,'csrf':get_token(request),'reports':[dict(zip(keys,r)) for r in data[:50]],'more':len(data)>50})
        except DatabaseError:return err('Riwayat DCU belum tersedia.',503)
    if request.content_type!='application/json':return err('Gunakan JSON.',415)
    try:
        if int(request.META.get('CONTENT_LENGTH') or 0)>1024*1024:return err('Data terlalu besar.',413)
        raw=request.body
        if len(raw)>1024*1024:return err('Data terlalu besar.',413)
        key,ship,day,location,source,rows=validate(json.loads(raw))
    except (ValueError,TypeError,UnicodeError) as e:return err(str(e) if isinstance(e,ValueError) and not isinstance(e,json.JSONDecodeError) else 'Data tidak valid.',400)
    digest=hashlib.sha256(json.dumps([ship,day,location,source,rows],ensure_ascii=False,separators=(',',':')).encode()).hexdigest()
    try:
        with transaction.atomic():
            with connection.cursor() as c:
                rid=uuid.uuid4().hex
                c.execute(f'INSERT INTO {R} (id,owner_id,request_key,payload_hash,ship,exam_date,location,source_name,created_at) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s) ON CONFLICT(owner_id,request_key) DO NOTHING',[rid,owner,key,digest,ship,day,location,source,timezone.now().isoformat()])
                if c.rowcount==0:
                    c.execute(f'SELECT id,payload_hash FROM {R} WHERE owner_id=%s AND request_key=%s',[owner,key]); old=c.fetchone()
                    if not old or old[1]!=digest:return err('ID simpan sudah digunakan untuk data berbeda. Buka riwayat dan periksa.',409)
                    return reply({'ok':True,'id':old[0],'duplicate':True})
                c.executemany(f'INSERT INTO {D} (report_id,row_no,{",".join(FIELDS)}) VALUES ({",".join(["%s"]*12)})',[[rid,i,*r] for i,r in enumerate(rows,1)])
        return reply({'ok':True,'id':rid},201)
    except DatabaseError:return err('Database gagal menyimpan. Coba kembali; data koreksi tetap di layar.',503)

@require_GET
def detail(request,report_id):
    deny=guard(request)
    if deny is not None:return deny
    if not re.fullmatch(r'[a-f0-9]{32}',report_id):return err('Laporan tidak ditemukan.',404)
    try:
        with connection.cursor() as c:
            c.execute(f'SELECT id,ship,exam_date,location,source_name,created_at FROM {R} WHERE id=%s AND owner_id=%s',[report_id,request.user.pk]); report=c.fetchone()
            if not report:return err('Laporan tidak ditemukan.',404)
            c.execute(f'SELECT {",".join(FIELDS)} FROM {D} WHERE report_id=%s ORDER BY row_no',[report_id]);rows=[dict(zip(FIELDS,r)) for r in c.fetchall()]
        return reply({'ok':True,'report':dict(zip(('id','ship','date','location','source_name','created_at'),report)),'rows':rows})
    except DatabaseError:return err('Laporan belum tersedia.',503)
