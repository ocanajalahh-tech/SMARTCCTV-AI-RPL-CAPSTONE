"""Local isolated integration test. Uses only temporary SQLite and synthetic rows."""
import os, sys, json, uuid, tempfile, types, importlib.util
from pathlib import Path
from django.conf import settings
from django.urls import path
from django.http import JsonResponse
K=Path(__file__).resolve().parent
def csrf_fail(request,reason=""):return JsonResponse({"ok":False},status=403)
with tempfile.TemporaryDirectory() as td:
    settings.configure(SECRET_KEY='REDACTED',ROOT_URLCONF=__name__,ALLOWED_HOSTS=['testserver'],DATABASES={'default':{'ENGINE':'django.db.backends.sqlite3','NAME':str(Path(td)/'test.sqlite3')}},MIDDLEWARE=['django.middleware.csrf.CsrfViewMiddleware'],USE_TZ=True,USE_I18N=False,CSRF_FAILURE_VIEW="__main__.csrf_fail")
    import django;django.setup()
    from django.db import connection
    from django.test import Client
    # Emulate only the already existing Capstone guard for this isolated database.
    pkg=types.ModuleType('core');pkg.__path__=[];sys.modules['core']=pkg
    preview=types.ModuleType('core.capstone_dcu_preview')
    def reply(d,status=200):
        r=JsonResponse(d,status=status);r['Cache-Control']='private, no-store';return r
    def err(m,s):return reply({'ok':False,'error':m},s)
    def guard(req):
        if req.headers.get('X-Test-User')!='4':return err('unauthorized',403)
        req.user=types.SimpleNamespace(pk=4)
    preview.guard=guard;preview.reply=reply;preview.err=err;sys.modules[preview.__name__]=preview
    spec=importlib.util.spec_from_file_location('core.capstone_dcu_records_v7',K/'capstone_dcu_records_v7.py');module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
    urlpatterns=[path('records/',module.records),path('records/<str:report_id>/',module.detail)]
    connection.ensure_connection();connection.connection.executescript((K/'schema.sql').read_text())
    c=Client(enforce_csrf_checks=True);assert c.get('/records/').status_code==403
    h={'HTTP_X_TEST_USER':'4'};g=c.get('/records/',**h);assert g.status_code==200;csrf=g.json()['csrf']
    payload={'confirmed':True,'request_key':str(uuid.uuid4()),'metadata':{'ship':'Kapal Dummy','date':'2026-07-16','location':'Demo','pic':'DO NOT STORE','nakhoda':'DO NOT STORE'},'source_name':'demo.pdf','rows':[{'name':'Dummy A','temp':'36,5','bp':'120/80','time':'07:40','paraf':'DO NOT STORE'},{'name':'Dummy B'}]}
    def post(d,token=True):return c.post('/records/',json.dumps(d),content_type='application/json',**h,**({'HTTP_X_CSRFTOKEN':csrf} if token else {}))
    assert post(payload,False).status_code==403
    assert post(dict(payload,confirmed=False)).status_code==400
    bad=dict(payload,metadata={**payload['metadata'],'date':'2026-02-30'});assert post(bad).status_code==400
    bad=dict(payload,rows=[{'name':'Dummy','bp':'120/$0'}]);assert post(bad).status_code==400
    a=post(payload);assert a.status_code==201,a.content;rid=a.json()['id'];assert post(payload).json()['id']==rid
    assert post(dict(payload,source_name='different.pdf')).status_code==409
    ls=c.get('/records/',**h).json()['reports'];assert len(ls)==1 and ls[0]['count']==2
    x=c.get('/records/'+rid+'/',**h).json();assert len(x['rows'])==2 and x['rows'][1]['temp']=='' and 'DO NOT STORE' not in json.dumps(x)
    assert c.get('/records/'+rid+'/').status_code==403
    with connection.cursor() as q:q.execute('UPDATE capstone_dcu_report_v7 SET owner_id=9 WHERE id=%s',[rid]);assert c.get('/records/'+rid+'/',**h).status_code==404
    connection.close()
print('TEST RECORDS OK: CSRF, auth simulation, date, atomic save, duplicate, list, detail, owner isolation, excluded fields')
