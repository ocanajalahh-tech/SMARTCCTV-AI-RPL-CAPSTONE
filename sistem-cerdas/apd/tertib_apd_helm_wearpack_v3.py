#!/usr/bin/env python3
"""Capstone only: person -> helmet/wearpack; confidence >= .50, ByteTrack per sample session.
V3: separate COCO YOLO11n person detector and Yeza APD model.
No writes to Django, SQLite, go2rtc, or the ship worker. Private APD reports only.
"""
import os,sys,time,json,stat,hashlib,subprocess,importlib.util,tempfile,shutil,uuid,traceback
from collections import defaultdict
from datetime import datetime,timezone
from pathlib import Path
A=Path('/home/capstone/capstone-apd-v1')
BASE=A/'tertib_dashboard_ai_2kapal_v2.py'
SCRIPT=A/'tertib_apd_helm_wearpack_v3.py'
PERSON_MODEL=A/'yolo11n-person.pt'
PPE_MODEL=A/'best.pt'
MODEL_URL='https://github.com/ultralytics/assets/releases/download/v8.3.0/yolo11n.pt'
PPE_HASH='8bdde027d5c45668807be9d530e0de79897eff54837aeb7ab9e3d8278253356c'
PERSON_SIZE=960
CONTROL=A/'diagnosis_apd'/'20261209_104310'
PREVIOUS=A/'tertib_apd_helm_wearpack_v2.py'
PREVIOUS_HASH='621b189f40f0b34e0f1f09912412ca9739dff09f96817b4abaedc406dcd91764'
BASE_HASH='c482a0a962922a4d511b331b0d2819d5c539cd2fc87b7389b4afcbff2ca0e3ce'
OLD='tertib-capstone-apd-helm-wearpack-v2.service'
OLDER='tertib-capstone-apd-helm-wearpack.service'
NEW='tertib-capstone-apd-helm-wearpack-v3.service'
CONF=.5
GROUPS={'Helm':('helmet','no helmet'),'Wearpack':('wearpack','no wearpack')}

def stop(s): raise SystemExit('STOP: '+s)
def log(*s): print(*s,flush=True)
def base():
    if BASE.resolve()!=BASE or not BASE.is_file() or hashlib.sha256(BASE.read_bytes()).hexdigest()!=BASE_HASH: stop('Script V2 tidak sesuai; tidak ada perubahan')
    spec=importlib.util.spec_from_file_location('capstone_v2',BASE); m=importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m

def stable(records):
    # Each record is from one observation of the same local track, max 5 frames.
    labels={}
    for name,(pos,neg) in GROUPS.items():
        p=sum(pos in x['scores'] and neg not in x['scores'] for x in records)
        n=sum(neg in x['scores'] and pos not in x['scores'] for x in records)
        if p>=3 and p>n: labels[name]=pos
        elif n>=3 and n>p: labels[name]=neg
    if not labels: return None
    # Use a real frame with matching evidence; only publish confirmed groups
    # that are supported by the selected frame. Missing/conflicting is unknown.
    def supported(x): return {g:l for g,l in labels.items() if l in x['scores'] and not all(y in x['scores'] for y in GROUPS[g])}
    best=max(records,key=lambda x:(len(supported(x)),x['frame']))
    labels=supported(best)
    if not labels: return None
    state={g:('Belum terkonfirmasi' if g not in labels else 'Terdeteksi' if labels[g]==p else 'Tidak lengkap') for g,(p,n) in GROUPS.items()}
    status='Perlu Tindak Lanjut' if 'Tidak lengkap' in state.values() else ('Helm dan wearpack terdeteksi' if all(v=='Terdeteksi' for v in state.values()) else 'Belum terkonfirmasi')
    return best,labels,state,status

def error_location(e):
    # No raw exception output: gateway errors can include credentials/URLs.
    frames=traceback.extract_tb(e.__traceback__)
    loc=' > '.join(f'{Path(f.filename).name}:{f.lineno}:{f.name}' for f in frames[-5:])
    safe=str(e) if type(e) is ValueError and str(e) in ('Frame unavailable','JPEG decode','JPEG encode') else ''
    code=getattr(e,'code',None)
    return f'{type(e).__name__} {safe}'+(f' HTTP={code}' if isinstance(code,int) else '')+' | '+loc

