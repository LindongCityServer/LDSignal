from PIL import Image,ImageDraw,ImageFont

def railway(root,put,blocks,names,perms):
    tex=Image.new('RGBA',(256,256))
    draw=ImageDraw.Draw(tex)
    black='#111723'
    yellow='#ffbf15'
    for i,c in enumerate([black,yellow,'#354252','#060912']):
        draw.rectangle((i*16,0,i*16+15,15),fill=c)
    for i,c in enumerate(['#32141a','#434853','#ff2621','#fffbe6']):
        x=i*56
        draw.ellipse((x+2,18,x+53,69),fill='#050811',outline='#414d60',width=2)
        draw.ellipse((x+11,27,x+44,60),fill=c,outline=black,width=2)
        draw.ellipse((x+19,34,x+27,39),fill=['#64353c','#656b73','#ffad82','white'][i])
    def label(x,y,w,h,s,size):
        draw.rectangle((x,y,x+w-1,y+h-1),fill=yellow)
        font=ImageFont.truetype('msyhbd.ttc',size)
        draw.text((x+w/2,y+h/2-1),s,font=font,fill=black,anchor='mm')
    label(0,80,240,40,'',30)
    label(0,80,76,40,'小心',30)
    label(164,80,76,40,'火车',30)
    label(0,166,160,38,'灭灯停用',34)
    # A red warning aspect, matching the two upper lenses.
    label(0,128,160,38,'红灯停车',34)
    tex.save(root/'RP/textures/blocks/ld_rail.png')
    mer=Image.new('RGB',tex.size,(0,0,185))
    for x in (112,168):
        ImageDraw.Draw(mer).ellipse((x+13,29,x+42,58),fill=(0,255,100))
    mer.save(root/'RP/textures/blocks/ld_rail_mer.png')
    put('RP/textures/blocks/ld_rail.texture_set.json',{'format_version':'1.16.100','minecraft:texture_set':dict(color='ld_rail',metalness_emissive_roughness='ld_rail_mer')})
    for head,k,title in [(False,'rail_base','铁路道口灯杆'),(True,'rail_signal','铁路道口信号机')]:
        ident='lds:'+k
        blocks[ident]=dict(sound='metal')
        names.append('tile.'+ident+'.name=LD Signal · '+title)
        geo='geometry.lds_'+k
        bones={'body':[]}
        def cube(x,y,z,w,h,d,col=0,bone='body',front=None):
            uv={f:dict(uv=[16*col+4,4],uv_size=[6,6]) for f in 'north south east west up down'.split()}
            if front:
                a,b,u,v=front
                if bone!='body' or u==56:uv={}
                uv['north']=dict(uv=[a,b],uv_size=[u,v])
            c=dict(origin=[x-w/2,y-h/2,z-d/2],size=[w,h,d],uv=uv)
            bones.setdefault(bone,[]).append(c)
            return c
        for i in range(11 if head else 8):
            cube(0,1+2*i,0,1.4,2,1.4,i%2)
        if head:
            cube(0,22.5,0,1.4,1,1.4)
            cube(0,22.7,-.9,2.5,2.5,.1,front=(0,16,56,56))
            for angle,z in [(30,-1),(-30,-1.65)]:
                cube(0,16.8,z,16,8/3,.36,1,front=(0,80,240,40)).update(pivot=[0,16.8,z],rotation=[0,0,angle])
            cube(0,9,0,13,.8,.9,2)
            for x,y,name in [(-6,9,'left'),(6,9,'right'),(0,3,'white')]:
                cube(x,y,-1,3.8,3.8,2.6,3)
                off=name+'_off'
                cube(x,y,-2.5,5.6,5.6,.1,bone=off,front=(56 if not x else 0,16,56,56))
                cube(x,y,-2.5,5.6,5.6,.1,bone=name,front=(168 if not x else 112,16,56,56))
                cube(x,y+1.98,-3.2,3,.27,2.3)
                for side in (-1,1):
                    cube(x+side*1.67,y+1.43,-3.2,.36,1.17,2.1)
        else:
            for w,y,h in [(5,.25,.5),(3,.8,.6),(2,1.6,1)]:
                cube(0,y,0,w,h,w)
            for x in (-1.6,-.3):cube(x,9,.72,.16,13,.16,2)
            for y in range(3,16,2):cube(-.95,y,.72,1.4,.14,.16,2)
            cube(0,13.8,-1,8,3.8,.32,1,front=(0,128,160,76))
        model=dict(description=dict(identifier=geo,texture_width=256,texture_height=256,visible_bounds_width=2,visible_bounds_height=2,visible_bounds_offset=[0,.75,0]),bones=[dict(name=n,cubes=c) for n,c in bones.items()])
        put('RP/models/blocks/'+k+'.geo.json',{'format_version':'1.21.0','minecraft:geometry':[model]})
        desc=dict(identifier=ident,menu_category=dict(category='construction',group='lds:signals'),traits={'minecraft:placement_direction':dict(enabled_states=['minecraft:cardinal_direction'],y_rotation_offset=180)})
        g=dict(identifier=geo)
        w=16 if head else 8
        comp={'minecraft:geometry':g,'minecraft:material_instances':{'*':dict(texture='ld_rail',render_method='alpha_test',face_dimming=False,ambient_occlusion=0.0)},'minecraft:selection_box':dict(origin=[-w/2,0,-3],size=[w,16,6]),'minecraft:collision_box':[dict(origin=[-1,0,-1],size=[2,16,2])],'minecraft:light_dampening':0}
        rules=perms.copy()
        if head:
            desc['states']={'lds:aspect':[0,1,2]}
            g['bone_visibility']={n:f"q.block_state('lds:aspect') == {i}" for i,n in enumerate(['white','left','right'])}
            for i,n in enumerate(['white','left','right']):
                g['bone_visibility'][n+'_off']=f"q.block_state('lds:aspect') != {i}"
            comp['minecraft:light_emission']=8
            rules.append(dict(condition="q.block_state('lds:aspect') != 0",components={'minecraft:tick':dict(interval_range=[10,10],looping=True),'lds:rail_flash':{}}))
        put('BP/blocks/'+k+'.json',{'format_version':'1.26.60','minecraft:block':dict(description=desc,components=comp,permutations=rules)})
