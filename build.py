from pathlib import Path
from PIL import Image
import json, zipfile, io
root=Path(__file__).resolve().parent
from mesh import prune,visor
def put(p,obj):
 if p.endswith('.geo.json'):prune(obj['minecraft:geometry'][0])
 p=root/p
 p.parent.mkdir(exist_ok=True,parents=True)
 p.write_text(json.dumps(obj,ensure_ascii=False,separators=(',',':')),encoding='utf8')
def uid(i):return 'ca36ea42-b162-44f5-8db0-e964c466a10'+str(i)
v=[1,8,36]
def mod(i,t):return dict(uuid=uid(i),type=t,version=v)
for pack in ('BP','RP'):
 bp=pack=='BP'
 m=dict(format_version=2,header=dict(name='LD Signal '+pack,description='临东交通信号 · 1.8.36',version=v,uuid=uid(int(bp)),min_engine_version=[1,26,60]),modules=[mod(2,'data') if bp else mod(3,'resources')])
 if bp:
  m['modules'].append(dict(mod(4,'script'),language='javascript',entry='scripts/main.js'))
  m['dependencies']=[dict(uuid=uid(0),version=v),dict(module_name='@minecraft/server',version='2.11.0'),dict(module_name='@minecraft/debug-utilities',version='1.0.0-beta'),dict(module_name='@minecraft/server-ui',version='2.4.0-beta')]
 put(pack+'/manifest.json',m)
