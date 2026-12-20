#!/usr/bin/env python3
"""Capstone only. Dashboard patch and bounded two-vessel AI workers. No DB or gateway writes."""
import os,sys,time,json,sqlite3,hashlib,stat,subprocess,shutil,tempfile,re,uuid,importlib.util
from pathlib import Path
from datetime import datetime,timezone
A=Path('/home/capstone/capstone-apd-v1'); K=Path('/home/capstone/capstone-kapal-v1'); PY=K/'.venv/bin/python'
SCRIPT=A/'tertib_dashboard_ai_2kapal_v2.py'; ROOT=Path('/srv/swatch'); DB=ROOT/'backend/db.sqlite3'
JS=ROOT/'frontend/assets/app-capstone-kapal-v1.js'; INDEX=ROOT/'frontend/index.html'
RESULT=ROOT/'capstone-kapal/live-results'; APD_OUT=A/'live-results-apd'
OLD=A/'tertib_interval_10_1.py'; SHIP=K/'tertib_kapal_live_5_v4.py'
APD_UNIT='tertib-capstone-apd-2kapal.service'; SHIP_UNIT='tertib-capstone-kapal-2kapal.service'
# id: (ship_id, ship name, camera position, gateway alias, source number)
MAP={7:(2,'Patra Tunda 3153','Haluan','camera-162-live',162),8:(2,'Patra Tunda 3153','Buritan','camera-163-live',163),9:(2,'Patra Tunda 3153','Lambung Kanan','camera-164-live',164),10:(2,'Patra Tunda 3153','Lambung Kiri','camera-165-live',165),5:(2,'Patra Tunda 3153','Monkey Island 1','camera-149-live',149),11:(3,'Patra Tunda 3001','Buritan','patra3001-ch01-live',1),12:(3,'Patra Tunda 3001','Haluan','patra3001-ch02-live',2),13:(3,'Patra Tunda 3001','Lambung Kiri','patra3001-ch03-live',3),14:(3,'Patra Tunda 3001','Lambung Kanan','patra3001-ch04-live',4),18:(3,'Patra Tunda 3001','Monkey Island 1','patra3001-ch08-live',8),19:(3,'Patra Tunda 3001','Monkey Island 2','patra3001-ch09-live',9)}
APD_IDS=(7,8,9,10,11,12,13,14); SHIP_IDS=(7,8,9,10,5,11,12,13,14,18,19)
OLD_UNITS={'tertib-capstone-apd-1min.service':(A,OLD,'worker'),'tertib-capstone-kapal-10min.service':(K,OLD,'kapal-worker'),'tertib-capstone-apd-night-4.service':(A,A/'tertib_apd_malam_4.py','worker'),'tertib-capstone-apd-night.service':(A,A/'tertib_apd_malam.py','worker'),'tertib-capstone-kapal-live.service':(K,SHIP,'worker')}

def stop(s): raise SystemExit('STOP: '+s)
def log(*a): print(*a,flush=True)
def plain(p):
    if p.resolve()!=p or not p.is_file() or p.stat().st_nlink!=1: stop('Path tidak aman: '+str(p))
def digest(p): plain(p); return hashlib.sha256(p.read_bytes()).hexdigest()
def load(name,p):
    spec=importlib.util.spec_from_file_location(name,p); m=importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m

def local_modules():
    if digest(OLD)!='2c208455cea4c100c4bf0e99b7f62d7f29743c6b9ce7df10d4860074f18d44b1': stop('Kode interval lama tidak sesuai')
    if digest(SHIP)!='1b1aaa52113b4462e75a01a03b751211c75b569cdcc1de1490272050da0864d9': stop('Kode kapal V4 berbeda')
    old=load('old_interval',OLD)
    for n,h in old.EXPECTED.items():
        if digest(A/n)!=h: stop('Berkas APD berubah: '+n)
    return old,load('ship_v4',SHIP)