def sample(b,k,cid,cv2,np,ship,pos,stage):
    # Retry only known snapshot/decode errors, not auth/rate limits or programming errors.
    for attempt in range(2):
        try:
            return b.frame(k,cid,cv2,np),time.time()
        except ValueError as e:
            if str(e) not in ('Frame unavailable','JPEG decode'): raise
            log(ship,pos,'| FRAME_RETRY',stage,attempt+1,error_location(e))
            if attempt==0: time.sleep(1)
    return None

def worker(b):
    old,k,cv2,np,YOLO=b.check_worker('apd'); os.umask(0o077)
    out=b.APD_OUT; out.mkdir(mode=0o700,exist_ok=True)
    if out.resolve()!=out or out.stat().st_uid!=os.getuid() or stat.S_IMODE(out.stat().st_mode)!=0o700: stop('Folder APD tidak privat')
    person_model,ppe,person,names,ppeids=load_models(YOLO)
    required={'helmet','no helmet','wearpack','no wearpack'}
    due={c:0 for c in b.APD_IDS}
    for p in out.glob('*/report.json'):
        if p.is_symlink() or p.parent.is_symlink(): continue
        try:
            d=json.loads(p.read_text()); cid=int(d['camera_id']); ts=float(d['published_unix'])
            if cid in due and 0<ts<=time.time()+5: due[cid]=max(due[cid],time.monotonic()+max(0,60-(time.time()-ts)))
        except (ValueError,KeyError,TypeError,OSError): continue
    log('APD_READY V3 8 kamera; YOLO11n PERSON -> YEZA HELMET/WEARPACK; conf=0.50; cooldown=60 detik; ByteTrack lokal 5 sampel, minimal 3 suara; retry frame dan diagnosis tahap aktif')
    while True:
        b.limit(out,512*1024**2)
        for cid in b.APD_IDS:
            if time.monotonic()<due[cid]: continue
            due[cid]=time.monotonic()+60; sid,ship,pos,alias,source=b.MAP[cid]
            tracker=None; stage_name='screen'; good_screen=0
            try:
                # Screen three frames at the same strict threshold. Keep positive frame
                # as first tracking sample, so it is not discarded before tracking.
                first=None
                for j in range(3):
                    stage_name=f'screen_capture_{j}'
                    item=sample(b,k,cid,cv2,np,ship,pos,stage_name)
                    if item is None: continue
                    f,stamp=item; good_screen+=1
                    stage_name=f'screen_person_{j}'
                    r=person_model.predict(f,classes=[person],conf=CONF,imgsz=PERSON_SIZE,device='cpu',verbose=False)[0]
                    if r.boxes is not None and any(float(x.conf.item())>=CONF for x in r.boxes): first=(f,stamp); break
                    time.sleep(1)
                if first is None:
                    log(ship,pos,'| SCREEN_DONE valid=',good_screen,'/3 | '+('person conf>=0.50: 0; tanpa laporan' if good_screen else 'FRAME_UNAVAILABLE; tanpa kesimpulan person')); continue
                log(ship,pos,'| PERSON_FOUND conf>=0.50; memulai tracking')
                stage_name='tracker_init'
                tracker=YOLO(str(PERSON_MODEL)) # New local tracker per camera session; no cross-camera IDs.
                tracks=defaultdict(list); images={}; obs=0; persons=0
                for i in range(5):
                    if i==0: f,stamp=first
                    else:
                        stage_name=f'track_capture_{i}'
                        item=sample(b,k,cid,cv2,np,ship,pos,stage_name)
                        if item is None: continue
                        f,stamp=item
                    h,w=f.shape[:2]
                    stage_name=f'track_person_{i}'
                    r=tracker.track(f,persist=True,tracker=str(A/'bytetrack.yaml'),classes=[person],conf=CONF,imgsz=PERSON_SIZE,device='cpu',verbose=False)[0]
                    if r.boxes is not None:
                        persons+=len(r.boxes)
                        if r.boxes.id is not None:
                            for box in r.boxes:
                                score=float(box.conf.item())
                                if score<CONF or int(box.cls.item())!=person: continue
                                tid=int(box.id.item()); x1,y1,x2,y2=map(int,box.xyxy[0].tolist()); x1=max(0,min(w,x1)); x2=max(0,min(w,x2)); y1=max(0,min(h,y1)); y2=max(0,min(h,y2))
                                if x2<=x1 or y2<=y1: continue
                                stage_name=f'ppe_crop_{i}'
                                q=ppe.predict(np.ascontiguousarray(f[y1:y2,x1:x2]),classes=ppeids,conf=CONF,imgsz=640,device='cpu',verbose=False)[0]
                                scores={}; boxes={}
                                if q.boxes is not None:
                                    for bx in q.boxes:
                                        label=names[int(bx.cls.item())]; s=float(bx.conf.item())
                                        if s<CONF or label not in required-{'person'} or s<=scores.get(label,0): continue
                                        a,c,d,e=map(int,bx.xyxy[0].tolist()); scores[label]=s; boxes[label]=[max(x1,min(x2,x1+a)),max(y1,min(y2,y1+c)),max(x1,min(x2,x1+d)),max(y1,min(y2,y1+e))]
                                tracks[tid].append({'frame':i,'stamp':stamp,'person_confidence':score,'bbox':[x1,y1,x2,y2],'scores':scores,'boxes':boxes}); obs+=1
                    images[i]=f
                    time.sleep(1)
                stage_name='validate_votes'
                confirmed=[]; annotated={}
                for tid,rs in tracks.items():
                    result=stable(rs)
                    if result is None: continue
                    rec,labels,state,status=result; i=rec['frame']; img=annotated.setdefault(i,images[i].copy()); x1,y1,x2,y2=rec['bbox']
                    cv2.rectangle(img,(x1,y1),(x2,y2),(255,190,0),2); cv2.putText(img,f'Person {rec["person_confidence"]:.2f} | ID {tid}',(x1,max(18,y1-6)),cv2.FONT_HERSHEY_SIMPLEX,.5,(255,190,0),2)
                    confs={}
                    for g,label in labels.items():
                        a,c,d,e=rec['boxes'][label]; s=rec['scores'][label]; confs[g]=s; color=(0,200,0) if label==GROUPS[g][0] else (0,0,220)
                        cv2.rectangle(img,(a,c),(d,e),color,2); cv2.putText(img,f'{label} {s:.2f}',(a,max(18,c-4)),cv2.FONT_HERSHEY_SIMPLEX,.5,color,2)
                    confirmed.append({'track_id':tid,'frame':i,'APD':state,'status':status,'person_confidence':rec['person_confidence'],'apd_confidence':confs,'confidence':min([rec['person_confidence'],*confs.values()]),'bbox':rec['bbox'],'proof':f'frame-{i}.jpg','captured_at':datetime.fromtimestamp(rec['stamp'],timezone.utc).isoformat()})
                if not confirmed: log(ship,pos,'| TRACK_DONE valid_frames',len(images),'| person detections',persons,'| track',len(tracks),'| APD belum terkonfirmasi; tanpa laporan'); continue
                stage_name='save_report'
                run=uuid.uuid4().hex; stage=Path(tempfile.mkdtemp(prefix='.pending-',dir=out))
                try:
                    for i,img in annotated.items():
                        ok,jpg=cv2.imencode('.jpg',img,[cv2.IMWRITE_JPEG_QUALITY,85])
                        if not ok: raise ValueError('JPEG encode')
                        (stage/f'frame-{i}.jpg').write_bytes(jpg.tobytes())
                    report={'run':run,'camera_id':cid,'ship_id':sid,'source_id':source,'position':pos,'location':ship,'published_unix':time.time(),'mode':'JPEG sampling + YOLO11n person + Yeza APD + ByteTrack lokal per sesi','person_model':'YOLO11n COCO','apd_model':'Yeza best.pt','cooldown_seconds':60,'confidence_threshold':CONF,'scope':['Helm','Wearpack'],'tracks':confirmed,'track_count':len(confirmed),'observations':obs,'note':'Confidence model pada foto bukti, bukan akurasi; ID lokal sesi; status hanya helm dan wearpack; bukan penetapan kelayakan kerja.'}
                    (stage/'report.json').write_text(json.dumps(report,ensure_ascii=False)); stage.rename(out/run)
                finally:
                    if stage.exists(): shutil.rmtree(stage)
                due[cid]=time.monotonic()+60; log(ship,pos,'| laporan privat tersimpan',run,'| track',len(confirmed),'| jeda 60 detik')
            except Exception as e: log(ship,pos,'| SESSION_ERROR',stage_name,error_location(e))
            finally: del tracker; time.sleep(1)
        time.sleep(5)

