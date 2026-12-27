from pathlib import Path
import numpy as np,json,math,re,io,zipfile
from PIL import Image,ImageDraw,ImageFont,ImageFilter
import cv2
cv2.setNumThreads(1)
root=Path(__file__).resolve().parents[2]
out=Path(__file__).resolve().parent
class Source:
 def __init__(self,name):self.path=root/name
 def read(self,k):return (self.path/k).read_bytes()
bp,rp=Source('BP'),Source('RP')
names=dict(re.findall(r'^tile.lds:(\w+).name=LD Signal · XC-01 · (.*)$',rp.read('texts/zh_CN.lang').decode(),re.M))
names={k:v.strip() for k,v in names.items()}
keys='box large_box round left through right uturn bike bike_left tram ped timer screen ped_column ped_button solar rail_signal rail_base pole arm_x its_camera its_dome its_flash its_lidar its_radar its_rsu vms led_pole led_arm led_tile road_stud etc_bend vms_truss vms_leg ped_base'.split()
assert set(keys)==set(names)
def get(j,k):return json.loads(j.read(k))
def unit(a):return a/np.linalg.norm(a)
def rot(v,obj):
 if 'rotation' not in obj:return v
 x,y,z=np.radians(obj['rotation']);p=np.array(obj['pivot'])
 for i,t in enumerate([x,y,z]):
  a,b=(i+1)%3,(i+2)%3
  c,s=math.cos(t),math.sin(t);M=np.eye(3)
  M[a,a]=M[b,b]=c;M[a,b]=-s;M[b,a]=s;v=(v-p)@M.T+p
 return v
# Top left, top right and bottom left of each texture from the outside.
F={'north':[(0,1,0),(1,1,0),(0,0,0)],'south':[(1,1,1),(0,1,1),(1,0,1)],'east':[(1,1,0),(1,1,1),(1,0,0)],'west':[(0,1,1),(0,1,0),(0,0,1)],'up':[(0,1,1),(1,1,1),(0,1,0)],'down':[(0,0,0),(1,0,0),(0,0,1)]}
def model(k,variant=0):
 g=get(rp,'models/blocks/'+k+'.geo.json')['minecraft:geometry'][variant]
 tex=get(bp,'blocks/'+k+'.json')['minecraft:block']['components']['minecraft:material_instances']['*']['texture']
 atlas=np.asarray(Image.open(io.BytesIO(rp.read('textures/blocks/'+tex+'.png'))).convert('RGBA'))
 faces=[]
 for bone in g['bones']:
  n=bone['name']
  if n not in ['body','lamp3','stop','left','cart','tower','panel','face0','face1','face2','face3'] and not re.fullmatch('f[0123]_(left|through|right)3',n) and not re.fullmatch('t[acdfg]3|u[bcfg]3',n):continue
  for i,c in enumerate(bone.get('cubes',[])):
   for f,r in c['uv'].items():
    v=rot(rot(np.array(F[f])*c['size']+c['origin'],c),bone)
    faces.append((n,i,f,v,r))
 return faces,atlas