def check_capstone_settings(info, expected):
    # A fresh subprocess with the running service's interpreter, environment,
    # working directory and UID. Import settings only; no Django setup/migrations.
    uid,gid,groups,env,py=info
    env=dict(env); env['PYTHONDONTWRITEBYTECODE']='1'
    code = """import os,json
from pathlib import Path
os.environ.setdefault('DJANGO_SETTINGS_MODULE','latihan1.settings')
from django.conf import settings
from importlib import import_module
m=import_module(settings.SETTINGS_MODULE)
c=settings.DATABASES['default']
print('CAPSTONE_DB_CHECK:'+json.dumps([str(c.get('ENGINE','')),str(Path(c['NAME']).resolve()),str(Path(m.__file__).resolve())]))
"""
    def drop():
        os.setgroups(groups); os.setgid(gid); os.setuid(uid)
    r=subprocess.run([py,'-B','-c',code],cwd=ROOT/'backend',env=env,preexec_fn=drop,capture_output=True,text=True,timeout=30)
    records=[x[len('CAPSTONE_DB_CHECK:'):] for x in r.stdout.splitlines() if x.startswith('CAPSTONE_DB_CHECK:')]
    if r.returncode or len(records)!=1: stop('Tidak dapat memvalidasi settings Django Capstone; tidak ada perubahan')
    try: engine,path,settings_file=json.loads(records[0])
    except (ValueError,TypeError): stop('Output settings Capstone tidak valid')
    if engine!='django.db.backends.sqlite3' or path!=str(expected) or not Path(settings_file).is_relative_to(ROOT/'backend'):
        stop('Settings Django tidak menunjuk DB privat Capstone')
    log('DB_SETTINGS_OK: '+str(expected))

def validate_capstone():
    import guard
    import tertib_daftar_3001_db as reg
    import tertib_tambah_3001_v2 as v2
    from urllib.parse import urlsplit
    import yaml
    info=guard.web(); guard.inventory(info)
    before=guard.props(guard.WEB)
    plain(DB); d=reg.ident(DB)
    check_capstone_settings(info,DB)
    actual=reg.dbs_for(guard.WEB)
    if actual and actual!={d}: stop('Capstone membuka DB lain atau DB runtime tidak cocok')
    if actual: log('DB_RUNTIME_OK: swatch-tertib-web.service')
    else: log('DB_RUNTIME_IDLE: tidak ada FD SQLite terbuka saat audit; settings layanan telah diverifikasi')
    expected=[('swatch-backend.service',Path('/srv/smartcctv-data/db/db.sqlite3')),('swatch-migrated-backend.service',Path('/home/capstone/SWATCH-MIGRATION-RAW/database/staging.sqlite3'))]
    for unit,path in expected:
        if not path.is_file() or reg.ident(path)==d: stop('DB terpisah tidak terbukti: '+unit)
        actual=reg.dbs_for(unit)
        if d in actual: stop('DB Capstone terbuka oleh layanan lain: '+unit)
        if actual and reg.ident(path) not in actual: stop('DB runtime berbeda: '+unit)
        # These operations only read DB and write Capstone JS/private AI results.
        # Do not access/import work-app settings if its SQLite connections are idle.
        if not actual: log('DB_OTHER_IDLE: '+unit+'; identitas berkas terpisah, tidak ada FD Capstone terdeteksi; runtime idle tidak dapat dibuktikan')
        else: log('DB_OTHER_RUNTIME_OK: '+unit)
    streams=v2.verify()
    if not set(v2.ALIASES)<=set(streams): stop('10 alias 3001 tidak lengkap')
    config=yaml.safe_load(v2.CONFIG.read_text())
    for alias,(ch,name) in v2.ALIASES.items():
        item=config['streams'].get(alias)
        sources=item if isinstance(item,list) else [item]
        if not any(isinstance(x,str) and urlsplit(x).hostname=='192.0.2.10' and urlsplit(x).path==f'/Streaming/Channels/{ch*100+1}' for x in sources): stop('Sumber tidak cocok: '+alias)
    after=guard.props(guard.WEB)
    if after.get('MainPID')!=before.get('MainPID') or after.get('ActiveState')!='active': stop('Backend berubah saat audit; ulangi plan')
    if reg.ident(DB)!=d: stop('Identitas DB berubah saat audit')
    log('DB_CONFIG_AND_ISOLATION_CHECK_OK; STREAM_CONFIG_OK; tidak ada penulisan DB')
    return info

