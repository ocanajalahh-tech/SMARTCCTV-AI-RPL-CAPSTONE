"""Conservative format checks, not clinical interpretation or automatic diagnosis."""
import re, math
NUMERIC={'weight','temp','spo2','bp','time'}
def normal(k,v):
    v=str(v or '').strip()
    if k=='time':
        m=re.fullmatch(r'([0-9]{1,2})[:.]([0-9]{2})',v)
        if m and int(m[1])<24 and int(m[2])<60:return f'{int(m[1]):02d}:{m[2]}'
    return v

def valid(k,v):
    v=normal(k,v)
    if not v or v=='-':return False
    if k not in NUMERIC:return True
    if k=='time':return bool(re.fullmatch(r'(?:[01][0-9]|2[0-3]):[0-5][0-9]',v))
    if k=='bp':return bool(re.fullmatch(r'[0-9]{2,3}/[0-9]{2,3}',v))
    if not re.fullmatch(r'[0-9]+(?:[.,][0-9]+)?',v):return False
    n=float(v.replace(',','.'))
    # Broad OCR plausibility checks only; values outside are NOT silently modified.
    return {'weight':1<=n<=500,'temp':20<=n<=50,'spo2':10<=n<=100}[k]

def flag_result(result,normalize=False):
    review={(int(x['row']),x['field']):x for x in result.get('review',[])}
    for i,row in enumerate(result['rows'],1):
        for k,v in row.items():
            if normalize and k=='time':row[k]=normal(k,v)
            if not row[k] or (k in NUMERIC and not valid(k,row[k])):
                review.setdefault((i,k),{'row':i,'field':k,'score':0.0})
    result['review']=list(review.values());return result

def variant(bgr):
    import cv2
    g=cv2.cvtColor(bgr,cv2.COLOR_BGR2GRAY)
    # Keep gray levels, punctuation and faint strokes; no aggressive binarization.
    g=cv2.createCLAHE(clipLimit=1.5,tileGridSize=(4,4)).apply(g)
    if g.shape[0]<48:
        scale=min(3.,48/g.shape[0]);g=cv2.resize(g,None,fx=scale,fy=scale,interpolation=cv2.INTER_CUBIC)
    return cv2.cvtColor(g,cv2.COLOR_GRAY2BGR)

def choose(k,old,a,b):
    """Only replace invalid/empty numeric candidate if both new OCR outputs agree.
    Disagreement remains reviewable; never manufacture a digit or decimal point."""
    ov,oq=old;av,aq=a;bv,bq=b
    av=normal(k,av);bv=normal(k,bv)
    if av and av==bv and min(aq,bq)>=.75 and valid(k,av) and not valid(k,ov):
        return (av,min(aq,bq)),True
    return old, bool(av!=bv or (av and normal(k,ov)!=av) or (bv and normal(k,ov)!=bv))
