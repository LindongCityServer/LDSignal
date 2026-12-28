import * as lib from './BP/scripts/phase.js'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const {compile,frame,states,DEFAULT,kinds}=lib
const mask=['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg','abcefg','cdefg','adef','bcdeg','adefg','aefg']

for(const type of [...kinds,'lds:box','lds:large_box']){
 const k=type.split(':')[1]
 const b=JSON.parse(fs.readFileSync('BP/blocks/'+k+'.json'))['minecraft:block']

 const geo=JSON.parse(fs.readFileSync('RP/models/blocks/'+k+'.geo.json'))['minecraft:geometry'][0]
 const names=geo.bones.map(b=>b.name)
 const vis=Object.entries(b.components['minecraft:geometry'].bone_visibility||{}).map(([name,s])=>{
  assert(names.includes(name))
  return [name,Function('q','return '+s)]
 })
 if(k.endsWith('box')||k==='screen'||k==='ped_button')continue
 if(k==='ped_column'){
  assert.deepEqual(b.description.states['lds:s'],[0,1,2,3])
  for(let s=0;s<4;s++)for(let n=0;n<=159;n++){
   const t=Math.floor(n/10),u=n%10
   const q={block_state:key=>({'lds:s':s,'lds:t':t,'lds:u':u})[key]}
   const shown=vis.filter(([,fn])=>fn(q)).map(([name])=>name)
   const expected=s&&s<4?[['','stop','walk','step'][s]]:[]
   if(n&&(s||n<=3))for(const [side,i] of t?[['t',t],['u',u]]:[['u',u]])for(const seg of mask[i])expected.push(side+seg+(s===1?2:3))
   assert.deepEqual(shown.sort(),expected.sort())
  }
  continue
 }
 if(kinds.indexOf(type)>=12){
  assert.deepEqual(b.description.states['lds:s'],[0,1,2,3])
  assert.deepEqual(b.permutations.slice(3,6).map(p=>p.components['minecraft:material_instances']['*'].texture),['ld_strip1','ld_strip2','ld_strip3'])
  continue
 }
 if(k==='tram'){for(let n=0;n<=5;n++)assert.deepEqual(vis.filter(([,fn])=>fn({block_state:()=>n})).map(([k])=>k),n?[[null,'stop','transition','go3','go4','go5'][n]]:[]);continue}
 for(let n=0;n<=(k==='ped'?3:k==='timer'?327:324);n++){
  const [s,t,u]=k==='ped'?[n]:states(n)
  const q={block_state:key=>({'lds:s':s,'lds:t':t,'lds:u':u})[key]}
  const shown=vis.filter(([,f])=>f(q)).map(([name])=>name)
  const expected=[]
  if(k==='ped'){
   if(n)expected.push(n===1?'lamp3':n===2?'lamp5':'step')
  }else{
   if(k!=='timer'&&n&&n<=321)expected.push('lamp'+(n<=159||n===319?3:n===320?4:5))
   if(n>=325){for(const seg of mask[n-324])expected.push('u'+seg+'4')}
   const number=n>=325?0:n<=159?n:n<=318?n-159:n>321?n-321:0
   if(number)for(const [side,i] of number<10?[['u',number]]:[['t',Math.floor(number/10)],['u',number%10]]){
    for(const seg of mask[i])expected.push(side+seg+(n<=159?3:5))
   }
  }
  assert.deepEqual(shown.sort(),expected.sort(),k+' '+n)
 }
}
const p=compile(DEFAULT),arr=new Uint16Array(8)
assert.equal(p.total,76);assert.equal(compile(lib.standard(35,12)).total,114)
for(let t=0;t<2*p.total;t++){
 frame(p,t,0,0,arr)
 const green=n=>n>=160&&n<=318||n>321&&n<=324
 assert(!(green(arr[0])&&green(arr[4])))
 assert(!(green(arr[0])&&green(arr[1])))
 assert.equal(green(arr[0]),green(arr[3]))
}
for(let i=4;i<=159;i++){
 const plan=compile(i+' GR------ / 4 RG------')
 for(let sec=0;sec<i;sec++){
  frame(plan,sec*2,0,0,arr);assert.equal(arr[0],159+i-sec)
 }
 frame(plan,i*2,0,0,arr);assert.equal(arr[0],327)
}
assert.throws(()=>compile('160 GR------'))
const blockFiles=fs.readdirSync('BP/blocks').filter(f=>f.endsWith('.json'))
const total=blockFiles.reduce((sum,file)=>{
 const d=JSON.parse(fs.readFileSync('BP/blocks/'+file))['minecraft:block'].description
 const traits=Object.values(d.traits??{}).flatMap(t=>t.enabled_states)
 const multiplier=traits.reduce((n,id)=>{
  const length={'minecraft:cardinal_direction':4,'minecraft:block_face':6}[id]
  assert(length,'Count new placement trait '+id)
  return n*length
 },1)
 return sum+Object.values(d.states??{}).reduce((n,v)=>n*v.length,multiplier)
},0)
assert(total<=18065,'Exceeded LD Signal 1.8.27 state budget: '+total)
console.log('Verified all visible bones, 4–159 s, phases and '+total+' permutations')
for(const name of ['arm_x','led_arm']){
 const variant=JSON.parse(fs.readFileSync('RP/models/blocks/'+name+'.geo.json'))['minecraft:geometry'].find(g=>g.description.identifier.endsWith('_diagonal'))
 const [beam]=variant.bones[0].cubes
 assert.equal(variant.bones[0].cubes.length,1)
 assert(Math.abs(beam.size[0]-16*Math.SQRT2)<1e-6)
 assert.equal(beam.origin[0],-beam.size[0]/2)
}

