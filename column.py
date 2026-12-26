"""Pedestrian column. Two-bit indexed atlas with a printed bezel and no baked text."""
from PIL import Image,ImageDraw

def column(root,put,blocks,names,perms,terrain,src,sprites,digits):
    atlas=Image.new('P',(128,256),1)
    atlas.putpalette(bytes.fromhex('090b10decda8f12c330ae989'))
    pen=ImageDraw.Draw(atlas)
    for y in (20,54):
        pen.ellipse((8,y-15,38,y+15),fill=0)
    pen.rectangle((6,76,40,221),fill=0)
    pen.rectangle((64,0,127,191),fill=0)
    for i,(name,color) in enumerate([('stand',3),('walk',5),('step',5)]):
        x,y=sprites[name,color]
        mask=src.crop((x+15,y+5,x+81,y+91)).resize((44,57),Image.Resampling.NEAREST)
        atlas.paste(2 if not i else 3,(74,4+i*64,118,61+i*64),mask.point([255 if v==color else 0 for v in range(256)],'L'))
    for i in range(4):pen.rectangle((65+i*14,210,76+i*14,221),fill=i)
    base='textures/blocks/ld_column'
    atlas.save(root/('RP/'+base+'.png'),bits=2)
    glow=atlas.point([0,0,255,255]+[0]*252,'L')
    Image.merge('RGB',(Image.new('L',atlas.size,0),glow,Image.new('L',atlas.size,185))).save(root/('RP/'+base+'_mer.png'))
    put('RP/'+base+'.texture_set.json',{'format_version':'1.16.100','minecraft:texture_set':dict(color='ld_column',metalness_emissive_roughness='ld_column_mer')})
    terrain['texture_data']['ld_column']=dict(textures=base)
    ident='lds:ped_column'
    blocks[ident]=dict(sound='metal')
    names.append('tile.'+ident+'.name=LD Signal · 立柱式行人信号灯')
    geo='geometry.lds_ped_column'
    def uv(x,y,w,h):return dict(uv=[x,y],uv_size=[w,h])
    faces={side:uv(81,212,6,6) for side in 'up down south west east'.split()}
    faces['north']=uv(0,0,46,240)
    box=dict(origin=[-2.3,0,-1.5],size=[4.6,24,3])
    bones=[dict(name='body',cubes=[dict(**box,uv=faces)])]
    vis={}
    def panel(name,x,y,w,h,rect,expr):
        bones.append(dict(name=name,cubes=[dict(origin=[round(x-w/2,5),round(y-h/2,5),-1.53],size=[w,h,.01],uv=dict(north=rect))]))
        vis[name]=expr
    s,t,u=["q.block_state('lds:"+v+"')" for v in 'stu']
    for i,name in enumerate(('stop','walk','step')):
        panel(name,0,22,1.68,2.2,uv(74,4+64*i,44,57),f'{s} == {i+1}')
    for side,x,q in [('t',-1.04,t),('u',1.04,u)]:
        for seg,(dx,dy) in zip('abcdefg',[(0,1.5),(.74,.75),(.74,-.75),(0,-1.5),(-.74,-.75),(-.74,.75),(0,0)]):
            term=' || '.join(f'{q} == {j}' for j,pattern in enumerate(digits[:16 if side=='t' else 10]) if seg in pattern)
            gate=f'{t} > 0' if side=='t' else f'({t} > 0 || {u} > 0)'
            for col,cond in [(2,f'{s} == 1'),(3,f'{s} >= 2')]:
                panel(side+seg+str(col),(x+dx)*.54,18.6+dy*.54,(1.21 if dx==0 else .32)*.54,(.33 if dx==0 else 1.23)*.54,uv(67+14*col,212,6,6),f'{cond} && {gate} && ({term})')
    model=dict(description=dict(identifier=geo,texture_width=128,texture_height=256,visible_bounds_width=2,visible_bounds_height=2,visible_bounds_offset=[0,.75,0]),bones=bones)
    put('RP/models/blocks/ped_column.geo.json',{'format_version':'1.21.0','minecraft:geometry':[model]})
    desc=dict(identifier=ident,menu_category=dict(category='construction',group='lds:signals'),traits={'minecraft:placement_direction':dict(enabled_states=['minecraft:cardinal_direction'],y_rotation_offset=180)},states={'lds:s':[0,1,2,3,4],'lds:t':list(range(16)),'lds:u':list(range(10))})
    hit=dict(origin=[-2.5,0,-1.5],size=[5,16,3])
    comp={'minecraft:geometry':dict(identifier=geo,bone_visibility=vis),'minecraft:material_instances':{'*':dict(texture='ld_column',render_method='opaque',face_dimming=False,ambient_occlusion=0.0)},'minecraft:selection_box':hit,'minecraft:collision_box':[hit],'minecraft:light_dampening':0}
    put('BP/blocks/ped_column.json',{'format_version':'1.26.60','minecraft:block':dict(description=desc,components=comp,permutations=perms)})

