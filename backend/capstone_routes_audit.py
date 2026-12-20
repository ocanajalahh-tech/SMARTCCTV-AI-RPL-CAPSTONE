from django.urls import path
urlpatterns = []

# TERTIB_CAPSTONE_KAPAL_V1
from core import capstone_kapal_api as _capstone_kapal
urlpatterns = [
    path("api/capstone-kapal/", _capstone_kapal.listing),
    path("api/capstone-kapal/export/", _capstone_kapal.export),
    path("api/capstone-kapal/media/<str:run>/<str:name>/", _capstone_kapal.media),
] + urlpatterns


# LAUTARA_WEATHER_V3
from core import lautara_weather_bridge as _lautara_weather
urlpatterns = [
    path("api/capstone-weather/latest/", _lautara_weather.latest),
    path("api/capstone-weather/history/", _lautara_weather.history),
    path("api/capstone-weather/config/", _lautara_weather.config),
] + urlpatterns

# TERTIB_CAPSTONE_LIVE_REGISTRY_V1
from core import capstone_live_registry_v1 as _tertib_live_v1
urlpatterns = [
    path("api/cameras/", _tertib_live_v1.cameras, name="tertib_live_cameras_v1"),
    path("api/ships/", _tertib_live_v1.ships, name="tertib_live_ships_v1"),
] + urlpatterns

# CAPSTONE_LIVE_2KAPAL_START
from core import capstone_live_2kapal as _capstone_live_2kapal
urlpatterns = [path("api/capstone-live-cameras/", _capstone_live_2kapal.camera_list, name="capstone-live-cameras")] + urlpatterns
# CAPSTONE_LIVE_2KAPAL_END

# CAPSTONE_APD_REPORT_V1
from core import capstone_apd_report as _capstone_apd_report
urlpatterns = [path("api/capstone-apd/", _capstone_apd_report.reports, name="capstone-apd-reports"), path("api/capstone-apd/proof/<str:run>/<str:name>/", _capstone_apd_report.proof, name="capstone-apd-proof")] + urlpatterns
