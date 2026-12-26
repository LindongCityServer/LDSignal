import * as lib from './BP/scripts/phase.js'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const {compile,frame,states,DEFAULT,kinds}=lib
const mask=['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg','abcefg','cdefg','adef','bcdeg','adefg','aefg']
let total=0
for(const type of [...kinds,'lds:box','lds:large_box']){
 const k=type.split(':')[1]
 const b=JSON.parse(fs.readFileSync('BP/blocks/'+k+'.json'))['minecraft:block']
 total+=Object.values(b.description.states||{}).reduce((n,v)=>n*v.length,4)
 const geo=JSON.parse(fs.readFileSync('RP/models/blocks/'+k+'.geo.json'))['minecraft:geometry'][0]
 const names=geo.bones.map(b=>b.name)
 const vis=Object.entries(b.components['minecraft:geometry'].bone_visibility||{}).map(([name,s])=>{
  assert(names.includes(name))
  return [name,Function('q','return '+s)]
 })
 if(k.endsWith('box')||k==='screen'||k==='ped_button')continue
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
console.log('Verified all visible bones, 4–159 s, phases and '+total+' permutations')

const catalog=JSON.parse(fs.readFileSync('BP/item_catalog/crafting_item_catalog.json'))['minecraft:crafting_items_catalog'].categories[0]
assert.equal(catalog.category_name,'construction')
assert.deepEqual(catalog.groups[0].items,[kinds[0],'lds:solar',...kinds.slice(1),'lds:pole','lds:arm_x','lds:box','lds:large_box'])
for(const id of catalog.groups[0].items){
 const k=id.split(':')[1]
 const block=JSON.parse(fs.readFileSync('BP/blocks/'+k+'.json'))['minecraft:block']
 assert.equal(block.description.menu_category.group,catalog.groups[0].group_identifier.name)
 if(['pole','arm_x'].includes(k)){
  if(k==='pole')assert(!block.description.states&&!block.description.traits&&!block.permutations)
  else{
   assert.deepEqual(block.description.states,{'lds:ns':[false,true]})
   assert.equal(block.permutations.length,1)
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
console.log('17 registered blocks, group, centered icons, pole mount depth verified')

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
  frame(p,(35+3-i)*2,0,0,arr)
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
for(const id of [...kinds,"lds:solar"]){
 const k=id.slice(4)
 const item=JSON.parse(fs.readFileSync('BP/blocks/'+k+'.json'))['minecraft:block'].components['minecraft:item_visual']
 assert.equal(item.material_instances['*'].texture,'ld_signal_icons')
 const badge=JSON.parse(fs.readFileSync('RP/models/blocks/'+k+'.geo.json'))['minecraft:geometry'][1]
 const uv=badge.bones[0].cubes[0].uv
 assert.deepEqual(uv.north,uv.south)
 assert.deepEqual(uv.south.uv_size,[64,64])
 tiles.add(uv.north.uv.join(','))
}
assert.equal(tiles.size,kinds.length+1)
console.log('All 13 inventory badges have independent UVs on both faces')



for(const page of ['EA','EB'])assert(fs.existsSync('RP/font/glyph_'+page+'.png'))
for(const id of kinds.slice(0,10)){
 const cubes=JSON.parse(fs.readFileSync('RP/models/blocks/'+id.slice(4)+'.geo.json'))['minecraft:geometry'][0].bones[0].cubes
 assert(Math.min(...cubes.map(c=>c.origin[2]))<5,'missing visor '+id)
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
 assert.equal(geo.description.texture_width,256)
 for(const cube of geo.bones[0].cubes)for(const f of Object.values(cube.uv))assert(f.uv.every((v,i)=>v>=0&&v+f.uv_size[i]<=256))
}
console.log('Cabinet texture coordinates verified; solar second in the same collapsible group')

// Count model quads across all states, excluding inventory badges.
const budgets={round:245,left:245,through:245,right:245,uturn:245,bike:245,bike_left:245,solar:933,tram:254,ped:171,timer:157,screen:123,box:64,large_box:94,ped_button:32,pole:6,arm_x:18}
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