def preflight():
    if os.geteuid()!=0 or Path(__file__).resolve()!=SCRIPT: stop('Jalankan sudo dari folder capstone-apd-v1')
    info=validate_capstone(); uid,gid,*_=info
    with sqlite3.connect(DB.as_uri()+'?mode=ro',uri=True) as c:
        for cid,(sid,ship,pos,alias,src) in MAP.items():
            row=c.execute('SELECT c.ship_id,s.name,c.gateway_stream_key,c.is_active,s.is_active FROM core_camera c JOIN core_ship s ON c.ship_id=s.id WHERE c.id=?',(cid,)).fetchone()
            if row!=(sid,ship,alias,1,1): stop('Pemetaan DB berbeda: '+str(cid))
        for sid,n in ((2,9),(3,10)):
            if c.execute('SELECT count(*) FROM core_camera WHERE ship_id=? AND is_active=1',(sid,)).fetchone()[0]!=n: stop('Jumlah kamera tidak sesuai')
            if c.execute('SELECT role,is_active FROM core_usershipaccess WHERE user_id=4 AND ship_id=?',(sid,)).fetchall()!=[('viewer',1)]: stop('Akses viewer belum sesuai')
    log('MAP_OK APD=8 KAPAL=11 LIVE=19'); return info

# Dashboard changes strictly within loadDashboard and cameraTable; other pages untouched.
DASH_MARK='/* CAPSTONE_DASHBOARD_2KAPAL */'
OLD_FETCH="api('/api/cameras/'), api('/api/ships/'), api('/api/events/?limit=500'), api('/api/health/')"
NEW_FETCH="api('/api/capstone-live-cameras/'), api('/api/ships/'), api('/api/events/?limit=500'), api('/api/health/')"
OLD_ASSIGN="  state.ships = normalizeList(ships.value, 'ships', 'results');\n  state.events = normalizeList(events.value, 'events', 'results');"
NEW_ASSIGN="""  state.ships = normalizeList(ships.value, 'ships', 'results');
  state.events = normalizeList(events.value, 'events', 'results');
  /* CAPSTONE_DASHBOARD_2KAPAL */
  const capstoneDashboard = cams.status === 'fulfilled' && cams.value?.capstone_live === true;
  let capstoneReportsOK = false;
  if (capstoneDashboard) {
    state.cameras = state.cameras.map(x => ({...x, capstone_registered:true}));
    state.ships = [...new Map(state.cameras.map(x => [x.ship_id,{id:x.ship_id,name:x.ship_name}])).values()];
    // Actual live ship reports only; video test runs are not operational events.
    const cameraIds = new Set(state.cameras.map(x => Number(x.id)));
    const apdRows = state.events.filter(e => String(e.event_type || e.type || '').toLowerCase() === 'apd' && cameraIds.has(Number(e.camera_id || e.camera?.id || e.camera)));
    // Avoid legacy event classification using the word 'kapal' in an APD location.
    state.events = apdRows.map(e => ({event_type:'apd',timestamp:e.detected_at || e.timestamp || e.created_at,camera_name:e.camera_name || e.camera_id,label:e.label || e.class_name || 'APD'}));
    try {
      const d = await api('/api/capstone-kapal/');
      const permitted = new Set(state.ships.map(x=>x.name.toLowerCase()));
      const shipRows = normalizeList(d,'events','results').filter(e=>e.mode==='CCTV langsung - sampel' && (permitted.has(String(e.camera_location || '').toLowerCase()) || (String(e.camera_location || '')==='Kapal Penelitian' && permitted.has('patra tunda 3153'))));
      state.events.push(...shipRows.map(e=>({event_type:'kapal',timestamp:e.timestamp,camera_name:(e.camera_location==='Kapal Penelitian'?'Patra Tunda 3153':e.camera_location)+' / '+e.camera_name,label:e.activity || 'Deteksi kapal'})));
      capstoneReportsOK = true;
    } catch (_) { capstoneReportsOK = false; }
    state.events.sort((a,b)=>new Date(b.timestamp)-new Date(a.timestamp));
  }"""

def one(s,a,b):
    if s.count(a)!=1: stop('Anchor JS tidak cocok: '+a[:85])
    return s.replace(a,b,1)
