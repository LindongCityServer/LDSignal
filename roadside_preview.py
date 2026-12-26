"""Orthographic inspection of the actual north-facing cubes on a crossarm."""
from PIL import Image,ImageDraw,ImageFont
from roadside import roadside
import json,numpy as np
atlas=np.array(Image.open('RP/textures/blocks/ld_its.png').convert('RGB'))
W,H=1200,800
im=Image.new('RGB',(W,H),'#eef2f4')
d=ImageDraw.Draw(im)
font=ImageFont.truetype('msyhbd.ttc',22)
small=ImageFont.truetype('msyh.ttc',16)
d.text((38,28),'LD SIGNAL   /   1.5.3     路侧设备',font=font,fill='#1b3548')
for i,(k,label) in enumerate(roadside.items()):
    u=400*(i%3)
    v=76+354*(i//3)
    a=np.full((540,752,3),[251,252,252],dtype=np.uint8)
    buf=np.full(a.shape[:2],np.inf)
    y,x=np.indices(buf.shape)
    # Parallel rays from right, above and in front.
    x=(x-376)/36+3.1
    y=(265-y)/36+9.6
    parts=json.load(open('RP/models/blocks/'+k+'.geo.json'))['minecraft:geometry'][0]['bones'][0]['cubes']
    bar={'origin':[-24,6.5,14.5],'size':[48,3,3],'uv':dict.fromkeys(['north','east','up'])}
    for c in [bar]+parts:
        X,Y,Z=c['origin'];w,h,l=c['size']
        for face,rect in c['uv'].items():
            if face=='north':z=Z;U=(x-.4*z-X)/w;V=1-(y-.22*z-Y)/h;light=.95
            elif face=='east':z=(x-X-w)/.4;U=(z-Z)/l;V=1-(y-.22*z-Y)/h;light=.74
            elif face=='up':z=(y-Y-h)/.22;U=(x-.4*z-X)/w;V=1-(z-Z)/l;light=1.04
            else:continue
            hit=(U>=0)&(U<1)&(V>=0)&(V<1)&(z<buf)
            if rect:
                r,s=rect['uv'];p,q=rect['uv_size']
                rgb=atlas[(s+V[hit]*q).astype(int),(r+U[hit]*p).astype(int)]
            else:rgb=np.array([181,195,205])
            a[hit]=np.clip(rgb*light,0,255)
            buf[hit]=z if face=='north' else z[hit]
    im.paste(Image.fromarray(a).resize((376,270),Image.Resampling.LANCZOS),(u+12,v))
    d.text((u+22,v+281),label,font=font,fill='#152d40')
    d.text((u+22,v+313),'lds:'+k,font=small,fill='#43657c')
im.save('roadside-preview.png')
