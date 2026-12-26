"""Side mounts on 4/16 posts and 3/16 crossarms. No runtime device registrations."""
from PIL import Image,ImageDraw
from copy import deepcopy

roadside={
    'its_camera':'电子警察抓拍机',
    'its_flash':'LED 补光灯',
    'its_dome':'路口监控球机',
    'its_rsu':'C-V2X 路侧单元',
    'its_radar':'毫米波雷达',
    'its_lidar':'激光雷达',
}

def equipment(root,put,blocks,names,perms,terrain):
    im=Image.new('P',(64,64))
    im.putpalette(bytes.fromhex('0d1723' '505e6a' 'a2b2bc' 'eff2ee'))
    p=ImageDraw.Draw(im)
    for i in range(4):p.rectangle((i*8,56,i*8+7,63),fill=i)
    def lens(x,y,r):
        for j,c in [(0,1),(2,2),(3,0),(5,1),(6,0)]:
            if r>j:p.ellipse((x-r+j,y-r+j,x+r-j,y+r-j),fill=c)
        p.rectangle((x-2,y-3,x,y-2),fill=3)
        p.point((x+2,y+2),fill=2)
    # Lens, exposure sensor, IR window and four captive screws.
    p.rectangle((0,0,31,23),fill=0,outline=2)
    lens(12,12,9)
    p.rectangle((24,7,28,16),fill=1)
    p.rectangle((25,8,27,10),fill=2)
    for x in (2,29):
        for y in (2,21):p.point((x,y),fill=3)
    p.rectangle((32,0,63,19),fill=1,outline=3)
    for x in range(34,61,5):
        for y in range(2,16,4):
            p.rectangle((x,y,x+3,y+3),fill=0)
            p.rectangle((x+1,y+1,x+2,y+2),fill=3)
    p.rectangle((0,24,19,43),fill=0,outline=1)
    lens(10,34,8)
    # White RF radome, separate cooling fins, dark scanner band.
    p.rectangle((20,24,39,51),fill=3,outline=2)
    p.line((22,26,37,26),fill=2)
    p.rectangle((23,45,36,48),fill=1)
    for x in [24,27,30]:p.point((x,46),fill=3)
    p.rectangle((40,24,63,39),fill=2,outline=1)
    for x in range(42,63,3):p.line((x,26,x,37),fill=1)
    p.rectangle((40,40,63,51),fill=0)
    p.line((41,41,62,41),fill=1)
    for x in (43,49,55):p.rectangle((x,44,x+3,47),fill=1)
    p.line((44,44,45,44),fill=2)
    p.rectangle((0,44,17,53),fill=3)
    p.line((0,51,17,51),fill=2)
    for x in range(2,14,2):p.line((x,46,x,48),fill=1)
    # Keep the UVs and the 15 world faces. Only the diode cores emit.
    on=im.copy()
    on.putpalette(bytes.fromhex('0d1723' '505e6a' 'a2b2bc' 'e2f6ff'))
    mask=Image.new('L',im.size,0)
    emit=ImageDraw.Draw(mask)
    for x in range(34,61,5):
        for y in range(2,16,4):
            p.rectangle((x+1,y+1,x+2,y+2),fill=1)
            emit.rectangle((x+1,y+1,x+2,y+2),fill=255)
    base='textures/blocks/ld_its_on'
    on.save(root/('RP/'+base+'.png'),bits=2)
    Image.merge('RGB',(Image.new('L',im.size,0),mask,Image.new('L',im.size,170))).save(root/('RP/'+base+'_mer.png'))
    put('RP/'+base+'.texture_set.json',{'format_version':'1.16.100','minecraft:texture_set':dict(color='ld_its_on',metalness_emissive_roughness='ld_its_on_mer')})
    terrain['texture_data']['ld_its_on']=dict(textures=base)
    im.save(root/'RP/textures/blocks/ld_its.png',bits=2)
    terrain['texture_data']['ld_its']=dict(textures='textures/blocks/ld_its')
    for k,title in roadside.items():
        ident='lds:'+k
        geo='geometry.lds_'+k
        blocks[ident]=dict(sound='metal')
        names.append('tile.'+ident+'.name=LD Signal · '+title)
        cubes=[]
        def uv(rect):
            a,b,w,h=rect
            return dict(uv=[a,b],uv_size=[w,h])
        def box(x,y,z,w,h,d,c,front=None,side=None,back=None):
            faces={f:uv((8*c+2,58,4,4)) for f in 'north south east west up down'.split()}
            if front:faces['north']=uv(front)
            if side:faces['west']=faces['east']=uv(side)
            if back:faces['south']=uv(back)
            cubes.append(dict(origin=[x-w/2,y-h/2,z],size=[w,h,d],uv=faces))
        fins=(40,24,24,16)
        panel=(20,24,20,28)
        if k=='its_camera':
            box(0,10.5,.5,4,3,8.25,3,(0,0,32,24),(0,44,18,10),fins)
            box(0,12.2,-.75,4.5,.4,9.75,2)
            box(0,8.75,5.5,1.5,.5,2,1)
            start=5.5
        elif k=='its_flash':
            box(0,8,4.75,6,3.75,2,1,(32,0,32,20),back=fins)
            start=6.75
        elif k=='its_dome':
            box(0,7,4,4,1,4,3)
            box(0,5,4.25,3.5,3,3.5,0,(0,24,20,20))
            box(0,3.25,4.75,2.5,.5,2.5,1)
            start=5
        elif k=='its_rsu':
            box(0,8,4.5,4.5,6,2.5,3,panel,fins,fins)
            for x in (-1.65,1.65):box(x,13,5.5,.44,4,.44,1)
            start=7
        elif k=='its_radar':
            box(0,8,5,3.5,4.75,1.5,3,panel,back=fins)
            start=6.5
        else:
            band=(40,40,24,12)
            box(0,9.5,3.75,4,1,4,2)
            box(0,8,3.875,3.75,2,3.75,0,band,band,band)
            box(0,6.5,3.75,4,1,4,2)
            start=7.625
        body=deepcopy(cubes)
        # Centre the inventory model without an in-world display entity.
        lo=[min(c['origin'][i] for c in body) for i in range(3)]
        hi=[max(c['origin'][i]+c['size'][i] for c in body) for i in range(3)]
        factor=14/max(b-a for a,b in zip(lo,hi))
        for c in body:
            c['origin']=[round((v-(lo[i]+hi[i])/2)*factor+(8 if i==1 else 0),4) for i,v in enumerate(c['origin'])]
            c['size']=[round(v*factor,4) for v in c['size']]
        box(0,8,start,1.25,1,13.5-start,2)
        # The plate rear is fully buried in all four supports.
        box(0,8,13.5,2.5,2.5,1.125,1)
        del cubes[-1]['uv']['south']
        del cubes[-2]['uv']['south']
        if k not in ('its_camera','its_dome'):
            del cubes[-2]['uv']['north']
        def model(name,parts):
            return dict(description=dict(identifier=name,texture_width=64,texture_height=64,visible_bounds_width=2,visible_bounds_height=2,visible_bounds_offset=[0,.5,.3]),bones=[dict(name='body',cubes=parts)])
        put('RP/models/blocks/'+k+'.geo.json',{'format_version':'1.21.0','minecraft:geometry':[model(geo,cubes),model(geo+'_icon',body)]})
        desc=dict(identifier=ident,menu_category=dict(category='construction',group='lds:signals'),traits={'minecraft:placement_position':dict(enabled_states=['minecraft:block_face'])})
        mat={'*':dict(texture='ld_its',render_method='opaque')}
        hit=dict(origin=[lo[0],min(7.5,lo[1]),lo[2]],size=[hi[0]-lo[0],max(8.5,hi[1])-min(7.5,lo[1]),8-lo[2]])
        comp={'minecraft:geometry':dict(identifier=geo),'minecraft:material_instances':mat,'minecraft:collision_box':False,'minecraft:selection_box':hit,'minecraft:light_dampening':0,
              'minecraft:item_visual':dict(geometry=dict(identifier=geo+'_icon'),material_instances=mat),
              'minecraft:placement_filter':dict(conditions=[dict(allowed_faces=['north','south','west','east'],block_filter=['lds:pole','lds:arm_x','lds:led_pole','lds:led_arm'])])}
        turns=[dict(condition=r['condition'].replace('cardinal_direction','block_face'),components=r['components']) for r in perms]
        if k=='its_flash':
            # 0 unregistered (including 1.5.3), 1 auto-off, 2 auto-on, 3 on, 4 off.
            desc['states']={'lds:fill':[0,1,2,3,4]}
            state="q.block_state('lds:fill')"
            turns.append(dict(condition=state+' == 0',components={'minecraft:tick':dict(interval_range=[20,100],looping=False),'lds:fill_init':{}}))
            turns.append(dict(condition=state+' == 2 || '+state+' == 3',components={
                'minecraft:light_emission':10,
                'minecraft:material_instances':{'*':dict(texture='ld_its_on',render_method='opaque',face_dimming=False,ambient_occlusion=0.0)}}))
        put('BP/blocks/'+k+'.json',{'format_version':'1.26.60','minecraft:block':dict(description=desc,components=comp,permutations=turns)})