const its=['camera','flash','dome','rsu','radar','lidar'].map(k=>'lds:its_'+k)
const catalog=JSON.parse(fs.readFileSync('BP/item_catalog/crafting_item_catalog.json'))['minecraft:crafting_items_catalog'].categories[0]
assert.equal(catalog.category_name,'construction')
assert.deepEqual(catalog.groups[0].items,[kinds[0],'lds:solar',...kinds.slice(1),'lds:ped_base','lds:pole','lds:arm_x','lds:etc_bend','lds:vms_truss','lds:vms_leg','lds:vms',...its,'lds:rail_base','lds:rail_signal','lds:box','lds:large_box'])
for(const lang of ['zh_CN','en_US']){
 const labels=fs.readFileSync('RP/texts/'+lang+'.lang','utf8').split(/\r?\n/).filter(s=>s.startsWith('tile.lds:'))
 assert.equal(labels.length,35)
 for(const id of catalog.groups[0].items)assert.equal(labels.filter(s=>s.startsWith('tile.'+id+'.name=LD Signal · XC-01 · ')).length,1)
}
for(const id of catalog.groups[0].items){
 const k=id.split(':')[1]
 const block=JSON.parse(fs.readFileSync('BP/blocks/'+k+'.json'))['minecraft:block']
 assert.equal(block.description.menu_category.group,catalog.groups[0].group_identifier.name)
 if(k==='ped_base'){
  assert.deepEqual(block.description.states,{'lds:panel':[false,true]});assert(!block.components['minecraft:tick'])
  const geo=k=>JSON.parse(fs.readFileSync('RP/models/blocks/'+k+'.geo.json'))['minecraft:geometry'][0]
  const base=geo(k).bones[0].cubes[0],head=geo('ped_column').bones[0].cubes[0]
  for(const k of ['ped_column','ped_base']){
   const c=JSON.parse(fs.readFileSync('BP/blocks/'+k+'.json'))['minecraft:block'].components
   for(const hit of [c['minecraft:selection_box'],...c['minecraft:collision_box']]){
    assert.equal(hit.origin[0],-8);assert.equal(hit.size[0],16)
   }
   for(const g of JSON.parse(fs.readFileSync('RP/models/blocks/'+k+'.geo.json'))['minecraft:geometry']){
    const body=g.bones[0].cubes[0]
    assert.equal(body.origin[0],-8);assert.equal(body.size[0],16)
   }
  }
  assert.deepEqual(base.origin,head.origin)
  assert.deepEqual(base.size,[head.size[0],16,head.size[2]])
  assert.equal(base.size[1]+head.size[1],40)
  assert.equal(geo('ped_column').description.texture_width,geo('ped_column').description.texture_height)
  continue
 }
 if(kinds.indexOf(id)>=12)continue
 if(k==='etc_bend'||k==='vms_truss'||k==='vms_leg'){
  const c=block.components,desc=block.description
  assert(!c['minecraft:tick']&&!c['minecraft:light_emission'])
  assert.equal(c['minecraft:material_instances']['*'].texture,'ld_gantry')
  const pic=fs.readFileSync('RP/textures/blocks/ld_gantry.png')
  assert.equal(pic[24],1);assert.equal(pic[25],3)
  assert.equal(pic.readUInt32BE(pic.indexOf('PLTE')-4),3)
  if(k==='vms_leg'){
   assert(!desc.states&&!desc.traits&&!block.permutations)
   const leg=JSON.parse(fs.readFileSync('RP/models/blocks/vms_leg.geo.json'))['minecraft:geometry'][0].bones[0].cubes
   const seat=leg[0]
   assert.equal(seat.origin[1]+seat.size[1],16)
   assert.equal(seat.size[0],seat.size[2])
   const bars=JSON.parse(fs.readFileSync('RP/models/blocks/vms_truss.geo.json'))['minecraft:geometry'][0].bones[0].cubes
   const rails=bars.filter(b=>b.origin[1]===0&&b.size[0]===16)
   assert.equal(rails.length,2)
   for(const b of rails)assert(b.origin[2]>=seat.origin[2]&&b.origin[2]+b.size[2]<=-seat.origin[2])
   assert(bars.every(b=>Math.abs(b.origin[2]+b.size[2]/2)+b.size[2]/2<8))
   assert.equal(bars.filter(b=>b.rotation?.[1]).length,2)
  }else if(k==='etc_bend'){
   const [foot,brace,beam]=JSON.parse(fs.readFileSync('RP/models/blocks/etc_bend.geo.json'))['minecraft:geometry'][0].bones[0].cubes
   const pitch=brace.rotation[0]*Math.PI/180
   for(const [sign,part] of [[-1,foot],[1,beam]]){
    const y=brace.pivot[1]+sign*brace.size[1]*Math.cos(pitch)/2
    const z=brace.pivot[2]-sign*brace.size[1]*Math.sin(pitch)/2
    assert(y>=part.origin[1]&&y<=part.origin[1]+part.size[1])
    assert(Math.abs(z-(sign===1?-3:0))<.1)
   }
   assert(!desc.states)
   assert.deepEqual(desc.traits['minecraft:placement_direction'].enabled_states,['minecraft:cardinal_direction'])
   assert.equal(block.permutations.length,3)
  }else{
   assert.deepEqual(desc.states,{'lds:ns':[false,true]})
   assert(!desc.traits);assert(c['lds:align_arm'])
   assert.equal(block.permutations.length,1)
   const truss=JSON.parse(fs.readFileSync('RP/models/blocks/vms_truss.geo.json'))['minecraft:geometry'][0].bones[0].cubes
   const bar=truss[1]
   assert.equal(truss[0].origin[0],-8);assert.equal(truss[0].size[0],16)
   const pin=JSON.parse(fs.readFileSync('RP/models/blocks/vms.geo.json'))['minecraft:geometry'][0].bones[1].cubes[0]
   assert(pin.origin[2]+pin.size[2]>=16+bar.origin[2])
   assert(bar.origin[1]<=8&&bar.origin[1]+bar.size[1]>=8)
  }
  continue
 }
 if(k==='vms'){
  assert.deepEqual(block.description.states['lds:pin'],[false,true])
  assert.equal(block.components['minecraft:geometry'].bone_visibility.pin,"q.block_state('lds:glow') != 13 && q.block_state('lds:pin')")
  const model=JSON.parse(fs.readFileSync('RP/models/blocks/vms.geo.json'))['minecraft:geometry'][0]
  assert.deepEqual(model.bones[0].cubes[0].size,[16,16,2])
  assert.deepEqual(model.bones[0].cubes[0].origin,[-8,0,6])
  assert(!block.components['minecraft:tick'])
  assert.deepEqual(block.description.states['lds:glow'],Array.from({length:15},(_,i)=>i))
  assert.equal(block.components['minecraft:geometry'].bone_visibility.body,"q.block_state('lds:glow') != 13")
  const colors=[]
  for(const i of [...Array(13).keys(),14]){
   for(const [face,turn] of Object.entries({north:0,west:90,south:180,east:-90})){
    const rules=block.permutations.filter(r=>Function('q','return '+r.condition)({block_state:k=>k==='lds:glow'?i:face}))
    const c=Object.assign({},block.components,...rules.map(r=>r.components))
    assert.equal(c['minecraft:transformation']?.rotation[1]??0,turn)
    assert.equal(c['minecraft:material_instances']['*'].texture,'ld_vms'+i)
    assert.equal(c['minecraft:light_emission']??0,i>6&&i!==14?5:i?2:0)
   }
   const png=fs.readFileSync('RP/textures/blocks/ld_vms'+i+'.png')
   assert.equal(png[24],2);assert.equal(png[25],3)
   const offset=png.indexOf('PLTE')+4
   const rgb=Array.from(png.slice(offset,offset+3))
   if(i===14)assert.deepEqual(rgb,[15,73,157])
   else if(i>6)assert(rgb.every((n,k)=>n>colors[i-6][k]))
   colors.push(rgb)
  }
  assert.equal(new Set(colors.map(c=>c.join(','))).size,14)
  console.log('VMS: 56 glow/orientation combinations, 2-bit indexed textures and night brightness passed')
  continue
 }
 if(its.includes(id)){
  const [world,icon]=JSON.parse(fs.readFileSync('RP/models/blocks/'+k+'.geo.json'))['minecraft:geometry']
  const b=block.components
  assert(!kinds.includes(id))
  if(k==='its_flash'){
   assert.deepEqual(block.description.states,{'lds:fill':[0,1,2,3,4]})
   for(let i=0;i<5;i++){
    const parts=block.permutations.filter(r=>Function('q','return '+r.condition)({block_state:key=>key==='lds:fill'?i:'west'}))
    const c=Object.assign({},b,...parts.map(p=>p.components))
    assert.equal(c['minecraft:transformation'].rotation[1],90)
    const on=i===2||i===3
    assert.equal(c['minecraft:light_emission']??0,on?10:0)
    assert.equal(c['minecraft:material_instances']['*'].texture,on?'ld_its_on':'ld_its')
    assert.equal(!!c['minecraft:tick'],i===0)
    if(!i)assert.equal(c['minecraft:tick'].looping,false)
   }
  }else assert(!block.description.states)
  assert(!Object.keys(b).some(key=>key.startsWith('lds:')||key==='minecraft:tick'||key==='minecraft:light_emission'))
  assert.equal(b['minecraft:collision_box'],false)
  assert.equal(b['minecraft:item_visual'].geometry.identifier,icon.description.identifier)
  assert.equal(b['minecraft:material_instances']['*'].texture,'ld_its')
  const condition=b['minecraft:placement_filter'].conditions[0]
  assert.deepEqual(condition.block_filter,['lds:pole','lds:arm_x','lds:led_pole','lds:led_arm'])
  const parts=world.bones[0].cubes
  const anchor=parts.at(-1),rear=anchor.origin[2]+anchor.size[2]
  for(const support of condition.block_filter){
   const def=JSON.parse(fs.readFileSync('RP/models/blocks/'+support.slice(4)+'.geo.json'))['minecraft:geometry'][0].bones[0].cubes[0]
   const plane=16+def.origin[2]
   assert(anchor.origin[2]<plane&&rear>=plane&&rear-plane<1)
   assert(anchor.size[0]<=def.size[0]&&anchor.size[1]<=def.size[1])
  }
  for(const [face,angle] of Object.entries({north:0,south:180,west:90,east:-90})){
   assert(condition.allowed_faces.includes(face))
   const rules=block.permutations.filter(r=>Function('q','return '+r.condition)({block_state:key=>key==='minecraft:block_face'?face:null}))
   assert.equal(rules.length,angle?1:0)
   if(angle)assert.equal(rules[0].components['minecraft:transformation'].rotation[1],angle)
  }
  for(const c of parts)for(const rect of Object.values(c.uv))assert(rect.uv.every((v,i)=>v>=0&&v+rect.uv_size[i]<=64))
  const hit=b['minecraft:selection_box']
  assert(hit.origin.every((v,i)=>v>=(i===1?0:-8)&&v+hit.size[i]<=(i===1?16:8)))
  continue
 }
 if(k.startsWith('rail_')){
  const model=JSON.parse(fs.readFileSync('RP/models/blocks/'+k+'.geo.json'))['minecraft:geometry'][0]
  for(const bone of model.bones)for(const c of bone.cubes)assert(c.origin[1]>=0&&c.origin[1]+c.size[1]<=24)
  if(k==='rail_signal'){
   const vis=block.components['minecraft:geometry'].bone_visibility
   assert.equal(block.components['minecraft:light_emission'],8)
   for(const n of ['white','left','right']){
    const lens=name=>model.bones.find(b=>b.name===name).cubes[0]
    assert.deepEqual(lens(n).origin,lens(n+'_off').origin)
    assert.equal(lens(n).size[0],5.6)
   }
   for(const i of [0,1,2])assert.deepEqual(Object.keys(vis).filter(n=>Function('q','return '+vis[n])({block_state:()=>i})).sort(),['white','left','right'].map((n,j)=>j===i?n:n+'_off').sort())
  }
  continue
 }
 if(['pole','arm_x'].includes(k)){
  if(k==='pole')assert.deepEqual(block.description.states,{'lds:diagonal':[false,true]})
  else{
   assert.deepEqual(block.description.states,{'lds:ns':[false,true],'lds:diagonal':[false,true]})
   assert.equal(block.permutations.length,2)
   assert.deepEqual(block.permutations[0].components['minecraft:transformation'].rotation,[0,90,0])
   assert(!fs.existsSync('BP/blocks/arm_z.json'))
  }
  const parts=JSON.parse(fs.readFileSync('RP/models/blocks/'+k+'.geo.json'))['minecraft:geometry'][0].bones[0].cubes
  assert.equal(parts.length,k==='pole'?1:3)
  for(const c of parts)for(const u of Object.values(c.uv))assert.deepEqual(u.uv,[59,3])
 }else if(!k.endsWith('box')&&k!=='solar'){
  const [model,icon]=JSON.parse(fs.readFileSync('RP/models/blocks/'+k+'.geo.json'))['minecraft:geometry']
  const cubes=model.bones.flatMap(b=>b.cubes)
  assert.equal(Math.max(...cubes.map(c=>c.origin[2]+c.size[2])),15.375)
  assert.equal(block.components['minecraft:item_visual'].geometry.identifier,icon.description.identifier)
  assert.equal(block.components['minecraft:selection_box'].origin[2],6)
 }
}
console.log('34 registered blocks, group, centered icons, pole mount depth verified')

