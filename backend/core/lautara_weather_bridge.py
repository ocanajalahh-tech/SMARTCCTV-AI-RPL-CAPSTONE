import json
from pathlib import Path
from urllib.request import Request, build_opener, ProxyHandler, HTTPRedirectHandler
from urllib.error import HTTPError, URLError
from django.http import JsonResponse
from django.views.decorators.http import require_GET
CONF=Path('/etc/lautara-capstone-weather/config.json')
class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*a,**kw): return None
OPENER=build_opener(ProxyHandler({}),NoRedirect())
def response(data,status=200):
    r=JsonResponse(data,status=status,json_dumps_params={'ensure_ascii':False});r['Cache-Control']='private, no-store';return r
def access(request):
    u=getattr(request,'user',None)
    if not u or not getattr(u,'is_authenticated',False) or not getattr(u,'is_active',True):return None,response({'error':'authentication_required'},401)
    try:
        c=json.loads(CONF.read_text());names={str(u.get_username()).casefold(),str(getattr(u,'email','')).casefold()}-{''}
        if not names.intersection(c['allowed']):return None,response({'error':'forbidden'},403)
        return c,None
    except (OSError,ValueError,KeyError,TypeError):return None,response({'error':'weather_configuration_unavailable'},503)
def proxy(request,path):
    c,err=access(request)
    if err is not None:return err
    try:
        req=Request('http://192.0.2.10:18288'+path,headers={'Authorization':'Bearer '+c['token'],'Accept':'application/json'})
        with OPENER.open(req,timeout=8) as upstream:
            raw=upstream.read(2_000_001)
            if len(raw)>2_000_000:raise ValueError('oversize')
            return response(json.loads(raw))
    except HTTPError as e:return response({'error':'no_weather_data' if e.code==404 else 'weather_upstream_unavailable'},404 if e.code==404 else 503)
    except (OSError,URLError,ValueError):return response({'error':'weather_upstream_unavailable'},503)
@require_GET
def latest(request):return proxy(request,'/latest')
@require_GET
def history(request):
    p=request.GET.get('period','24h')
    if p not in ('24h','7d','30d'):return response({'error':'invalid_period'},400)
    return proxy(request,'/history?period='+p)
@require_GET
def config(request):
    c,err=access(request)
    if err is not None:return err
    return response({'latitude':c['latitude'],'longitude':c['longitude']})
