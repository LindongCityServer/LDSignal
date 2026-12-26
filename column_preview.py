from PIL import Image, ImageDraw, ImageFont
import json
tex=Image.open('RP/textures/blocks/ld_column.png').convert('RGB')
model=json.load(open('RP/models/blocks/ped_column.geo.json'))['minecraft:geometry'][0]
out=Image.new('RGB',(600,696),'#303640')
draw=ImageDraw.Draw(out)
font=ImageFont.truetype('msyhbd.ttc',46)
for cx,lamp,num,caption,color in [(165,'stop',65,'行人禁止通行','#ff5555'),(435,'walk',35,'行人可以通行','#55ff55')]:
    active=['body',lamp]
    for prefix,n in [('t',num//10),('u',num%10)]:
        for seg in ['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg'][n]:
            active.append(prefix+seg+('2' if lamp=='stop' else '3'))
    for bone in model['bones']:
        if bone['name'] not in active:continue
        c=bone['cubes'][0]
        x,y,z=c['origin'];w,h,d=c['size']
        uv=c['uv']['north']
        a,b=uv['uv'];u,v=uv['uv_size']
        tile=tex.crop((a,b,a+u,b+v)).resize((round(w*26),round(h*26)),Image.Resampling.NEAREST)
        out.paste(tile,(round(cx+x*26),round(660-(y+h)*26)))
    for i,ch in enumerate(caption):
        draw.text((cx,660-(9.1+(5-2*i)*.073*16)*26),ch,font=font,fill=color,anchor='mm')
out.save('column-preview.png')

