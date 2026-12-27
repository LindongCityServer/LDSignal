"""Three structural blocks. The truss reuses the placement-only arm component."""
import math,struct,zlib

parts={'etc_bend':'ETC 龙门架斜肩','vms_truss':'情报板龙门架桁架','vms_leg':'龙门架格构立柱'}

def gantries(root,put,blocks,names,terrain,perms):
    # A single opaque palette entry, 1 bit per pixel including the entire frame.
    def chunk(tag,data):
        return struct.pack('>I',len(data))+tag+data+struct.pack('>I',zlib.crc32(tag+data))
    png=bytes.fromhex('89504e470d0a1a0a')+chunk(b'IHDR',struct.pack('>IIBBBBB',16,16,1,3,0,0,0))
    png+=chunk(b'PLTE',bytes.fromhex('bfc5c9'))+chunk(b'IDAT',zlib.compress(bytes(48),9))+chunk(b'IEND',b'')
    (root/'RP/textures/blocks/ld_gantry.png').write_bytes(png)
    terrain['texture_data']['ld_gantry']={'textures':'textures/blocks/ld_gantry'}
    for k,title in parts.items():
        ident='lds:'+k
        geo='geometry.lds_'+k
        cubes=[]
        def member(center,size,omit='',rotation=None):
            uv={side:dict(uv=[4,4],uv_size=[8,8]) for side in 'north south east west up down'.split() if side not in omit.split()}
            cube=dict(origin=[round(x-s/2,5) for x,s in zip(center,size)],size=[round(s,5) for s in size],uv=uv)
            if rotation:cube.update(pivot=center,rotation=rotation)
            cubes.append(cube)
        desc=dict(identifier=ident,menu_category=dict(category='construction',group='lds:signals'))
        comp={'minecraft:geometry':dict(identifier=geo),'minecraft:material_instances':{'*':dict(texture='ld_gantry',render_method='opaque')},'minecraft:light_dampening':0}
        if k=='etc_bend':
            # Bedrock positive pitch moves the upper end towards local -Z. The straight arm spigot enters from z=-8.
            member([0,1,0],[4,2,4])
            member([0,4.65,-1.5],[3.4,7.8,3.4],'up down',[23.2,0,0])
            member([0,8,-4.65],[3,3,6.7])
            desc['traits']={'minecraft:placement_direction':dict(enabled_states=['minecraft:cardinal_direction'],y_rotation_offset=0)}
            rules=perms
            hit=dict(origin=[-2,0,-8],size=[4,9.5,10])
            collision=[dict(origin=[-2,0,-4],size=[4,6.5,6]),dict(origin=[-1.5,6.5,-8],size=[3,3,7])]
        elif k=='vms_leg':
            # Square, quarter-turn symmetric column. The collar is also a splice
            # between courses and a bearing surface under the bottom chords.
            member([0,15.5,0],[10.5,1,10.5])
            for side in [-1,1]:
                for back in [-1,1]:
                    member([side*3.65,7.5,back*3.65],[1.55,15,1.55],'up')
                member([0,7.5,side*3.65],[.78,16.3,.78],'up down',[0,0,side*24.8])
                member([side*3.65,7.5,0],[.78,16.3,.78],'up down',[side*24.8,0,0])
            hit=dict(origin=[-5.25,0,-5.25],size=[10.5,16,10.5])
            collision=[dict(origin=[-4.425,0,-4.425],size=[8.85,16,8.85])]
            rules=[]
        else:
            # The central rail remains at the existing screen pin elevation.
            member([0,15.4,0],[16,1.2,9.6])
            member([0,8,0],[14.6,.92,3.2],'east west')
            member([0,.72,0],[1.9,1.44,7.2],'north south')
            for sign in [-1,1]:
                member([0,.76,sign*4.1],[16,1.52,1.4])
                member([sign*7.65,8.16,0],[.70,13.28,9.2],'up down')
                member([sign*3.62,8.02,0],[.84,15.45,1.6],'up down',[0,0,-sign*27.4])
                member([sign*3.75,.71,0],[10.55,.75,.78],'east west',[0,sign*43,0])
            desc['states']={'lds:ns':[False,True]}
            comp['lds:align_arm']={}
            rules=[dict(condition="q.block_state('lds:ns')",components={'minecraft:transformation':dict(rotation=[0,90,0])})]
            hit=dict(origin=[-8,0,-4.8],size=[16,16,9.6])
            collision=[hit]
        comp['minecraft:selection_box']=hit
        comp['minecraft:collision_box']=collision
        model=dict(description=dict(identifier=geo,texture_width=16,texture_height=16,visible_bounds_width=2,visible_bounds_height=2,visible_bounds_offset=[0,.5,0]),bones=[dict(name='body',cubes=cubes)])
        put('RP/models/blocks/'+k+'.geo.json',{'format_version':'1.21.0','minecraft:geometry':[model]})
        spec=dict(description=desc,components=comp)
        if rules:spec['permutations']=rules
        put('BP/blocks/'+k+'.json',{'format_version':'1.26.60','minecraft:block':spec})
        blocks[ident]=dict(sound='metal')
        names.append('tile.'+ident+'.name=LD Signal · '+title)
