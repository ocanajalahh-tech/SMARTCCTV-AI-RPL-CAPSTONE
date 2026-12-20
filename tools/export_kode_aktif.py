#!/usr/bin/env python3
"""Ekspor lampiran kode Capstone aktif; tidak mengubah aplikasi/server."""
from pathlib import Path
import os, sys, zipfile, subprocess, json, hashlib, time
import re, ipaddress

def sanitize(text):
    text=text.replace('/home/bs000851','/home/capstone').replace('bs000851','capstone')
    text=re.sub(r'(?i)\b(?:s-watch\.my\.id|cctvptkregion3\.my\.id|skripsi\.tertib\.my\.id)\b','private.example.invalid',text)
    text=re.sub(r'(?i)\b((?:rtsp|rtsps|http|https)://)[^\s\'\"<>/@]+:[^\s\'\"<>/@]+@',r'\1REDACTED:REDACTED@',text)
    def ip(m):
        try:
            a=ipaddress.ip_address(m.group())
            if a.is_loopback or a.is_unspecified:return m.group()
            return '192.0.2.10'
        except ValueError:return m.group()
    text=re.sub(r'(?<![\w.])(?:\d{1,3}\.){3}\d{1,3}(?![\w.])',ip,text)
    text=re.sub(r'(?i)(\b(?:password|passwd|secret_key|api_key|access_token|bot_token|client_secret)\s*[=:]\s*)([\'\"])([^\'\"\n]+)(\2)',lambda m:m[1]+m[2]+'REDACTED'+m[4],text)
    text=re.sub(r'(?i)\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b','user@example.invalid',text)
    return text

B=Path('/srv/swatch/backend'); F=Path('/srv/swatch/frontend'); H=Path.home(); D=H/'capstone-dcu-v1'; A=H/'capstone-apd-v1'; K=H/'capstone-kapal-v1'
def check(*args):return subprocess.check_output(args,text=True).strip()
if os.geteuid()==0:sys.exit('Jalankan sebagai user Capstone, tanpa sudo.')
pid=int(check('systemctl','show','swatch-tertib-web.service','-p','MainPID','--value'))
if pid<=0 or (Path('/proc')/str(pid)/'cwd').resolve()!=B:sys.exit('STOP: backend Capstone tidak cocok')
if (Path('/proc')/str(pid)).stat().st_uid!=os.getuid():sys.exit('STOP: user backend berbeda')
for svc in ('swatch-backend.service','swatch-migrated-backend.service'):
    other=int(check('systemctl','show',svc,'-p','MainPID','--value') or '0')
    if other and (Path('/proc')/str(other)/'cwd').resolve()==B:sys.exit('STOP: backend digunakan layanan lain')
files={}; missing=[]; redacted=[]
def add(p,d,required=True):
    if not p.is_file():
        if required:missing.append(d)
        return
    if p.resolve()!=p or p.suffix.lower() not in ('.py','.js','.css','.html','.json','.sql','.txt','.sh') or p.stat().st_size>5_000_000:raise SystemExit('STOP: path/tipe/ukuran tidak aman: '+d)
    raw=p.read_text(encoding='utf-8');clean=sanitize(raw)
    if clean!=raw:redacted.append(d)
    files[d]=clean
html=(F/'index.html').read_text();add(F/'index.html','frontend/index.html')
for rel in sorted(set(re.findall(r'/assets/[A-Za-z0-9_.-]+[.](?:js|css)\b',html))):
    add(F/rel.lstrip('/'),'frontend/'+rel.lstrip('/'))
for rel in ('auth/login.js','auth/auth.css','login/index.html','logout/index.html','assets/tertib-weather-v4-page.js','assets/tertib-weather-v4-page.css'):
    add(F/rel,'frontend/'+rel)
for rel in ['core/capstone_apd_report.py', 'core/capstone_kapal_api.py', 'core/capstone_live_registry_v1.py', 'core/capstone_live_2kapal.py', 'core/lautara_weather_bridge.py', 'core/models.py', 'core/ship_scope.py', 'requirements.txt', 'latihan1/urls.py', 'core/capstone_dcu_preview.py', 'core/capstone_dcu_records_v7.py', 'core/capstone_dcu_sources_v94.py', 'core/capstone_dcu_delete_v95.py']:
    add(B/rel,'backend/'+rel)
for name,folder in [('tertib_apd_helm_wearpack_v3.py','apd'),('tertib_dashboard_ai_2kapal_v2.py','kapal')]:add(A/name,'sistem-cerdas/'+folder+'/'+name)
for root,folder in [(A,'apd'),(K/'model','kapal')]:add(root/'requirements.txt','sistem-cerdas/'+folder+'/requirements.txt',False)
for n in ('engine.py','adaptive_v61.py','quality_v61.py','field_v6.py','align_v4.py','engine_v4.py','roi.json'):
    add(D/'web_preview'/n,'sistem-cerdas/dcu/web_preview/'+n)
for folder,name,dest in [('database_v7','schema.sql','database/schema_dcu_v7.sql'),('report_v94','schema.sql','database/schema_dcu_sources_v94.sql')]:add(D/folder/name,dest)
if (F/'index.html').read_text()!=html:sys.exit('STOP: frontend berubah selama ekspor, ulangi.')
if missing:sys.exit('STOP: file wajib tidak ditemukan: '+', '.join(missing))
manifest={'scope':'Capstone code attachment only','files':{n:hashlib.sha256(v.encode()).hexdigest() for n,v in files.items()},'sanitized':redacted,'note':'Penyaringan otomatis tidak menjamin bebas rahasia. Review manual sebelum GitHub. Bukan paket deployment; model, setting privat, database, dokumen, dan aset biner tidak disertakan.'}
name=H/('SMARTCCTV_AI_CAPSTONE_KODE_AKTIF_'+time.strftime('%Y%m%d_%H%M%S')+'.zip')
fd=os.open(name,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600)
with os.fdopen(fd,'wb') as f, zipfile.ZipFile(f,'w',zipfile.ZIP_DEFLATED) as z:
    for n,v in sorted(files.items()):z.writestr('SMARTCCTV_AI_CAPSTONE/'+n,v)
    z.writestr('SMARTCCTV_AI_CAPSTONE/MANIFEST.json',json.dumps(manifest,indent=2))
with zipfile.ZipFile(name) as z:assert z.testzip() is None
print('ZIP KODE AKTIF:',name,'|',len(files),'file |',name.stat().st_size,'bytes')
print('Review manual sebelum upload, terutama alamat internal, token dan konfigurasi.')