from PIL import ImageDraw
colors=['101213','191c1e','030404','df292d','e4a716','0ece83','86939e','bfc5c9','185263','10181e','030608','556370','000000','f3a01b','192e58','7395ba']
img=Image.new('P',(512,512),12)
img.putpalette(bytes.fromhex(''.join(colors)).ljust(48,b'\0'))
for i in range(16): img.paste(i,(i*8,0,i*8+8,8))
# Normalized to the 300 mm lens in GB 14887-2011, Annex A.3–A.5, A.7.
# 96 samples per lens. A shared 4-bit palette covers all faces.
sprites={}
def sprite(name,color):
 x,y=(len(sprites)%5)*100,8+(len(sprites)//5)*100
 tile=Image.new('P',(96,96),12)
 d=ImageDraw.Draw(tile)
 def xy(x,y):return (round(x*95/300),round(y*95/300))
 def poly(points):d.polygon([xy(*q) for q in points],fill=color)
 if name=='round':d.ellipse((0,0,95,95),fill=color)
 if name in ['left','right','through']:
  delta=36*2**.5
  poly([(27,150),(137,40),(137+delta,40),(27+delta,150),(137+delta,260),(137,260)])
  poly([(127,132),(268,132),(268,168),(127,168)])
  if name=='right':tile=tile.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
  if name=='through':tile=tile.transpose(Image.Transpose.ROTATE_270)
 if name=='uturn':
  import math
  def arc(r):
   return [(150+r*math.cos(math.radians(a)),110-r*math.sin(math.radians(a))) for a in range(181)]
  poly(arc(70)+[(80,180),(110,180)]+arc(40)[::-1]+[(190,260),(220,260)])
  delta=30*2**.5
  poly([(45,210),(95,260),(145,210),(145,210-delta),(95,260-delta),(45,210-delta)])
 if name in ('bike','bike_left'):
  # GB 14887-2011 A.1 & A.2, normalized to the diameter of the lens.
  off=40 if name=='bike_left' else 0
  def bxy(x,y):return xy(x+3 if off else x,y-off)
  for cx in (80,220):
   d.ellipse([bxy(cx-48,123),bxy(cx+48,219)],outline=color,width=3)
  for line in [[(74,176),(90,166),(106,101),(95,94),(101,85),(122,85)],[(105,106),(186,106),(163,173),(104,115)],[(163,173),(224,173),(185,106),(198,87)],[(123,85),(102,85)]]:
   d.line([bxy(*pt) for pt in line],fill=color,width=3,joint='curve')
  d.polygon([bxy(*pt) for pt in [(169,84),(200,83),(205,88),(192,97),(185,93),(169,89)]],fill=color)
  if off:
   poly([(61,223),(105,188),(126,188),(82,223),(126,258),(105,258)])
   poly([(99,217),(246,217),(246,229),(99,229)])
 if name=='stand':
  half=[(0,-81),(5,-80),(9,-76),(10,-71),(9,-63),(7,-56),(24,-53),(35,-24),(33,4),(25,7),(25,-20),(19,-35),(15,-1),(25,70),(28,71),(30,74),(30,79),(13,79),(0,10)]
  poly([(150+x,150+y) for x,y in half]+[(150-x,150+y) for x,y in half[::-1]])
 if name in ('walk','step'):
  outline=[(-12,-78),(-11,-80),(1,-82),(5,-81),(7,-78),(6,-57),(20,-51),(39,-30),(43,0),(37,5),(30,-21),(16,-37),(16,-4),(49,70),(35,79),(32,73),(36,66),(4,16),(-32,76),(-50,66),(-46,62),(-38,63),(-7,0),(-14,-29),(-20,-20),(-47,-6),(-53,-10),(-29,-27),(-14,-50),(-5,-53),(-5,-60),(-11,-60)]
  # Keep the torso and both arms lit. Only one fixed leg is on per frame.
  outline=outline[:13]+([(4,16)]+outline[18:22] if name=='walk' else outline[13:18])+outline[22:]
  poly([(150+x,150+y) for x,y in outline])
 img.paste(tile,(x+2,y+2))
 sprites[name,color]=[x+2,y+2]

for style in ['round','left','through','right','uturn']:
 for col in [3,4,5]:sprite(style,col)
sprite('stand',3);sprite('walk',5);sprite('step',5);sprite('round',2)
for style in ['bike','bike_left']:
 for col in [3,4,5]:sprite(style,col)
def lit_pixels(key):
 x,y=sprites[key,5]
 return {(i,j) for i in range(96) for j in range(96) if img.getpixel((x+i,y+j))==5}
left,right=lit_pixels('walk'),lit_pixels('step')
assert {p for p in left if p[1]<47}=={p for p in right if p[1]<47}
for pixels,sign in [(left,-1),(right,1)]:
 feet=[x for x,y in pixels if y>=60]
 assert feet and all((x-47.5)*sign>0 for x in feet)
p=root/'RP/textures/blocks/ld_signal.png'
p.parent.mkdir(parents=True,exist_ok=True)
img.save(p,bits=4,transparency=12)
# Keep the MER in the server resource pack too, even without an optional overlay.
mask=img.point([255 if i in (3,4,5) else 0 for i in range(256)],'L')
mer=Image.merge('RGB',(Image.new('L',img.size,0),mask,Image.new('L',img.size,195)))
mer.save(p.with_name('ld_signal_mer.png'),optimize=True)
put('RP/textures/blocks/ld_signal.texture_set.json',{'format_version':'1.16.100',
 'minecraft:texture_set':dict(color='ld_signal',metalness_emissive_roughness='ld_signal_mer')})
from cabinet import cabinet_texture,cabinet_model
cabinet_texture(root)
terrain=dict(resource_pack_name='ldsignal',texture_name='atlas.terrain',texture_data=dict(ld_rail=dict(textures="textures/blocks/ld_rail"),ld_cabinet=dict(textures='textures/blocks/ld_cabinet'),ld_signal=dict(textures='textures/blocks/ld_signal'),ld_signal_icons=dict(textures='textures/blocks/ld_signal_icons')))
digits=['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg','abcefg','cdefg','adef','bcdeg','adefg','aefg']
# LED glyphs share the exact stencils and seven-segment masks used by the block.
overlay=Image.new('P',(1024,1024),0)
overlay.putpalette(bytes.fromhex('000000ffffff'))
pen=ImageDraw.Draw(overlay)
for number in range(1,160):
 for side,x in enumerate([-1.04,1.04]):
  if not side and number<10:continue
  n=number%10 if side else number//10
  for seg,(dx,dy) in zip('abcdefg',[(0,1.5),(.74,.75),(.74,-.75),(0,-1.5),(-.74,-.75),(-.74,.75),(0,0)]):
   if seg not in digits[n]:continue
   w,h=(1.21,.33) if dx==0 else (.32,1.23)
   def coord(a):return round(32+a*64/4.48)
   u,v=number%16*64,number//16*64
   pen.rectangle([u+coord(x+dx-w/2),v+coord(-dy-h/2),u+coord(x+dx+w/2)-1,v+coord(-dy+h/2)-1],fill=1)
for idx,style in enumerate(['round','left','through','right','uturn','stand','walk','bike','bike_left','step']):
 x,y=sprites[style,3 if style=='stand' else 5]
 mask=img.crop((x,y,x+96,y+96)).point(lambda v:0 if v==12 else 255,'1')
 overlay.paste(1,(idx*100+2,642,idx*100+98,738),mask)
# Private pages EA/EB avoid both vanilla and the City's E1 overrides. Retain full
# cell advance for narrow or single digits so the units stay on the right.
font=root/'RP/font'
font.mkdir(exist_ok=True)
for page in [0xea,0xeb]:
 sheet=Image.new('P',(512,512),0)
 sheet.putpalette(bytes.fromhex('000000df292de4a7160ece83fffffff0f2f3').ljust(48,bytes(1)))
 def stamp(slot,mask,col):
  x,y=(slot%16)*32,(slot//16)*32
  sheet.paste(col,(x,y,x+32,y+32),mask.resize((32,32),Image.Resampling.NEAREST).point(lambda i:255 if i else 0,'1'))
  for j in [0,31]:sheet.putpixel((x+j,y+16),4)
 for n in range(1,160):
  u,v=n%16*64,n//16*64
  mask=overlay.crop((u,v,u+64,v+64))
  stamp(n,mask,1 if page==0xea else 3)
  if page==0xea and n<=3:stamp(160+n,mask,2)
 if page==0xea:
  for j,line in enumerate([(3,16,28,16),None,(16,3,16,28),(7,7,25,25),(7,25,25,7)]):
   mask=Image.new('1',(32,32))
   if line:ImageDraw.Draw(mask).line(line,1,width=5)
   else:ImageDraw.Draw(mask).ellipse((10,10,21,21),1)
   stamp(210+j,mask,5)
  # Dedicated, tightly framed column glyphs. The same 64px cutout drives the mesh.
  for i,j in enumerate([5,6,9]):
   u=j*100+18
   stamp(216+i,overlay.crop((u,658,u+64,722)),1 if not i else 3)
  # Lane arrows occupy 28 pixels of a 32-pixel cell.
  for slot,points in enumerate([
   [(13,2),(18,2),(18,18),(25,11),(29,15),(16,29),(15,29),(2,15),(6,11),(13,18)],
   [(24,2),(29,7),(14,22),(27,22),(27,29),(2,29),(2,4),(9,4),(9,17)]
  ],220):
   mask=Image.new('1',(32,32))
   ImageDraw.Draw(mask).polygon(points,fill=1)
   stamp(slot,mask,3)
  stamp(222,mask.transpose(Image.Transpose.FLIP_LEFT_RIGHT),3)
  for style in range(10):
   u=style*100+2
   for col in range(3):stamp(176+style*3+col,overlay.crop((u,642,u+96,738)),1+col)
 sheet.save(font/f'glyph_{page:02X}.png',bits=4,transparency=bytes([0,255,255,255,22,255]))
T,U,S=["q.block_state('lds:"+v+"')" for v in 'tus']
D="q.block_state('minecraft:cardinal_direction')"
# Inventory-only artwork. Each 64 px tile has a transparent gutter to avoid mip bleed.
icons=Image.new('P',(256,256),12)
icons.putpalette(img.getpalette())
def icon_tile(kind,index):
 tile=Image.new('P',(64,64),12)
 tile.putpalette(img.getpalette())
 pen=ImageDraw.Draw(tile)
 pen.rounded_rectangle((2,2,61,61),10,fill=2,outline=7,width=3)
 def glyph(name,col,box):
  x,y=sprites[name,col]
  g=img.crop((x,y,x+96,y+96)).crop(box)
  g.thumbnail((48,48),Image.Resampling.NEAREST)
  mask=g.point(lambda v:0 if v==12 else 255,'1')
  for dx,dy in ([(0,0),(1,0),(0,1)] if name.startswith('bike') else [(0,0)]):
   tile.paste(g,((64-g.width)//2+dx,(64-g.height)//2+dy),mask)
 if kind=='tram':
  pen.rectangle((16,13,47,18),fill=7)
  pen.ellipse((26,26,37,37),fill=7)
  pen.rectangle((29,42,34,56),fill=7)
 elif kind=='timer':
  for x,num in [(11,2),(35,8)]:
   for seg,rect in zip('abcdefg',[(1,0,17,4),(15,3,19,18),(15,21,19,36),(1,35,17,39),(0,21,4,36),(0,3,4,18),(1,17,17,21)]):
    if seg in digits[num]:
     a,b,c,d=rect
     pen.rectangle((x+a,12+b,x+c,12+d),fill=4)
 elif kind=='screen':
  for y,w,col in [(14,37,5),(28,44,7),(42,29,5)]:
   for x in range(10,10+w,7):pen.rectangle((x,y,x+4,y+6),fill=col)
 elif kind=='ped':glyph('walk',5,(18,20,77,76))
 elif kind.startswith('bike'):glyph(kind,5 if kind=='bike' else 4,(17,10,81,85) if kind=='bike_left' else (7,21,90,75))
 elif kind=='round':
  for y,col in [(15,3),(32,4),(49,5)]:pen.ellipse((24,y-7,39,y+7),fill=col)
 else:glyph(kind,{'left':3,'right':5,'through':5,'uturn':4}[kind],(7,9,89,87))
 x,y=index%4*64,index//4*64
 icons.paste(tile,(x,y))
 return [x,y]
names=[];blocks={'format_version':'1.1.0'}
for kind,title in [('box','小型控制箱 · 48 格'),('large_box','大型控制箱 · 72 格'),('round','圆盘信号灯'),('left','左转箭头灯'),('through','直行箭头灯'),('right','右转箭头灯'),('uturn','掉头指示灯'),('ped','人行横道信号灯'),('timer','独立倒计时器'),('bike','非机动车信号灯'),('bike_left','左转非机动车信号灯'),('screen','联动提示屏'),('tram','有轨电车专用信号灯')]:
 ident='lds:'+kind
 names.append('tile.'+ident+'.name=LD Signal · '+title)
 blocks[ident]=dict(sound='metal')
 bones={};vis={};states={}
 def cube(x,y,z,w,h,d,c,b='body',expr=None):
  uv={face:dict(uv=[c*8+3,3],uv_size=[2,2]) for face in 'north south east west up down'.split()}
  bones.setdefault(b,[]).append(dict(origin=[round(x-w/2,5),round(y-h/2,5),z],size=[w,h,d],uv=uv))
  if expr:vis[b]=expr
 def face(y,z,size,icon,col,b='body',expr=None):
  cube(0,y,z,size,size,.01,0,b,expr)
  bones[b][-1]['uv']={'north':dict(uv=sprites[icon,col],uv_size=[96,96])}
 def shell(w,h):
  for dz,margin,col in [(0,0,0)]:
   cube(0,8,-1.5+dz,w-2*margin,h-1-2*margin,2.8,col)
   for sign in [-1,1]:cube(0,8+sign*(h/2-.25-margin),-1.5+dz,w-1-2*margin,.5,2.8,col)
  cube(0,8,1.3,w*.46,h*.7,.6,1)
  if kind in ('timer','screen'):
   for sign in (-1,1):
    cube(sign*(w/2-.12),8,-2.03,.24,h-1,.53,7)
    cube(0,8+sign*(h/2-.12),-2.03,w-1,.24,.53,7)
    for j in (-1,1):cube(sign*(w/2-.36),8+j*(h/2-.36),-2.03,.34,.34,.53,7)
  else:
   for sign in [-1,1]:
    cube(sign*(w/2-.11),8,-1.72,.22,h-1,.22,7)
    cube(0,8+sign*(h/2-.11),-1.72,w-1,.22,.22,7)
    for j in (1,-1):cube(sign*(w/2-.36),8+j*(h/2-.36),-1.72,.32,.28,.22,7)
 if kind in ('box','large_box'):
  w,h,d=cabinet_model(kind,bones,cube)
 else:
  ped=kind=='ped';big=kind=='timer';screen=kind=='screen'
  states={'lds:s':[0,1,2,3]} if ped else {'lds:s':[0,1],'lds:t':list(range(16)),'lds:u':list(range(11))}
  w,h,d=(16,11,4) if big else (6,11,8) if ped else (6,16,8)
  if screen:
   w,h,d=16,11,4
   states={}
  tram=kind=='tram'
  if tram:states={'lds:s':list(range(6))}
  shell(w,h)
  special=f'{U} == 10'
  normal=f'{U} < 10 && ({T} > 0 || {U} > 0)'
  dark=f'({special} && {T} >= 4 && {T} <= 6)'
  if screen:
   cube(0,8,-1.84,15.55,10.55,.34,2)
  elif not big:
   lamps=[(10.45,'stand',3,S+' == 1'),(5.55,'walk',5,S+' == 2')] if ped else [
    (13,kind,3,f'({normal} && {S} == 0) || ({special} && {T} == 1)'),
    (8,kind,4,f'{special} && {T} == 2'),
    (3,kind,5,f'({normal} && {S} == 1) || ({special} && {T} == 3)')]
   for y,style,col,cond in lamps:
    face(y,-1.82,4.48,'round',2)
    if tram:
     if col==3:cube(0,y,-2.15,3.65,.65,.08,7,'stop',S+' == 1')
     if col==4:
      for dy,bw,bh in [(0,1.55,.8),(-.55,1.04,.3),(.55,1.04,.3)]:
       cube(0,y+dy,-2.15,bw,bh,.08,7,'transition',S+' == 2')
     if col==5:
      for n,angle in [(3,0),(4,45),(5,-45)]:
       bone='go'+str(n)
       cube(0,y,-2.15,.65,3.65,.08,7,bone,S+' == '+str(n))
       if angle:bones[bone][-1].update(pivot=[0,y,-2.15],rotation=[0,0,angle])
    else:face(y,-2.15,4.48,style,col,'lamp'+str(col),cond)
    visor(lambda x,cy,w,h,length,col:cube(x,cy,-1.5-length,w,h,length,col),y)
  else:cube(0,8,-1.84,15.1,10,.07,2)
  if screen or big:
   cube(0,13.10,-6.42,15.42,.27,4.92,1)
   cube(0,12.91,-6.43,15.42,.13,.28,0)
   for sign in (-1,1):
    cube(sign*7.57,11.46,-6.31,.28,3,4.81,0)
    cube(sign*7.57,8.74,-5.05,.28,2.44,3.55,0)
    cube(sign*7.57,5.25,-3.58,.28,4.54,2.08,0)
  if ped:face(5.55,-2.15,4.48,'step',5,'step',S+' == 3')
  if not ped and not screen and not tram:
   scale=2.74 if big else 1.02
   for side,x in [('t',-1.04),('u',1.04)]:
    for seg,(dx,dy) in zip('abcdefg',[(0,1.5),(.74,.75),(.74,-.75),(0,-1.5),(-.74,-.75),(-.74,.75),(0,0)]):
     q=T if side=='t' else U
     term=' || '.join(q+' == '+str(i) for i,s in enumerate(digits[:16 if side=='t' else 10]) if seg in s)
     for color,channel in [(3,0),(5,1)]:
      gate=f'{T} > 0' if side=='t' else f'({T} > 0 || {U} > 0)'
      expr=f'{S} == {channel} && {U} < 10 && {gate} && ({term})'
      if side=='u' and channel==1:
       flash=' || '.join(T+' == '+str(i+3) for i in [1,2,3] if seg in digits[i])
       if flash:expr=f'({expr}) || ({special} && ({flash}))'
      cube((x+dx)*scale,8+dy*scale,-2.18,(1.21 if dx==0 else .32)*scale,(.33 if dx==0 else 1.23)*scale,.09,color,side+seg+str(color),expr)

     if big and side=='u':
      amber=' || '.join(T+' == '+str(i+6) for i in [1,2,3] if seg in digits[i])
      if amber:cube((x+dx)*scale,8+dy*scale,-2.18,(1.21 if dx==0 else .32)*scale,(.33 if dx==0 else 1.23)*scale,.09,4,side+seg+'4',f'{special} && ({amber})')

 geo='geometry.lds_'+kind
 def model(identifier,parts):
  return dict(description=dict(identifier=identifier,texture_width=256 if kind.endswith("box") else 512,texture_height=256 if kind.endswith("box") else 512,visible_bounds_width=3,visible_bounds_height=2,visible_bounds_offset=[0,.5,0]),bones=[dict(name=n,pivot=[0,8,0],cubes=a) for n,a in parts.items()])
 # Only the front of each seven-segment LED carries an emissive surface.
 for name,parts in bones.items():
  if len(name)==3 and name[0] in 'tu' and name[1] in 'abcdefg' and name[2] in '345':
   for piece in parts:piece['uv']={'north':piece['uv']['north']}
 # The inventory uses a centered, illuminated view. Only the world model has a bracket.
 variants=[]
 if kind not in ('box','large_box'):
  uv=icon_tile(kind,15 if kind=='tram' else len(names)-3)
  plate=dict(origin=[-7.75,.25,-.35],size=[15.5,15.5,.7],
             uv={face:dict(uv=uv,uv_size=[64,64]) for face in ('north','south')})
  icon=model(geo+'_icon',{'badge':[plate]})
  icon['description'].update(texture_width=256,texture_height=256)
  icon['item_display_transforms']={'gui':dict(rotation=[0,0,0],translation=[0,0,0],scale=[1,1,1])}
  variants.append(icon)
  # Neighboring pole axis is 16. Contact planes match LDSign 3, 2, 0.625 radii.
  for pieces in bones.values():
   for piece in pieces:
    # Scale around the bracket, with the inventory icon kept at its original size.
    factor=2 if ped else 26/16 if big else 1.85 if screen else 30/16
    for axis,pivot in [(0,0),(1,8)]:
     scale_axis=(16 if screen else 20)/11 if (big or screen) and axis==1 else factor
     piece['origin'][axis]=round(pivot+scale_axis*(piece['origin'][axis]-pivot),5)
     piece['size'][axis]=round(piece['size'][axis]*scale_axis,5)
    piece['origin'][2]=round(piece['origin'][2]+11.1,5)
    # Recess the display and hood together, keeping the rear mount fixed.
    if screen and piece['origin'][2]<=9.6:
     if piece['origin'][2]==9.6:piece['size'][2]=round(piece['size'][2]-.5,5)
     piece['origin'][2]=round(piece['origin'][2]+.5,5)
    if 'pivot' in piece:piece['pivot']=[0,8+(piece['pivot'][1]-8)*factor,piece['pivot'][2]+11.1]
  for z,end,span in [(13,14,2.4),(14,15.375,1.5)]:
   cube(0,8,z,span,span,end-z,0)
  # Tiny in-cell mounting tab keeps the selectable anchor inside the placed voxel.
  cube(0,8,7.75,.25,.25,.20,0)
  bones['body'][-1]['uv']={'north':dict(uv=[510,510],uv_size=[1,1])}
 variants.insert(0,model(geo,bones))
 diagonal=kind in ('round','through','left','right','uturn','bike','bike_left')
 if kind in ('ped','tram'):
  from copy import deepcopy
  angled=deepcopy(variants[0])
  angled['description']['identifier']=geo+'_diagonal'
  for part in angled['bones']:part['parent']='mount45'
  angled['bones'].insert(0,dict(name='mount45',pivot=[0,8,15.375],rotation=[0,45,0]))
  variants.append(angled)
  states['lds:diagonal']=[False,True]
 if diagonal:
  rotated=model(geo+'_diagonal',{k:v for k,v in bones.items() if k in ('body','lamp3','lamp4','lamp5')})
  for part in rotated['bones']:part['parent']='mount45'
  rotated['bones'].insert(0,dict(name='mount45',pivot=[0,8,15.375],rotation=[0,45,0]))
  variants.append(rotated)
 put('RP/models/blocks/'+kind+'.geo.json',{'format_version':'1.21.0','minecraft:geometry':variants})
 desc=dict(identifier=ident,menu_category=dict(category='construction',group='lds:signals'),traits={'minecraft:placement_direction':dict(enabled_states=['minecraft:cardinal_direction'],y_rotation_offset=180)})
 if states:desc['states']=states
 box=dict(origin=[-w/2,8-h/2,-d/2],size=[w,h,d]) if kind in ('box','large_box') else dict(origin=[-min(w*factor,16)/2,0,6],size=[min(w*factor,16),16,2])
 g=dict(identifier=geo)
 if vis:g['bone_visibility']=vis
 mats={'*':dict(texture='ld_cabinet' if kind.endswith('box') else 'ld_signal',render_method='alpha_test',ambient_occlusion=0.0,face_dimming=False)}
 comp={'minecraft:geometry':g,'minecraft:material_instances':mats,'minecraft:selection_box':box,'minecraft:collision_box':[box] if kind in ('box','large_box') else False,'minecraft:light_dampening':0}
 if kind not in ('box','large_box'):comp['minecraft:item_visual']={'geometry':{'identifier':geo+'_icon'},'material_instances':{'*':dict(mats['*'],texture='ld_signal_icons')}}
 perms=[dict(condition=D+" == '"+face+"'",components={'minecraft:transformation':dict(rotation=[0,a,0])}) for face,a in [('south',180),('west',90),('east',-90)]]
 rules=perms
 if kind in ('ped','tram'):
  rules=perms+[dict(condition="q.block_state('lds:diagonal')",components={'minecraft:geometry':dict(identifier=geo+'_diagonal',bone_visibility=vis)})]
 if diagonal:
  # Reserved combinations outside the regular countdown encoder.
  lights={'lamp'+str(i+2):T+' == '+str(i) for i in [1,2,3]}
  rules=perms+[dict(condition=f'{S} == 1 && {U} == 10 && {T} <= 3',components={
   'minecraft:geometry':dict(identifier=geo+'_diagonal',bone_visibility=lights)})]
 if kind=='box':
  desc['states']={'lds:mounted':[False,True]}
  comp['lds:mount_box']={}
  grip=dict(origin=[-5.9,0,.6],size=[11.8,16,7.4])
  rules=perms+[dict(condition="q.block_state('lds:mounted')",components={
   'minecraft:geometry':dict(identifier=geo+'_mounted'),
   'minecraft:selection_box':grip,'minecraft:collision_box':[grip]})]
 put('BP/blocks/'+kind+'.json',{'format_version':'1.26.60','minecraft:block':dict(description=desc,components=comp,permutations=rules)})
from solar import solar
solar(put,sprites,icons,blocks,names)
from hardware import hardware
hardware(put,icons,blocks,names,perms)
from rail import railway
railway(root,put,blocks,names,perms)
icons.save(root/'RP/textures/blocks/ld_signal_icons.png',bits=4,transparency=12)
icons.save(root/'inventory-142.png',bits=4,transparency=12)
from smart import smart,devices
terrain['texture_data'].update(smart(root,put,blocks,names,perms))
from column import column
column(root,put,blocks,names,perms,terrain,img,sprites,digits)
from vms import vms
vms(root,put,blocks,names,perms,terrain)
from roadside import roadside,equipment
equipment(root,put,blocks,names,perms,terrain)
from gantry import gantries,parts as gantry_parts
gantries(root,put,blocks,names,terrain,perms)
put('RP/textures/terrain_texture.json',terrain)
items=['lds:'+k for k in ['round','solar','left','through','right','uturn','ped','timer','bike','bike_left','screen','ped_button','tram',*devices,'ped_column','ped_base','pole','arm_x',*gantry_parts,'vms',*roadside,'rail_base','rail_signal','box','large_box']]
group=dict(group_identifier=dict(icon=items[0],name='lds:signals'),items=items)
put('BP/item_catalog/crafting_item_catalog.json',{'format_version':'1.21.60','minecraft:crafting_items_catalog':{'categories':[dict(category_name='construction',groups=[group])]}})
names=[line.replace('=LD Signal · ','=LD Signal · XC-01 · ',1) if line.startswith('tile.lds:') else line for line in names]
names.append('lds:signals=LD Signal · XC-01 交通信号灯')
put('RP/blocks.json',blocks)
put('RP/texts/languages.json',['zh_CN','en_US'])
for lang in ('zh_CN','en_US'):(root/'RP/texts'/(lang+'.lang')).write_text('\n'.join(names)+'\n',encoding='utf8')
from bct import brand
brand(root)
with zipfile.ZipFile(root/'LD-Signal.mcaddon','w',8) as out:
 for pack in ('BP','RP'):
  buf=io.BytesIO()
  with zipfile.ZipFile(buf,'w',8) as z:
   for f in (root/pack).rglob('*'):
    rel=f.relative_to(root/pack)
    if rel.as_posix() in ('particles/lds_led.json','textures/particle/lds_led.png'):continue
    if f.is_file():z.write(f,rel)
  out.writestr('LD-Signal-'+pack+'.mcpack',buf.getvalue())
print(p.stat().st_size,(root/'LD-Signal.mcaddon').stat().st_size)