def dashboard_transform(js):
    if DASH_MARK in js: return js
    start=js.index('async function loadDashboard() {'); end=js.index('\nfunction cameraName(',start)
    d=js[start:end]; d=one(d,OLD_FETCH,NEW_FETCH); d=one(d,OLD_ASSIGN,NEW_ASSIGN)
    # Explicitly show unavailable data rather than fake zero when report API fails.
    d=one(d,'kapal.length,',"(capstoneDashboard && !capstoneReportsOK ? 'Tidak tersedia' : kapal.length),")
    # Avoid claiming runtime monitoring is connected merely from registration.
    d=one(d,"const cctvReady = state.cameras.length > 0;","const cctvReady = state.cameras.length > 0;")
    d=d.replace("cctvReady ? 'Aktif'", "cctvReady ? (capstoneDashboard ? 'Terdaftar' : 'Aktif')")
    d=d.replace("apdReady ? 'Aktif':'Menunggu data'", "apdReady ? 'Aktif':(capstoneDashboard ? 'Menunggu integrasi' : 'Menunggu data')")
    # Dashboard camera status: registration is not a fresh stream health measurement.
    cs=js.index('function cameraTable(cameras) {'); ce=js.index('\nfunction activityTable(',cs)
    ct=js[cs:ce]; ct=one(ct,'cameras.slice(0,6).map','(cameras.some(x=>x.capstone_registered) ? cameras : cameras.slice(0,6)).map')
    # Existing Indonesian labels may have been localized; use statusChip expression anchored by ternary.
    pattern=r"\$\{statusChip\(online\s*\?\s*'[^']+'\s*:\s*'[^']+'\s*,\s*online\s*\?\s*'ok'\s*:\s*'danger'\)\}"
    ct,n=re.subn(pattern,lambda m:"${cam.capstone_registered ? statusChip('Terdaftar','neutral') : "+m.group(0)[2:-1]+"}",ct)
    if n!=1: stop('Anchor status kamera berbeda')
    return js[:cs]+ct+js[ce:start]+d+js[end:]

def atomic(p,data):
    st=p.stat(); fd,tmp=tempfile.mkstemp(prefix='.capstone-dash-',dir=p.parent)
    try:
        with os.fdopen(fd,'wb') as f: f.write(data); f.flush(); os.fsync(f.fileno())
        os.chown(tmp,st.st_uid,st.st_gid); os.chmod(tmp,stat.S_IMODE(st.st_mode)); os.replace(tmp,p)
    finally:
        if os.path.exists(tmp): os.unlink(tmp)

def dashboard(apply):
    preflight()
    for p in (JS,INDEX): plain(p)
    old={p:p.read_bytes() for p in (JS,INDEX)}
    js=old[JS].decode(); idx=old[INDEX].decode()
    if DASH_MARK in js: log('DASHBOARD_ALREADY_OK'); return
    if 'api/capstone-live-cameras/' not in js: stop('Live View dua kapal belum terpasang')
    new=dashboard_transform(js); newidx,n=re.subn(re.escape(JS.name)+r'(?:\?[^\s\"\'<>]*)?',JS.name+'?v=20261209-dashboard2kapal',idx)
    if n!=1: stop('Asset JS tidak unik')
    node=shutil.which('node')
    if not node: stop('Node tidak tersedia untuk uji sintaks JS')
    with tempfile.NamedTemporaryFile(suffix='.js') as f:
        f.write(new.encode()); f.flush()
        if subprocess.run([node,'--check',f.name],capture_output=True).returncode: stop('Sintaks JS gagal')
    log('DASHBOARD_PLAN_OK: 19 kamera/2 kapal sesuai hak akses, rekap live kapal, tanpa restart backend')
    if not apply: return
    if input('Ketik DASHBOARD2KAPAL: ')!='DASHBOARD2KAPAL': stop('Dibatalkan')
    b=ROOT/('backup-capstone-dashboard2kapal-'+time.strftime('%Y%m%d-%H%M%S')+'-'+str(os.getpid())); b.mkdir(mode=0o700)
    for p,data in old.items(): (b/p.name).write_bytes(data); os.chmod(b/p.name,0o600)
    done=[]
    try:
        if any(p.read_bytes()!=v for p,v in old.items()): stop('File berubah sejak plan')
        atomic(JS,new.encode()); done.append(JS); atomic(INDEX,newidx.encode()); done.append(INDEX)
    except BaseException:
        for p in reversed(done): atomic(p,old[p])
        raise
    log('DASHBOARD_2KAPAL_OK; Ctrl+F5. Backup:',b)