def local_user():
    if os.geteuid()==0 or A.resolve()!=A or A.stat().st_uid!=os.getuid() or Path(__file__).resolve()!=SCRIPT:
        stop('Jalankan sebagai capstone di folder capstone-apd-v1, bukan sudo')
    os.umask(0o077)
    os.environ['YOLO_AUTOINSTALL']='false'
    os.environ['YOLO_CONFIG_DIR']=str(A/'yolo-config')
    os.environ['CUDA_VISIBLE_DEVICES']='-1'


def safe_model(p):
    if p.resolve()!=p or not p.is_file(): stop('Model tidak ada atau path tidak aman: '+p.name)
    st=p.stat()
    if st.st_uid!=os.getuid() or st.st_nlink!=1 or not 1_000_000<=st.st_size<=64*1024**2:
        stop('Pemilik/ukuran model tidak sesuai: '+p.name)


def load_models(YOLO):
    safe_model(PERSON_MODEL); safe_model(PPE_MODEL)
    if hashlib.sha256(PPE_MODEL.read_bytes()).hexdigest()!=PPE_HASH: stop('best.pt Yeza berbeda; tidak digunakan')
    pm=YOLO(str(PERSON_MODEL)); ppe=YOLO(str(PPE_MODEL))
    pn={int(i):str(n).strip().lower() for i,n in pm.names.items()}
    names={int(i):str(n).strip().lower() for i,n in ppe.names.items()}
    if pm.task!='detect' or len(pn)!=80 or pn.get(0)!='person' or pn.get(2)!='car': stop('Model person bukan detektor COCO yang diharapkan')
    required={'helmet','no helmet','wearpack','no wearpack'}
    if not required<=set(names.values()) or ppe.task!='detect': stop('Kelas model Yeza tidak sesuai')
    ids=[i for i,n in names.items() if n in required]
    return pm,ppe,0,names,ids