for(const id of kinds.slice(0,10)){
 const geo=JSON.parse(fs.readFileSync('RP/models/blocks/'+id.slice(4)+'.geo.json'))['minecraft:geometry'][0]
 const cubes=geo.bones.flatMap(b=>b.cubes)
 const size=[0,1,2].map(i=>Math.max(...cubes.map(c=>c.origin[i]+c.size[i]))-Math.min(...cubes.map(c=>c.origin[i])))
 assert(size.every(v=>v<=30))
 if(id==='lds:screen'){assert.deepEqual(size.slice(0,2).map(n=>n/16),[1.85,1]);console.log('Screen dimensions',size.slice(0,2).map(n=>n/16))}
 assert.equal(size[1],id==='lds:screen'?16:id==='lds:timer'?20:id==='lds:ped'?22:30)
 assert.equal(cubes.filter(c=>c.uv.north?.uv[0]===59&&c.uv.north.uv[1]===3).length,8)
}
console.log('Black body with white edges and height bounds OK')

for(const kind of [0,1,2,3,4,6,7,8]){
 for(let n=1;n<=159;n++){
  for(const off of [0,159]){
   const code=n+off
   assert.equal(lib.visual(code,kind,true,0,true),n<=9?code:kind===6?0:off?321:319)
   assert.equal(lib.visual(code,kind,true,0,false),code)
  }
 }
 for(let i=1;i<=3;i++){
  frame(p,(20+3-i)*2,0,0,arr)
  assert.equal(lib.visual(arr[0],kind,true,0,true),kind===6?324+i:320)
  assert.equal(lib.visual(arr[0],6,false),0)
  assert.equal(lib.visual(arr[0],9,true),2)
  assert.equal(lib.visual(arr[0],5,true),1)
  assert.equal(lib.visual(321+i,9,true),3)
 }
}
assert.equal(lib.visual(320,6,true),0)
assert.equal(lib.visual(319,9,true),1)
assert.equal(lib.visual(0,9,true),0)
console.log('All countdown devices: 9/10, 99/100, 159, amber 3/2/1 and display phase tests passed')