# Snapshot using fixed, verified aliases, with original bounded JPEG/MP4 fallback.
METHODS={}
def snapshot(g,cid):
    alias=MAP[cid][3]; preferred=METHODS.get(cid,'JPEG')
    for method in (preferred,'MP4' if preferred=='JPEG' else 'JPEG'):
        try:
            if method=='JPEG':
                data=g.get_frame('/api/frame.jpeg',alias,4*1024*1024,'image/jpeg')
                if not g.jpeg_ok(data): raise ValueError('JPEG invalid')
            else: data=g.mp4_to_jpeg(g.get_frame('/api/frame.mp4',alias,8*1024*1024,'video/mp4'))
            METHODS[cid]=method; return data
        except Exception as e:
            if getattr(e,'code',0) in (401,403,429) or 300<=getattr(e,'code',0)<400: raise
    raise ValueError('Frame unavailable')

def frame(g,cid,cv2,np):
    f=cv2.imdecode(np.frombuffer(snapshot(g,cid),dtype=np.uint8),cv2.IMREAD_COLOR)
    if f is None: raise ValueError('JPEG decode')
    return f

def limit(folder,maximum):
    if shutil.disk_usage(folder).free<10*1024**3: stop('Disk kurang dari 10 GB')
    if sum(p.stat().st_size for p in folder.glob('*/*') if p.is_file() and not p.is_symlink())>=maximum: stop('Kuota bukti tercapai; data tidak dihapus')

def check_worker(kind):
    if os.geteuid()==0 or Path(__file__).resolve()!=SCRIPT: stop('Worker harus non-root dan path tetap')
    old,k=local_modules()
    if os.environ.get('CAPSTONE_MAP_APPROVED')!='2kapal-20261209': stop('Jalankan start melalui preflight')
    import cv2,numpy as np,torch
    from ultralytics import YOLO
    torch.set_num_threads(2); cv2.setNumThreads(1)
    return old,k,cv2,np,YOLO