def diagnostic_models():
    local_user()
    import cv2,numpy as np,torch
    from ultralytics import YOLO
    torch.set_num_threads(1); cv2.setNumThreads(1)
    return cv2,np,load_models(YOLO)


def prepare():
    local_user()
    if not PERSON_MODEL.exists():
        import urllib.request,zipfile
        fd,tmp=tempfile.mkstemp(prefix='.yolo11n-download-',dir=A)
        try:
            with os.fdopen(fd,'wb') as dst, urllib.request.urlopen(MODEL_URL,timeout=30) as r:
                total=0
                while True:
                    chunk=r.read(65536)
                    if not chunk: break
                    total+=len(chunk)
                    if total>32*1024**2: stop('Download melebihi batas ukuran')
                    dst.write(chunk)
            if not zipfile.is_zipfile(tmp) or total<1_000_000: stop('File model unduhan tidak valid')
            # Never overwrite another model, even if it appeared during download.
            os.link(tmp,PERSON_MODEL)
        finally:
            Path(tmp).unlink(missing_ok=True)
        log('DOWNLOAD_OK',PERSON_MODEL.name)
    else: log('Model person sudah ada; tidak diunduh ulang')
    check_models()


def check_models():
    cv2,np,(pm,ppe,person,names,ids)=diagnostic_models()
    # Smoke inference, not a positive control and never written as a report.
    blank=np.zeros((640,640,3),dtype=np.uint8)
    pm.predict(blank,classes=[person],conf=CONF,imgsz=640,device='cpu',verbose=False)
    ppe.predict(blank,classes=ids,conf=CONF,imgsz=640,device='cpu',verbose=False)
    log('MODEL_CHECK_OK person=YOLO11n COCO | APD=Yeza asli | inferensi CPU OK')
    log('SHA256 person:',hashlib.sha256(PERSON_MODEL.read_bytes()).hexdigest())