const tiles=new Set()
for(const id of [...kinds.slice(0,12),"lds:solar"]){
 const k=id.slice(4)
 const item=JSON.parse(fs.readFileSync('BP/blocks/'+k+'.json'))['minecraft:block'].components['minecraft:item_visual']
 assert.equal(item.material_instances['*'].texture,'ld_signal_icons')
 const badge=JSON.parse(fs.readFileSync('RP/models/blocks/'+k+'.geo.json'))['minecraft:geometry'][1]
 const uv=badge.bones[0].cubes[0].uv
 assert.deepEqual(uv.north,uv.south)
 assert.deepEqual(uv.south.uv_size,[64,64])
 tiles.add(uv.north.uv.join(','))
}
assert.equal(tiles.size,13)
console.log('All 13 inventory badges have independent UVs on both faces')



for(const page of ['EA','EB'])assert(fs.existsSync('RP/font/glyph_'+page+'.png'))
for(const id of kinds.slice(0,10)){
 const cubes=JSON.parse(fs.readFileSync('RP/models/blocks/'+id.slice(4)+'.geo.json'))['minecraft:geometry'][0].bones[0].cubes
 const front=Math.min(...cubes.map(c=>c.origin[2]))
 assert(id==='lds:screen'?front===5.17:front<5,'missing visor '+id)
}
for(const id of kinds.slice(0,10)){
 const block=JSON.parse(fs.readFileSync('BP/blocks/'+id.slice(4)+'.json'))
 assert(!JSON.stringify(block).includes('minecraft:light_emission'))
}
console.log('Zero light-emission components and visor depth and night glyph pages verified')
const machine=JSON.parse(fs.readFileSync('BP/blocks/solar.json'))['minecraft:block']
assert.deepEqual(machine.components['minecraft:selection_box'].size,[12.8,16,12.8])
assert.equal(machine.description.states['lds:phase'].length,15)
const checks=Object.entries(machine.components['minecraft:geometry'].bone_visibility).map(([bone,condition])=>[bone,Function('q','return '+condition)])
for(let phase=0;phase<15;phase++){
 const q={block_state:()=>phase}
 const shown=checks.filter(([,fn])=>fn(q)).map(([name])=>name)
 const expected=[]
 for(let i=0;i<4;i++)for(const [j,name] of ['left','through','right'].entries()){
  const moving=(phase>=3&&((phase>=9)===(i%2===1))&&((Math.floor(phase/3)%2===0)===(j===0)))
  if(phase===1||moving&&phase%3===1)continue
  expected.push('f'+i+'_'+name+(phase===2||moving&&phase%3===2?4:moving?5:3))
 }
 assert.deepEqual(shown.sort(),expected.sort())
}
console.log('Solar four faces, all arrow colors and gaps verified')

