"""Delete a single confirmed Capstone report, its rows and original attachment."""
import re
from django.db import connection, transaction, DatabaseError
from django.views.decorators.csrf import csrf_protect
from django.views.decorators.http import require_POST
from .capstone_dcu_preview import guard, reply, err
from .capstone_dcu_records_v7 import R, D
from .capstone_dcu_sources_v94 import S

@csrf_protect
@require_POST
def delete(request, report_id):
    deny=guard(request)
    if deny is not None:return deny
    if not re.fullmatch(r'[a-f0-9]{32}',report_id):return err('Laporan tidak ditemukan.',404)
    owner=request.user.pk
    try:
        with transaction.atomic():
            with connection.cursor() as c:
                # Scope every deletion to the owner; children first even if FK enforcement is off.
                for table in (S,D):
                    c.execute(f'DELETE FROM {table} WHERE report_id IN (SELECT id FROM {R} WHERE id=%s AND owner_id=%s)',[report_id,owner])
                c.execute(f'DELETE FROM {R} WHERE id=%s AND owner_id=%s',[report_id,owner])
                if c.rowcount!=1:return err('Laporan tidak ditemukan atau sudah dihapus.',404)
        return reply({'ok':True,'id':report_id})
    except DatabaseError:return err('Gagal menghapus laporan. Tidak ada perubahan yang disimpan.',503)
