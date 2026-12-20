"""Register a scanned DCU to the fixed template. Reject uncertain registration."""
import cv2, numpy as np
from PIL import Image
from pathlib import Path
import json
ROOT=Path(__file__).resolve().parent
R=json.loads((ROOT/'roi.json').read_text()); W,H=R['page_width'],R['page_height']; TW,TH=round(W*2),round(H*2)

def grid_ok(rgb):
    g=cv2.cvtColor(rgb,cv2.COLOR_RGB2GRAY)
    _,b=cv2.threshold(g,0,255,cv2.THRESH_BINARY_INV+cv2.THRESH_OTSU)
    # Require both horizontal rows and vertical column boundaries.
    h=[];v=[]
    for y in range(158,444,19):
        yy=round(y*2); band=b[yy-5:yy+6,round(20*2):round(821*2)]
        h.append((band>0).mean(axis=1).max()>.65)
    xs=sorted({20.,821.89}|{r[0] for k,r in R['fields'].items() if k.endswith('10') and len(k)==3})
    for x in xs:
        xx=round(x*2);band=b[round(158*2):round(443*2),xx-5:xx+6]
        v.append((band>0).mean(axis=0).max()>.70)
    return sum(h)>=13 and sum(v)>=len(v)-1

def gray(a):
    return cv2.createCLAHE(clipLimit=2.,tileGridSize=(8,8)).apply(cv2.cvtColor(a,cv2.COLOR_RGB2GRAY))

def align(im):
    cv2.setNumThreads(1)
    im=im.convert('RGB'); a=np.asarray(im)
    # Bounded SIFT computation, preserve original pixels for final resampling.
    scale=min(1.,2200/max(im.size)); small=cv2.resize(a,None,fx=scale,fy=scale,interpolation=cv2.INTER_AREA) if scale<1 else a
    ref=cv2.cvtColor(cv2.imread(str(ROOT/'reference_v4.png')),cv2.COLOR_BGR2RGB)
    mask=np.full((TH,TW),255,np.uint8)
    for x0,y0,x1,y1 in R['fields'].values():
        cv2.rectangle(mask,(round(x0*2)+3,round(y0*2)+3),(round(x1*2)-3,round(y1*2)-3),0,-1)
    mask[round(570*2):,:]=0 # ignore synthetic footer
    sift=cv2.SIFT_create(nfeatures=5000,contrastThreshold=.015)
    kr,dr=sift.detectAndCompute(gray(ref),mask);ks,ds=sift.detectAndCompute(gray(small),None)
    if ds is None or dr is None: raise ValueError('Scan tidak cukup jelas untuk mengenali template DCU.')
    pairs=cv2.BFMatcher(cv2.NORM_L2).knnMatch(dr,ds,k=2)
    good=[m for p in pairs if len(p)==2 for m,n in [p] if m.distance<.73*n.distance]
    if len(good)<15: raise ValueError('Template DCU tidak dikenali. Pindai ulang dengan seluruh tabel terlihat.')
    src=np.float32([ks[m.trainIdx].pt for m in good]);dst=np.float32([kr[m.queryIdx].pt for m in good])
    # Image to reference coordinates.
    M,inliers=cv2.findHomography(src,dst,cv2.RANSAC,3.0,maxIters=4000,confidence=.995)
    if M is None or inliers is None: raise ValueError('Koreksi perspektif tidak berhasil.')
    keep=inliers.ravel().astype(bool); q=dst[keep]
    if len(q)<15 or len(q)/len(good)<.40 or np.ptp(q[:,0])<TW*.45 or np.ptp(q[:,1])<TH*.35:
        raise ValueError('Kecocokan template kurang kuat. Pastikan seluruh halaman DCU terlihat.')
    # Reject extreme or mirrored perspective and missing page/table.
    inverse=np.linalg.inv(M); corners=np.float32([[[0,0],[TW-1,0],[TW-1,TH-1],[0,TH-1]]])
    quad=cv2.perspectiveTransform(corners,inverse)[0]; sh,sw=small.shape[:2]
    if not np.isfinite(quad).all() or not cv2.isContourConvex(quad) or cv2.contourArea(quad,oriented=True)<=0 or cv2.contourArea(quad)<.18*sw*sh or (quad[:,0]<-.10*sw).any() or (quad[:,0]>1.10*sw).any() or (quad[:,1]<-.10*sh).any() or (quad[:,1]>1.10*sh).any():
        raise ValueError('Sudut halaman tidak lengkap atau perspektif terlalu ekstrem.')
    # Use actual resize dimensions, not rounded scale.
    M=user@example.invalid([small.shape[1]/a.shape[1],small.shape[0]/a.shape[0],1.])
    out=cv2.warpPerspective(a,M,(TW,TH),flags=cv2.INTER_CUBIC,borderMode=cv2.BORDER_CONSTANT,borderValue=(255,255,255))
    if not grid_ok(out): raise ValueError('Garis tabel belum sejajar setelah koreksi. Pindai ulang dokumen.')
    return Image.fromarray(out)
