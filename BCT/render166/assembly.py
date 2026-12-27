import render as R
from render import *
from copy import deepcopy
if (out/'prior.zip').exists():
 with zipfile.ZipFile(out/'prior.zip') as prior:
  previous=zipfile.ZipFile(io.BytesIO(zipfile.ZipFile(io.BytesIO(prior.read('LD-Signal.mcaddon'))).read('LD-Signal-RP.mcpack')))
def assembly(big,screen=True,rear=False,old=False,joint=False):
 width=13 if big else 7
 items=[]
 for x in (0,width-1):
  for y in range(5):items.append(('vms_leg' if big and not old else 'pole',x,y,0,0))
  if not big:items.append(('etc_bend',x,5,0,90 if x else -90))
 if big:
  for x in range(width):
   for y in (5,6):items.append(('vms_truss',x,y,0,0))
 else:
  for x in range(1,width-1):items.append(('arm_x',x,5,0,0))
 if screen:
  for x in range(2,width-2):
   for y in ([5,6] if big else [5]):items.append(('vms',x,y,-1,0))
 faces=[];atlas=np.zeros((600,512,4),dtype=np.uint8);offsets={};top=0
 for k,x,y,z,angle in items:
  if joint and (x>1 or y<3):continue
  if old:
   active=R.rp;R.rp=previous
   parts,tex=model(k);R.rp=active
  else:parts,tex=model(k)
  if k=='arm_x':offsets[k]=offsets['pole']
  if k not in offsets:
   if k=='vms':
    patch=Image.new('RGBA',((1590 if big else 660),180),'#0d1117')
    msg='前方施工  请减速慢行' if big else 'ETC 专用'
    dd=ImageDraw.Draw(patch)
    dd.text((patch.width//2,patch.height//2-3),msg,font=font(119,False),anchor='mm',fill='#fc4934' if big else '#ffd699')
    tile=patch.resize((144*(width-4),144*(2 if big else 1)),Image.Resampling.NEAREST)
    atlas=np.pad(atlas,((0,350),(0,1050),(0,0)))
    atlas[620:620+tile.height,:tile.width]=np.array(tile)
   atlas[top:top+len(tex),:tex.shape[1]]=tex
   offsets[k]=top;top+=len(tex)
  for n,i,f,v,r in parts:
   r=deepcopy(r);r['uv'][1]+=offsets[k]
   if k=='vms' and i==0 and f=='north':
    r={'uv':[144*(x-2),620+144*((6 if big else 5)-y)],'uv_size':[144,144]}
   if angle:v=rot(v,{'rotation':[0,angle,0],'pivot':[0,0,0]})
   faces.append((n,i,f,v+np.array([x,y,z])*16,r))
 R.params=lambda k:((32 if joint else 157 if rear else 22,-22 if joint else -13 if big else 10),(0,0),0,'north',(0,0,1,1),'')
 im,_=render('gantry',(faces,atlas),0,680 if joint else 854 if big else 574,540 if joint else 480 if not rear else 416,2)
 return im
if __name__=='__main__':
 page=Image.new('RGB',(1520,1220),'white')
 ImageDraw.Draw(page).rectangle((0,0,1519,94),fill=navy)
 txt(page,(36,46),'北辰交通    /    龙门架拼装',35,'white')
 txt(page,(1480,46),'XC-01    /    LD SIGNAL     1.8.23',24,'white',True,'rm')
 for big,x,title,sub in [(False,34,'ETC 专用龙门架','双柱 5 格高   /   横臂 5 格   /   拼接屏 3 × 1'),(True,630,'大型情报板龙门架','双柱 5 格高   /   桁架 13 × 2   /   拼接屏 9 × 2')]:
  txt(page,(x,142),title,29)
  txt(page,(x,183),sub,21,muted,False)
  for rear,y in [(False,214),(True,717)]:
   im=assembly(big,True,rear)
   panel=compose(bg(*im.size),im)
   txt(panel,(20,28),'背面' if rear else '正面',18,muted)
   page.paste(panel,(x,y))
 txt(page,(36,1175),'实包模型拼装   /   屏幕文字为排版示意，可在游戏内自行编辑。',21,muted,False)
 page.save('gantries.png')
 page.resize((912,732),Image.Resampling.LANCZOS).save('small.png')
