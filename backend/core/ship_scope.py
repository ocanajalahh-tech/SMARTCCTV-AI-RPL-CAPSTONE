import json
import re
import threading
from pathlib import Path

from django.http import HttpResponseForbidden
from django.urls import resolve, Resolver404

_STATE = threading.local()
_PATCHED = False

ACCESS_PATH = Path("/etc/swatch/user_ship_access.json")
ROLES_PATH = Path("/etc/swatch/camera_roles.json")


def _norm(s):
    return " ".join(str(s or "").strip().lower().replace("_", " ").replace("-", " ").split())


def set_current_request(request):
    _STATE.request = request


def clear_current_request():
    if hasattr(_STATE, "request"):
        delattr(_STATE, "request")


def get_current_user():
    req = getattr(_STATE, "request", None)
    if not req:
        return None
    return getattr(req, "user", None)


def _load_access():
    try:
        return json.loads(ACCESS_PATH.read_text(encoding="utf-8"))
    except Exception:
        return {"admins": ["PTKHSSE"], "users": {}}


def _load_roles():
    try:
        data = json.loads(ROLES_PATH.read_text(encoding="utf-8"))
        return data.get("cameras", [])
    except Exception:
        return []


def is_global_admin(user):
    if not user or not getattr(user, "is_authenticated", False):
        return False

    username = getattr(user, "username", "")
    access = _load_access()
    admins = set(access.get("admins", []))

    return bool(
        getattr(user, "is_superuser", False)
        or username in admins
        or username == "PTKHSSE"
    )


def _db_allowed_ship_names(user):
    """
    Sumber utama akses kapal user: tabel core.UserShipAccess.
    JSON /etc/swatch/user_ship_access.json hanya fallback.
    """
    if not user or not getattr(user, "is_authenticated", False):
        return []

    try:
        from django.apps import apps

        UserShipAccess = apps.get_model("core", "UserShipAccess")

        qs = UserShipAccess._base_manager.select_related("ship").filter(user=user)

        field_names = {f.name for f in UserShipAccess._meta.fields}
        if "is_active" in field_names:
            qs = qs.filter(is_active=True)

        ships = []
        for row in qs:
            ship_obj = getattr(row, "ship", None)
            name = getattr(ship_obj, "name", None)
            if name and name not in ships:
                ships.append(name)

        return ships

    except Exception as e:
        try:
            print("[ship_scope][DB_ALLOWED_SHIPS_ERROR]", type(e).__name__, str(e), flush=True)
        except Exception:
            pass
        return []


def _db_allowed_camera_ids_for_ships(ships):
    """
    Ambil camera id dari DB berdasarkan nama kapal.
    Pakai _base_manager supaya tidak kena recursive scoped manager.
    """
    if not ships:
        return set()

    try:
        from django.apps import apps
        from django.db.models import Q

        Camera = apps.get_model("core", "Camera")
        field_names = {f.name for f in Camera._meta.fields}

        q = Q()

        if "ship" in field_names:
            # Kalau Camera.ship adalah FK ke Ship.
            try:
                rel = Camera._meta.get_field("ship").related_model
                if rel:
                    q |= Q(ship__name__in=ships)
                else:
                    q |= Q(ship__in=ships)
            except Exception:
                q |= Q(ship__in=ships)

        if "ship_name" in field_names:
            q |= Q(ship_name__in=ships)

        if "name" in field_names:
            for ship in ships:
                q |= Q(name__icontains=ship.replace("Kapal ", ""))

        if not q:
            return set()

        qs = Camera._base_manager.filter(q)

        if "is_active" in field_names:
            qs = qs.filter(is_active=True)

        return set(qs.values_list("id", flat=True))

    except Exception as e:
        try:
            print("[ship_scope][DB_CAMERA_IDS_ERROR]", type(e).__name__, str(e), flush=True)
        except Exception:
            pass
        return set()

def allowed_ship_names(user):
    if not user or not getattr(user, "is_authenticated", False):
        return []

    if is_global_admin(user):
        return ["__ALL__"]

    # Utama: database UserShipAccess.
    db_ships = _db_allowed_ship_names(user)
    if db_ships:
        return db_ships

    # Fallback lama: JSON file.
    access = _load_access()
    item = access.get("users", {}).get(getattr(user, "username", ""), {})
    ships = item.get("ships", [])

    if isinstance(ships, str):
        ships = [ships]

    return ships


def allowed_camera_ids(user):
    if is_global_admin(user):
        return None

    ships = allowed_ship_names(user)
    if not ships:
        return set()

    # Utama: database Camera berdasarkan UserShipAccess.
    db_ids = _db_allowed_camera_ids_for_ships(ships)
    if db_ids:
        return db_ids

    # Fallback lama: camera_roles.json.
    wanted = {_norm(x) for x in ships}
    ids = set()

    for cam in _load_roles():
        cid = cam.get("id")
        ship = cam.get("ship", "")
        name = cam.get("name", "")
        text = _norm(f"{ship} {name}")

        matched = False

        for w in wanted:
            if not w:
                continue

            if _norm(ship) == w or w in text:
                matched = True
                break

        if matched:
            try:
                ids.add(int(cid))
            except Exception:
                pass

    return ids


