"""Generate the freestanding four-way controller as one block."""
def solar(put,sprites,icons,blocks,names):
 from PIL import ImageDraw
 ident='lds:solar'
 blocks[ident]=dict(sound='metal')
 names.append('tile.lds:solar.name=LD Signal · 太阳能红绿灯（四向三灯）')
 models=[];vis={}
 def bone(name,**opts):
  models.append(dict(name=name,cubes=[],**opts))
 def cube(x,y,z,w,h,d,c):
  uv={f:dict(uv=[8*c+3,3],uv_size=[2,2]) for f in 'north east south west up down'.split()}
  q=dict(origin=[round(v,5) for v in [x-w/2,y-h/2,z-d/2]],size=[w,h,d],uv=uv)
  models[-1]['cubes'].append(q)
  return q
 def lens(y,z,name,col,size):
  q=cube(0,y,z,size,size,.012,2)
  q['uv']=dict(north=dict(uv=sprites[name,col],uv_size=[96,96]))
 bone('cart')
 # Casters, amber chassis, cabinet, service door and locking handle.
 for x in [-5,5]:
  for z in [-4.9,4.9]:
   cube(x,.69,z,.88,1.38,1.36,0)
   cube(x,1.26,z,1.08,.5,1.09,6)
   cube(x,.67,z,1.02,.54,.54,11)
 cube(0,1.68,0,12.8,.6,12.8,13)
 cube(0,2,0,12.3,.14,12.3,1)
 cube(0,3.47,2,11.65,2.92,7.7,13)
 cube(0,5.04,1.94,12.36,.34,8.36,13)
 cube(0,3.46,5.9,10.24,2.38,.12,0)
 cube(0,3.46,5.98,9.99,2.12,.1,13)
 cube(3.75,3.55,6.1,.39,.96,.22,1)
 for x in [-1,1]:
  for y in [2.85,3.28,3.71,4.14]:cube(x*5.85,y,2.6,.12,.16,3.45,0)
  cube(x*5.96,1.7,-6.33,.64,.24,.11,7)
 # Telescopic mast with collars and small local panel.
 cube(0,5.4,0,3,.42,3,0)
 cube(0,5.88,0,1.8,.83,1.8,13)
 cube(0,10,0,1.13,9.5,1.13,13)
 cube(0,10.23,0,1.42,.56,1.42,1)
 cube(0,13.36,0,1.6,.45,1.6,0)
 cube(0,14.25,0,3,1.48,3,13)
 cube(0,14.28,-1.56,2.56,1.04,.16,1)
 cube(-.46,14.27,-1.66,1.2,.53,.06,8)
 for i in range(2):cube(.44+i*.45,14.24,-1.67,.25,.25,.08,7)
 # Inclined photovoltaic panel. All layers rotate around the same hinge.
 bone('panel',pivot=[0,3.62,-3.7],rotation=[-32,0,0])
 cube(0,3.53,-3.7,11.9,.32,5.78,6)
 cube(0,3.73,-3.7,11.56,.11,5.43,14)
 for x in range(-4,5):cube(x*1.15,3.804,-3.7,.044,.038,5.4,15)
 for i in range(-2,3):cube(0,3.805,-3.7,11.5,.04 if i else .065,.05,15)['origin'][2]=round(-3.725+i*.9,4)
 bone('tower')
 cube(0,21.73,0,4.46,13.44,4.46,0)
 cube(0,15.14,0,4.78,.36,4.78,1)
 cube(0,28.45,0,4.85,.42,4.85,1)
 cube(0,28.73,0,4.45,.14,4.45,0)
 # State 0=all red, 1=dark, 2=all amber, then four groups of green/gap/amber.
 def enabled(states):
  return ' || '.join("q.block_state('lds:phase') == "+str(n) for n in states)
 for face in range(4):
  rot=dict(pivot=[0,0,0],rotation=[0,face*90 if face<3 else -90,0])
  bone('face'+str(face),**rot)
  for x in [-2.13,2.13]:cube(x,21.8,-2.28,.11,12.8,.12,7)
  for y in [15.45,28.15]:cube(0,y,-2.28,4.26,.11,.12,7)
  for y in [26.04,21.8,17.56]:
   lens(y,-2.31,'round',2,3.97)
   cube(0,y+2.01,-4.06,1.78,.18,3.68,1)
   for sign in (-1,1):
    for x,dy,w,h,length in [(1.12,1.84,.47,.29,3.55),(1.53,1.55,.35,.4,3.31),(1.81,1.16,.23,.5,2.96),(1.96,.68,.17,.55,2.4),(2.01,.02,.15,.8,1.83),(1.96,-.55,.16,.36,1.15)]:
     cube(sign*x,y+dy,-2.22-length/2,w,h,length,1 if dy>1.5 else 0)
  for row,(y,style) in enumerate(zip([26.04,21.8,17.56],['left','through','right'])):
   start=3+6*(face%2)+(3 if row==0 else 0)
   for col,spec in [(3,'!('+enabled([1,2,start,start+1,start+2])+')'),(4,enabled([2,start+2])),(5,enabled([start]))]:
    name='f'+str(face)+'_'+style+str(col)
    bone(name,**rot)
    lens(y,-2.45,style,col,3.88)
    vis[name]=spec
 # Icon tile 10 in the same indexed atlas as the other devices.
 pen=ImageDraw.Draw(icons)
 pen.rounded_rectangle((130,130,189,189),10,fill=2,outline=7,width=3)
 for y,c in [(139,3),(149,3),(159,5)]:pen.ellipse((156,y-4,164,y+4),fill=c)
 pen.rectangle((158,164,162,170),fill=13)
 pen.rectangle((140,170,180,182),fill=13)
 pen.rectangle((143,172,177,179),fill=14)
 for x in range(147,177,6):pen.line((x,172,x,179),fill=15)
 pen.line((143,175,177,175),fill=15)
 def model(id,tex,bones):
  return dict(description=dict(identifier=id,texture_width=tex,texture_height=tex,visible_bounds_width=2,visible_bounds_height=2,visible_bounds_offset=[0,.9,0]),bones=bones)
 geo='geometry.lds_solar'
 plate=dict(origin=[-7.75,.25,-.35],size=[15.5,15.5,.7],uv={face:dict(uv=[128,128],uv_size=[64,64]) for face in ('north','south')})
 icon=model(geo+'_icon',256,[dict(name='badge',cubes=[plate])])
 icon['item_display_transforms']=dict(gui=dict(rotation=[0,0,0],translation=[0,0,0],scale=[1,1,1]))
 put('RP/models/blocks/solar.geo.json',{'format_version':'1.21.0','minecraft:geometry':[model(geo,512,models),icon]})
 def mat(name):return {'*':dict(texture=name,render_method='alpha_test',ambient_occlusion=0.0,face_dimming=False)}
 desc=dict(identifier=ident,menu_category=dict(category='construction',group='lds:signals'),states={'lds:phase':list(range(15))})
 comp={'minecraft:geometry':dict(identifier=geo,bone_visibility=vis),'minecraft:material_instances':mat('ld_signal'),
 'minecraft:item_visual':dict(geometry=dict(identifier=geo+'_icon'),material_instances=mat('ld_signal_icons')),
 'minecraft:collision_box':[dict(origin=[-6.4,0,-6.4],size=[12.8,5.2,12.8]),dict(origin=[-1,5.2,-1],size=[2,10.8,2])],
 'minecraft:selection_box':dict(origin=[-6.4,0,-6.4],size=[12.8,16,12.8]),'minecraft:light_dampening':0}
 put('BP/blocks/solar.json',{'format_version':'1.26.60','minecraft:block':dict(description=desc,components=comp)})

