from pathlib import Path
from zipfile import ZipFile
import hashlib,json
root=Path(__file__).resolve().parent
source=root/'Standalone' if (root/'Standalone/BP').exists() else root
out=root/'release-build'
out.mkdir(exist_ok=True)
header=json.loads((source/'BP/manifest.json').read_bytes())['header']
lamp=header['uuid']=='a60d6c02-9dd6-5248-ad45-98454ac19f5f'
version='.'.join(map(str,header['version']))
name='LDLamp' if lamp else 'LDSignal'
files=[]
for k in (['BP','RP','PBR'] if lamp else ['BP','RP','PBR','RTX']):
 folder=source/k
 m=json.loads((folder/'manifest.json').read_bytes())
 assert m['header']['version']==header['version']
 if k!='BP':assert 'pbr' in m['capabilities']
 if k=='RTX':assert 'raytraced' in m['capabilities']
 if not lamp and k!='BP':
  blocks=folder/'textures/blocks'
  for key in ['bct_steel_gate',*(f'ld_vms{i}' for i in range(1,13)),'ld_vms14']:
   spec=json.loads((blocks/(key+'.texture_set.json')).read_bytes())['minecraft:texture_set']
   assert spec['color']==key
   for field in ('color','metalness_emissive_roughness'):
    image=blocks/(spec[field]+'.png')
    assert image.is_file(),image
   if key.startswith('ld_vms') and key!='ld_vms14':
    assert spec['metalness_emissive_roughness']=='ld_vms_dark_mer'
 n=(('LDLamp_' if lamp else 'LD-Signal-')+k if k in ('BP','RP') else f'{name}-{k}-{version}')+'.mcpack'
 with ZipFile(out/n,'w',8) as z:
  for p in sorted(folder.rglob('*')):
   if p.is_file():z.write(p,p.relative_to(folder))
 files.append(out/n)
bundle=out/(f'LD-Lamp-Axis-{version}.mcaddon' if lamp else f'LD-Signal-{version}-road.mcaddon')
with ZipFile(bundle,'w',8) as z:
 for p in files[:2]:z.write(p,p.name)
files.append(bundle)
(out/'SHA256SUMS.txt').write_text(''.join(hashlib.sha256(p.read_bytes()).hexdigest()+'  '+p.name+'\n' for p in sorted(files)),encoding='utf8')
