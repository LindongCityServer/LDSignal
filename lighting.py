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
mask=source.point([200 if i in (3,4,5) else 0 for i in range(256)],'L')
mer=Image.merge('RGB',(Image.new('L',source.size,0),mask,Image.new('L',source.size,195)))
def png(im):
 buf=io.BytesIO()
 im.save(buf,format='PNG',optimize=True)
 return buf.getvalue()
def uid(name):return str(uuid.uuid5(uuid.UUID(base['uuid']),name))
for cap,title in [('raytraced','RTX'),('pbr','PBR')]:
 manifest=dict(format_version=2,header=dict(name='LD Signal · '+title,description='LED emission · place above LD Signal RP',uuid=uid(title),version=base['version'],min_engine_version=base['min_engine_version']),modules=[dict(type='resources',uuid=uid(title+'-resources'),version=base['version'])],capabilities=[cap])
 texture={'format_version':'1.16.100','minecraft:texture_set':dict(color='ld_signal',metalness_emissive_roughness='ld_signal_mer')}
 target=root/('LD-Signal-'+title+'.mcpack')
 with zipfile.ZipFile(target,'w',8) as out:
  out.write(root/'LICENSE','LICENSE')
  out.writestr('manifest.json',json.dumps(manifest))
  out.writestr(path+'.png',png(source.convert('RGBA')))
  out.writestr(path+'_mer.png',png(mer))
  out.writestr(path+'.texture_set.json',json.dumps(texture))
 with zipfile.ZipFile(target) as z:
  assert z.testzip() is None
  rgb=Image.open(io.BytesIO(z.read(path+'_mer.png')))
  assert rgb.size==source.size
  assert all((v>0)==(idx in (3,4,5)) for idx,v in zip(source.tobytes(),rgb.getchannel('G').tobytes()))
  assert json.loads(z.read('manifest.json'))['capabilities']==[cap]
  print(title,target.stat().st_size,mask.histogram()[200],'emissive pixels')
