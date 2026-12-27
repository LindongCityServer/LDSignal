import render as R
from render import *
def view(kind,angle):
 faces=[]
 a=np.zeros((820,512,4),np.uint8)
 for k,layer,z in [('box',0,0),(kind,270,16)]:
  parts,tex=model(k,int(k=='box'))
  a[layer:layer+len(tex),:tex.shape[1]]=tex
  for y in ([0] if not z else [-16,0,16]):
   for n,i,f,v,r in parts:
    q=dict(r,uv=[r['uv'][0],r['uv'][1]+layer])
    faces.append((n,i,f,v+np.array([0,y,z]),q))
 R.params=lambda k:((angle,7),None,0,'north',(0,0,1,1),'')
 im,_=render(kind,(faces,a),False,470,600,2)
 return compose(bg(*im.size),im)
page=Image.new('RGB',(1500,860),'white')
ImageDraw.Draw(page).rectangle((0,0,1499,88),fill=navy)
txt(page,(34,43),'XC-01   /   小型控制箱挂装',32,'white')
txt(page,(1468,43),'LD SIGNAL     1.8.23',22,'white',True,'rm')
for i,(kind,angle,title) in enumerate([('pole',38,'普通竖杆   /   正面'),('led_pole',79,'LED 竖杆   /   侧面'),('vms_leg',133,'格构立柱   /   后侧')]):
 x=25+i*490
 page.paste(view(kind,angle),(x,114))
 txt(page,(x,754),title,24)
txt(page,(25,813),'手持小型控制箱，点竖杆的侧面挂装，点顶面落地放置。',21,muted,False)
page.save('mount.png')
page.resize((900,516),Image.Resampling.LANCZOS).save('mount-small.png')
