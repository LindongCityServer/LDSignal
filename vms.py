"""One seamless panel. All content, including lane signs, lives in DebugText."""
from PIL import Image

# 0 is unpowered; 1..6 are day and 7..12 night. The rear and bracket
# sample separate unlit swatches. The two emissive maps are shared.
def vms(root,put,blocks,names,perms,terrain):
    prefix='textures/blocks/'
    colors=[(255,42,40),(255,214,36),(42,255,78),(225,238,255),(28,220,255),(255,116,12)]
    for level in (1,2):
        mer=Image.new('RGB',(16,16),(0,0,195))
        mer.paste((0,44 if level==1 else 142,185),(0,0,12,12))
        mer.save(root/('RP/'+prefix+f'ld_vms_mer{level}.png'))
    def material(state):
        name='ld_vms'+str(state)
        return {'*':dict(texture=name,render_method='opaque',face_dimming=False,ambient_occlusion=0.0)}
    rules=perms.copy()
    for state in [*range(13),14]:
        name='ld_vms'+str(state)
        base=prefix+name
        terrain['texture_data'][name]=dict(textures=base)
        im=Image.new('P',(16,16),0)
        level=1 if state<=6 or state==14 else 2
        color=colors[(state-1)%6]
        shade=bytes(4+int(c*(.075 if level==1 else .17)) for c in color) if state else bytes([3,4,4])
        if state==14:shade=bytes((15,73,157))
        im.putpalette(shade+bytes.fromhex('10121386939e030404'))
        im.paste(1,(12,0,16,8))
        im.paste(2,(12,8,16,16))
        im.save(root/('RP/'+base+'.png'),bits=2)
        if not state:continue
        put('RP/'+base+'.texture_set.json',{'format_version':'1.16.100','minecraft:texture_set':dict(color=name,metalness_emissive_roughness=f'ld_vms_mer{level}')})
        rules.append(dict(condition=f"q.block_state('lds:glow') == {state}",components={
            'minecraft:material_instances':material(state),
            'minecraft:light_emission':2 if level==1 else 5}))

    ident='lds:vms'
    geo='geometry.lds_vms'
    blocks[ident]=dict(sound='metal')
    names.append('tile.'+ident+'.name=LD Signal · 拼接式电子情报板')
    def cube(origin,size,index):
        uv={f:dict(uv=[13,11 if index else 3],uv_size=[2,2]) for f in 'north south east west up down'.split()}
        return dict(origin=origin,size=size,uv=uv)
    front=cube([-8,0,6.0],[16,16,2.0],0)
    front['uv']['north']=dict(uv=[1,1],uv_size=[10,10])
    post=cube([-1,7,8],[2,2,6.625],6)
    post['uv'].pop('north')
    def model(name,parts):
        return dict(description=dict(identifier=name,texture_width=16,texture_height=16,visible_bounds_width=2,visible_bounds_height=2,visible_bounds_offset=[0,.5,.3]),bones=[dict(name='body',cubes=parts)])
    icon=cube([-8,0,-1],[16,16,2],0)
    icon['uv']['north']=front['uv']['north']
    panel=model(geo,[front])
    panel['bones'].append(dict(name='pin',cubes=[post]))
    put('RP/models/blocks/vms.geo.json',{'format_version':'1.21.0','minecraft:geometry':[panel,model(geo+'_icon',[icon])]})
    desc=dict(identifier=ident,menu_category=dict(category='construction',group='lds:signals'),traits={'minecraft:placement_direction':dict(enabled_states=['minecraft:cardinal_direction'],y_rotation_offset=180)})
    desc['states']={'lds:glow':list(range(15)),'lds:pin':[False,True]}
    mat=material(0)
    box=dict(origin=[-8,0,5.5],size=[16,16,2.5])
    comp={'minecraft:geometry':dict(identifier=geo,bone_visibility={'body':"q.block_state('lds:glow') != 13",'pin':"q.block_state('lds:glow') != 13 && q.block_state('lds:pin')"}),'minecraft:material_instances':mat,'minecraft:selection_box':box,'minecraft:collision_box':False,'minecraft:light_dampening':0,
          'minecraft:item_visual':dict(geometry=dict(identifier=geo+'_icon'),material_instances=mat),'lds:align_vms':{}}
    put('BP/blocks/vms.json',{'format_version':'1.26.60','minecraft:block':dict(description=desc,components=comp,permutations=rules)})
