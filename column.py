"""Pedestrian column. Two-bit indexed atlas with a printed bezel and no baked text."""
from PIL import Image,ImageDraw

def column(root,put,blocks,names,perms,terrain,src,sprites,digits):
    atlas=Image.new('P',(256,256),1)
    atlas.putpalette(bytes.fromhex('090b10decda8f12c330ae989'))
    pen=ImageDraw.Draw(atlas)
    # 16-unit fascia. UVs are sampled twice as densely vertically.
    for y in (21,60):
        pen.ellipse((151,y-18,168,y+17),fill=0)
    pen.rectangle((127,82,192,237),fill=0)
    for y in (30,84):
        pen.ellipse((11,y-26,36,y+25),fill=0)
    pen.rectangle((4,114,43,239),fill=0)
    for y in range(114,240):
        assert atlas.getpixel((4,y))==atlas.getpixel((43,y))==0
    pen.rectangle((64,0,119,191),fill=0)
    for i,(name,color) in enumerate([('stand',3),('walk',5),('step',5)]):
        x,y=sprites[name,color]
        mask=src.crop((x+16,y+16,x+80,y+80)).resize((48,48),Image.Resampling.NEAREST)
        atlas.paste(2 if not i else 3,(72,8+i*64,120,56+i*64),mask.point([255 if v==color else 0 for v in range(256)],'L'))
        # Match the circular lens outside the icon instead of drawing a black square.
        for v in range(48):
            for u in range(48):
                if (u-23.5)**2+(v-23.5)**2>25.4**2:atlas.putpixel((72+u,8+i*64+v),1)
    for i in range(4):pen.rectangle((65+i*14,210,76+i*14,221),fill=i)
    assert all(atlas.getpixel((x,y))==1 for y in range(240) for x in (120,199))
    assert all(atlas.getpixel((160,y))==0 for y in (21,60,82,237))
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
    faces['north']=uv(120,0,80,240)
    box=dict(origin=[-8,0,-2],size=[16,24,4])
    bones=[dict(name='body',cubes=[dict(**box,uv=faces)])]
    vis={}
    def panel(name,x,y,w,h,rect,expr):
        bones.append(dict(name=name,cubes=[dict(origin=[round(x-w/2,5),round(y-h/2,5),-2.22],size=[w,h,.01],uv=dict(north=rect))]))
        vis[name]=expr
    s,t,u=["q.block_state('lds:"+v+"')" for v in 'stu']
    for i,name in enumerate(('stop','walk','step')):
        panel(name,0,21.9,3.4,3.4,uv(72,8+64*i,48,48),f'{s} == {i+1}')
    for side,x,q in [('t',-1.04,t),('u',1.04,u)]:
        for seg,(dx,dy) in zip('abcdefg',[(0,1.5),(.74,.75),(.74,-.75),(0,-1.5),(-.74,-.75),(-.74,.75),(0,0)]):
            term=' || '.join(f'{q} == {j}' for j,pattern in enumerate(digits[:16 if side=='t' else 10]) if seg in pattern)
            gate=f'{t} > 0' if side=='t' else f'({t} > 0 || {u} > 0)'
            for col,cond in [(2,f'{s} == 1'),(3,f'({s} >= 2 || ({s} == 0 && {t} == 0 && {u} >= 1 && {u} <= 3))')]:
                panel(side+seg+str(col),(x+dx)*.60,18+dy*.60,(1.21 if dx==0 else .32)*.60,(.33 if dx==0 else 1.23)*.60,uv(67+14*col,212,6,6),f'{cond} && {gate} && ({term})')
    model=dict(description=dict(identifier=geo,texture_width=256,texture_height=256,visible_bounds_width=2,visible_bounds_height=2,visible_bounds_offset=[0,.75,0]),bones=bones)
    from copy import deepcopy
    tall=deepcopy(model)
    tall['description']['identifier']=geo+'_tall'
    tall['bones'][0]['cubes'][0]['uv']['north']=uv(0,0,48,144)
    tall['bones'][0]['cubes'][0]['uv']['south']=uv(48,4,24,126)
    for bone in tall['bones'][1:]:
        c=bone['cubes'][0]
        if bone['name'] in ('stop','walk','step'):
            c['origin'][:2]=[-4,15]
            c['size'][:2]=[8,8]
        else:
            for axis,old,new in [(0,0,0),(1,18,10)]:
                c['origin'][axis]=round(new+(c['origin'][axis]-old)*2.75,5)
                c['size'][axis]=round(c['size'][axis]*2.75,5)
    put('RP/models/blocks/ped_column.geo.json',{'format_version':'1.21.0','minecraft:geometry':[model,tall]})
    desc=dict(identifier=ident,menu_category=dict(category='construction',group='lds:signals'),traits={'minecraft:placement_direction':dict(enabled_states=['minecraft:cardinal_direction'],y_rotation_offset=180)},states={'lds:s':[0,1,2,3],'lds:t':list(range(16)),'lds:u':list(range(10))})
    hit=dict(origin=[-8,0,-2],size=[16,16,4])
    comp={'minecraft:geometry':dict(identifier=geo,bone_visibility=vis),'minecraft:material_instances':{'*':dict(texture='ld_column',render_method='opaque',face_dimming=False,ambient_occlusion=0.0)},'minecraft:selection_box':hit,'minecraft:collision_box':[hit],'minecraft:light_dampening':0}
    desc['states']['lds:tall']=[False,True]
    headRules=perms+[dict(condition="q.block_state('lds:tall')",components={'minecraft:geometry':dict(identifier=geo+'_tall',bone_visibility=vis)})]
    put('BP/blocks/ped_column.json',{'format_version':'1.26.60','minecraft:block':dict(description=desc,components=comp,permutations=headRules)})


    # Repeat the lower display seamlessly to the foot of the stack.
    part='lds:ped_base'
    blocks[part]=dict(sound='metal')
    names.append('tile.'+part+'.name=LD Signal · 立柱式行人灯加高底座')
    key='geometry.lds_ped_base'
    solid=dict(origin=[-8,0,-2],size=[16,16,4])
    baseUV={side:uv(81,212,6,6) for side in 'up down south west east north'.split()}
    model=dict(description=dict(identifier=key,texture_width=256,texture_height=256,visible_bounds_width=2,visible_bounds_height=1,visible_bounds_offset=[0,.5,0]),bones=[dict(name='body',cubes=[dict(**solid,uv=baseUV)])])
    lower=deepcopy(model)
    lower['description']['identifier']=key+'_panel'
    lower['bones'][0]['cubes'][0]['uv']['north']=uv(0,144,48,96)
    put('RP/models/blocks/ped_base.geo.json',{'format_version':'1.21.0','minecraft:geometry':[model,lower]})
    baseRules=perms+[dict(condition="q.block_state('lds:panel')",components={'minecraft:geometry':dict(identifier=key+'_panel')})]
    put('BP/blocks/ped_base.json',{'format_version':'1.26.60','minecraft:block':dict(description=dict(identifier=part,menu_category=desc['menu_category'],traits=desc['traits'],states={'lds:panel':[False,True]}),components={**comp,'minecraft:geometry':dict(identifier=key)},permutations=baseRules)})
