"""Membuat twibbon-foreground.png dari template original.
Jalankan dari folder paket:  python3 tools/make_foreground.py
Butuh: numpy, scipy, opencv-python, pillow.
Lubang foto = HANYA area putih interior lingkaran (flood-fill dari pusat), bukan lingkaran penuh.
"""
import numpy as np, cv2
from PIL import Image
from scipy import ndimage as ndi
src8 = np.array(Image.open('source/template-original-2048.png').convert('RGB'))
src = src8.astype(np.float32)
H,W,_=src.shape
CX,CY,RIN=1023.5,936.4,557.0
yy,xx=np.mgrid[0:H,0:W]
d=np.hypot(xx-CX,yy-CY)

# --- node centres (4 titik hijau pada ring): blob hijau yang tersisa setelah erosi tebal ring
green=(abs(src[:,:,0]-46)<12)&(abs(src[:,:,1]-123)<12)&(abs(src[:,:,2]-83)<12)
g=cv2.erode(green.astype(np.uint8),cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(35,35)))
n,lab,stats,cent=cv2.connectedComponentsWithStats(g)
nodes=[(c[0],c[1]) for i,c in enumerate(cent) if i>0 and stats[i,4]>20 and 400<c[0]<1700 and 450<c[1]<1450]
print('nodes',nodes)
# radius node+halo (diukur dari zoom: hijau ~24, halo luar ~29.5) -> ukur otomatis
for (nx,ny) in nodes:
    ring=np.hypot(xx-nx,yy-ny)
    gm=green&(ring<40)
    print('node',round(nx,1),round(ny,1),'green r~',np.sqrt(gm.sum()/np.pi))

# --- interior putih murni
white=(src.min(axis=2)>=250)&(d<=RIN+2)
lab,_=ndi.label(white)
interior=lab==lab[940,1024]
# kembalikan halo putih node
HALO_R=31.0
for (nx,ny) in nodes:
    interior&=~(np.hypot(xx-nx,yy-ny)<=HALO_R)
# buang taji tipis (celah sempit dekat sayap pita) dengan opening, lalu ambil komponen pusat
k=cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(9,9))
op=cv2.morphologyEx(interior.astype(np.uint8),cv2.MORPH_OPEN,k).astype(bool)
lab2,_=ndi.label(op); interior=lab2==lab2[940,1024]
# rekonstruksi ringan: kembalikan tepi asli yang bersebelahan (dilate 4, AND mask putih)
rec=ndi.binary_dilation(interior,iterations=5)&white
for (nx,ny) in nodes: rec&=~(np.hypot(xx-nx,yy-ny)<=HALO_R)
# hanya piksel rec yang terhubung ke interior dan tidak membentuk taji: pakai interior hasil opening saja + 5px rekonstruksi
interior=rec&ndi.binary_dilation(interior,iterations=5)
lab3,_=ndi.label(interior); interior=lab3==lab3[940,1024]
print('interior px',interior.sum())

# --- alpha tepi: unmix terhadap putih
solid=~ndi.binary_dilation(interior,iterations=4)
_,idx=ndi.distance_transform_edt(~solid,return_indices=True)
F=src[idx[0],idx[1]]           # warna latar-depan terdekat (di luar pita)
band=ndi.binary_dilation(interior,iterations=3)&~interior
c=src
D=255-F; Dn=(D**2).sum(axis=2)
alpha=np.ones((H,W),np.float32)
a=((255-c)*D).sum(axis=2)/np.maximum(Dn,1)
ok=band&(Dn>40**2)
alpha[ok]=np.clip(a[ok],0,1)
alpha[interior]=0
# potong sisa piksel 'hampir putih' sangat tipis di band yang alpha-nya <0.04
alpha[(alpha<0.04)&band]=0
out=src.copy()
m=ok&(alpha<1)&(alpha>0)
out[m]=F[m]
rgba=np.dstack([np.clip(out,0,255),alpha*255]).round().astype(np.uint8)
Image.fromarray(rgba,'RGBA').save('twibbon-foreground.png',optimize=True)
print('transparent',(rgba[:,:,3]==0).sum(),'partial',((rgba[:,:,3]>0)&(rgba[:,:,3]<255)).sum())