for(const k of ['box','large_box']){
 const block=JSON.parse(fs.readFileSync('BP/blocks/'+k+'.json'))['minecraft:block']
 assert.equal(block.components['minecraft:material_instances']['*'].texture,'ld_cabinet')
 const geo=JSON.parse(fs.readFileSync('RP/models/blocks/'+k+'.geo.json'))['minecraft:geometry'][0]
 if(k==='box'){
  assert.deepEqual(block.description.states['lds:mounted'],[false,true])
  assert(block.components['lds:mount_box']&&!block.components['minecraft:tick'])
  const attached=JSON.parse(fs.readFileSync('RP/models/blocks/box.geo.json'))['minecraft:geometry'][1]
  assert.equal(attached.description.identifier,block.permutations.at(-1).components['minecraft:geometry'].identifier)
  const pieces=attached.bones[0].cubes
  assert.equal(pieces.length,geo.bones[0].cubes.length+2)
  for(const brace of pieces.slice(-2)){
   assert(brace.origin[2]+brace.size[2]>=14&&brace.origin[2]<=pieces[0].origin[2]+pieces[0].size[2])
   assert(brace.origin[1]>7.4||brace.origin[1]+brace.size[1]<6.24)
  }
  assert.equal(pieces.reduce((n,c)=>n+Object.keys(c.uv).length,0),78)
 }else assert(!block.components['lds:mount_box']&&!block.description.states?.['lds:mounted'])
 const plate=geo.bones[0].cubes.at(-1)
 assert.deepEqual(plate.uv,{south:{uv:[82,169],uv_size:[172,86]}})
 assert.deepEqual(plate.size,[2.25,1.125,.01])
 assert(!geo.bones[0].cubes[0].uv.south)
 assert.equal(plate.origin[2]+plate.size[2],geo.bones[0].cubes[0].size[2]/2)
 for(const c of geo.bones[0].cubes.slice(-5,-1))assert([0,1].some(i=>c.origin[i]+c.size[i]<=plate.origin[i]+1e-6||plate.origin[i]+plate.size[i]<=c.origin[i]+1e-6))
 assert.equal(geo.description.texture_width,256)
 for(const cube of geo.bones[0].cubes)for(const f of Object.values(cube.uv))assert(f.uv.every((v,i)=>v>=0&&v+f.uv_size[i]<=256))
}
console.log('Cabinet texture coordinates verified; solar second in the same collapsible group')

