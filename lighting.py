"""Generate optional client-side PBR overlays from the same indexed lamp atlas."""
from pathlib import Path
import io,json,zipfile,uuid
from PIL import Image
root=Path(__file__).resolve().parent
rp=root/'RP'
base=json.loads((rp/'manifest.json').read_bytes())['header']
path='textures/blocks/ld_signal'
source=Image.open(rp/(path+'.png'))
assert source.mode=='P'
mer=Image.open(rp/(path+'_mer.png'))
atlas=json.loads((rp/'textures/terrain_texture.json').read_bytes())
atlas['texture_data']={k:atlas['texture_data'][k] for k in ('ld_signal','ld_rail','ld_column','ld_its_on',*['ld_strip'+str(i) for i in range(4)])}
vms=['ld_vms'+str(i) for i in range(1,13)]
atlas['texture_data'].update({name:dict(textures='textures/blocks/'+name) for name in vms})
texture=json.loads((rp/(path+'.texture_set.json')).read_bytes())
def png(im):
 buf=io.BytesIO()
 im.save(buf,format='PNG',optimize=True)
 return buf.getvalue()
def uid(name):return str(uuid.uuid5(uuid.UUID(base['uuid']),name))
for cap,title in [('raytraced','RTX'),('pbr','PBR')]:
 manifest=dict(format_version=2,header=dict(name='LD Signal · '+title,description='LED emission · place above LD Signal RP',uuid=uid(title),version=base['version'],min_engine_version=base['min_engine_version']),modules=[dict(type='resources',uuid=uid(title+'-resources'),version=base['version'])],capabilities=[cap])
 target=root/('LD-Signal-'+title+'.mcpack')
 with zipfile.ZipFile(target,'w',8) as out:
  if title=='RTX':
   # RTX uses the actual emissive segments. Suppress only the duplicate
   # DebugText digits (including amber), preserving lenses and tram symbols.
   for page,last in [('EA',163),('EB',159)]:
    glyph=Image.open(rp/f'font/glyph_{page}.png')
    for n in range(1,last+1):
     x,y=n%16*32,n//16*32
     glyph.paste(0,(x,y,x+32,y+32))
    out.writestr(f'font/glyph_{page}.png',png(glyph))
  out.writestr('manifest.json',json.dumps(manifest))
  out.writestr('textures/terrain_texture.json',json.dumps(atlas))
  for name in vms:
   prefix='textures/blocks/'+name
   out.writestr(prefix+'.png',png(Image.open(rp/(prefix+'.png')).convert('RGBA')))
   out.write(rp/(prefix+'.texture_set.json'),prefix+'.texture_set.json')
  for level in (1,2):
   rel=f'textures/blocks/ld_vms_mer{level}.png'
   out.write(rp/rel,rel)
  for suffix in ['strip0','strip1','strip2','strip3','column','its_on']:
   prefix='textures/blocks/ld_'+suffix
   out.writestr(prefix+'.png',png(Image.open(rp/(prefix+'.png')).convert('RGBA')))
   for ext in ('_mer.png','.texture_set.json'):
    out.write(rp/(prefix+ext),prefix+ext)
  for suffix in ('.png','_mer.png','.texture_set.json'):
   rel='textures/blocks/ld_rail'+suffix
   out.write(rp/rel,rel)
  out.writestr(path+'.png',png(source.convert('RGBA')))
  out.writestr(path+'_mer.png',png(mer))
  out.writestr(path+'.texture_set.json',json.dumps(texture))
 with zipfile.ZipFile(target) as z:
  assert z.testzip() is None
  rgb=Image.open(io.BytesIO(z.read(path+'_mer.png')))
  assert rgb.size==source.size
  assert all(v==(255 if idx in (3,4,5) else 0) for idx,v in zip(source.tobytes(),rgb.getchannel('G').tobytes()))
  assert json.loads(z.read('manifest.json'))['capabilities']==[cap]
  print(title,target.stat().st_size,rgb.getchannel('G').histogram()[255],'emissive pixels')

  assert json.loads(z.read('textures/terrain_texture.json'))['texture_data']['ld_signal']['textures']==path
  layers=json.loads(z.read(path+'.texture_set.json'))['minecraft:texture_set']
  for key,mode in [('color','RGBA'),('metalness_emissive_roughness','RGB')]:
   im=Image.open(io.BytesIO(z.read('textures/blocks/'+layers[key]+'.png')))
   assert im.mode==mode and im.size==source.size
