import numpy as np,cv2
from quality_v61 import cell_image,enhanced,meta_crops,agreed
from field_v6 import normal,valid
from adaptive_v61 import meta_lines
blank=np.full((45,130,3),255,np.uint8)
assert cell_image(blank)[1]
blank[:,0]=0
assert cell_image(blank)[1]
ink=blank.copy();cv2.putText(ink,'12.0',(12,32),cv2.FONT_HERSHEY_SIMPLEX,.8,(0,0,0),2)
assert not cell_image(ink)[1]
assert enhanced(ink).shape[0]>=64
assert agreed('bp',('120/$0',.9),('120/80',.95),('120/90',.95),normal,valid)[0][0]=='120/$0'
assert agreed('bp',('120/$0',.9),('120/80',.95),('120/80',.95),normal,valid)==(('120/80',.95),True)
assert agreed('temp',('345',.9),('345',.95),('345',.95),normal,valid)[0][0]=='345'
a=np.full((400,900,3),255,np.uint8)
for i,(k,v) in enumerate([('NAMA KAPAL','KAPAL DEMO'),('TANGGAL HARI INI','16 JULI 2026'),('LOKASI KAPAL','JAKARTA')]):
    y=35+i*38;cv2.putText(a,k,(20,y),0,.8,(0,0,0),2);cv2.putText(a,': '+v,(330,y),0,.8,(0,0,0),2)
parts=meta_crops(a,10,150,890)
assert len(parts)==3 and all(len(x)==3 for x in parts)
assert meta_lines(['TANGGAL HARI INI: 16 JULI 2026'])=={'date':'16 JULI 2026'}
print('QUALITY V6.1 OK | blank, edge, metadata crop, consensus')
