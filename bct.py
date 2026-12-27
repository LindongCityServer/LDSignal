"""Single indexed emblem per device. Structural members have no maker marks."""
from PIL import Image,ImageDraw,ImageFont
import json

def brand(root):
    textures=root/'RP/textures/blocks'
    models=root/'RP/models/blocks'
    def load(key):return Image.open(textures/('ld_'+key+'.png')).copy()
    def save(im,key,bits=4):
        im.save(textures/('ld_'+key+'.png'),**({'bits':bits} if im.mode=='P' else {}))
    def face(key,index,side,box):
        f=models/(key+'.geo.json')
        data=json.loads(f.read_bytes())
        c=data['minecraft:geometry'][0]['bones'][0]['cubes'][index]
        assert side in c['uv']
        c['uv'][side]={'uv':box[:2],'uv_size':box[2:]}
        f.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')),encoding='utf8')
    def emblem(im,x,y,c,a):
        for j,line in enumerate(['..r.........','..r..######.','.rrr...#####','rrrrr....###','.rrr....###.','..r..#####..','.##.#######.','.##.....###.','.##.....###.','##########..','#########...']):
            for i,v in enumerate(line):
                if v!='.':im.putpixel((x+i,y+j),a if v=='r' else c)
    # One tiny plate, sharing the free area of the original 4-bit sheet.
    im=load('cabinet')
    plate=Image.new('P',(172,86),8)
    plate.putpalette(im.getpalette())
    pen=ImageDraw.Draw(plate);pen.fontmode='1'
    pen.rectangle((1,1,170,84),outline=0)
    pen.rectangle((2,2,169,83),fill=9)
    for x in (4,167):
        for y in (4,81):pen.rectangle((x,y,x+1,y+1),fill=2)
    emblem(plate,9,3,15,12)
    def label(x,y,t,color=0):
        pen.text((x,y),t,font=ImageFont.truetype('C:/Windows/Fonts/simsun.ttc',12),fill=color)
    label(25,3,'北辰交通',15)
    label(80,3,'交通信号控制机')
    pen.rectangle((8,18,163,44),outline=0)
    pen.rectangle((8,18,64,44),fill=0)
    pen.line((65,31,163,31),fill=0)
    label(12,19,'产品系列',9);label(12,32,'生产日期',9)
    for j,t in enumerate(['XC-01','2026-12']):
        pen.text((73,18+13*j),t,font=ImageFont.truetype('C:/Windows/Fonts/consolab.ttf',13),fill=0)
    label(8,45,'临东北辰交通技术有限公司')
    label(8,58,'厂址：临东市铁西区')
    label(44,71,'临东交通信号设备厂')
    im.paste(plate,(82,169));save(im,'cabinet')
    for k in ['box','large_box']:
        path=models/(k+'.geo.json')
        doc=json.loads(path.read_bytes())
        cubes=doc['minecraft:geometry'][0]['bones'][0]['cubes']
        w,_,d=cubes[0]['size']
        # Lower right of the clear panel between the rear vents.
        # Tile the rear around the plate. No underlying face at the same depth.
        del cubes[0]['uv']['south']
        x=-w*.41
        def rear(l,b,r,t):
            uv=[4+72*(l/w+.5),154+92*(15.325-t)/14.65]
            cubes.append(dict(origin=[l,b,d/2-.01],size=[r-l,t-b,.01],
                uv={'south':dict(uv=uv,uv_size=[72*(r-l)/w,92*(t-b)/14.65])}))
        rear(-w/2,.675,w/2,6.24)
        rear(-w/2,7.365,w/2,15.325)
        rear(-w/2,6.24,x,7.365)
        rear(x+2.25,6.24,w/2,7.365)
        cubes.append(dict(origin=[x,6.24,d/2-.01],size=[2.25,1.125,.01],
                          uv={'south':dict(uv=[82,169],uv_size=[172,86])}))
        if k=='box':
            from copy import deepcopy
            mounted=deepcopy(doc['minecraft:geometry'][0])
            mounted['description'].update(identifier='geometry.lds_box_mounted',visible_bounds_offset=[0,.5,.4])
            parts=mounted['bones'][0]['cubes']
            for cube in parts:
                cube['origin'][2]=round(cube['origin'][2]+5.4,5)
            # Two brackets leave the rear plate clear. They terminate inside
            # the neighbouring post and also engage both lattice uprights.
            for y in (3.5,11.5):
                parts.append(dict(origin=[-3.5,y,9.54],size=[7,1.1,4.66],
                    uv={side:dict(uv=[108,159],uv_size=[2,2]) for side in ['south','up','down','east','west']}))
            doc['minecraft:geometry'].append(mounted)
        path.write_text(json.dumps(doc,separators=(',',':')),encoding='utf8')
    im=load('signal')
    y=2
    for parts,h in [('round left through right uturn tram bike bike_left',120),('ped',86),('screen',62),('timer',78)]:
        im.paste(0,(499,y,512,y+h))
        emblem(im,499,y+h//4,7,11)
        for k in parts.split():face(k,0,'east',(499,y,13,h))
        y+=h+3
    im.paste(13,(136,0,174,8))
    small=['0101110','1110001','0100110','0010001','0011110']
    def mini(a,x,y,color):
        for j,line in enumerate(small):
            for i,bit in enumerate(line):
                if bit=='1':a.putpixel((x+i,y+j),color)
    im.paste(0,(138,1,172,7))
    im.paste(13,(139,2,171,6))
    mini(im,150,1,0)
    face('solar',14,'south',(136,0,38,8))
    save(im,'signal')
    im=load('column')
    im.paste(1,(48,4,72,130))
    emblem(im,54,83,0,0)
    save(im,'column',2)
    face('ped_column',0,'south',(48,4,24,126))
    im=load('rail')
    im.paste(im.getpixel((20,4)),(162,182,250,197))
    emblem(im,174,184,(20,28,36,255),(20,28,36,255))
    face('rail_signal',13,'south',(162,182,88,15))
    save(im,'rail')
    im=load('signal_icons')
    for j,row in enumerate(['01000','11110','01001','00110','01001','01110']):
        for i,c in enumerate(row):
            if c=='1':im.putpixel((209+i,170+j),7)
    save(im,'signal_icons')
    face('ped_button',0,'east',(209,168,5,10))
    for key in ('its','its_on'):
        im=load(key)
        im.paste(2,(32,52,64,64));mini(im,44,55,0)
        im.paste(3,(0,44,18,52));mini(im,6,46,0)
        save(im,key,2)
    # Put a single mark outside each mounting bracket.
    for k in ('its_dome','its_lidar'):face(k,0,'south',(32,54,32,8))
    face('its_camera',0,'west',(26,58,4,4))
    for k in ('its_radar','its_flash','its_rsu'):
        face(k,0,'east',(43,52,9,12))
    for i in [*range(13),14]:
        k='vms'+str(i);im=load(k)
        im.paste(1,(0,12,12,16))
        for j,row in enumerate(['010110','111001','010110','001111']):
            for x,v in enumerate(row):
                if v=='1':im.putpixel((x+3,12+j),2)
        save(im,k,2)
    face('vms',0,'down',(0,12,12,4))
    # Only the inactive paver and stud carry the tiny star.
    im=load('strip0')
    for x,y in ((9,9),(8,9),(10,9),(9,8),(9,10)):
        im.putpixel((x,y),1-im.getpixel((x,y)))
    save(im,'strip0',1)
