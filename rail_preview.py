from PIL import Image
import json
tex=Image.open('RP/textures/blocks/ld_rail.png')
out=Image.new('RGBA',(840,720),'#e9eef4')
for i,n in enumerate(['white','left','right']):
 for k,off in [('rail_base',0),('rail_signal',16)]:
  bones=json.load(open('RP/models/blocks/'+k+'.geo.json'))['minecraft:geometry'][0]['bones']
  for c in sorted([c for b in bones if b['name'] in ['body',n] for c in b['cubes']],key=lambda c:-c['origin'][2]):
   uv=c['uv'].get('north')
   if not uv:continue
   x,y,z=c['origin'];w,h,d=c['size']
   a,b=uv['uv'];u,v=uv['uv_size']
   tile=tex.crop((a,b,a+u,b+v)).resize((max(1,round(w*16)),max(1,round(h*16)))).rotate(c.get('rotation',[0,0,0])[2],expand=True,resample=Image.Resampling.BICUBIC)
   out.alpha_composite(tile,(round(140+i*280+(x+w/2)*16-tile.width/2),round(680-(off+y+h/2)*16-tile.height/2)))
out.save('rail-preview.png')