// Count model quads across all states, excluding inventory badges.
const budgets={etc_bend:16,vms_truss:50,vms_leg:42,vms:11,its_camera:26,its_flash:15,its_dome:26,its_rsu:25,its_radar:15,its_lidar:25,ped_base:6,ped_column:37,led_pole:6,led_arm:14,led_tile:1,road_stud:1,rail_base:130,rail_signal:200,round:245,left:245,through:245,right:245,uturn:245,bike:245,bike_left:245,solar:933,tram:254,ped:171,timer:157,screen:123,box:68,large_box:98,ped_button:32,pole:6,arm_x:18}
let quads=0
for(const [k,limit] of Object.entries(budgets)){
 const model=JSON.parse(fs.readFileSync('RP/models/blocks/'+k+'.geo.json'))['minecraft:geometry'][0]
 let count=0
 for(const b of model.bones)for(const c of b.cubes){
  const faces=Object.keys(c.uv)
  assert(faces.length>0&&faces.length<=6,k)
  if(/^[tu][a-g][345]$/.test(b.name))assert.deepEqual(faces,['north'])
  count+=faces.length
 }
 assert(count<=limit,k+' exceeds face budget: '+count)
 quads+=count
}
console.log('World geometry quads across all states:',quads)


for(let i=0;i<4;i++){
 const png=fs.readFileSync('RP/textures/blocks/ld_strip'+i+'.png')
 assert.equal(png.readUInt32BE(16),16)
 assert.equal(png.readUInt32BE(20),16)
 assert.equal(png[24],1)
 assert.equal(png[25],3)
 assert.equal(png.readUInt32BE(png.indexOf('PLTE')-4),6)
}
for(const [k,lit] of [['led_tile',8],['road_stud',7]]){
 const b=JSON.parse(fs.readFileSync('BP/blocks/'+k+'.json'))['minecraft:block']
 assert(!b.components['minecraft:tick'])
 for(const face of ['north','west','south','east'])for(let state=0;state<4;state++){
  const q={block_state:k=>k==='lds:s'?state:face}
  const active=b.permutations.filter(r=>Function('q','return '+r.condition)(q))
  const components=Object.assign({},b.components,...active.map(r=>r.components))
  assert.equal(components['minecraft:light_emission']??0,state?lit:0)
  assert.equal(components['minecraft:material_instances']['*'].texture,'ld_strip'+state)
 }
}
console.log('32 ground light orientation/state checks passed')
console.log('4 shared 16x16 indexed textures, 1 bit per pixel, 2 palette entries each')