def diagnose():
    cv2,np,(pm,ppe,person,names,ids)=diagnostic_models()
    if not CONTROL.is_dir() or CONTROL.resolve()!=CONTROL: stop('Folder snapshot diagnosis tidak ditemukan')
    files=sorted(p for p in CONTROL.glob('*.jpg') if p.resolve()==p and p.is_file())
    if not files: stop('Tidak ada foto diagnosis')
    for f in files[:8]:
        im=cv2.imread(str(f))
        if im is None: log(f.name,'| JPEG gagal'); continue
        h,w=im.shape[:2]
        r=pm.predict(im,classes=[person],conf=.10,imgsz=PERSON_SIZE,device='cpu',verbose=False)[0]
        boxes=[] if r.boxes is None else list(r.boxes)
        scores=[float(x.conf.item()) for x in boxes]
        log(f.name,'| person >=.10:',len(scores),'| >=.25:',sum(s>=.25 for s in scores),'| >=.50:',sum(s>=CONF for s in scores),'| max:',round(max(scores,default=0),3))
        for ix,box in enumerate((x for x in boxes if float(x.conf.item())>=CONF),1):
            if ix>20: break
            x1,y1,x2,y2=map(int,box.xyxy[0].tolist()); x1=max(0,min(w,x1)); x2=max(0,min(w,x2)); y1=max(0,min(h,y1)); y2=max(0,min(h,y2))
            if x2<=x1 or y2<=y1: continue
            q=ppe.predict(np.ascontiguousarray(im[y1:y2,x1:x2]),classes=ids,conf=.10,imgsz=640,device='cpu',verbose=False)[0]
            found=defaultdict(list)
            if q.boxes is not None:
                for bx in q.boxes: found[names[int(bx.cls.item())]].append(round(float(bx.conf.item()),3))
            log('  Kandidat person',ix,'| APD:',dict(found),'| diagnostik, bukan laporan')
    log('DIAGNOSIS_V3_DONE; tidak ada laporan ditulis; belum menguji ByteTrack atau UAT')


def service_cmd(b,unit,script,uid,gid):
    return ['systemd-run','--unit='+unit,'--uid='+str(uid),'--gid='+str(gid),'--working-directory='+str(A),'--property=CPUQuota=100%','--property=MemoryMax=3G','--property=Nice=15','--property=RuntimeMaxSec=28800','--property=KillMode=control-group','--property=NoNewPrivileges=yes','--property=PrivateTmp=yes','--property=ProtectSystem=strict','--property=ReadWritePaths='+str(A),'--property=UMask=0077','--setenv=CAPSTONE_MAP_APPROVED=2kapal-20261209','--setenv=CUDA_VISIBLE_DEVICES=-1','--setenv=YOLO_AUTOINSTALL=false','--setenv=OMP_NUM_THREADS=2','--setenv=MKL_NUM_THREADS=2','--setenv=OPENBLAS_NUM_THREADS=2','--setenv=YOLO_CONFIG_DIR='+str(A/'yolo-config'),str(b.PY),str(script),'worker']


