from django.http import JsonResponse
from django.db import connection
from django.conf import settings
from django.views.decorators.http import require_GET
from pathlib import Path
from urllib.parse import urlencode

OLD = {"camera-162-live":"Haluan", "camera-163-live":"Buritan", "camera-165-live":"Lambung Kiri", "camera-164-live":"Lambung Kanan", "camera-122-live":"Kamera 5", "camera-123-live":"Kamera 6", "camera-121-live":"Kamera 7", "camera-149-live":"Monkey Island 1", "camera-150-live":"Monkey Island 2"}
NEW = {f"patra3001-ch{i:02d}-live": name for i,name in enumerate(("Buritan","Haluan","Lambung Kiri","Lambung Kanan","RPM","Kamera 6","Kamera 7","Monkey Island 1","Monkey Island 2","Monkey Island 3"),1)}

@require_GET
def camera_list(request):
    user=request.user
    if not user.is_authenticated or not user.is_active:
        return JsonResponse({"ok":False,"error":"Login diperlukan"},status=401)
    if user.pk != 4 or user.get_username().casefold() != 'capstone':
        # Preserve previous behaviour for other existing users; no added access.
        from core.views import api_cameras_test4_4225
        return api_cameras_test4_4225(request)
    if connection.vendor != 'sqlite' or Path(settings.DATABASES['default']['NAME']).resolve() != Path('/srv/swatch/backend/db.sqlite3'):
        return JsonResponse({"ok":False,"error":"Database Capstone tidak sesuai"},status=503)
    with connection.cursor() as cur:
        cur.execute('''SELECT DISTINCT c.id,c.ship_id,s.name,c.gateway_stream_key,c.channel
            FROM core_camera c JOIN core_ship s ON s.id=c.ship_id
            JOIN core_usershipaccess a ON a.ship_id=s.id
            WHERE a.user_id=%s AND a.is_active=1 AND c.is_active=1 AND s.is_active=1
            AND s.id IN (2,3) ORDER BY s.id,c.id''', [user.pk])
        rows=cur.fetchall()
    cameras=[]
    for cid,sid,ship,alias,ch in rows:
        names=OLD if sid==2 and ship.casefold()=='patra tunda 3153' else NEW if sid==3 and ship.casefold()=='patra tunda 3001' else {}
        if alias not in names: continue
        name=names[alias]
        code='patra-tunda-3153' if sid==2 else 'patra-tunda-3001'
        viewer='/streams/stream.html?'+urlencode({'src':alias,'mode':'mse','media':'video'})
        stream='/streams/api/stream.mjpeg?'+urlencode({'src':alias})
        snap='/streams/api/frame.jpeg?'+urlencode({'src':alias})
        cameras.append(dict(id=cid,camera_id=cid,cameraId=cid,name=name,camera_name=name,cameraName=name,title=name,label=name,ship=ship,ship_name=ship,shipName=ship,vessel=ship,ship_code=code,shipCode=code,ship_id=sid,shipId=sid,location=ship,position=name,channel=ch,is_active=True,isActive=True,stream_key=alias,live_alias=alias,viewer_url=viewer,viewerUrl=viewer,iframe_url=viewer,stream_url=stream,streamUrl=stream,live_url=stream,thumbnail_url=snap,snapshot_url=snap))
    response=JsonResponse({'ok':True,'capstone_live':True,'count':len(cameras),'cameras':cameras})
    response['Cache-Control']='private, no-store'
    return response