{
 const msg='一二三四五六七八九十甲乙丙丁戊己庚辛壬癸'
 const frames=(mode,s=msg)=>{
  const p=lib.captionPlan(s,[mode,1,0,true])
  return Array.from({length:p.count},(_,i)=>lib.captionFrame(p,i))
 }
 assert.deepEqual(frames(1).slice(0,2),[['一二三四五六'],['二三四五六七']])
 assert.deepEqual(frames(2),frames(1).reverse())
 assert.deepEqual(frames(3),[['一二三四五六','七八九十甲乙'],['七八九十甲乙','丙丁戊己庚辛'],['丙丁戊己庚辛','壬癸']])
 assert.deepEqual(frames(4),frames(3).reverse())
 assert.deepEqual(frames(5),[...frames(3)[0],...frames(3)[2]].map(t=>[t]))
 assert.deepEqual(frames(5,'公交专用道\n全程监控中'),[['公交专用道'],['全程监控中']])
 assert.deepEqual(frames(5,'一二三四五六七\n甲乙'),[['一二三四五六'],['七'],['甲乙']])
 assert.deepEqual(frames(6),[frames(3)[0],['',''],frames(3)[2],['','']])
 for(let m=1;m<=6;m++)for(let n=1;n<=64;n++){
  const s='🚦'.repeat(n)
  const rows=frames(m,s)
  assert(rows.some(r=>r.join('').includes('🚦')))
  assert(rows.every(r=>r.length<=2&&r.every(t=>Array.from(t).length<=6&&!t.includes('�'))))
 }
 for(const m of [1,2])assert.equal(frames(m,'停车').at(-1)[0].trim(),'停车')
 for(let speed=0;speed<3;speed++)for(let hold=0;hold<=5;hold++){
  const p=lib.captionPlan(msg,[1,speed,hold,true])
  assert.equal(p.period,[15,10,5][speed]);assert.equal(p.hold,hold*20)
 }
 console.log('Screen directions, pages, blinking, 1–64 Unicode characters, three speeds and 0–5 s holds passed')
}

for(let code=0;code<=327;code++)for(const single of [false,true]){
 const n=lib.visual(code,6,true,0,single)
 assert.equal(lib.timerValue(code,true,single,0),n)
 for(let filter=1;filter<=4;filter++){
  const allowed=filter===1?code<325:filter===2?code<=159:filter===3?code>=160&&code<325:code>=325
  assert.equal(lib.timerValue(code,true,single,filter),allowed?n:0)
  assert.equal(lib.timerValue(code,false,single,filter),0)
 }
}
assert.equal(lib.columnValue(65,0,true),225)
assert.equal(lib.columnValue(224,1,true),545)
assert.equal(lib.columnValue(324,1,true),643)
assert.equal(lib.columnValue(327,0,true),160)
assert.equal(lib.columnValue(321,0,true),320)
console.log('Timer filters, final-nine option and pedestrian column states passed')

{
 const atlas=fs.readFileSync('RP/textures/blocks/ld_its.png')
 assert.equal(atlas[24],2);assert.equal(atlas[25],3)
 assert.equal(atlas.readUInt32BE(atlas.indexOf('PLTE')-4),12)
 console.log('6 native mounts, 4 side rotations, 4 supports, 64 x 64 shared 2-bit atlas passed')
}

{
 const msg='一二三四五六七八九十甲乙丙丁戊己庚辛壬癸'
 for(const width of [2,4,9,18,36,64])for(let mode=1;mode<=6;mode++)for(const loop of [false,true]){
  const p=lib.boardPlan(msg,[mode,1,0,loop],width)
  const frames=Array.from({length:p.count},(_,i)=>lib.captionFrame(p,i))
  assert(!frames.flat().some(s=>/[\u3000\ufffd]/.test(s)))
  assert(frames.every(lines=>lines.length<=2&&lines.every(s=>Array.from(s).length<=width)))
  for(const c of msg)assert(frames.some(rows=>rows.join('').includes(c)))
  if(loop&&mode<=4)for(let i=0;i<frames.length;i++){
   const a=frames[i],b=frames[(i+1)%frames.length]
   if(mode===1)assert.equal(a[0].slice(1),b[0].slice(0,-1))
   if(mode===2)assert.equal(b[0].slice(1),a[0].slice(0,-1))
   if(mode===3)assert.equal(a[1],b[0])
   if(mode===4)assert.equal(a[0],b[1])
  }
 }
 console.log('VMS: 6 widths, all motion modes, both loop settings, horizontal and vertical wrap verified')
}

