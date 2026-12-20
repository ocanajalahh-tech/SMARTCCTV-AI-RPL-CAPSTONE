import argparse, json, random, shutil, zipfile
from pathlib import Path
import fitz
from PIL import Image
import yaml

p = argparse.ArgumentParser()
p.add_argument('--zip', required=True, type=Path)
p.add_argument('--out', required=True, type=Path)
p.add_argument('--repo', type=Path)
p.add_argument('--weights', type=Path)
p.add_argument('--mode', choices=['pilot','full'], default='pilot')
p.add_argument('--prepare-only', action='store_true')
a = p.parse_args()
out=a.out.resolve()
if out.exists(): raise SystemExit('STOP: output already exists; use a new output directory')
if shutil.disk_usage(out.parent).free < 20*1024**3: raise SystemExit('STOP: less than 20 GiB free')
with zipfile.ZipFile(a.zip) as z:
    ref=[x for x in z.namelist() if x.endswith('/04_REFERENSI/ground_truth_cells.jsonl')]
    assert len(ref)==1, ref
    prefix=ref[0].split('04_REFERENSI/')[0]
    gt=[json.loads(l) for l in z.read(ref[0]).splitlines() if l.strip()]
    roi=json.loads(z.read(prefix+'04_REFERENSI/roi_pdf_points.json'))
    fields=roi['fields']
    assert len(fields)==170 and len(gt)==1000 and len({x['form_id'] for x in gt})==1000
    groups={s:sorted([x for x in gt if x['split']==s],key=lambda x:x['form_id']) for s in ('train','validation','test')}
    assert [len(groups[s]) for s in groups]==[700,150,150]
    names=set(z.namelist())
    for s,rows in groups.items():
        for r in rows:
            assert set(r['cells'])==set(fields)
            assert prefix+f'03_PDF_TULISAN_TANGAN/{s}/{r["form_id"]}.pdf' in names
            assert prefix+f'02_PDF_DIGITAL/{s}/{r["form_id"]}.pdf' in names
    out.mkdir(mode=0o700)
    counts={}
    for s,limit in [('train',20 if a.mode=='pilot' else 700),('validation',5 if a.mode=='pilot' else 150)]:
        rows=random.Random(42).sample(groups[s],limit)
        dest=out/'crops'/s; dest.mkdir(parents=True)
        with (out/f'{s}.txt').open('w',encoding='utf-8') as labels:
            count=0
            for r in rows:
                f=r['form_id']
                pdf=prefix+f'03_PDF_TULISAN_TANGAN/{s}/{f}.pdf'
                with fitz.open(stream=z.read(pdf),filetype='pdf') as doc:
                    assert len(doc)==1
                    page=doc[0]; assert not page.get_text().strip()
                    assert abs(page.rect.width-roi['page_width'])<1 and abs(page.rect.height-roi['page_height'])<1
                    pix=page.get_pixmap(matrix=fitz.Matrix(2,2),alpha=False)
                    image=Image.frombytes('RGB',(pix.width,pix.height),pix.samples)
                    for k,rect in fields.items():
                        label=str(r['cells'][k]).strip()
                        assert label and len(label)<=25 and not any(c in label for c in '\t\r\n')
                        x0,y0,x1,y1=rect
                        # Remove table borders, not text. Source PDFs have aligned pages.
                        clip=tuple(round(x*2) for x in (x0+1.0,y0+1.0,x1-1.0,y1-1.0))
                        path=dest/f'{f}_{k}.png'; image.crop(clip).save(path)
                        labels.write(f'{path.relative_to(out).as_posix()}\t{label}\n'); count+=1
                if len(rows)<=20 or count%(170*25)==0: print(s,f,count,flush=True)
            counts[s]=count
    (out/'summary.json').write_text(json.dumps({'mode':a.mode,'crops':counts,'test_forms_reserved':150},indent=2))
print('PREPARATION OK',counts,flush=True)
if a.prepare_only: raise SystemExit(0)
assert a.repo and a.weights and a.weights.is_file()
repo=a.repo.resolve(); config=repo/'configs/rec/PP-OCRv5/multi_language/latin_PP-OCRv5_mobile_rec.yml'
c=yaml.safe_load(config.read_text())
g=c['Global']; g.update(use_gpu=False,distributed=False,epoch_num=1 if a.mode=='pilot' else 3,save_epoch_step=1,print_batch_step=10,eval_batch_step=[0,400 if a.mode=='pilot' else 2000],pretrained_model=str(a.weights.resolve()),checkpoints=None,save_model_dir=str(out/'checkpoints'),use_visualdl=False)
c['Optimizer']['lr'].update(learning_rate=0.0001,warmup_epoch=0)
for group,split in [('Train','train'),('Eval','validation')]:
    ds=c[group]['dataset']; ds.update(data_dir=str(out),label_file_list=[str(out/f'{split}.txt')]); c[group]['loader']['num_workers']=0
c['Train']['loader']['batch_size_per_card']=8
c['Train']['sampler'].update(first_bs=8,fix_bs=True,scales=[[320,48]])
# Do not concatenate labels or apply more distortion to already degraded synthetic cells.
c['Train']['dataset']['transforms']=[x for x in c['Train']['dataset']['transforms'] if 'RecConAug' not in x and 'RecAug' not in x]
# The dataset's ext_data function is only invoked if a transform asks for extra data.
(out/'config.yml').write_text(yaml.safe_dump(c,sort_keys=False),encoding='utf-8')
print('CONFIG OK',out/'config.yml')
