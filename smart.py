"""Four shared two-colour swatches. Only the material changes at runtime."""
from PIL import Image, ImageDraw

devices = dict(led_pole='LED 信号灯竖杆', led_arm='LED 信号灯横臂',
               led_tile='发光地砖', road_stud='发光道钉')

def smart(root, put, blocks, names, perms):
    atlas = {}
    for state, color in enumerate(('171d24','ff3028','ffb512','12ee87')):
        name = 'ld_strip'+str(state)
        path = 'textures/blocks/'+name
        atlas[name] = dict(textures=path)
        img = Image.new('P',(16,16))
        img.putpalette(bytes.fromhex('646e78'+color))
        pen = ImageDraw.Draw(img)
        # Continuous strip, transposed strip, inset paver and paired reflectors.
        pen.rectangle((1,0,2,15),fill=1)
        pen.rectangle((0,1,15,2),fill=1)
        pen.rectangle((6,6,13,8),fill=1)
        pen.rectangle((6,11,13,13),fill=1)
        pen.rectangle((0,6,0,13),fill=0)
        img.save(root/('RP/'+path+'.png'),bits=1)
        mask=img.point([0,255 if state else 0]+[0]*254,'L')
        Image.merge('RGB',(Image.new('L',img.size,0),mask,Image.new('L',img.size,180))).save(root/('RP/'+path+'_mer.png'))
        put('RP/'+path+'.texture_set.json',{'format_version':'1.16.100','minecraft:texture_set':dict(color=name,metalness_emissive_roughness=name+'_mer')})
    for i,(k,title) in enumerate(devices.items()):
        ident='lds:'+k
        geo='geometry.lds_'+k
        blocks[ident]=dict(sound='metal')
        names.append('tile.'+ident+'.name=LD Signal · '+title)
        origin,size,rect=[
          ([-2,0,-2],[4,16,4],(0,5,4,10)),
          ([-8,6.5,-1.5],[16,3,3],(5,0,10,4)),
          ([-8,0,-8],[16,.125,16],(4,4,12,12)),
          ([-3,0,-2],[6,.1875,4],(5,5,10,10))][i]
        flat=i>=2
        def face(x,y,w,h):return dict(uv=[x,y],uv_size=[w,h])
        uv={} if flat else {f:face(5,4,2,1) for f in 'up down south west east'.split()}
        uv['up' if flat else 'north']=face(*rect)
        cube=dict(origin=origin,size=size,uv=uv)
        bones=[dict(name='body',cubes=[cube])]
        if k=='led_arm':
            for side,x in [('left',-14.1),('right',8)]:
                bones.append(dict(name=side,cubes=[dict(origin=[x,6.5,-1.5],size=[6.1,3,3],uv={a:b for a,b in uv.items() if a not in ('east','west')})]))
        model=dict(description=dict(identifier=geo,texture_width=16,texture_height=16,visible_bounds_width=2,visible_bounds_height=2,visible_bounds_offset=[0,.5,0]),bones=bones)
        variants=[model]
        if not flat:
            from copy import deepcopy
            diagonal=deepcopy(model)
            diagonal['description']['identifier']=geo+'_diagonal'
            diagonal['bones']=diagonal['bones'][:1]
            body=diagonal['bones'][0]
            body.update(pivot=[0,8,0],rotation=[0,45,0])
            if k=='led_arm':
                half=8*2**.5
                body['cubes'][0]['origin'][0]=-half
                body['cubes'][0]['size'][0]=2*half
            variants.append(diagonal)
        put('RP/models/blocks/'+k+'.geo.json',{'format_version':'1.21.0','minecraft:geometry':variants})
        desc=dict(identifier=ident,menu_category=dict(category='construction',group='lds:signals'),traits={'minecraft:placement_direction':dict(enabled_states=['minecraft:cardinal_direction'],y_rotation_offset=180)},states={'lds:s':[0,1,2,3]})
        def mat(s):return {'*':dict(texture='ld_strip'+str(s),render_method='opaque',face_dimming=False,ambient_occlusion=0.0)}
        box=dict(origin=origin,size=size if not flat else [size[0],1,size[2]])
        comp={'minecraft:geometry':dict(identifier=geo),'minecraft:material_instances':mat(0),'minecraft:selection_box':box,'minecraft:collision_box':False if flat else [box],'minecraft:light_dampening':0}
        if k=='led_arm':
            desc['states']['lds:join']=[0,1,2,3]
            comp['minecraft:geometry']['bone_visibility']={side:f"q.block_state('lds:join') == {i} || q.block_state('lds:join') == 3" for i,side in enumerate(['left','right'],1)}
        rules=perms+[dict(condition=f"q.block_state('lds:s') == {s}",components={'minecraft:material_instances':mat(s)}) for s in (1,2,3)]
        if flat:
            # Same light level for red/amber/green; only off changes lighting.
            for rule in rules[-3:]:
                rule['components']['minecraft:light_emission']=8 if k=='led_tile' else 7
        if not flat:
            if k=='led_arm':
                desc['states']['lds:join'].append(4)
                condition="q.block_state('lds:join') == 4"
            else:
                desc['states']['lds:diagonal']=[False,True]
                condition="q.block_state('lds:diagonal')"
            rules.append(dict(condition=condition,components={'minecraft:geometry':dict(identifier=geo+'_diagonal')}))
        put('BP/blocks/'+k+'.json',{'format_version':'1.26.60','minecraft:block':dict(description=desc,components=comp,permutations=rules)})
    return atlas
