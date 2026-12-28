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
vms=['ld_vms'+str(i) for i in [*range(1,13),14]]
atlas['texture_data'].update({name:dict(textures='textures/blocks/'+name) for name in vms})
texture=json.loads((rp/(path+'.texture_set.json')).read_bytes())
def png(im):
 buf=io.BytesIO()
 im.save(buf,format='PNG',optimize=True)
 return buf.getvalue()
def uid(name):return str(uuid.uuid5(uuid.UUID(base['uuid']),name))
for cap,title in [('raytraced','RTX'),('pbr','PBR')]:
 manifest=dict(format_version=2,header=dict(name='LD Signal · '+title,description='LED emission · place above LD Signal RP',uuid=uid(title),version=base['version'],min_engine_version=base['min_engine_version']),modules=[dict(type='resources',uuid=uid(title+'-resources'),version=base['version'])],capabilities=[cap])
 manifest['header']['version']=manifest['modules'][0]['version']=max(base['version'],[1,8,35])
 target=root/('LD-Signal-'+title+'.mcpack')
 with zipfile.ZipFile(target,'w',8) as out:
  # Both overlays inherit countdown glyphs from RP, even when ray tracing is off.
  out.writestr('manifest.json',json.dumps(manifest))
  out.writestr('textures/terrain_texture.json',json.dumps(atlas))
  # Shared neutral face. DebugText supplies the colours, state 14 keeps its own blue.
  out.writestr('textures/blocks/ld_vms_dark_mer.png',png(Image.new('RGB',(16,16),(0,0,195))))
  for name in vms:
   prefix='textures/blocks/'+name
   face=Image.open(rp/(prefix+'.png')).convert('RGBA')
   rel=prefix+'.texture_set.json'
   if name!='ld_vms14':
    face.paste((3,4,4,255),(0,0,12,12))
    dark=json.loads((rp/rel).read_bytes())
    dark['minecraft:texture_set']['metalness_emissive_roughness']='ld_vms_dark_mer'
    out.writestr(prefix+'.png',png(face))
    out.writestr(rel,json.dumps(dark))
    continue
   out.writestr(prefix+'.png',png(face))
   if cap=='pbr' and name=='ld_vms14':
    blue=json.loads((rp/rel).read_bytes())
    blue['minecraft:texture_set']['metalness_emissive_roughness']='ld_vms_mer_blue'
    out.writestr(rel,json.dumps(blue))
    out.writestr('textures/blocks/ld_vms_mer_blue.png',png(Image.open(rp/'textures/blocks/ld_vms_mer1.png').convert('RGB').point([*range(256)]+[min(8,v) for v in range(256)]+[*range(256)])))
   else:out.write(rp/rel,rel)
  for level in (1,2):
   rel=f'textures/blocks/ld_vms_mer{level}.png'
   if cap=='pbr':
    # VMS glyphs are separate. Emitting the whole tinted panel obscures them at night.
    panel=Image.open(rp/rel).convert('RGB')
    panel=Image.merge('RGB',(panel.getchannel('R'),Image.new('L',panel.size,0),panel.getchannel('B')))
    out.writestr(rel,png(panel))
   else:out.write(rp/rel,rel)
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

  assert not any(name.startswith('font/') for name in z.namelist()), 'Lighting overlays must inherit RP glyphs'
  assert json.loads(z.read('textures/terrain_texture.json'))['texture_data']['ld_signal']['textures']==path
  layers=json.loads(z.read(path+'.texture_set.json'))['minecraft:texture_set']
  for key,mode in [('color','RGBA'),('metalness_emissive_roughness','RGB')]:
   im=Image.open(io.BytesIO(z.read('textures/blocks/'+layers[key]+'.png')))
   assert im.mode==mode and im.size==source.size
  for name in vms:
    layer=json.loads(z.read('textures/blocks/'+name+'.texture_set.json'))['minecraft:texture_set']
    mask=Image.open(io.BytesIO(z.read('textures/blocks/'+layer['metalness_emissive_roughness']+'.png')))
    assert mask.getchannel('G').getextrema()==(0,(8 if cap=='pbr' else 44) if name=='ld_vms14' else 0)
    original=Image.open(rp/('textures/blocks/'+name+'.png')).convert('RGBA')
    if name!='ld_vms14':original.paste((3,4,4,255),(0,0,12,12))
    assert Image.open(io.BytesIO(z.read('textures/blocks/'+name+'.png'))).tobytes()==original.tobytes()