def params(k):
 # overall view, detail view, target cube and face, normalized crop and caption
 if k=='etc_bend':return (60,14),(79,8),1,'east',(0,0,1,1),'斜肩接口'
 if k=='vms_leg':return (36,-14),(26,-19),0,'north',(-.22,-5,1.22,7),'承托板和柱身斜撑'
 if k=='vms_truss':return (27,17),(17,5),1,'north',(.21,-3,.79,4),'中弦挂屏位'
 a=(50,11);b=(88,1);i=0;f='east';box=(0,.235,1,.37);label='灯壳侧面'
 if k=='ped':box=(0,.22,1,.49)
 if k in ('timer','screen'):box=(0,.21,1,.60);label='外框侧面'
 if k in ('box','large_box'):return (156,10),(180,0),-1,'south',(0,0,1,1),'背面微型铭牌'
 if k=='ped_base':return (36,14),(160,9),0,'south',(0,0,1,1),'底座背面'
 if k=='ped_column':return (28,10),(166,4),0,'south',(0,.54,1,.86),'立柱背面'
 if k=='ped_button':return (42,13),(86,2),0,'east',(0,.11,1,.91),'按钮盒侧面  /  竖排'
 if k=='solar':return (142,13),(176,3),17,'south',(0,0,1,1),'底座后门'
 if k.startswith('rail'):return (25,7),(176,2),13 if k=='rail_signal' else 20,'south',(0,0,.4,1),'交叉警示板背面' if k=='rail_signal' else '杆件无标识'
 if k=='rail_base':return (28,7),(177,0),20,'south',(0,0,1,1),'灯杆及警示牌  /  无标识'
 if k=='pole':return (145,14),(165,3),0,'south',(0,.21,1,.74),'竖杆背面  /  无标识'
 if k=='arm_x':return (154,18),(172,6),0,'south',(.26,0,.74,1),'横臂背面  /  无标识'
 if k=='its_camera':return (44,15),(82,4),0,'east',(0,0,1,1),'镜头机身侧面'
 if k.startswith('its_'):
  if k in ('its_rsu','its_radar','its_flash'):return (46,12),(83,3),0,'east',(0,.12,1,.86),'外壳侧面'
  if k in ('its_dome','its_lidar'):return (41,-12 if k=='its_dome' else 13),((204,-14) if k=='its_dome' else (161,14)),0,'south',(.19,0,.81,1),'上盖后沿'
  return (30,12),(174,19),0,'south',(0,.13,1,.85),'机身背部散热板'
 if k=='vms':return (25,-30),(0,-82),0,'down',(0,0,1,1),'屏幕底边'
 if k=='led_arm':return (26,15),(6,4),0,'north',(.25,0,.85,1),'灯带中段  /  无标识'
 if k=='led_pole':return (24,12),(7,3),0,'north',(0,.18,1,.90),'灯带中段  /  无标识'
 if k in ('road_stud','led_tile'):return (25,42),(0,78),0,'up',(.20,.20,.74,.74),'表面中央  /  熄灯星标'
 return a,b,i,f,box,label
def render(k,model,detail,w,h,ss=2):
 W,H=w*ss,h*ss
 a,b,idx,side,box,label=params(k)
 az,el=np.radians(b if detail else a)
 eye=np.array([np.sin(az)*np.cos(el),np.sin(el),-np.cos(az)*np.cos(el)])
 right=np.array([np.cos(az),0,np.sin(az)])
 down=np.cross(eye,right)
 mat=np.array([right,down,eye]).T
 faces,tex=model
 allp=np.vstack([np.vstack([v,v[1]+v[2]-v[0]]) for _,_,_,v,_ in faces])@mat
 if idx==-1:idx=max(i for n,i,f,v,r in faces if n=='body')
 t=next(v for n,i,f,v,r in faces if n in ('body','cart') and i==idx and f==side)
 uv0=t[0];du=t[1]-uv0;dv=t[2]-uv0
 x0,y0,x1,y1=box
 focus=np.array([uv0+x*du+y*dv for x in (x0,x1) for y in (y0,y1)])@mat
 pts=(focus if detail else allp)[:,:2]
 lo=pts.min(axis=0);hi=pts.max(axis=0)
 scale=min(W/max(hi[0]-lo[0],.01),H/max(hi[1]-lo[1],.01))*(.82 if detail else .86)
 offset=np.array([W/2,H/2])-(lo+hi)*.5*scale
 pix=np.zeros((H,W,4),np.uint8);dep=np.full((H,W),-1e5,np.float32)
 mask=np.zeros((H,W),np.uint8);hits=0
 for n,i,f,v,r in faces:
  p=v@mat
  normal=np.cross(v[1]-v[0],v[2]-v[0])
  if normal@eye<1e-8:continue
  p[:,:2]=p[:,:2]*scale+offset
  A,B,C=p;B=B-A;C=C-A
  D=B[0]*C[1]-B[1]*C[0]
  vs=np.array([*p,A+B+C])
  x,y=np.maximum([0,0],np.floor(vs[:,:2].min(axis=0))).astype(int)
  X,Y=np.minimum([W,H],np.ceil(vs[:,:2].max(axis=0))).astype(int)
  if X<=x or Y<=y:continue
  sx=np.arange(x,X,dtype='f')[None,:]+.5-A[0];sy=np.arange(y,Y,dtype='f')[:,None]+.5-A[1]
  u=(sx*C[1]-sy*C[0])/D;v0=(sy*B[0]-sx*B[1])/D
  z=A[2]+u*B[2]+v0*C[2]
  target=i==idx and f==side and n in ('cart','body')
  inside=(u>=0)&(u<1)&(v0>=0)&(v0<1)
  if target:hits=int(inside.sum())
  yy,xx=np.where(inside&(z>dep[y:Y,x:X]))
  if not len(yy):continue
  U,V=r['uv'];tw,th=r['uv_size']
  rgb=tex[np.clip((V+v0[yy,xx]*th).astype(int),0,tex.shape[0]-1),np.clip((U+u[yy,xx]*tw).astype(int),0,tex.shape[1]-1)]
  ok=rgb[:,3]>127;yy=yy[ok];xx=xx[ok];rgb=rgb[ok]
  light=.62+.38*max(0,unit(normal)@unit(eye-.55*right-.75*down))
  if target:light=max(light,.96)
  rgb[:,:3]=np.clip(rgb[:,:3]*light+1,0,255)
  pix[y+yy,x+xx]=rgb;dep[y+yy,x+xx]=z[yy,xx];mask[y+yy,x+xx]=int(target)
 # Local contact shading from adjacent depth samples, never overprint glyphs.
 shade=np.zeros_like(dep)
 for dx,dy in [(1,0),(0,1),(-1,0),(0,-1)]:
  d=np.roll(dep,(dy*ss*6,dx*ss*6),(0,1))-dep
  shade+=np.where((d>10*ss/scale)&(d<200*ss/scale),.13,0).astype('f')
 shade=cv2.GaussianBlur(shade,(0,0),ss*3)
 pix[:,:,:3]=(pix[:,:,:3]*(1-shade[:,:,None])).astype('uint8')
 im=Image.fromarray(pix).resize((w,h),Image.Resampling.LANCZOS)
 return im,mask.sum()/max(hits,1)
