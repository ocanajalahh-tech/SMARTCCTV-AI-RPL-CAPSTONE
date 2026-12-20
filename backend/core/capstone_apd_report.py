import os, re, json, stat, math
from datetime import datetime, timezone
from pathlib import Path
from django.http import JsonResponse, HttpResponse
from django.db import connection
from django.conf import settings
from django.views.decorators.http import require_GET

ROOT=Path('/home/capstone/capstone-apd-v1/live-results-apd')
DB=Path('/srv/swatch/backend/db.sqlite3')
MAP={7:(2,'Patra Tunda 3153','Haluan','camera-162-live'),8:(2,'Patra Tunda 3153','Buritan','camera-163-live'),9:(2,'Patra Tunda 3153','Lambung Kanan','camera-164-live'),10:(2,'Patra Tunda 3153','Lambung Kiri','camera-165-live'),11:(3,'Patra Tunda 3001','Buritan','patra3001-ch01-live'),12:(3,'Patra Tunda 3001','Haluan','patra3001-ch02-live'),13:(3,'Patra Tunda 3001','Lambung Kiri','patra3001-ch03-live'),14:(3,'Patra Tunda 3001','Lambung Kanan','patra3001-ch04-live')}
RUN=re.compile(r'[a-f0-9]{32}\Z'); PHOTO=re.compile(r'frame-[0-4]\.jpg\Z')
STATES={'Terdeteksi','Tidak lengkap','Belum terkonfirmasi'}

def private(resp):
    resp['Cache-Control']='private, no-store'; resp['X-Content-Type-Options']='nosniff'; return resp

def error(msg, status): return private(JsonResponse({'ok':False,'error':msg},status=status))
def permitted(request):
    u=request.user
    if not u.is_authenticated or not u.is_active: return None,error('Login diperlukan',401)
    if u.pk!=4 or u.get_username().casefold()!='capstone': return None,error('Akses laporan APD tidak diizinkan',403)
    if connection.vendor!='sqlite' or Path(settings.DATABASES['default']['NAME']).resolve()!=DB: return None,error('Database Capstone tidak sesuai',503)
    with connection.cursor() as c:
        c.execute('''SELECT DISTINCT c.id,c.ship_id,s.name,c.gateway_stream_key FROM core_camera c JOIN core_ship s ON s.id=c.ship_id JOIN core_usershipaccess a ON a.ship_id=s.id WHERE a.user_id=%s AND a.is_active=1 AND c.is_active=1 AND s.is_active=1 AND s.id IN (2,3)''',[u.pk]); rows=c.fetchall()
    return {cid:MAP[cid] for cid,sid,ship,alias in rows if cid in MAP and (sid,ship,alias)==(MAP[cid][0],MAP[cid][1],MAP[cid][3])},None

def root_check():
    st=ROOT.stat()
    if ROOT.resolve()!=ROOT or not stat.S_ISDIR(st.st_mode) or st.st_uid!=os.getuid() or stat.S_IMODE(st.st_mode)!=0o700: raise OSError('private root')
    # Actual directory readability, including web service account.
    with os.scandir(ROOT) as it: next(it,None)

def read_file(run,name,limit):
    if not RUN.fullmatch(run) or not (name=='report.json' or PHOTO.fullmatch(name)): raise ValueError('name')
    root_check()
    flags=os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW
    r=os.open(ROOT,flags)
    try:
        d=os.open(run,flags,dir_fd=r)
        try:
            st=os.fstat(d)
            if st.st_uid!=os.getuid() or stat.S_IMODE(st.st_mode)!=0o700: raise OSError('private dir')
            f=os.open(name,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK,dir_fd=d)
            with os.fdopen(f,'rb') as h:
                s=os.fstat(h.fileno())
                if not stat.S_ISREG(s.st_mode) or s.st_uid!=os.getuid() or s.st_nlink!=1 or s.st_mode & 0o077 or s.st_size>limit: raise OSError('private file')
                data=h.read(limit+1)
                if len(data)>limit: raise OSError('size')
                return data
        finally: os.close(d)
    finally: os.close(r)