def start(b):
    if os.geteuid()!=0 or Path(__file__).resolve()!=SCRIPT: stop('Jalankan sudo python3 tertib_apd_helm_wearpack_v3.py start')
    info=b.preflight(); uid,gid,groups,*_=info; b.local_modules()
    if uid==0 or A.stat().st_uid!=uid or shutil.disk_usage(A).free<10*1024**3: stop('UID/folder/disk tidak sesuai')
    if b.active(NEW) or b.prop(NEW,'LoadState') not in ('not-found',''): stop('Unit V3 sudah ada; jangan gandakan')
    for unit in [*b.OLD_UNITS,OLDER,b.APD_UNIT]:
        if 'apd' in unit and b.active(unit): stop('Worker APD lain masih aktif: '+unit)
    if PREVIOUS.resolve()!=PREVIOUS or not PREVIOUS.is_file() or hashlib.sha256(PREVIOUS.read_bytes()).hexdigest()!=PREVIOUS_HASH: stop('Worker V2 berbeda')
    old_was_active=b.active(OLD)
    if old_was_active: b.verify_old(OLD,A,PREVIOUS,'worker')
    ship_pid=b.prop(b.SHIP_UNIT,'MainPID'); log('PID kapal sebelum:',ship_pid)
    # Run model smoke tests as the actual non-root service account before replacing V2.
    env=dict(os.environ,HOME=str(A.parent),YOLO_AUTOINSTALL='false',YOLO_CONFIG_DIR=str(A/'yolo-config'),CUDA_VISIBLE_DEVICES='-1',OMP_NUM_THREADS='1',MKL_NUM_THREADS='1',OPENBLAS_NUM_THREADS='1')
    r=subprocess.run(['nice','-n','19',str(b.PY),str(SCRIPT),'check-model'],cwd=A,env=env,user=uid,group=gid,extra_groups=groups,timeout=120,capture_output=True,text=True)
    if r.returncode or 'MODEL_CHECK_OK' not in r.stdout: stop('Smoke test model gagal; V2 tidak diubah. Jalankan prepare tanpa sudo untuk detail')
    log('MODEL_CHECK_OK sebelum penggantian worker')
    log('PLAN_OK V3 APD=8; dua model; conf=0.50; format laporan tetap; tanpa perubahan kapal/dashboard')
    if input('Ketik APDFIXV3: ')!='APDFIXV3': stop('Dibatalkan')
    if old_was_active:
        b.verify_old(OLD,A,PREVIOUS,'worker'); subprocess.run(['systemctl','stop',OLD],check=True,timeout=60)
    if b.active(OLD): stop('V2 belum berhenti; V3 tidak dijalankan')
    try:
        subprocess.run(service_cmd(b,NEW,SCRIPT,uid,gid),check=True,timeout=30)
        ready=False
        for _ in range(30):
            time.sleep(1)
            pid=b.prop(NEW,'MainPID')
            if not b.active(NEW): break
            if pid.isdigit() and int(pid)>0:
                j=subprocess.run(['journalctl','-u',NEW,'_PID='+pid,'-n','30','--no-pager','-o','cat'],capture_output=True,text=True,timeout=10)
                if 'APD_READY V3' in j.stdout: ready=True; break
        if not ready: raise RuntimeError('READY belum terkonfirmasi')
    except Exception:
        subprocess.run(['systemctl','stop',NEW],check=False,timeout=30)
        restored=False
        if old_was_active and not b.active(NEW):
            for _ in range(5):
                if b.prop(OLD,'LoadState') in ('not-found',''): break
                time.sleep(1)
            if b.prop(OLD,'LoadState') in ('not-found',''):
                rr=subprocess.run(service_cmd(b,OLD,PREVIOUS,uid,gid),check=False,timeout=30)
                restored=rr.returncode==0 and b.active(OLD)
        stop('V3 tidak siap; V2 '+('dijalankan kembali' if restored else 'tidak otomatis dipulihkan')+'; kapal tidak diubah')
    log('PID kapal sesudah:',b.prop(b.SHIP_UNIT,'MainPID'))
    log('APD_V3_STARTED; APD_READY V3 terkonfirmasi; hasil deteksi aktual belum dijamin')


if __name__=='__main__':
    if len(sys.argv)!=2: stop('Gunakan prepare | diagnose | start')
    action=sys.argv[1]
    if action=='prepare': prepare()
    elif action=='diagnose': diagnose()
    elif action=='check-model': check_models()
    elif action=='start': start(base())
    elif action=='worker':
        if Path(__file__).resolve()!=SCRIPT: stop('Path worker tidak sesuai')
        worker(base())
    else: stop('Gunakan prepare | diagnose | start')