from functools import lru_cache
@lru_cache(None)
def font(sz,b=True):
 return ImageFont.truetype('msyhbd.ttc' if b else 'msyh.ttc',sz)
navy='#122f48';red='#c43e30';muted='#466077'
def txt(im,xy,t,sz,c=navy,b=True,anchor='lm'):
 ImageDraw.Draw(im).text(xy,t,font=font(sz,b),fill=c,anchor=anchor)
def bg(w,h,dark=False):
 a=np.linspace([222,230,234],[247,249,250],h,dtype=np.uint8)
 return Image.fromarray(np.tile(a[:,None,:],(1,w,1)))
def compose(panel,im):
 alpha=im.getchannel('A')
 shadow=alpha.filter(ImageFilter.GaussianBlur(16)).point(lambda n:n*.15)
 panel.paste('#1d3548',(7,16,7+im.width,16+im.height),shadow)
 panel.paste(im,(0,0),alpha)
 return panel
flags={}
def sheet(k,num):
 m=model(k)
 page=Image.new('RGB',(1560,920),'white');p=ImageDraw.Draw(page)
 p.rectangle((0,0,1559,118),fill=navy)
 p.rectangle((49,38,55,82),fill='#ee5544')
 txt(page,(76,56),names[k].split(' · ')[0],38,'white')
 txt(page,(1507,56),'北辰交通   XC-01    /    LD SIGNAL     1.8.23       •       %02d   /   35'%num,23,'#c5d5df',True,'rm')
 for j,(left,w) in enumerate([(49,654),(724,787)]):
  h=626
  im,visible=render(k,m,j,w,h,2)
  panel=compose(bg(w,h),im)
  if j and k in flags:
   _,_,index,face,_,_=params(k)
   r=next(r for n,i,f,v,r in m[0] if n in ('body','cart') and i==index and f==face)
   x,y=r['uv'];u,v=r['uv_size']
   raw=Image.fromarray(m[1][y:y+v,x:x+u,:3])
   scale=min(136//u,78//v)
   raw=raw.resize((u*scale,v*scale),Image.Resampling.NEAREST)
   ImageDraw.Draw(panel).rectangle((w-172,h-129,w-14,h-14),fill='white',outline='#bec9cf')
   txt(panel,(w-93,h-111),'原始贴图',16,muted,True,'mm')
   panel.paste(raw,(w-93-raw.width//2,h-62-raw.height//2))
  page.paste(panel,(left,149))
  txt(page,(left,817),('01    整机外观' if not j else '02    '+params(k)[5]),25)
  if not j:txt(page,(left,868),'lds:'+k,20,muted,False)
  else:txt(page,(left,868),flags.get(k,'按模型原始贴图与遮挡关系渲染'),20,red if k in flags else muted,False)
 return page
if __name__=='__main__':
 import sys
 for k in sys.argv[1:] or keys:
  n=keys.index(k)+1
  sheet(k,n).save(out/('%02d_%s.png'%(n,k)),compress_level=4)