{
 const {rotateTiming,waveOffset,teeTiming,timingReport,standard}=lib
 const tee=rotateTiming(teeTiming,1,1)
 assert.equal(tee.shape,2)
 assert.equal(compile(tee.pattern).rows[0].bits,'GRGGRRRR')
 assert.equal(rotateTiming(tee.pattern,tee.shape,3).pattern,teeTiming)
 assert.equal(rotateTiming(DEFAULT,0,2).pattern,DEFAULT)
 assert.equal(rotateTiming(teeTiming,1,2).shape,3)
 const bad=timingReport(compile('10 GRRGGRRG'),0,[{kind:2,pole:3,face:1,group:0},{kind:1,pole:1,face:2,group:0},{kind:10,group:3,show:true}])
 assert(bad.risks.some(s=>s.includes('南北直行与东西直行')))
 assert(bad.notes.some(s=>s.includes('朝向与通道')))
 assert(bad.notes.some(s=>s.includes('灯型与通道')))
 assert(bad.notes.some(s=>s.includes('行人灯')))
 assert(bad.notes.some(s=>s.includes('未见灯头')))
 assert.equal(timingReport(compile(DEFAULT),0,[]).risks.length,0)
 assert.equal(timingReport(compile(teeTiming),1,[]).risks.length,0)
 assert(!timingReport(compile(teeTiming),1,[]).notes.find(s=>s.includes('侧未识别')).includes('北'))
 const pattern=standard(38,12)
 const source={pattern,offset:0}
 const plan=compile(pattern)
 assert.equal(plan.total,120)
 for(const [i,offset] of [0,84,48,12,96].entries()){
  const w=waveOffset(source,pattern,0,400*i,40)
  assert.equal(w.offset,offset)
  assert.equal(w.start,36*i%120)
  const values=new Uint16Array(8)
  frame(plan,w.travel*2,0,w.offset,values)
  assert.equal(values[0],159+38)
 }
 const rotated=rotateTiming(pattern,0,1).pattern
 for(const g of [0,4])for(const offset of [0,17,119])for(const local of [pattern,rotated]){
  const w=waveOffset({pattern,offset},local,g,400,40)
  const values=new Uint16Array(8)
  frame(compile(local),2*(120+(g?60:0)-offset+w.travel),0,w.offset,values)
  assert.equal(values[g],197)
 }
 assert.throws(()=>waveOffset(source,pattern,0,400,0))
 assert.throws(()=>waveOffset(source,DEFAULT,0,400,40))
 assert.throws(()=>waveOffset(source,pattern,0,-1,40))
 console.log('Junctions: T rotation, conflict and binding checks, green arrivals over five intersections and both axes passed')
}

// VMS 1.8. Road values are manually supplied, never inferred from nearby players.
{
 const r=(id,level,minutes)=>lib.roadData({id,level,minutes,meters:800})
 const a=r('甲',1,6),b=r('乙',3,5),closed=r('丙',5,1)
 assert.equal(lib.routeAdvice([a,b,closed]),'建议走乙　约5分钟')
 assert.equal(lib.routeAdvice([closed,r('丁',0,1),r('戊',1,0)]),'暂无可用路线')
 for(const bad of [()=>r('§a路',1,2),()=>r('甲',6,1),()=>r('乙',3,-1),()=>lib.timeRanges('25:00-09:00')])assert.throws(bad)
 const ranges=lib.timeRanges('07:00-09:00,17:00-19:00')
 assert(lib.timeOn(ranges,420,1,true));assert(!lib.timeOn(ranges,540,1,true))
 assert(!lib.timeOn(ranges,420,6,true));assert(lib.timeOn(ranges,1020,2,true))
 const night=lib.timeRanges('22:00-06:00')
 assert(lib.timeOn(night,180,6,true));assert(!lib.timeOn(night,180,1,true))
 for(const [code,expected] of [[0,'信号不可用'],[28,'前方红灯 28秒'],[319,'前方红灯'],[320,'前方黄灯'],[163,'前方绿灯 4秒'],[323,'前方绿灯 2秒']]){
  assert.equal(lib.signalLabel({frames:[code]},0),expected)
  assert(!lib.signalLabel({frames:[code],plan:{smart:true}},0).includes('秒'))
 }
 console.log('PASS manual roads, unknown and closed, business days, midnight, signal and demand')
}


// Formatting must not alter code point boundaries, left/right windows or page count.
{
 const rules=[{word:'施工',color:1,bold:true,which:2},{word:'A🚦',color:2,bold:false,which:0}]
 const msg='施工A🚦施工A🚦\ue000'
 const rich=lib.styledRows([[msg]],rules)
 const line=rich.pages[0][0]
 assert.equal(Array.from(line).length,Array.from(msg).length)
 assert.equal(rich.paint(line,'§f'),'施工§r§eA🚦§r§c§l施工§r§eA🚦§r§f\ue000')
 assert.equal(lib.styledRows([[msg]],[]),undefined)
 assert.equal(lib.styledRows([['普通文字']],rules),undefined)
 const plain=s=>s.replace(/§./g,'')
 for(let mode=1;mode<=6;mode++)for(let n=1;n<=10;n++)for(const loop of [true,false]){
  const a=lib.boardPlan(line,[mode,1,0,loop],n),b=lib.boardPlan(msg,[mode,1,0,loop],n)
  assert.equal(a.count,b.count)
  for(let i=0;i<a.count;i++)assert.deepEqual(lib.captionFrame(a,i).map(s=>plain(rich.paint(s,'§b'))),lib.captionFrame(b,i))
 }
 for(const mode of [1,2])for(const full of [true,false])for(const loop of [true,false]){
  const plan=lib.marqueePlan(rich.pages,mode,1,0,loop,1,1,full,rich.glyphs)
  const frames=Array.from({length:plan.count},(_,i)=>rich.paint(lib.captionFrame(plan,i)[0],'§b'))
  assert(frames.some(f=>f.includes('§l工')))
  assert(frames.every(f=>!f.includes('�')))
 }
 console.log('PASS styled glyphs, private characters, repeated phrases and 120 playback cases')
}
