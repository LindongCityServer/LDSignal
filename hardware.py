from PIL import ImageDraw

def hardware(put,icons,blocks,names,perms):
 pen=ImageDraw.Draw(icons)
 for i,(k,title) in enumerate([('ped_button','行人控制钮'),('pole','信号灯竖杆'),('arm_x','信号灯横臂')]):
  ident='lds:'+k
  geo='geometry.lds_'+k
  blocks[ident]=dict(sound='metal')
  names.append('tile.'+ident+'.name=LD Signal · '+title)
  desc=dict(identifier=ident,menu_category=dict(category='construction',group='lds:signals'))
  cubes=[]
  def add(x,y,z,w,h,d,col=7):
   uv={f:dict(uv=[col*8+3,3],uv_size=[2,2]) for f in 'north south east west up down'.split()}
   cubes.append(dict(origin=[x-w/2,y-h/2,z-d/2],size=[w,h,d],uv=uv))
  x,y=((11+i)%4)*64,((11+i)//4)*64
  if not i:
   desc['traits']={'minecraft:placement_direction':dict(enabled_states=['minecraft:cardinal_direction'],y_rotation_offset=180)}
   pen.rounded_rectangle((207,130,240,189),8,fill=0,outline=11,width=2)
   pen.ellipse((210,134,237,161),fill=5)
   pen.polygon([(224,136),(235,147),(235,154),(227,146),(227,160),(221,160),(221,146),(213,154),(213,147)],fill=7)
   pen.ellipse((214,165,233,184),fill=11)
   pen.ellipse((216,166,231,181),fill=7)
   pen.arc((216,166,231,181),0,140,fill=6,width=3)
   add(0,8,10.5,5.5,9,5,0)
   for side in (-1,1):add(0,8+side*4.75,10.5,4.5,.5,5,0)
   add(0,8,14.1875,2.5,4,2.375,1)
   add(0,10.1,7.94,4.6,4.6,.10,0)
   cubes[-1]['uv']={'north':dict(uv=[210,134],uv_size=[28,28])}
   add(0,5.55,7.75,3,3,.5,11)
   add(0,5.55,7.25,2.6,2.6,.5,6)
   cubes[-1]['uv']['north']=dict(uv=[216,166],uv_size=[16,16])
   box=dict(origin=[-3,2,6],size=[6,12,2])
  else:
   # Single swatch. Recessed spigots slide into adjoining spans or the post.
   if i==1:
    add(0,8,0,4,16,4)
    box=dict(origin=[-2,0,-2],size=[4,16,4])
    pen.rectangle((x+26,y+3,x+37,y+60),fill=7)
   else:
    add(0,8,0,16,3,3)
    for side in (-1,1):add(side*11.125,8,0,6.25,2.5,2.5)
    box=dict(origin=[-8,6.5,-1.5],size=[16,3,3])
    pen.line((x+5,y+32,x+59,y+32),fill=7,width=10)
  def model(id,tex,parts):
   return dict(description=dict(identifier=id,texture_width=tex,texture_height=tex,visible_bounds_width=2,visible_bounds_height=2,visible_bounds_offset=[0,.5,0]),bones=[dict(name='body',cubes=parts)])
  plate=dict(origin=[-7.75,.25,-.35],size=[15.5,15.5,.7],uv={f:dict(uv=[x,y],uv_size=[64,64]) for f in ('north','south')})
  icon=model(geo+'_icon',256,[plate])
  icon['item_display_transforms']=dict(gui=dict(rotation=[0,0,0],translation=[0,0,0],scale=[1,1,1]))
  def mat(t):return {'*':dict(texture=t,render_method='alpha_test')}
  if not i:
   for c in cubes:
    for u in c['uv'].values():
     if u['uv'][1]==3:
      u['uv']=[210,163] if u['uv'][0]==3 else [214,173]
  variants=[model(geo,512 if i else 256,cubes),icon]
  if i:
   from copy import deepcopy
   diagonal=deepcopy(variants[0])
   diagonal['description']['identifier']=geo+'_diagonal'
   body=diagonal['bones'][0]
   body.update(pivot=[0,8,0],rotation=[0,45,0])
   if k=='arm_x':
    bar=body['cubes'][0]
    half=8*2**.5
    bar['origin'][0]=-half
    bar['size'][0]=2*half
    body['cubes']=[bar]
   variants.append(diagonal)
  put('RP/models/blocks/'+k+'.geo.json',{'format_version':'1.21.0','minecraft:geometry':variants})
  comp={'minecraft:geometry':dict(identifier=geo),'minecraft:material_instances':mat('ld_signal' if i else 'ld_signal_icons'),'minecraft:selection_box':box,'minecraft:collision_box':[box] if i else False,'minecraft:light_dampening':0,
        'minecraft:item_visual':dict(geometry=dict(identifier=geo+'_icon'),material_instances=mat('ld_signal_icons'))}
  spec=dict(description=desc,components=comp)
  if not i:spec['permutations']=perms
  if k=='arm_x':
   desc['states']={'lds:ns':[False,True]}
   comp['lds:align_arm']={}
   spec['permutations']=[dict(condition="q.block_state('lds:ns')",components={'minecraft:transformation':dict(rotation=[0,90,0])})]
  if i:
   desc.setdefault('states',{})['lds:diagonal']=[False,True]
   spec.setdefault('permutations',[]).append(dict(condition="q.block_state('lds:diagonal')",components={'minecraft:geometry':dict(identifier=geo+'_diagonal')}))
  put('BP/blocks/'+k+'.json',{'format_version':'1.26.60','minecraft:block':spec})

