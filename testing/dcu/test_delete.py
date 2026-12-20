"""Local isolated integration test. Uses only temporary SQLite and synthetic rows."""
import os, sys, json, uuid, tempfile, types, importlib.util, logging
from pathlib import Path
from django.conf import settings
from django.urls import path
from django.http import JsonResponse
K=Path(__file__).resolve().parent
def csrf_fail(request,reason=""):return JsonResponse({"ok":False},status=403)
with tempfile.TemporaryDirectory() as td:
    settings.configure(SECRET_KEY='REDACTED',ROOT_URLCONF=__name__,ALLOWED_HOSTS=['testserver'],DATABASES={'default':{'ENGINE':'django.db.backends.sqlite3','NAME':str(Path(td)/'test.sqlite3')}},MIDDLEWARE=['django.middleware.csrf.CsrfViewMiddleware'],USE_TZ=True,USE_I18N=False,CSRF_FAILURE_VIEW="__main__.csrf_fail")
    import django;django.setup();logging.disable(logging.CRITICAL)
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
    sys.modules[spec.name]=module
    sp=importlib.util.spec_from_file_location('core.capstone_dcu_sources_v94',K/'capstone_dcu_sources_v94.py');source=importlib.util.module_from_spec(sp);sp.loader.exec_module(source);sys.modules[sp.name]=source
    ds=importlib.util.spec_from_file_location("core.capstone_dcu_delete_v95",K/"capstone_dcu_delete_v95.py");delete=importlib.util.module_from_spec(ds);ds.loader.exec_module(delete)
    urlpatterns=[path('records/',module.records),path('records/<str:report_id>/',source.detail),path('delete/<str:report_id>/',delete.delete),path('save/',source.save),path('file/<str:report_id>/',source.download)]
    connection.ensure_connection();connection.connection.executescript((K/'schema_v7_test.sql').read_text()+(K/'schema.sql').read_text())
    c=Client(enforce_csrf_checks=True);assert c.get('/records/').status_code==403
    h={'HTTP_X_TEST_USER':'4'};g=c.get('/records/',**h);assert g.status_code==200;csrf=g.json()['csrf']
    payload={'confirmed':True,'request_key':str(uuid.uuid4()),'metadata':{'ship':'Kapal Dummy','date':'2026-07-16','location':'Demo','pic':'DO NOT STORE','nakhoda':'DO NOT STORE'},'source_name':'demo.pdf','rows':[{'name':'Dummy A','temp':'36,5','bp':'120/80','time':'07:40','paraf':'DO NOT STORE'},{'name':'Dummy B'}]}
    from django.core.files.uploadedfile import SimpleUploadedFile
    filebytes=b'%PDF-1.4\nsynthetic byte identity test\n%%EOF'
    def post(d,token=True,data=filebytes):return c.post('/save/',{'payload':json.dumps(d),'file':SimpleUploadedFile('demo.pdf',data,content_type='application/pdf')},**h,**({'HTTP_X_CSRFTOKEN':csrf} if token else {}))
    assert post(payload,False).status_code==403
    assert post(dict(payload,confirmed=False)).status_code==400
    assert post(payload,data=b'invalid').status_code==400
    a=post(payload);assert a.status_code==201,a.content;rid=a.json()['id'];assert post(payload).json()['id']==rid
    assert post(payload,data=filebytes+b'changed').status_code==409
    x=c.get('/records/'+rid+'/',**h).json();assert len(x['rows'])==2 and x['source']['size']==len(filebytes)
    d=c.get('/file/'+rid+'/',**h);assert d.content==filebytes and d['Content-Disposition']=='attachment; filename="demo.pdf"'
    assert c.get('/file/'+rid+'/').status_code==403
    legacy=dict(payload,request_key=str(uuid.uuid4()));old=c.post('/records/',json.dumps(legacy),content_type='application/json',**h,HTTP_X_CSRFTOKEN=csrf).json()['id'];assert c.get('/records/'+old+'/',**h).json()['source'] is None;assert c.get('/file/'+old+'/',**h).status_code==404
    with connection.cursor() as q:q.execute('UPDATE capstone_dcu_report_v7 SET owner_id=9 WHERE id=%s',[rid])
    assert c.get('/file/'+rid+'/',**h).status_code==404
    url='/delete/'+rid+'/'
    assert c.get(url,**h).status_code==405
    assert c.post(url,**h).status_code==403
    assert c.post(url,**h,HTTP_X_CSRFTOKEN=csrf).status_code==404
    with connection.cursor() as q:
        for t,col,n in [('capstone_dcu_report_v7','id',1),('capstone_dcu_row_v7','report_id',2),('capstone_dcu_source_v94','report_id',1)]:
            q.execute(f'SELECT COUNT(*) FROM {t} WHERE {col}=%s',[rid]);assert q.fetchone()[0]==n
        q.execute('UPDATE capstone_dcu_report_v7 SET owner_id=4 WHERE id=%s',[rid])
        q.execute("CREATE TRIGGER fail_delete BEFORE DELETE ON capstone_dcu_report_v7 BEGIN SELECT RAISE(ABORT,'test'); END")
    assert c.post(url,**h,HTTP_X_CSRFTOKEN=csrf).status_code==503
    assert c.get('/file/'+rid+'/',**h).content==filebytes
    assert len(c.get('/records/'+rid+'/',**h).json()['rows'])==2
    with connection.cursor() as q:q.execute('DROP TRIGGER fail_delete')
    assert c.post(url,**h,HTTP_X_CSRFTOKEN=csrf).json()['id']==rid
    assert c.get('/file/'+rid+'/',**h).status_code==404
    assert c.get('/records/'+rid+'/',**h).status_code==404
    with connection.cursor() as q:
        for t,col in [('capstone_dcu_report_v7','id'),('capstone_dcu_row_v7','report_id'),('capstone_dcu_source_v94','report_id')]:
            q.execute(f'SELECT COUNT(*) FROM {t} WHERE {col}=%s',[rid]);assert q.fetchone()[0]==0
    assert c.get('/records/'+old+'/',**h).status_code==200
    assert c.post(url,**h,HTTP_X_CSRFTOKEN=csrf).status_code==404
    assert c.post('/delete/'+old+'/',**h,HTTP_X_CSRFTOKEN=csrf).status_code==200
    connection.close()
print('TEST V9.5 OK: delete with CSRF, owner scope, transaction rollback, legacy, no orphan rows, unrelated report preserved')
