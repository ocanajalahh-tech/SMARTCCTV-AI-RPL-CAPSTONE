"""Bounded image preprocessing for DCU. No clinical inference or guessed values."""
import cv2
import numpy as np
import re

def cell_image(bgr):
    """Remove only thin residual grid lines hugging crop edges. Keep actual handwriting."""
    a=bgr.copy(); h,w=a.shape[:2]
    if min(h,w)<8:return a,False
    g=cv2.cvtColor(a,cv2.COLOR_BGR2GRAY)
    bg=float(np.percentile(g,90)); threshold=min(210,max(55,bg-35))
    mask=(g<threshold).astype('uint8')
    n,labels,stats,_=cv2.connectedComponentsWithStats(mask,8)
    for i,(x,y,W,H,area) in enumerate(stats[1:],1):
        vertical=H>=.85*h and W<=max(2,round(w*.035)) and (x<=2 or x+W>=w-2)
        horizontal=W>=.85*w and H<=max(2,round(h*.065)) and (y<=2 or y+H>=h-2)
        if vertical or horizontal:a[labels==i]=255;mask[labels==i]=0
    # Leave uncertain or faint marks for OCR; reject only nearly white cells.
    gray=cv2.cvtColor(a,cv2.COLOR_BGR2GRAY)
    blank=bool(bg>=200 and np.count_nonzero(mask)<=2 and np.percentile(gray,1)>=200)
    return a,blank

def enhanced(bgr):
    g=cv2.cvtColor(bgr,cv2.COLOR_BGR2GRAY)
    g=cv2.createCLAHE(clipLimit=1.4,tileGridSize=(4,4)).apply(g)
    scale=max(1.,min(3.,64/max(1,g.shape[0])))
    if scale>1:g=cv2.resize(g,None,fx=scale,fy=scale,interpolation=cv2.INTER_CUBIC)
    g=cv2.copyMakeBorder(g,5,5,5,5,cv2.BORDER_CONSTANT,value=255)
    return cv2.cvtColor(g,cv2.COLOR_GRAY2BGR)

def meta_crops(rgb,x0,y0,x1):
    """Find up to 12 lines above the detected table; no content from the body."""
    a=rgb[:max(0,y0-4),max(0,x0-12):min(rgb.shape[1],x1+12)]
    if a.size==0 or a.shape[0]<12:return []
    g=cv2.cvtColor(a,cv2.COLOR_RGB2GRAY)
    _,b=cv2.threshold(g,0,255,cv2.THRESH_BINARY_INV+cv2.THRESH_OTSU)
    active=np.flatnonzero((b>0).sum(1)>=max(3,round(a.shape[1]*.004)))
    groups=np.split(active,np.where(np.diff(active)>4)[0]+1)
    result=[]
    for s in groups:
        if len(s)<4:continue
        lo=max(0,int(s[0])-2); hi=min(a.shape[0],int(s[-1])+3); H=hi-lo
        if H>max(65,a.shape[1]*.09):continue
        ink=np.flatnonzero((b[lo:hi]>0).any(0))
        if not len(ink):continue
        left=int(ink[0]);right=int(ink[-1])+1
        if right-left<30:continue
        line=a[lo:hi,max(0,left-2):min(a.shape[1],right+2),::-1].copy()
        # Separate label and value at a wide gap, if present. Also read full line.
        parts=[line]
        gaps=np.diff(ink); candidates=np.flatnonzero(gaps>=max(8,.55*H))
        candidates=[i for i in candidates if ink[i]-left>=H and right-ink[i+1]>=H*.6]
        if candidates:
            i=max(candidates,key=lambda i:gaps[i]);split=int((ink[i]+ink[i+1])//2)
            parts.extend([a[lo:hi,max(0,left-2):split,::-1].copy(),a[lo:hi,split:min(a.shape[1],right+2),::-1].copy()])
        result.append(parts)
        if len(result)>=12:break
    return result

def agreed(k,old,a,b,normal,valid):
    """Replace a value only when both models agree on observed text. Flag all changes."""
    av,aq=a;bv,bq=b;ov,oq=old
    av=normal(k,av);bv=normal(k,bv)
    if av and av==bv and min(aq,bq)>=.78 and valid(k,av):
        if av!=normal(k,ov):return (av,min(aq,bq)),True
    return old, bool((av and av!=normal(k,ov)) or (bv and bv!=normal(k,ov)))
