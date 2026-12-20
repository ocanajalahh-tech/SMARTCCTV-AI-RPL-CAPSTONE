"""Store the exact confirmed input as a private attachment, never regenerate it."""
import hashlib,json,os,re,uuid,shutil
from pathlib import Path
from django.db import connection,transaction,DatabaseError
from django.http import HttpResponse
from django.utils import timezone
from django.utils.http import content_disposition_header
from django.views.decorators.csrf import csrf_protect
from django.views.decorators.http import require_POST,require_GET
from .capstone_dcu_preview import guard,reply,err
from .capstone_dcu_records_v7 import validate,FIELDS,R,D,detail as old_detail
S='capstone_dcu_source_v94'
LIMIT=10*1024**2; QUOTA=1024**3
TYPES={'.pdf':'application/pdf','.xlsx':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png'}
def valid_signature(ext,data):
    return (ext=='.pdf' and b'%PDF-' in data[:1024]) or (ext=='.xlsx' and data.startswith(b'PK\x03\x04')) or (ext in ('.jpg','.jpeg') and data.startswith(b'\xff\xd8\xff')) or (ext=='.png' and data.startswith(b'\x89PNG\r\n\x1a\n'))
@csrf_protect
@require_POST
def save(request):
    deny=guard(request)
    if deny is not None:return deny
    try:
        if request.content_type!='multipart/form-data':return err('Gunakan multipart.',415)
        if int(request.META.get('CONTENT_LENGTH') or 0)>LIMIT+2*1024**2:return err('Data terlalu besar.',413)
        if len(request.FILES)!=1 or len(request.FILES.getlist('file'))!=1:return err('Pilih satu dokumen sumber.',400)
        f=request.FILES['file']; raw=request.POST.get('payload','')
        if len(raw.encode())>1024**2 or not 0<f.size<=LIMIT:return err('Ukuran dokumen maksimal 10 MB.',413)
        key,ship,day,location,source,rows=validate(json.loads(raw))
        ext=Path(source).suffix.lower()
        if f.name!=source or ext not in TYPES:return err('Nama atau format dokumen sumber tidak cocok.',400)
        data=f.read(LIMIT+1)
        if not 0<len(data)<=LIMIT or len(data)!=f.size or not valid_signature(ext,data):return err('Isi dokumen sumber tidak sesuai format.',400)
    except (ValueError,TypeError,UnicodeError,KeyError) as e:return err(str(e) if isinstance(e,ValueError) and not isinstance(e,json.JSONDecodeError) else 'Data tidak valid.',400)
    if shutil.disk_usage(connection.settings_dict['NAME']).free<5*1024**3:return err('Ruang server tidak cukup.',503)
    owner=request.user.pk; digest=hashlib.sha256(json.dumps([ship,day,location,source,rows],ensure_ascii=False,separators=(',',':')).encode()).hexdigest(); filehash=hashlib.sha256(data).hexdigest()
    try:
        with transaction.atomic():
            with connection.cursor() as c:
                rid=uuid.uuid4().hex
                c.execute(f'INSERT INTO {R} (id,owner_id,request_key,payload_hash,ship,exam_date,location,source_name,created_at) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s) ON CONFLICT(owner_id,request_key) DO NOTHING',[rid,owner,key,digest,ship,day,location,source,timezone.now().isoformat()])
                if c.rowcount==0:
                    c.execute(f'SELECT r.id,r.payload_hash,s.sha256 FROM {R} r LEFT JOIN {S} s ON s.report_id=r.id WHERE r.owner_id=%s AND r.request_key=%s',[owner,key]); old=c.fetchone()
                    if not old or old[1]!=digest or old[2]!=filehash:return err('ID simpan sudah digunakan untuk data atau file berbeda.',409)
                    return reply({'ok':True,'id':old[0],'duplicate':True})
                c.execute(f'SELECT COALESCE(SUM(size),0) FROM {S}'); used=c.fetchone()[0]
                if used+len(data)>QUOTA:raise OverflowError('Kuota dokumen DCU 1 GB tercapai.')
                c.executemany(f'INSERT INTO {D} (report_id,row_no,{",".join(FIELDS)}) VALUES ({",".join(["%s"]*12)})',[[rid,i,*r] for i,r in enumerate(rows,1)])
                c.execute(f'INSERT INTO {S} (report_id,filename,media_type,size,sha256,content) VALUES (%s,%s,%s,%s,%s,%s)',[rid,source,TYPES[ext],len(data),filehash,data])
        return reply({'ok':True,'id':rid},201)
    except OverflowError as e:return err(str(e),507)
    except DatabaseError:return err('Gagal menyimpan laporan dan file asli. Coba ulang dengan data sama.',503)
@require_GET
def detail(request,report_id):
    r=old_detail(request,report_id)
    if r.status_code!=200:return r
    d=json.loads(r.content)
    try:
        with connection.cursor() as c:
            c.execute(f'SELECT s.filename,s.media_type,s.size FROM {S} s JOIN {R} r ON r.id=s.report_id WHERE r.id=%s AND r.owner_id=%s',[report_id,request.user.pk]); row=c.fetchone()
        d['source']=dict(zip(('filename','media_type','size'),row)) if row else None
        return reply(d)
    except DatabaseError:return err('Status dokumen sumber belum tersedia.',503)
@require_GET
def download(request,report_id):
    deny=guard(request)
    if deny is not None:return deny
    if not re.fullmatch(r'[a-f0-9]{32}',report_id):return err('Dokumen asli tidak tersedia.',404)
    try:
        with connection.cursor() as c:
            c.execute(f'SELECT s.filename,s.media_type,s.sha256,s.content FROM {S} s JOIN {R} r ON r.id=s.report_id WHERE r.id=%s AND r.owner_id=%s',[report_id,request.user.pk]); row=c.fetchone()
        if not row:return err('Dokumen asli tidak tersedia.',404)
        name,typ,digest,data=row; data=bytes(data)
        if hashlib.sha256(data).hexdigest()!=digest:return err('Integritas dokumen gagal.',503)
        r=HttpResponse(data,content_type=typ);r['Content-Disposition']=content_disposition_header(True,name);r['Cache-Control']='private, no-store';r['X-Content-Type-Options']='nosniff';r['Content-Length']=str(len(data));return r
    except DatabaseError:return err('Dokumen asli tidak tersedia.',503)
