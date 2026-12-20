"""Local camera IDs are used for RBAC; go2rtc uses the source aliases."""
from django.http import JsonResponse
from django.views.decorators.http import require_GET
from core.models import Camera, Ship, UserShipAccess
from core import views

CAMERAS = {2: (121, 'Anjungan'), 3: (122, 'RPM Kiri'), 4: (123, 'RPM Kanan'), 5: (149, 'Monkey Island Depan'), 6: (150, 'Monkey Island Belakang'), 7: (162, 'Haluan'), 8: (163, 'Buritan'), 9: (164, 'Lambung Kanan'), 10: (165, 'Lambung Kiri')}
SHIP_ID = 2
SHIP_NAME = 'Patra Tunda 3153'
SHIP_CODE = 'patra-tunda-3153'

def response(data, status=200):
    r = JsonResponse(data, status=status)
    r['Cache-Control'] = 'private, no-store'
    return r

def target(user):
    return bool(getattr(user, 'is_authenticated', False) and user.pk == 4 and str(user.get_username()).casefold() == 'capstone')

def authorized(user):
    return (target(user) and user.is_active and
        Ship._base_manager.filter(pk=SHIP_ID, name=SHIP_NAME, is_active=True).exists() and
        UserShipAccess._base_manager.filter(user_id=user.pk, ship_id=SHIP_ID, is_active=True, role__in=('viewer','ship_admin')).exists())

def rows():
    return Camera._base_manager.filter(pk__in=CAMERAS, ship_id=SHIP_ID, is_active=True).order_by('pk')

def norm(value):
    import re
    return re.sub(r'[^a-z0-9]+','',str(value or '').lower())

@require_GET
def ships(request):
    user=request.user
    if not target(user):
        return views.api_ships(request)
    if not authorized(user):
        return response({'ok':True,'ships':[],'fleet_admin':False})
    return response({'ok':True,'fleet_admin':False,'ships':[{'id':SHIP_ID,'code':SHIP_CODE,'name':SHIP_NAME}] if rows().exists() else []})

@require_GET
def cameras(request):
    user=request.user
    if not target(user):
        return views.api_cameras_test4_4225(request)
    if not authorized(user):
        return response({'ok':True,'count':0,'cameras':[]})
    requested=next((request.GET.get(k) for k in ('ship','kapal','vessel') if request.GET.get(k)), '')
    if norm(requested) not in ('','all','semua','allships','semuakapal','2','patratunda3153','kapalpatratunda3153'):
        return response({'ok':True,'count':0,'cameras':[]})
    data=[]
    for cam in rows():
        source,name=CAMERAS[cam.pk]
        alias=f'camera-{source}-live'
        # Existing dedicated go2rtc proxy; no raw RTSP URL is returned.
        mjpeg=f'/streams/api/stream.mjpeg?src={alias}'
        viewer=f'/streams/stream.html?src={alias}&mode=mse&media=video'
        snapshot=f'/streams/api/frame.jpeg?src={alias}&w=960'
        item={'id':cam.pk,'camera_id':cam.pk,'cameraId':cam.pk,'source_id':source,
              'name':name,'camera_name':name,'cameraName':name,'title':name,'label':name,'position':name,'location':name,
              'ship':SHIP_NAME,'ship_name':SHIP_NAME,'shipName':SHIP_NAME,'vessel':SHIP_NAME,'vessel_name':SHIP_NAME,
              'ship_code':SHIP_CODE,'shipCode':SHIP_CODE,'ship_code_normalized':'PATRA-TUNDA-3153','shipCodeNormalized':'PATRA-TUNDA-3153',
              'ship_id':SHIP_ID,'shipId':SHIP_ID,'kapal_id':SHIP_ID,'kapalId':SHIP_ID,
              'channel':getattr(cam,'channel','') or '', 'status':'UNKNOWN','live':True,'is_active':True,'isActive':True,
              'stream_key':alias,'live_alias':alias,'gateway_stream_key':alias,
              'stream_info':{'provider':'go2rtc','enabled':True,'stream_key':alias,'live_alias':alias,'stream_format':'mjpeg','live_url':mjpeg,'viewer_url':viewer,'snapshot_url':snapshot}}
        for key in ('stream_url','streamUrl','mjpeg_url','mjpegUrl','live_url','liveUrl','video_url','videoUrl'):
            item[key]=mjpeg
        for key in ('viewer_url','viewerUrl','iframe_url','iframeUrl','go2rtc_url','go2rtcUrl'):
            item[key]=viewer
        for key in ('snapshot_url','snapshotUrl','thumbnail_url','thumbnailUrl','live_frame_url','liveFrameUrl'):
            item[key]=snapshot
        data.append(item)
    return response({'ok':True,'source':'capstone-local-registry','stream_mode':'go2rtc-capstone-local-map','count':len(data),'cameras':data})