def user_can_access_camera_id(user, camera_id):
    if is_global_admin(user):
        return True

    try:
        camera_id = int(camera_id)
    except Exception:
        return True

    return camera_id in allowed_camera_ids(user)


def _ship_aliases(value):
    """
    Bikin beberapa bentuk nama kapal supaya:
    - PATRA-TUNDA-3002 cocok dengan Kapal Patra Tunda 3002
    - TRANSKO-DARA-3217 cocok dengan Kapal Transkodara 3217
    - PORT cocok dengan Port / Port Balikpapan
    """
    raw = str(value or "").strip().lower()

    # Normalisasi umum.
    basic = _norm(raw)

    # Compact: buang spasi, underscore, dash.
    compact = re.sub(r"[^a-z0-9]+", "", raw)

    aliases = set()
    if basic:
        aliases.add(basic)
    if compact:
        aliases.add(compact)

    # Buang prefix umum.
    words = basic.split()
    for prefix in ["kapal", "ship", "vessel"]:
        if words and words[0] == prefix:
            no_prefix = " ".join(words[1:])
            if no_prefix:
                aliases.add(no_prefix)
                aliases.add(re.sub(r"[^a-z0-9]+", "", no_prefix))

    # Khusus port: jangan sampai "Port" jadi kosong.
    if basic.startswith("port "):
        no_prefix = basic.replace("port ", "", 1).strip()
        if no_prefix:
            aliases.add(no_prefix)
            aliases.add(re.sub(r"[^a-z0-9]+", "", no_prefix))

    # Alias typo/naming umum.
    expanded = set()
    for a in aliases:
        expanded.add(a)
        expanded.add(a.replace("transko dara", "transkodara"))
        expanded.add(a.replace("transkodara", "transko dara"))
        expanded.add(a.replace("leomarine", "leomariner"))
        expanded.add(a.replace("leo marine", "leo mariner"))
        expanded.add(a.replace("leomariner", "leomarine"))
        expanded.add(a.replace("leo mariner", "leo marine"))

    return {x for x in expanded if x}


def user_can_access_ship_text(user, ship_text):
    if is_global_admin(user):
        return True

    requested_aliases = _ship_aliases(ship_text)
    ships = allowed_ship_names(user)

    if not ships:
        return False

    for allowed_ship in ships:
        allowed_aliases = _ship_aliases(allowed_ship)

        # Cocok exact alias.
        if requested_aliases & allowed_aliases:
            return True

        # Cocok substring antar alias, contoh:
        # "patra tunda 3002" vs "kapal patra tunda 3002"
        for r in requested_aliases:
            for a in allowed_aliases:
                if r and a and (r in a or a in r):
                    return True

    return False


def canonical_ship_for_user(user, ship_text):
    """
    Ubah query frontend seperti PATRA-TUNDA-3153 menjadi nama kapal resmi
    yang dimiliki user, misalnya Kapal Patra Tunda 3153.
    """
    if is_global_admin(user):
        return ship_text

    requested_aliases = _ship_aliases(ship_text)
    ships = allowed_ship_names(user)

    for allowed_ship in ships:
        allowed_aliases = _ship_aliases(allowed_ship)

        if requested_aliases & allowed_aliases:
            return allowed_ship

        for r in requested_aliases:
            for a in allowed_aliases:
                if r and a and (r in a or a in r):
                    return allowed_ship

    return ship_text

def _patch_model_manager(model):
    manager = getattr(model, "objects", None)
    if manager is None:
        return

    if getattr(manager, "_ship_scope_patched", False):
        return

    original_get_queryset = manager.get_queryset
    model_name = model.__name__.lower()

    def scoped_get_queryset():
        qs = original_get_queryset()

        user = get_current_user()

        if not user or not getattr(user, "is_authenticated", False):
            return qs

        if is_global_admin(user):
            return qs

        camera_ids = allowed_camera_ids(user)

        if camera_ids is None:
            return qs

        if not camera_ids:
            return qs.none()

        field_names = {f.name for f in model._meta.fields}

        # Tabel kamera langsung.
        if model_name == "camera":
            return qs.filter(id__in=camera_ids)

        # Tabel yang punya FK camera.
        if "camera" in field_names:
            return qs.filter(camera_id__in=camera_ids)

        # Tabel yang punya kolom camera_id biasa.
        if "camera_id" in field_names:
            return qs.filter(camera_id__in=camera_ids)

        # Fallback untuk tabel yang punya field ship.
        if "ship" in field_names:
            ships = allowed_ship_names(user)
            return qs.filter(ship__in=ships)

        return qs

    manager.get_queryset = scoped_get_queryset
    manager._ship_scope_patched = True


