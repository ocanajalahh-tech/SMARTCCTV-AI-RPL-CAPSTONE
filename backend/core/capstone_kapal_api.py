"""Read-only endpoint for private Capstone test reports. No database writes."""
import json,re,io
from pathlib import Path
from django.http import JsonResponse, FileResponse, HttpResponse
from django.views.decorators.http import require_GET
ROOT=Path('/srv/swatch/capstone-kapal/live-results')
ID=re.compile(r'^[0-9a-f]{32}$')
def allowed(r):
    return r.get_host().split(':')[0].lower()=='tertib.my.id' and r.user.is_authenticated and r.user.get_username()=='Capstone'
def denied(): return JsonResponse({'error':'Akses khusus akun Capstone pada tertib.my.id'},status=403)
def records():
    if not ROOT.is_dir(): return []
    result=[]
    for path in ROOT.iterdir():
        if not ID.fullmatch(path.name) or path.is_symlink(): continue
        try:
            d=json.loads((path/'report.json').read_text());
            if d['run']==path.name: result.append(d)
        except (OSError,ValueError,KeyError): continue
    return sorted(result,key=lambda d:d['start'],reverse=True)
def safe_response(r):
    r['Cache-Control']='private, no-store'; r['X-Content-Type-Options']='nosniff'; return r
def group_events(d):
    # A run is a separate source/session. Count distinct recorded track IDs in each 300s window.
    if d.get('mode')=='CCTV langsung - sampel':
        s=d['summary']; run=d['run']; proof=f'/api/capstone-kapal/media/{run}/{s["proof"]}.jpg/'
        return [dict(run=run,type='kapal',event_type='kapal',timestamp=d['start'],camera_name=d['position'],camera_location=d['location'],pertamina=s['pertamina'],non_pertamina=s['non_pertamina'],unknown=s['unknown'],total=s['total'],activity=f'{s["pertamina"]} kapal Pertamina, {s["non_pertamina"]} kapal Non-Pertamina',status='Terdeteksi',proof_urls=[proof],thumbnail_url=proof,mode=d['mode'],window_seconds=300,proof_timestamp=s['proof_timestamp'])]
    from datetime import datetime, timedelta
    from math import isfinite, floor
    buckets={}
    for e in d.get('events',[]):
        try:
            t=float(e['video_second']); tid=e['track_id']; score=float(e['confidence'])
            if not isfinite(t) or t<0 or tid is None or not isfinite(score): continue
            k=(str(e['camera_name']),str(e['camera_location']),floor(t/300))
            old=buckets.setdefault(k,{}).get(str(tid))
            if old is None or score>float(old['confidence']): buckets[k][str(tid)]=e
        except (KeyError,ValueError,TypeError): continue
    rows=[]
    for (cam,loc,window), tracks in buckets.items():
        p=n=u=0; proofs=[]; run=d['run']
        for e in tracks.values():
            label=str(e.get('activity','')).split('|',1)[0].strip().casefold()
            if label=='kapal pertamina': p+=1
            elif label=='kapal non-pertamina': n+=1
            else: u+=1
            if ID.fullmatch(str(e.get('id',''))): proofs.append(f'/api/capstone-kapal/media/{run}/{e["id"]}.jpg/')
        ts=(datetime.fromisoformat(d['start'])+timedelta(seconds=window*300)).isoformat()
        rows.append(dict(run=run,type='kapal',event_type='kapal',timestamp=ts,camera_name=cam,camera_location=loc,pertamina=p,non_pertamina=n,unknown=u,total=p+n+u,activity=f'{p} kapal Pertamina, {n} kapal Non-Pertamina'+(f', {u} belum terklasifikasi' if u else ''),status='Terdeteksi',proof_urls=proofs,thumbnail_url=proofs[0] if proofs else '',mode=d.get('mode',''),window_seconds=300))
    return sorted(rows,key=lambda e:e['timestamp'],reverse=True)

@require_GET
def listing(request):
    if not allowed(request): return denied()
    runs=records(); rows=[]; summaries=[]
    for d in runs:
        run=d['run']
        rows.extend(group_events(d))
    rows.sort(key=lambda e:e['timestamp'],reverse=True)
    return safe_response(JsonResponse({'events':rows,'runs':summaries}))
@require_GET
def media(request,run,name):
    if not allowed(request): return denied()
    if not ID.fullmatch(run) or not re.fullmatch(r'(?:[0-9a-f]{32}\.jpg|init\.mp4|seg[0-9]{5}\.m4s)',name): return HttpResponse(status=404)
    p=ROOT/run/name
    if p.resolve()!=p or not p.is_file(): return HttpResponse(status=404)
    return safe_response(FileResponse(p.open('rb'),content_type='image/jpeg' if name.endswith('.jpg') else 'video/mp4'))
@require_GET
def export(request):
    if not allowed(request): return denied()
    from openpyxl import Workbook
    from zoneinfo import ZoneInfo
    from datetime import datetime
    w=Workbook(); s=w.active; s.title='Rekap Kapal'; s.append(['Awal periode WIB','Kamera','Kapal / Pelabuhan','Pertamina','Non-Pertamina','Belum terklasifikasi','Total kapal','Status','Sumber','ID sesi'])
    def safe(v): return "'"+v if isinstance(v,str) and v.startswith(('=','+','-','@')) else v
    rows=sorted((e for d in records() for e in group_events(d)),key=lambda e:e['timestamp'],reverse=True)
    for e in rows:
        ts=datetime.fromisoformat(e['timestamp']).astimezone(ZoneInfo('Asia/Jakarta')).strftime('%Y-%m-%d %H:%M:%S')
        s.append([safe(v) for v in [ts,e['camera_name'],e['camera_location'],e['pertamina'],e['non_pertamina'],e['unknown'],e['total'],e['status'],e['mode'],e['run']]])
    s.freeze_panes='A2'; s.auto_filter.ref=s.dimensions; b=io.BytesIO(); w.save(b); response=HttpResponse(b.getvalue(),content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); response['Content-Disposition']='attachment; filename="laporan-kapal-capstone.xlsx"'; return safe_response(response)
