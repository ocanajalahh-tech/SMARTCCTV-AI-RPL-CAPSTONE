"""CAPSTONE_DCU_ENGINE_V5. Compatible with preview API and UI V3."""
import json,sys,os
from pathlib import Path
from adaptive_v61 import read_excel,read_digital,read_scan
ROOT=Path(__file__).resolve().parent
MODEL=ROOT.parent/'models/DCU_PILOT_V1_INFERENCE'
def _parse(path,kind):
    from PIL import Image,ImageOps
    Image.MAX_IMAGE_PIXELS=24_000_000
    if kind=='xlsx':return read_excel(path)
    if kind=='pdf':
        import pymupdf as fitz
        with fitz.open(stream=path.read_bytes(),filetype='pdf') as d:
            if d.needs_pass or len(d)!=1:raise ValueError('Gunakan PDF satu halaman tanpa kata sandi; pisahkan dokumen beberapa halaman.')
            p=d[0]
            if min(p.rect.width,p.rect.height)<50 or max(p.rect.width,p.rect.height)>14400:raise ValueError('Ukuran halaman tidak didukung.')
            # Native text extraction only for pages without embedded raster images, to avoid a stale OCR text layer on scans.
            if not p.get_images() and len(p.get_text().strip())>20 and not p.rotation:
                result=read_digital(p)
                if result:return result
            scale=min(3.,2200/max(p.rect.width,p.rect.height));pix=p.get_pixmap(matrix=fitz.Matrix(scale,scale),alpha=False,colorspace=fitz.csRGB)
            im=Image.frombytes('RGB',(pix.width,pix.height),pix.samples)
            return read_scan(im,MODEL,(path,kind))
    if kind!='image':raise ValueError('Format tidak didukung.')
    with Image.open(path) as im:
        if im.format not in ('JPEG','PNG') or im.width*im.height>24_000_000:raise ValueError('Gunakan JPG/PNG dengan resolusi wajar.')
        return read_scan(ImageOps.exif_transpose(im),MODEL,(path,kind))
def parse(path,kind):
    from field_v6 import flag_result
    result=_parse(path,kind)
    # Digital/Excel retain original text. Scan time separator may be normalized.
    return flag_result(result,normalize=kind=='image' or 'OCR' in result.get('method',''))
def main():
    job=Path(sys.argv[1]);kind=sys.argv[2];src=job/'upload'
    try:result=parse(src,kind)
    except ValueError as e:result={'ok':False,'error':str(e)[:200]}
    except Exception:result={'ok':False,'error':'Engine gagal membaca dokumen. Coba scan lebih jelas atau hubungi administrator.'}
    finally:src.unlink(missing_ok=True)
    tmp=job/'result.tmp';tmp.write_text(json.dumps(result,ensure_ascii=False));os.replace(tmp,job/'result.json')
if __name__=='__main__':main()