def apply_ship_scope_patches():
    global _PATCHED

    if _PATCHED:
        return

    try:
        from django.apps import apps

        SKIP_MODELS = {
            "usershipaccess",
        }

        for model in apps.get_models():
            app_label = getattr(model._meta, "app_label", "")

            # Fokus ke app project sendiri, jangan ganggu auth/session/admin.
            if app_label not in {"core"}:
                continue

            field_names = {f.name for f in model._meta.fields}
            model_name = model.__name__.lower()

            # Jangan scope model permission/mapping user, karena bisa bikin dashboard/live/report kosong.
            if model_name in SKIP_MODELS:
                continue

            if (
                model_name == "camera"
                or "camera" in field_names
                or "camera_id" in field_names
                or "ship" in field_names
            ):
                _patch_model_manager(model)

        _PATCHED = True
    except Exception as e:
        print("[ship_scope] failed to patch managers:", e)


class ShipScopeMiddleware:
    """
    Batasi user kapal/port supaya hanya bisa lihat data miliknya.
    Admin PTKHSSE/superuser tetap bypass semua filter.
    """

    def __init__(self, get_response):
        self.get_response = get_response
        apply_ship_scope_patches()

    def __call__(self, request):
        set_current_request(request)

        try:
            user = getattr(request, "user", None)

            if (
                user
                and getattr(user, "is_authenticated", False)
                and not is_global_admin(user)
                and request.path_info.startswith("/admin")
            ):
                return HttpResponseForbidden("Akses admin hanya untuk PTKHSSE.")

            if user and getattr(user, "is_authenticated", False) and not is_global_admin(user):
                # Block akses langsung berdasarkan camera id di URL.
                try:
                    match = resolve(request.path_info)
                    for key, value in match.kwargs.items():
                        lk = str(key).lower()
                        if lk in {"camera_id", "camera", "cam_id"}:
                            if not user_can_access_camera_id(user, value):
                                return HttpResponseForbidden("Akses kamera ini tidak diizinkan untuk user ini.")

                        # Beberapa route sering pakai pk/id untuk detail kamera/live view.
                        if lk in {"pk", "id"} and any(x in request.path_info.lower() for x in ["camera", "live", "stream", "detector", "report"]):
                            if not user_can_access_camera_id(user, value):
                                return HttpResponseForbidden("Akses data ini tidak diizinkan untuk user ini.")
                except Resolver404:
                    pass
                except Exception:
                    pass

                # Block manipulasi query string ship/camera.
                for key in ["camera_id", "camera", "cam_id"]:
                    value = request.GET.get(key)
                    if value and not user_can_access_camera_id(user, value):
                        return HttpResponseForbidden("Akses kamera ini tidak diizinkan untuk user ini.")

                # Untuk user kapal/port:
                # - kalau user cuma punya 1 kapal, ship kosong dipaksa ke kapal itu.
                # - kalau user punya >1 kapal, jangan dipaksa ke kapal pertama.
                #   Biarkan frontend memilih ship, atau endpoint menampilkan semua kamera/event yang boleh diakses.
                own_ships = allowed_ship_names(user)
                is_restricted_api = (
                    request.path_info.startswith("/api/cameras")
                    or request.path_info.startswith("/api/events")
                    or request.path_info.startswith("/api/detections-summary")
                    or request.path_info.startswith("/api/dashboard")
                    or request.path_info.startswith("/api/reports")
                    or request.path_info.startswith("/api/laporan")
                )

                if is_restricted_api and own_ships and own_ships != ["__ALL__"]:
                    q = request.GET.copy()

                    # Cari ship value yang dikirim frontend.
                    sent_key = None
                    sent_value = None
                    for key in ["ship", "kapal", "vessel", "port"]:
                        value = request.GET.get(key)
                        if value:
                            sent_key = key
                            sent_value = value
                            break

                    if sent_value:
                        # Kalau frontend minta kapal tertentu, pastikan kapal itu termasuk akses user.
                        if not user_can_access_ship_text(user, sent_value):
                            try:
                                print(
                                    "[ship_scope][FORBIDDEN_SHIP]",
                                    "username=", getattr(user, "username", None),
                                    "path=", request.path_info,
                                    "param=", sent_key,
                                    "value=", sent_value,
                                    "allowed_ships=", allowed_ship_names(user),
                                    "allowed_camera_ids=", sorted(allowed_camera_ids(user) or []),
                                    flush=True,
                                )
                            except Exception as e:
                                print("[ship_scope][FORBIDDEN_SHIP_LOG_ERROR]", e, flush=True)

                            return HttpResponseForbidden("Akses kapal/port ini tidak diizinkan untuk user ini.")

                        canonical = canonical_ship_for_user(user, sent_value)
                        if canonical:
                            q["ship"] = canonical
                            request.GET = q

                    else:
                        # Kalau ship kosong:
                        # - single ship user: paksa ke kapal sendiri agar dashboard/live tidak kosong.
                        # - multi ship user: jangan paksa ke ship pertama, biarkan view pakai allowed_camera_ids.
                        if len(own_ships) == 1:
                            q["ship"] = own_ships[0]
                            request.GET = q

            response = self.get_response(request)
            return response

        finally:
            clear_current_request()
