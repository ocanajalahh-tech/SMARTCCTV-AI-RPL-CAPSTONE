"""Private preview API for the Capstone account only. No database writes."""
import os, json, time, uuid, re, shutil, fcntl, subprocess
from pathlib import Path
from django.http import JsonResponse
from django.conf import settings
from django.db import connection
from django.middleware.csrf import get_token
from django.views.decorators.csrf import csrf_protect
from django.views.decorators.http import require_http_methods, require_GET
ROOT=Path('/home/capstone/capstone-dcu-v1')
KIT=ROOT/'web_preview'; JOBS=KIT/'jobs'; DB=Path('/srv/swatch/backend/db.sqlite3')
LIMIT=10*1024*1024

def reply(data,status=200):
    r=JsonResponse(data,status=status);r['Cache-Control']='private, no-store';r['X-Content-Type-Options']='nosniff';return r

def err(msg,status):return reply({'ok':False,'error':msg},status)
def guard(request):
    if not request.user.is_authenticated or not request.user.is_active:return err('Login diperlukan.',401)
    if request.user.pk!=4 or request.user.get_username().casefold()!='capstone':return err('Khusus akun Capstone.',403)
    if connection.vendor!='sqlite' or Path(settings.DATABASES['default']['NAME']).resolve()!=DB:return err('Database Capstone tidak sesuai.',503)
    if JOBS.resolve()!=JOBS or not JOBS.is_dir() or JOBS.stat().st_uid!=os.getuid() or JOBS.stat().st_mode&0o077:return err('Penyimpanan privat tidak siap.',503)

@csrf_protect
@require_http_methods(['GET','POST'])
def preview(request):
    deny=guard(request)
    if deny is not None:return deny
    if request.method=='GET':return reply({'ok':True,'csrf':get_token(request),'limit_mb':10,'mode':'preview_only'})
    if len(request.FILES)!=1:return err('Pilih satu dokumen.',400)
    f=request.FILES.get('file')
    if not f or not 0<f.size<=LIMIT:return err('Ukuran maksimal 10 MB.',400)
    ext=Path(f.name).suffix.lower(); kind={'.pdf':'pdf','.xlsx':'xlsx','.png':'image','.jpg':'image','.jpeg':'image'}.get(ext)
    if not kind:return err('Gunakan PDF, XLSX, JPG, atau PNG.',400)
    lock=os.open(JOBS/'worker.lock',os.O_CREAT|os.O_RDWR|os.O_NOFOLLOW,0o600)
    job=None
    try:
        try:fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError:return err('OCR sedang memproses dokumen lain. Coba lagi.',429)
        for p in JOBS.iterdir():
            if re.fullmatch(r'[a-f0-9]{32}',p.name) and p.is_dir() and not p.is_symlink() and time.time()-p.stat().st_mtime>900:shutil.rmtree(p)
        if shutil.disk_usage(JOBS).free<5*1024**3:return err('Ruang server tidak cukup.',503)
        token=uuid.uuid4().hex;job=JOBS/token;job.mkdir(mode=0o700)
        with (job/'upload').open('xb') as out:
            os.chmod(job/'upload',0o600)
            for chunk in f.chunks():out.write(chunk)
        env={**os.environ,'HOME':str(ROOT/'runtime-home'),'OMP_NUM_THREADS':'1','MKL_NUM_THREADS':'1','OPENBLAS_NUM_THREADS':'1','DISABLE_MODEL_SOURCE_CHECK':'True','PYTHONDONTWRITEBYTECODE':'1'}
        # Worker inherits exclusive lock; timeout bounds each upload. No model downloads required.
        subprocess.Popen(['/usr/bin/nice','-n','15','/usr/bin/timeout','-k','5','120',str(ROOT/'.venv/bin/python'),str(KIT/'engine.py'),str(job),kind],cwd=KIT,env=env,stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,start_new_session=True,pass_fds=(lock,))
        return reply({'ok':True,'job':token},202)
    except (OSError,ValueError):
        if job is not None:shutil.rmtree(job,ignore_errors=True)
        return err('Gagal memulai OCR.',503)
    finally:os.close(lock)

@require_GET
def status(request,job):
    deny=guard(request)
    if deny is not None:return deny
    if not re.fullmatch(r'[a-f0-9]{32}',job):return err('Job tidak tersedia.',404)
    p=JOBS/job
    if not p.is_dir() or p.is_symlink():return err('Job tidak tersedia.',404)
    r=p/'result.json'
    if r.is_file():
        try:
            d=json.loads(r.read_text());shutil.rmtree(p,ignore_errors=True)
            return reply({'ok':True,'state':'done','result':d})
        except (OSError,ValueError):return err('Hasil OCR tidak tersedia.',503)
    if time.time()-p.stat().st_mtime>140:
        shutil.rmtree(p,ignore_errors=True);return err('OCR melewati batas waktu. Coba dokumen lebih jelas.',504)
    return reply({'ok':True,'state':'running'})