def ship_worker():
    old,k,cv2,np,YOLO=check_worker('kapal'); os.umask(0o027)
    k.verify_results(os.getuid(),os.getgid()); model=YOLO(str(k.MODEL)); last={}; names={MAP[c][2]:c for c in SHIP_IDS if MAP[c][0]==2}
    for p,d in k.read_reports():
        try:
            cid=d.get('camera_id')
            if cid is None and d.get('location')=='Kapal Penelitian': cid=names.get(d.get('position'))
            if cid not in SHIP_IDS: continue
            ts=datetime.fromisoformat(d.get('published_at') or d['summary']['proof_timestamp']).timestamp()
            if not d.get('published_at'): ts=max(ts,(p/'report.json').stat().st_mtime)
            if 0<ts<=time.time()+5: last[cid]=max(last.get(cid,0),ts)
        except (ValueError,KeyError,TypeError,OSError): continue
    due={c:time.monotonic()+max(0,600-(time.time()-last.get(c,0))) for c in SHIP_IDS}
    log('KAPAL AKTIF 11 kamera; cooldown 600 detik setelah simpan per kamera')
    while True:
        limit(RESULT,2*1024**3)
        for cid in SHIP_IDS:
            if time.monotonic()<due[cid]: continue
            due[cid]=time.monotonic()+60
            sid,ship,pos,alias,source=MAP[cid]
            try:
                f=frame(k,cid,cv2,np); ts=datetime.now(timezone.utc).isoformat()
                r=model.predict(f,device='cpu',imgsz=640,conf=.5,iou=.4,max_det=300,verbose=False)[0]
                counts={'Pertamina':0,'Non-Pertamina':0,'Belum terklasifikasi':0}; scores=[]; annotated=f.copy()
                for box in r.boxes or []:
                    label=k.kind(r.names[int(box.cls.item())]); score=float(box.conf.item()); x1,y1,x2,y2=map(int,box.xyxy[0].tolist()); counts[label]+=1; scores.append(score)
                    color=(0,210,0) if label=='Pertamina' else (0,180,255); cv2.rectangle(annotated,(x1,y1),(x2,y2),color,2); cv2.putText(annotated,f'{label} {score:.0%}',(max(0,x1),max(18,y1-5)),cv2.FONT_HERSHEY_SIMPLEX,.55,color,2)
                total=sum(counts.values())
                if not total: log(ship,pos,'| tanpa kapal terdeteksi'); continue
                cv2.putText(annotated,f'{ship} | {pos} | Total {total}',(8,25),cv2.FONT_HERSHEY_SIMPLEX,.55,(255,255,255),2)
                ok,jpeg=cv2.imencode('.jpg',annotated,[cv2.IMWRITE_JPEG_QUALITY,85])
                if not ok: raise ValueError('JPEG encode')
                run=uuid.uuid4().hex; proof=uuid.uuid4().hex; stage=Path(tempfile.mkdtemp(prefix='.live-',dir=RESULT))
                try:
                    (stage/(proof+'.jpg')).write_bytes(jpeg.tobytes())
                    report={'run':run,'position':pos,'camera_id':cid,'ship_id':sid,'location':ship,'start':ts,'published_at':datetime.now(timezone.utc).isoformat(),'mode':'CCTV langsung - sampel','cooldown_seconds':600,'summary':{'pertamina':counts['Pertamina'],'non_pertamina':counts['Non-Pertamina'],'unknown':counts['Belum terklasifikasi'],'total':total,'quality':sum(scores)/total,'proof_timestamp':ts,'proof':proof}}
                    (stage/'report.json').write_text(json.dumps(report,ensure_ascii=False)); os.chmod(stage,0o750); stage.rename(RESULT/run)
                finally:
                    if stage.exists(): shutil.rmtree(stage)
                due[cid]=time.monotonic()+600; log(ship,pos,'| rekap tersimpan',total,'| jeda 600 detik')
            except Exception as e: log(ship,pos,'| gagal sesi',type(e).__name__)
            finally: time.sleep(1)
        time.sleep(5)