def score(v):
    return type(v) in (int,float) and math.isfinite(v) and .5<=v<=1

def parse_run(run, allowed):
    d=json.loads(read_file(run,'report.json',256*1024)); cid=d['camera_id']
    if type(cid)!=int or cid not in allowed: return []
    sid,ship,pos,_=allowed[cid]
    if d.get('run')!=run or d.get('ship_id')!=sid or d.get('location')!=ship or d.get('position')!=pos or d.get('scope')!=['Helm','Wearpack'] or d.get('confidence_threshold')!=.5 or d.get('cooldown_seconds')!=60: return []
    tracks=d['tracks']
    if not isinstance(tracks,list) or len(tracks)>300: raise ValueError('tracks')
    rows=[]; seen=set()
    for t in tracks:
        tid=t['track_id']; st=t['APD']; conf=t['apd_confidence']; proof=t['proof']; frame=t['frame']; pc=t['person_confidence']
        if type(tid)!=int or tid<0 or tid in seen or type(frame)!=int or not 0<=frame<=4 or proof!=f'frame-{frame}.jpg': continue
        if not isinstance(st,dict) or set(st)!= {'Helm','Wearpack'} or any(v not in STATES for v in st.values()): continue
        known={g for g,v in st.items() if v!='Belum terkonfirmasi'}
        if not known or not isinstance(conf,dict) or set(conf)!=known or not score(pc) or not all(score(x) for x in conf.values()): continue
        dt=datetime.fromisoformat(t['captured_at']);
        if dt.tzinfo is None or dt.timestamp()>datetime.now(timezone.utc).timestamp()+60: continue
        status='Perlu Tindak Lanjut' if 'Tidak lengkap' in st.values() else ('Helm dan wearpack terdeteksi' if all(v=='Terdeteksi' for v in st.values()) else 'Belum terkonfirmasi')
        seen.add(tid)
        rows.append({'run':run,'camera_id':cid,'ship_id':sid,'ship_name':ship,'camera_name':pos,'track_id':tid,'detected_at':dt.astimezone(timezone.utc).isoformat(),'helmet':st['Helm'],'wearpack':st['Wearpack'],'person_confidence':pc,'helmet_confidence':conf.get('Helm'),'wearpack_confidence':conf.get('Wearpack'),'confidence':min([pc,*conf.values()]),'status':status,'proof':f'/api/capstone-apd/proof/{run}/{proof}/'})
    return rows

@require_GET
def reports(request):
    allowed,err=permitted(request)
    if err is not None: return err
    try:
        root_check(); runs=sorted((p for p in ROOT.iterdir() if RUN.fullmatch(p.name) and not p.is_symlink() and p.is_dir()),key=lambda p:p.stat().st_mtime,reverse=True)
    except OSError: return error('Penyimpanan laporan APD tidak dapat dibaca',503)
    rows=[]; skipped=0
    for p in runs[:2000]:
        try: rows.extend(parse_run(p.name,allowed))
        except (OSError,ValueError,TypeError,KeyError,AttributeError,OverflowError): skipped+=1
    rows.sort(key=lambda r:r['detected_at'],reverse=True)
    return private(JsonResponse({'ok':True,'events':rows[:2000],'count':len(rows[:2000]),'truncated':len(runs)>2000 or len(rows)>2000,'unreadable':skipped,'scope':'Helm dan Wearpack','camera_count':len(allowed)}))

@require_GET
def proof(request,run,name):
    allowed,err=permitted(request)
    if err is not None: return err
    if not RUN.fullmatch(run) or not PHOTO.fullmatch(name): return error('Bukti tidak tersedia',404)
    try:
        rows=parse_run(run,allowed)
        if not any(x['proof'].endswith('/'+name+'/') for x in rows): return error('Bukti tidak tersedia',404)
        data=read_file(run,name,4*1024*1024)
        if not (data.startswith(b'\xff\xd8') and data.endswith(b'\xff\xd9')): raise ValueError('JPEG')
        return private(HttpResponse(data,content_type='image/jpeg'))
    except (OSError,ValueError,TypeError,KeyError,AttributeError,OverflowError): return error('Bukti tidak tersedia',404)