def apd_worker():
    old,k,cv2,np,YOLO=check_worker('apd'); os.umask(0o077)
    APD_OUT.mkdir(mode=0o700,exist_ok=True)
    if APD_OUT.resolve()!=APD_OUT or APD_OUT.stat().st_uid!=os.getuid() or stat.S_IMODE(APD_OUT.stat().st_mode)!=0o700: stop('Folder APD tidak privat')
    model=YOLO(str(A/'best.pt')); person=next(int(i) for i,n in model.names.items() if str(n).lower()=='person'); due={c:0 for c in APD_IDS}
    for p in APD_OUT.glob('*/report.json'):
        if p.is_symlink() or p.parent.is_symlink(): continue
        try:
            d=json.loads(p.read_text()); cid=int(d['camera_id']); ts=float(d['published_unix'])
            if cid in due and 0<ts<=time.time()+5: due[cid]=max(due[cid],time.monotonic()+max(0,60-(time.time()-ts)))
        except (ValueError,KeyError,TypeError,OSError): continue
    log('APD AKTIF 8 kamera; cooldown 60 detik setelah simpan per kamera; JPEG sampling, ByteTrack lokal')
    while True:
        limit(APD_OUT,512*1024**2)
        for cid in APD_IDS:
            if time.monotonic()<due[cid]: continue
            due[cid]=time.monotonic()+60; sid,ship,pos,alias,source=MAP[cid]
            try:
                # Two independent screening samples instead of a single frame; no report for zero candidates.
                candidate=False
                for _ in range(2):
                    f=frame(k,cid,cv2,np); r=model.predict(f,classes=[person],conf=.05,imgsz=960,device='cpu',verbose=False)[0]
                    if len(r.boxes): candidate=True; break
                    time.sleep(1)
                if not candidate: log(ship,pos,'| belum ada kandidat person; tanpa laporan'); continue
                with tempfile.TemporaryDirectory(prefix='apd-batch-',dir=A) as tmp:
                    tmp=Path(tmp); video=tmp/'input.mp4'; res=tmp/'hasil'; writer=None; stamps=[]
                    try:
                        for i in range(12):
                            begin=time.monotonic(); f=frame(k,cid,cv2,np)
                            if writer is None:
                                h,w=f.shape[:2]; scale=min(1,1280/w); size=(max(2,int(w*scale)//2*2),max(2,int(h*scale)//2*2)); writer=cv2.VideoWriter(str(video),cv2.VideoWriter_fourcc(*'mp4v'),1,size)
                                if not writer.isOpened(): raise ValueError('VideoWriter')
                            writer.write(cv2.resize(f,size)); stamps.append(time.time()); time.sleep(max(0,1-(time.monotonic()-begin)))
                    finally:
                        if writer is not None: writer.release()
                    subprocess.run([str(PY),str(A/'run_test.py'),'--video',str(video),'--output',str(res),'--max-frames','12'],cwd=A,timeout=330,check=True,stdout=subprocess.DEVNULL)
                    d=json.loads((res/'preview.json').read_text()); tracks=[t for t in d['tracks'] if any(v!='Belum terkonfirmasi' for v in t['APD'].values())]
                    if not tracks: log(ship,pos,'| APD belum terkonfirmasi; tanpa laporan'); continue
                    wanted={int(t['frame']) for t in tracks}; frames={}; v=cv2.VideoCapture(str(res/'apd_result.mp4'))
                    try:
                        for i in range(len(stamps)):
                            ok,f=v.read()
                            if not ok: break
                            if i in wanted:
                                ok,jpg=cv2.imencode('.jpg',f,[cv2.IMWRITE_JPEG_QUALITY,85])
                                if ok: frames[i]=jpg.tobytes()
                    finally: v.release()
                    if set(frames)!=wanted: raise ValueError('Foto bukti tidak lengkap')
                    run=uuid.uuid4().hex; stage=Path(tempfile.mkdtemp(prefix='.pending-',dir=APD_OUT))
                    try:
                        for i,jpg in frames.items(): (stage/f'frame-{i}.jpg').write_bytes(jpg)
                        records=[dict(t,proof=f'frame-{int(t["frame"])}.jpg',captured_at=datetime.fromtimestamp(stamps[int(t['frame'])],timezone.utc).isoformat()) for t in tracks]
                        report={'run':run,'camera_id':cid,'ship_id':sid,'source_id':source,'position':pos,'location':ship,'published_unix':time.time(),'mode':'JPEG sampling + ByteTrack lokal per sesi','tracks':records,'track_count':len(records),'observations':d['observations'],'note':'Bukan identitas pekerja; confidence APD tidak tersedia dari CSV asli; bukan bukti kepatuhan keselamatan.'}
                        (stage/'report.json').write_text(json.dumps(report,ensure_ascii=False)); stage.rename(APD_OUT/run)
                    finally:
                        if stage.exists(): shutil.rmtree(stage)
                    due[cid]=time.monotonic()+60; log(ship,pos,'| laporan privat tersimpan',run,'| jeda 60 detik')
            except Exception as e: log(ship,pos,'| gagal sesi',type(e).__name__)
            finally: time.sleep(1)
        time.sleep(5)

def prop(u,k): return subprocess.run(['systemctl','show',u,'-p',k,'--value'],capture_output=True,text=True,timeout=10).stdout.strip()
def active(u): return prop(u,'ActiveState') in ('active','activating','reloading','deactivating')
def verify_old(u,folder,script,arg):
    if prop(u,'Transient')!='yes' or prop(u,'WorkingDirectory')!=str(folder): stop('Unit lama berbeda: '+u)
    if f'argv[]={PY} {script} {arg} ;' not in prop(u,'ExecStart'): stop('ExecStart berbeda: '+u)
    pid=prop(u,'MainPID')
    if not pid.isdigit() or int(pid)<=0: stop('PID lama belum valid: '+u)
    if (Path('/proc')/pid/'cmdline').read_bytes().rstrip(b'\0').split(b'\0')!=[os.fsencode(PY),os.fsencode(script),arg.encode()]: stop('PID tidak cocok: '+u)

def start(apply):
    info=preflight(); uid,gid,*_=info; old,k=local_modules(); k.verify_results(uid,gid)
    if digest(k.API)!=k.API_NEW: stop('API laporan kapal berubah; jangan menimpa')
    if not k.MODEL.is_file() or k.MODEL.resolve()!=k.MODEL: stop('Model kapal tidak sesuai')
    if any(p.stat().st_uid!=uid or p.resolve()!=p for p in (A,K)): stop('Folder AI berbeda')
    if shutil.disk_usage(A).free<10*1024**3: stop('Disk kurang dari 10 GB')
    if any(active(u) for u in (APD_UNIT,SHIP_UNIT)): stop('Worker dua kapal sudah berjalan; jangan gandakan')
    for u in (APD_UNIT,SHIP_UNIT):
        if prop(u,'LoadState') not in ('not-found',''): stop('Unit baru masih tercatat; periksa status '+u)
    running=[]
    for u,(folder,script,arg) in OLD_UNITS.items():
        if active(u): verify_old(u,folder,script,arg); running.append(u)
    for cid in SHIP_IDS:
        try: snapshot(k,cid); log('FRAME_OK',cid,MAP[cid][1],MAP[cid][2])
        except Exception as e: stop('Frame gagal ID '+str(cid)+' '+type(e).__name__)
    log('AI_PLAN_OK APD=8 kapal=11; 8 jam, CPU 100%/150%, RAM 3G masing-masing; retry tanpa hasil sekitar >=60 detik')
    if not apply: return
    if input('Ketik AI2KAPAL: ')!='AI2KAPAL': stop('Dibatalkan')
    for u in running: subprocess.run(['systemctl','stop',u],check=True,timeout=60)
    launched=[]
    try:
        for unit,mode,folder,quota,paths,config in ((APD_UNIT,'apd-worker',A,'100%',str(A),A/'yolo-config'),(SHIP_UNIT,'kapal-worker',K,'150%',str(K)+' '+str(RESULT),K/'yolo-live-config')):
            subprocess.run(['systemd-run','--unit='+unit,'--uid='+str(uid),'--gid='+str(gid),'--working-directory='+str(folder),'--property=CPUQuota='+quota,'--property=MemoryMax=3G','--property=Nice=15','--property=RuntimeMaxSec=28800','--property=KillMode=control-group','--property=NoNewPrivileges=yes','--property=PrivateTmp=yes','--property=ProtectSystem=strict','--property=ReadWritePaths='+paths,'--property=UMask=0077','--setenv=CAPSTONE_MAP_APPROVED=2kapal-20261209','--setenv=CUDA_VISIBLE_DEVICES=-1','--setenv=YOLO_AUTOINSTALL=false','--setenv=OMP_NUM_THREADS=2','--setenv=MKL_NUM_THREADS=2','--setenv=OPENBLAS_NUM_THREADS=2','--setenv=YOLO_CONFIG_DIR='+str(config),str(PY),str(SCRIPT),mode],check=True,timeout=30)
            launched.append(unit)
        time.sleep(3)
        if not all(active(u) for u in launched): raise RuntimeError('Worker belum aktif')
    except BaseException:
        for u in launched: subprocess.run(['systemctl','stop',u],timeout=30,check=False)
        stop('Start tidak lengkap; worker baru dihentikan; worker lama yang dihentikan tidak otomatis dijalankan ulang')
    log('AI_2KAPAL_STARTED APD=8 KAPAL=11; periksa journal. Tidak mengubah DB/gateway/web.')

if __name__=='__main__':
    if len(sys.argv)!=2: stop('Gunakan dashboard-plan | dashboard | ai-plan | start')
    cmd=sys.argv[1]
    if cmd=='dashboard-plan': dashboard(False)
    elif cmd=='dashboard': dashboard(True)
    elif cmd=='ai-plan': start(False)
    elif cmd=='start': start(True)
    elif cmd=='apd-worker': apd_worker()
    elif cmd=='kapal-worker': ship_worker()
    else: stop('Perintah tidak dikenal')
