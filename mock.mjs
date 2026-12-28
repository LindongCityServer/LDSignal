import * as lib from './BP/scripts/phase.js'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const records=new Map(),events={},timers={},buttons={},fields=[],blocks=new Map()
let near=true,t=0
const event=k=>({subscribe(fn){events[k]=fn}})
const d={id:'minecraft:overworld',getBlock(p){return blocks.get(p.x)}}
const player={id:'p',dimension:d,isValid:true,location:{x:0,y:0,z:0},hasTag:()=>true,sendMessage(){}}
const world={getTimeOfDay:()=>6000,afterEvents:{playerSpawn:event('spawn'),playerPlaceBlock:event('place'),worldLoad:event('load'),playerLeave:event('leave'),playerBreakBlock:event('break')},
beforeEvents:{playerInteractWithEntity:event('entity'),playerInteractWithBlock:event('click')},getAbsoluteTime:()=>t,getAllPlayers:()=>near?[player]:[],
getDynamicPropertyIds:()=>[...records.keys()],getDimension:()=>d,getDynamicProperty:k=>records.get(k),setDynamicProperty:(k,v)=>v===undefined?records.delete(k):records.set(k,v)}
const system={beforeEvents:{startup:event("startup")},currentTick:0,clearRun:n=>delete timers[n],run:f=>f(),runInterval:(f,n)=>{timers[n]=f;return n}}
const formLabels=[]
const orders=new Map()
function move(name,index,label){
 const order=orders.get(name)
 assert(order,name)
 if(order.toggle){assert(order.available.v,name);order.toggle.v=true}
 assert(order.visible.v)
 order.cursor.v=index
 const b=order.buttons.find(b=>b.label.v===label)
 assert(b,label)
 assert(!b.options.disabled.v,label)
 b.onClick()
 return order.cursor.v
}
class CustomForm {
 slider(k,cursor,min,max,options){
  const name=k.slice(2).split(' · ')[0]
  this.order={...orders.get(name),cursor,min,max,...options}
  orders.set(name,this.order)
 }
 multiButtonRow(buttons,{visible}){
  assert.equal(visible,this.order.visible)
  this.order.buttons=buttons
 }
 constructor(){orders.clear();formLabels.length=0;fields.length=0;for(const k in buttons)delete buttons[k]}label(s){formLabels.push(s)} dropdown(k,v,options,o){v.title=k;v.visible=o?.visible;if(k==='时钟颜色'||k==='国标车道数'||k==='车道图案颜色'||/^第 \d 车道$/.test(k)&&options.length===17)fields[k]=v;else fields.push(v)} textField(k,v,o){v.title=k;v.visible=o?.visible;fields.push(v)} toggle(k,v,o){
 if(/^调整.+顺序$/.test(k)){orders.set(k.slice(2,-2),{toggle:v,available:o.visible});return}
 if(["显示秒","显示日期（第二行）","日期后显示星期"].includes(k)){fields[k]=v;v.visible=o?.visible;return}v.title=k;v.visible=o?.visible;fields.push(v)} button(s,f){buttons[s]=f} close(){} show(){}}
class ObservableString {
 constructor(v){this.value=v}
 get v(){return this.value}
 set v(v){this.setData(v)}
 getData(){return this.v}
 setData(v){if(v===this.value)return;this.value=v;for(const fn of this.listeners??[])fn(v)}
 subscribe(fn){(this.listeners??=[]).push(fn);return fn}
}
const shapes=new Set()
class DebugText{
 textBackfaceVisible=true
 backfaceVisible=true
 constructor(p,line){this.p=p;this.line=line}
 setText(line){this.line=line}
 remove(){shapes.delete(this)}
}
const debugDrawer={addShape(shape){shapes.add(shape)},removeShape(shape){shapes.delete(shape)}}
class MolangVariableMap{setFloat(k,v){this[k]=v}}
function boot(){
 shapes.clear()
 // A mock can seek directly to a test case without running intervening ticks.
 const src=fs.readFileSync('BP/scripts/main.js','utf8').replace('tick<clockTick','tick<clockTick||tick>clockTick+1').replace('wallNow=()=>Date.now()', 'wallNow=()=>system.currentTick*50').replace(/^import .*$/gm,'')
 const api=Function('world','system','MolangVariableMap','DebugCircle','DebugText','debugDrawer','CustomForm','ObservableString','ObservableBoolean','ObservableNumber',...Object.keys(lib),src+';return {vmJobs,vmRecord,vmTile,vmRemainder,vmBlackout,vmContains,minuteSigns,secondSigns,clockText,tickClocks,activeBoards:vmLive,pending:guideQueue,fullPlan,joinArms,playlist,playing,advanceCaptions,drawText,clearText,setAudience,renderSolar,illuminate,updateViewers,boxes,live,layout,unpack,ownerAt,fits}')(world,system,MolangVariableMap,DebugText,DebugText,debugDrawer,CustomForm,ObservableString,ObservableString,ObservableString,...Object.values(lib))
 events.load();return api
}
function perm(states){return {getState:k=>states[k],withState:(k,v)=>perm({...states,[k]:v})}}
for(const [x,typeId] of ['lds:box',...lib.kinds].entries())blocks.set(x,{typeId,location:{x,y:0,z:0},dimension:d,permutation:perm({}),setPermutation(a){this.permutation=a}})
const click=async x=>{player.location=blocks.get(x).location;await events.click({player,block:blocks.get(x)})}
const action=s=>buttons[Object.keys(buttons).find(k=>k.startsWith(s))]()
let api=boot()
await click(0);action('高级设置');fields[2].v=false;action('三联编组');await click(4);await click(1);await click(2)
await click(0);action('高级设置');fields[1].v=3;action('连续绑定');await click(6)
await click(0);action('高级设置');action('连续绑定');await click(7)
await click(0);action('高级设置');fields[3].v='159 GR-GRR-R / 6 RG-RRR-R';action('保存并切换到自动');action('确认')
const box=()=>[...api.boxes.values()][0]
assert.deepEqual(box().list.map(e=>e.group),[2,0,1,3,0])
assert.equal(blocks.get(1).permutation.getState('lds:u'),10)
assert.equal(blocks.get(7).permutation.getState('lds:t'),15)
assert.equal(blocks.get(6).permutation.getState('lds:s'),2)
await click(0);action('高级设置');action('整杆应用');assert.equal(blocks.get(1).permutation.getState('lds:u'),9)
near=false;events.leave({playerId:'p'});assert.equal(Object.keys(timers).length,0)
near=true;api=boot();timers[1]()
assert.equal(box().list.length,5)
await click(0);action('高级设置');fields[1].v=7;action('整杆同步');assert(box().list.every(e=>e.group===7))
await click(0);action('高级设置');action('解绑');await click(7);assert.equal(box().list.length,4)
const pos={x:-100,y:-42,z:19},items=Array.from({length:64},(_,i)=>({x:pos.x+i-32,y:pos.y+1,z:pos.z-1,pole:99-i,kind:i%7,group:i%8,show:i%3===0}))
assert.deepEqual(api.unpack(pos,api.layout(pos,items)),items)
console.log('Mock DDUI trio, group, display switch, unbind, persistence and sleep passed')

await click(0)
await click(1)
assert.equal(fields[0].v,true)
fields[0].v=false;action('保存')
assert.equal(api.ownerAt(d,blocks.get(1).location).list.find(e=>e.x===1).show,false)
assert.equal(blocks.get(1).permutation.getState('lds:u'),10)
await click(1);action('断开连接');assert(!api.ownerAt(d,blocks.get(1).location))
function place(x,typeId){
 const block={typeId,location:{x,y:0,z:0},dimension:d,permutation:perm({'minecraft:cardinal_direction':'south'}),setPermutation(a){this.permutation=a}}
 blocks.set(x,block);events.place({block,player});return block
}
place(73,'lds:large_box')
await click(1);fields[0].v=true;fields[5].v=2;action('去现场');await click(73);action('连接并保存')
const owner=api.ownerAt(d,blocks.get(1).location)
assert.equal(owner.large,true)
assert.equal(owner.list[0].group,1)
assert(api.fits(owner,{x:1,y:0,z:0}));assert(!api.fits(owner,{x:0,y:0,z:0}))
assert(api.fits(box(),{x:48,y:0,z:0}));assert(!api.fits(box(),{x:49,y:0,z:0}))
api=boot()
assert(api.ownerAt(d,blocks.get(1).location).large)
await click(1);fields[2].v=1;action('保存')
assert(!api.ownerAt(d,blocks.get(1).location).large)
assert.equal([...api.boxes.values()].find(c=>c.large).list.length,0)
await click(7);fields[0].v=false;action('连接并保存')
assert.equal(blocks.get(7).permutation.getState('lds:t'),0)
assert.equal(blocks.get(7).permutation.getState('lds:u'),0)
place(15,'ldsy:pole')
const lamp=place(16,'lds:left')
assert.equal(lamp.permutation.getState('minecraft:cardinal_direction'),'east')
console.log('Single-device DDUI, transfer, 48/72 range, timer and auto mount passed')

near=false;events.leave({playerId:'p'});records.clear();blocks.clear()
near=true;api=boot()
place(-1116,'lds:left');place(-1115,'lds:box')
assert.equal(box().mode,0)
assert.equal(box().list[0].group,1)
place(-1117,'lds:timer');place(-1114,'lds:ped');place(-1113,'lds:round');place(-1112,'lds:right')
assert.deepEqual(box().list.map(e=>e.group),[1,1,3,0,2])
// Legacy cabinet fixture for quick-edit and countdown regression checks.
function legacyBox(c){
 c.pattern=lib.DEFAULT;c.plan=lib.compile(c.pattern);c.dirty=true
}
assert(box().plan.slots)
legacyBox(box())
await click(-1115);assert.equal(fields.length,3);fields[1].v='6';fields[2].v='4';action('保存并运行');action('确认')
assert.equal(box().plan.total,40)
const seen=box().list.map(()=>new Set())
for(let i=1;i<=820;i++){
 system.currentTick=i
 t=i<420?0:-99999*i
 timers[1]()
 if(i%60===0)timers[60]()
 box().list.forEach((e,j)=>seen[j].add(e.last))
}
assert(seen.every(a=>a.size>=4))
assert(seen[0].has(320)&&seen[3].has(320)&&seen[4].has(320))
assert(seen[2].has(2)&&seen[2].has(3))
assert(seen[1].has(163)&&seen[1].has(162))
await click(-1115);fields[0].v=1;action('保存并运行')
const blink=new Set()
for(let i=821;i<=850;i++){system.currentTick=i;timers[1]();blink.add(box().list[0].last)}
assert.deepEqual([...blink].sort(),[0,320])
player.location={x:500,y:0,z:0};timers[60]();assert(!timers[1])
player.location={x:-1115,y:0,z:0};timers[60]();assert(timers[1])
console.log('Auto-link both orders, fixed/jumping world clock, full cycle, pedestrian steps, amber flash, sleep/wake OK',seen.map(a=>a.size))

const all=Array.from({length:64},(_,i)=>({x:72-i,y:0,z:0,kind:i%10,pole:99,group:7,show:true,...(i%2?{single:true}:{})}))
const o={x:0,y:0,z:0}
assert.deepEqual(api.unpack(o,api.layout(o,all,72),72),all)
assert.equal(api.layout(o,all,72).length,513)
await click(-1117);fields[1].v=true;action('保存')
assert.equal(box().list.find(e=>e.x===-1117).single,true)
place(-1111,'lds:bike');place(-1110,'lds:bike_left')
assert.deepEqual(box().list.slice(-2).map(e=>e.group),[0,1])
api=boot()
assert.equal(box().list.find(e=>e.x===-1117).single,true)
console.log('1.3 storage, single digit switch persistence, bike auto-link passed')

function destroy(x){
 const block=blocks.get(x),typeId=block.typeId
 block.typeId='minecraft:air'
 events.break({block,brokenBlockPermutation:{type:{id:typeId}}})
}
await click(-1115);fields[0].v=2;action('保存并运行')
const screenShapes=()=>[...shapes].filter(s=>s.line.startsWith('§'))
place(-1109,'lds:screen')
place(-1108,'lds:screen')
assert.equal(screenShapes().length,2)
destroy(-1109)
assert.equal(screenShapes().length,1,'Breaking one screen must remove only its own text')
blocks.get(-1108).typeId='minecraft:air'
timers[60]()
assert.equal(screenShapes().length,0,'Command replacement must not leave text')
place(-1107,'lds:screen')
assert.equal(screenShapes().length,1)
await click(-1107)
assert.deepEqual(fields.slice(1,7).map(f=>f.v),['请按信号通行','','停止进入','待行区','左转进入','待行区'])
fields[1].v='请按信号通行';fields[2].v='1111';action('保存')
const [top,bottom]=screenShapes()
assert(screenShapes().every(s=>s.depthTest&&s.textBackfaceVisible===true&&!s.backfaceVisible))
assert.equal(screenShapes().length,2)
assert.equal(top.line,'§c请按信号通行');assert.equal(bottom.line,'§c1111')
assert.equal(top.p.x,bottom.p.x);assert.equal(top.p.z,bottom.p.z)
assert(Math.abs((top.p.y+bottom.p.y)/2-.096*top.scale-.5)<1e-6);assert(top.p.y>bottom.p.y)
assert.equal(top.scale,bottom.scale)
assert.equal(top.scale,1.07)
assert(Math.abs(top.p.y-.096*top.scale-.688)<1e-6)
assert(Math.abs(bottom.p.y-.096*bottom.scale-.312)<1e-6)
console.log('Screenshot 6 + 4: predicted glyph centres 0.688 and 0.312; midpoint 0.500')
await click(-1107);fields[1].v='';fields[2].v='';action('保存')
assert.equal(screenShapes().length,0)
await click(-1107);fields[1].v='左转进入待行区';action('保存')
assert.equal(screenShapes().length,2)
console.log('Automatic and explicit rows, centre alignment, blank and legacy captions OK')
const temp=blocks.get(-1107)
blocks.delete(-1107);timers[60]()
assert.equal(screenShapes().length,0)
blocks.set(-1107,temp);timers[60]()
for(let i=0;i<10;i++)timers[1]()
assert.equal(screenShapes().length,2)
await click(-1107);action('断开连接')
assert.equal(screenShapes().length,0)
place(-1106,'lds:screen')
destroy(-1115)
assert.equal(shapes.size,0)
console.log('Screen break, replacement, unload, restore, unlink and box removal passed')

const unit={kind:1,x:-1160,y:76,z:-209,face:0}
const watcher={dimension:d,location:{x:-1160,y:75,z:-215}}
blocks.set(-1160,{typeId:'lds:left'})
api.updateViewers([watcher]);api.illuminate(d,unit,71)
assert.equal(shapes.size,2)
world.getTimeOfDay=()=>18000
api.updateViewers([watcher]);api.illuminate(d,unit,71)
assert.equal(shapes.size,2)
const [ledLamp,digit]=[...shapes]
assert.equal(ledLamp.line.charCodeAt(0),0xeab3)
const rear={dimension:d,location:{x:-1160,y:75,z:-202}}
const projected=shape=>shape.scale*246/2.1
assert(Math.abs(projected(ledLamp)-71)<1)
assert(Math.abs(projected(digit)-72)<1)
assert.equal(digit.line.charCodeAt(0),0xea00+71)
api.illuminate(d,unit,70)
assert(shapes.has(ledLamp)&&shapes.has(digit))
assert.equal(digit.line.charCodeAt(0),0xea00+70)
api.illuminate(d,unit,322)
assert.equal(shapes.size,1)
assert.equal(digit.line.charCodeAt(0),0xeb01)
api.illuminate(d,unit,70)
for(const [players,expected] of [[[watcher,rear],[watcher]],[[rear],[]],[[rear,watcher],[watcher]],[[watcher],[watcher]]]){
 api.updateViewers(players)
 assert.equal(shapes.size,expected.length?2:0)
 for(const shape of shapes){
  assert.equal(shape.defaultVisibleToAll,false)
  assert.deepEqual(shape.visibleTo,expected)
 }
}
assert([...shapes].every(s=>s.depthTest&&s.textBackfaceVisible===true&&!s.backfaceVisible))
assert([...shapes].some(s=>s.line.charCodeAt(0)===0xea00+70))
api.illuminate(d,unit,0);assert.equal(shapes.size,0)
unit.kind=6;api.illuminate(d,unit,327)
assert.equal([...shapes][0].line.charCodeAt(0),0xeaa3)
assert(Math.abs(projected([...shapes][0])-168)<1)
blocks.set(unit.x,{typeId:unit.led.type})
const pbrViewer={...watcher,graphicsMode:'Deferred'}
api.updateViewers([watcher,pbrViewer])
assert.deepEqual([...shapes][0].visibleTo,[watcher])
api.updateViewers([pbrViewer]);assert.equal(shapes.size,0)
pbrViewer.graphicsMode='Fancy'
api.updateViewers([pbrViewer]);assert.equal(shapes.size,1)
api.updateViewers([watcher])
blocks.set(unit.x,{typeId:'lds:left'})
api.illuminate(d,unit,0)
unit.kind=5;api.illuminate(d,unit,3)
assert.equal([...shapes][0].line.charCodeAt(0),0xeacd)
api.updateViewers([]);assert.equal(shapes.size,0)
api.updateViewers([watcher]);unit.kind=1;api.illuminate(d,unit,71)
world.getTimeOfDay=()=>6000;api.updateViewers([watcher])
assert.equal(shapes.size,2)
api.updateViewers([{dimension:d,location:{x:200,y:0,z:300}}]);assert.equal(shapes.size,0)
// Small digit LOD is per player and never applies to a separate timer.
const atDistance=n=>({dimension:d,location:{x:unit.x,y:unit.y,z:unit.z-n}})
const distant=atDistance(36)
api.updateViewers([distant]);api.illuminate(d,unit,45)
assert.equal(shapes.size,1)
api.updateViewers([watcher,distant])
assert.equal(shapes.size,3)
const currentDigit=[...shapes].find(t=>t.line.charCodeAt(0)===0xea00+45)
assert.deepEqual(currentDigit.visibleTo,[watcher])
watcher.location={...atDistance(25).location};api.updateViewers([watcher])
assert(shapes.has(currentDigit))
watcher.location={...atDistance(27).location};api.updateViewers([watcher])
assert.equal(shapes.size,1)
api.illuminate(d,unit,43)
watcher.location={...atDistance(25).location};api.updateViewers([watcher])
assert.equal(shapes.size,1)
watcher.location={x:-1160,y:75,z:-215};api.updateViewers([watcher])
assert([...shapes].some(t=>t.line.charCodeAt(0)===0xea00+43))
api.illuminate(d,unit,0);unit.kind=6
api.updateViewers([distant]);api.illuminate(d,unit,43)
assert.equal(shapes.size,1)
api.illuminate(d,unit,0);unit.kind=1
const rtx={dimension:d,graphicsMode:'RayTraced',location:{x:unit.x,y:unit.y+9,z:unit.z-3}}
api.updateViewers([rtx]);api.illuminate(d,unit,71)
assert.equal(shapes.size,0,'Overhead RTX view must not paint across the hood')
for(const mode of ['Simple','Fancy']){
 rtx.graphicsMode=mode
 api.updateViewers([rtx])
 assert.equal(shapes.size,2,mode+' retains overhead overlays')
}
rtx.graphicsMode='RayTraced';api.updateViewers([rtx])
assert.equal(shapes.size,0)
rtx.location={...watcher.location}
api.updateViewers([rtx]);assert.equal(shapes.size,2)
// A 0.4 slope is below the old 0.56 limit but exposes the upper visor edge.
const elevated={dimension:d,graphicsMode:'RayTraced',location:{x:unit.x+.5,y:unit.y+4.5,z:unit.z-9}}
api.updateViewers([elevated]);assert.equal(shapes.size,0)
elevated.graphicsMode='Fancy';api.updateViewers([elevated]);assert.equal(shapes.size,2)
api.updateViewers([rtx])
let probes=0
d.getBlockFromRay=()=>{probes++;return {block:{x:unit.x,y:unit.y,z:unit.z-1,typeId:'lds:round'}}}
const panel={face:0,depth:.557,range:Infinity,parts:[{},{}]}
api.setAudience(d,unit,panel)
assert.deepEqual(panel.parts[0].visibleTo,[]);assert.equal(probes,1)
d.getBlockFromRay=()=>undefined
api.setAudience(d,unit,panel)
assert.deepEqual(panel.parts[1].visibleTo,[rtx])
delete d.getBlockFromRay
api.illuminate(d,unit,0)
console.log('RTX overhead suppression, front recovery and sign centre occlusion OK')
console.log('Per-player digit range, hysteresis, re-entry and separate timer OK')
console.log('Retained LED overlays, color, blink, timer, daytime and cleanup OK')
api.updateViewers([watcher])
const tower={d,p:{x:-1160,y:76,z:-209},lastPhase:0,mode:2}
api.renderSolar(tower,0,new Uint16Array(8))
assert.equal(shapes.size,3)
const cardinal=[watcher,{dimension:d,location:{x:-1166,y:75,z:-208.5}},rear,{dimension:d,location:{x:-1153,y:75,z:-208.5}}]
const centred=cardinal.map(v=>({...v,location:{...v.location,x:v===watcher||v===rear?-1159.5:v.location.x}}))
blocks.set(-1160,{typeId:'lds:solar'})
api.updateViewers(centred)
assert.equal(shapes.size,12)
for(const shape of shapes)assert.deepEqual(shape.visibleTo,[centred[[0,90,180,-90].indexOf(shape.rotation.y)]])
console.log('Front-only audience, opposing players and four independent solar faces OK')
for(const yaw of [0,90,180,-90]){
 const stack=[...shapes].filter(v=>v.rotation.y===yaw)
 assert.equal(stack.length,3)
 assert(stack.every(v=>Math.abs(projected(v)-33)<1))
}
api.updateViewers([]);assert.equal(shapes.size,0)
for(const graphicsMode of ['RayTraced','Simple'])for(const [face,name] of ['north','west','south','east'].entries()){
 const [x,z]=[[0,-1],[-1,0],[0,1],[1,0]][face]
 const e={x:-1580,y:72,z:-240,face,kind:9}
 const front={graphicsMode,dimension:d,location:{x:e.x+.5+x*7,y:72,z:e.z+.5+z*7}}
 const back={graphicsMode,dimension:d,location:{x:e.x+.5-x*7,y:72,z:e.z+.5-z*7}}
 api.updateViewers([front,back])
 const b={permutation:perm({'minecraft:cardinal_direction':name})}
 api.drawText(d,b,e,3)
 assert.equal(shapes.size,2)
 const verify=(depth)=>{
  for(const t of shapes){
   assert.deepEqual(t.visibleTo,[front])
   assert(t.depthTest)
   assert.equal(t.textBackfaceVisible,true)
   assert.equal(t.backfaceVisible,false)
   const yaw=t.rotation.y*Math.PI/180
   assert(Math.abs(-Math.sin(yaw)-x)<1e-8&&Math.abs(-Math.cos(yaw)-z)<1e-8)
   assert(Math.abs((t.p.x-e.x-.5)*x+(t.p.z-e.z-.5)*z+depth)<1e-7)
  }
 }
 verify(.522)
 api.clearText(e)
 e.kind=0
 api.illuminate(d,e,44);assert.equal(shapes.size,2);verify(.54)
 api.illuminate(d,e,0)
 e.kind=6
 api.illuminate(d,e,44);assert.equal(shapes.size,1);verify(.54)
 api.illuminate(d,e,0)
}
api.updateViewers([])
console.log('Four sign, lamp and timer faces at negative chunk boundary passed')
console.log('CityTest pixel calibration, 4 x 3 solar overlays and cleanup OK')
// A solar unit is a cabinet only for its own controls, never a binding target.
near=false;events.leave({playerId:'p'});records.clear();blocks.clear()
near=true;player.location={x:0,y:0,z:0};system.currentTick=200;world.getTimeOfDay=()=>6000
api=boot()
const solar=place(0,'lds:solar')
const phase=()=>solar.permutation.getState('lds:phase')
assert.equal(phase(),3)
place(1,'lds:round')
assert(!api.ownerAt(d,blocks.get(1).location))
place(5,'lds:box')
assert.equal(api.ownerAt(d,blocks.get(1).location).p.x,5)
assert(!api.fits(box(),blocks.get(1).location))
await click(0);assert.equal(fields.length,3)
assert(!Object.keys(buttons).some(k=>k.includes('绑定')||k.includes('连接')||k.includes('高级')))
fields[1].v='6';fields[2].v='4';action('保存并运行')
const phases=new Set()
for(let i=201;i<=1020;i++){
 system.currentTick=i
 timers[1]()
 if(i%60===0)timers[60]()
 phases.add(phase())
}
assert.equal(phases.size,13)
await click(0);fields[0].v=1;action('保存并运行')
assert.equal(phase(),2)
for(let i=1021;i<=1039;i++){system.currentTick=i;timers[1]()}
assert.equal(phase(),1)
await click(0);fields[0].v=2;action('保存并运行');assert.equal(phase(),0)
await click(0);fields[0].v=3;action('保存并运行');assert.equal(phase(),1)
near=false;events.leave({playerId:'p'})
near=true;api=boot()
assert(box().solar&&box().mode===3&&box().plan.total===40)
await click(5);action('连接已有')
await click(0);assert.equal(box().list.length,0);assert.equal(phase(),1)
destroy(0)
assert(![...api.boxes.values()].some(c=>c.solar))
assert.equal(api.ownerAt(d,blocks.get(1).location).p.x,5)
console.log('Solar isolation, timing, DDUI, 15 states, persistence and removal passed')


near=false;events.leave({playerId:'p'});records.clear();blocks.clear()
near=true;system.currentTick=0;api=boot()
place(0,'lds:box');legacyBox(box());place(1,'lds:ped');place(2,'lds:ped_button');place(3,'lds:ped_button');place(4,'lds:tram')
const signal=x=>blocks.get(x).permutation.getState('lds:s')
assert.equal(signal(1),1);assert.equal(signal(4),3)
api=boot()
assert.deepEqual(box().list.map(e=>e.kind),[5,10,10,11])
player.hasTag=()=>false
await click(2);await click(3)
assert.equal(box().call.pending,8)
function advance(sec){system.currentTick=20*sec;for(let i=0;i<10;i++)timers[1]()}
advance(10);assert.equal(signal(1),1)
advance(20);assert.equal(signal(4),2)
advance(23);assert.equal(signal(4),1)
advance(76);assert.equal(signal(1),2);assert.equal(box().call.pending,0)
await click(3);assert.equal(box().call.pending,0)
advance(96);assert.equal(signal(1),1);advance(152);assert.equal(signal(1),1)
destroy(3);assert.equal(signal(1),1)
player.hasTag=()=>true;player.isSneaking=true;await click(2);fields[0].v=false;action('保存')
assert.equal(signal(1),2);player.isSneaking=false
destroy(2);assert.equal(signal(1),2)
for(let i=0;i<3;i++)for(const n of [318,160,322,324])assert.equal(lib.visual(n,11,true,1,false,i),3+i)
console.log('Button demand, sharing, DDUI, full green, default restoration and tram sequence OK')

let mountBox
let arm
let flash
events.startup({blockComponentRegistry:{registerCustomComponent(id,obj){if(id==='lds:rail_flash')flash=obj;if(id==='lds:align_arm')arm=obj;if(id==='lds:mount_box')mountBox=obj}}})
for(const [face,x,z,ns] of [['North',1,0,true],['South',1,0,true],['East',0,1,false],['West',0,1,false],['Up',0,1,true],['Down',1,0,false]]){
 const ev={face,player:{getViewDirection:()=>({x,z})},permutationToPlace:perm({'lds:ns':false})}
 arm.beforeOnPlayerPlace(ev)
 assert.equal(ev.permutationToPlace.getState('lds:ns'),ns)
}
for(const typeId of ['lds:pole','lds:led_pole','lds:vms_leg','lds:arm_x','minecraft:stone']){
 for(const [face,x,z] of [['North',0,-1],['West',-1,0],['South',0,1],['East',1,0],['Up',0,0],['Down',0,0]]){
  const dim={getBlock(p){assert(x||z);assert.deepEqual(p,{x:3,y:7,z:8});return {typeId}}}
  const ev={face,block:{location:{x:3+x,y:7,z:8+z},dimension:dim},permutationToPlace:perm({'lds:mounted':false,'minecraft:cardinal_direction':'west'})}
  mountBox.beforeOnPlayerPlace(ev)
  const attached=!!(x||z)&&['lds:pole','lds:led_pole','lds:vms_leg'].includes(typeId)
  assert.equal(ev.permutationToPlace.getState('lds:mounted'),attached)
  assert.equal(ev.permutationToPlace.getState('minecraft:cardinal_direction'),attached?face.toLowerCase():'west')
 }
}
console.log('XC-01 cabinet: 30 mounting and ground placement cases passed')
console.log('Single arm item, six placement faces and two axes OK')

{
 let aspect=0
 const block={isValid:true,typeId:'lds:rail_signal',permutation:{getState:()=>aspect,withState:(_,v)=>v},setPermutation:v=>aspect=v}
 const toggle=()=>events.click({block,player:{...player,isSneaking:false},isFirstEvent:true})
 toggle()
 for(let i=0;i<100;i++){assert.equal(aspect,1+i%2);flash.onTick({block})}
 toggle()
 flash.onTick({block})
 assert.equal(aspect,0)
 console.log('Rail crossing: toggle, 100 flashes and idle passed')
}

near=false;events.leave({playerId:'p'});records.clear();blocks.clear()
near=true;system.currentTick=0;player.location={x:0,y:0,z:0};api=boot()
for(const [id,max] of [['lds:box',64],['lds:large_box',128]]){
 place(0,id)
 for(let i=1;i<=max+1;i++)place(i%2?(i+1)/2:-i/2,'lds:round')
 assert.equal(box().list.length,max)
 assert(!api.ownerAt(d,{x:max/2+1,y:0,z:0}))
 api=boot()
 assert.equal(box().list.length,max)
 for(let x=-max/2;x<=max/2;x++)if(x)assert.equal(api.ownerAt(d,{x,y:0,z:0}),box())
 await click(1);action('保存');assert.equal(box().list.length,max)
 near=false;events.leave({playerId:'p'});records.clear();blocks.clear()
 near=true;api=boot()
}
console.log('Cabinets: 64/128, overflow rejected, reload and editing at capacity passed')
for(const [i,face] of ['north','west','south','east'].entries()){
 const dir='minecraft:cardinal_direction',pos={x:0,y:0,z:0}
 const arm={location:pos,typeId:'lds:led_arm',permutation:perm({[dir]:face,'lds:join':0}),setPermutation(a){this.permutation=a}}
 const pole={typeId:'lds:led_pole',permutation:perm({[dir]:face})}
 for(const side of [-1,1]){
  const q={x:i%2?0:side,z:i%2?side:0,y:0}
  const dim={getBlock:p=>p.x===q.x&&p.z===q.z?pole:p.x===0&&p.z===0?arm:undefined}
  const click={player,block:pole,itemStack:{typeId:arm.typeId}}
  events.click(click);assert(!click.cancel)
  api.joinArms(dim,pos,arm)
  assert.equal(arm.permutation.getState('lds:join'),side===[1,-1,-1,1][i]?1:2)
  dim.getBlock=p=>p.x===0&&p.z===0?arm:undefined
  api.joinArms(dim,q)
  assert.equal(arm.permutation.getState('lds:join'),0)
 }
}
for(let mode=0;mode<=6;mode++){
 const p=api.playlist(Array.from('甲乙丙丁戊',s=>[s+'滚动字幕','']),mode,1,1,true,3)
 const lines=Array.from({length:p.count},(_,i)=>lib.captionFrame(p,i)).flat().join('')
 for(const c of '甲乙丙丁戊')assert(lines.includes(c))
}
console.log('LED arm four axes, both ends, pole removal and five screen modes passed')
place(0,'lds:large_box');legacyBox(box())
const buildGet=d.getBlock
let tileReads=0
d.getBlock=p=>{if(p.x>0)tileReads++;return buildGet(p)}
for(let x=1;x<=68;x++)place(x,'lds:led_tile')
d.getBlock=buildGet
assert.equal(tileReads,136)
console.log('68 tiles placed with',tileReads,'tile reads')
place(-1,'lds:led_pole');place(-2,'lds:led_arm');place(-3,'lds:road_stud')
assert.equal(box().list.length,4)
assert.equal(box().list[0].len,68)
assert.equal(api.ownerAt(d,blocks.get(64).location),box())
assert.equal(api.layout(box().p,box().list,72).length,41)
let writes=0,reads=0
const oldGet=d.getBlock
d.getBlock=p=>{reads++;return oldGet(p)}
for(const b of blocks.values())b.setPermutation=a=>{writes++;b.permutation=a}
advance(1);advance(2)
assert.equal(reads,0);assert.equal(writes,0)
advance(17.5);assert.equal(signal(68),0);assert.equal(signal(-2),0)
advance(18);assert.equal(signal(68),3)
advance(20);assert.equal(signal(68),1);assert.equal(signal(-3),1);assert.equal(signal(-1),2)
advance(23);assert.equal(signal(-2),1)
d.getBlock=oldGet
destroy(31)
assert.deepEqual(box().list.filter(e=>e.kind===14).map(e=>e.len),[30,37])
place(31,'lds:led_tile')
assert.equal(box().list.length,4)
near=false;events.leave({playerId:'p'})
near=true;api=boot();advance(76)
assert.equal(signal(68),3)
assert.equal(box().list.find(e=>e.kind===14).len,68)
await click(33);fields[0].v=false;action('保存')
assert.equal(signal(1),0);assert.equal(signal(68),0)
await click(10);action('断开连接');assert.equal(box().list.length,3)
destroy(0);assert.equal(signal(-1),0)
console.log('71 blocks in 4 runs, 41 chars, zero steady reads/writes, flash, split, rejoin, reload and whole-run editing passed')

{
 near=false;events.leave({playerId:'p'});records.clear();blocks.clear()
 near=true;system.currentTick=0;player.location={x:1,y:0,z:5};api=boot()
 place(0,'lds:box');legacyBox(box());const screen=place(1,'lds:screen')
 const msg='一二三四五六七八九十甲乙丙丁戊己庚辛'
 await click(1)
 fields[1].v=msg;fields[3].v=msg;fields[4].v='';fields[6].v='';fields[5].v='绿'.repeat(65)
 fields[7].v=3;fields[11].v=5;fields[15].v=1
 fields[16].v=2;fields[17].v=1;fields[18].v=false
 action('保存')
 assert(![...records.keys()].some(k=>k.startsWith('display:')))
 fields[5].v=msg;action('保存')
 const front={x:1,y:0,z:6}
 player.location=front;api.updateViewers([player])
 const line=()=>screenShapes().map(s=>s.line)
 assert.deepEqual(line(),['§a一二三四五六'])
 const original=screenShapes()[0]
 const tick=n=>{system.currentTick=n;timers[1]()}
 tick(24);assert.deepEqual(line(),['§a一二三四五六'])
 tick(25);assert.deepEqual(line(),['§a二三四五六七'])
 assert.equal(screenShapes()[0],original)
 player.location={x:1,y:0,z:-6};api.updateViewers([player])
 assert.equal(api.playing.size,0);tick(125)
 assert.deepEqual(line(),['§a二三四五六七'])
 player.location=front;api.updateViewers([player,{dimension:d,location:front}])
 assert.equal(original.visibleTo.length,1)
 assert.equal(screenShapes().length,2)
 assert.notEqual(screenShapes()[1].visibleTo[0],original.visibleTo[0])
 api.updateViewers([player])
 tick(130);assert.deepEqual(line(),['§a三四五六七八'])
 for(let i=135;i<=220;i+=5)tick(i)
 assert.equal(api.playing.size,0);assert.deepEqual(line(),['§a丙丁戊己庚辛'])
 advance(20);assert.deepEqual(line(),['§e一二三四五六'])
 tick(440);assert.deepEqual(line(),['§e七八九十甲乙'])
 advance(23);assert.deepEqual(line(),['§c一二三四五六','§c七八九十甲乙'])
 tick(480);assert.deepEqual(line(),['§c七八九十甲乙','§c丙丁戊己庚辛'])
 near=false;events.leave({playerId:'p'});assert.equal(api.playing.size,0)
 near=true;api=boot();advance(25)
 await click(1);assert.equal(fields[5].v,msg);assert.equal(fields[18].v,false)
 fields[1].v='红'.repeat(64);fields[7].v=6;fields[8].v=0;fields[9].v=5;action('保存')
 player.location=front;api.updateViewers([player])
 const pair=screenShapes()
 assert.equal(pair.length,2)
 tick(614);assert.equal(pair[0].line,'§c红红红红红红')
 tick(615);assert.equal(pair[0].line,'§c ')
 tick(630);assert.equal(pair[0].line,'§c红红红红红红')
 assert.deepEqual(screenShapes(),pair)
 destroy(1);assert.equal(api.playing.size+screenShapes().length,0)
 console.log('DDUI, 64/65 limit, 3 colours, retained rows, pause/resume, two viewers, once, reload, blink and cleanup passed')
}


{
 const crowd=Array.from({length:16},()=>({dimension:d,location:{x:0,y:0,z:10}}))
 const panel={permutation:perm({'minecraft:cardinal_direction':'south'})}
 const entries=[]
 let edits=0,created=0
 const add=debugDrawer.addShape,edit=DebugText.prototype.setText
 debugDrawer.addShape=s=>{created++;add(s)}
 DebugText.prototype.setText=function(s){edits++;edit.call(this,s)}
 system.currentTick=0
 api.updateViewers(crowd)
 for(let i=0;i<1000;i++){
  const e={x:i%50-25,y:0,z:-Math.floor(i/50),kind:9,panelSettings:{captions:['甲乙丙丁戊己庚辛壬癸'.repeat(3)+'\n'+'一二三四五六七八九十'.repeat(3)],motion:[[i%6+1,2,0,true]]}}
  entries.push(e);api.drawText(d,panel,e,1)
 }
 assert.equal(api.playing.size,1000)
 assert.equal(created,(2000-166)*crowd.length)
 const start=performance.now()
 for(let tick=1;tick<=600;tick++)api.advanceCaptions(system.currentTick=tick)
 const elapsed=performance.now()-start
 assert.equal(created,(2000-166)*crowd.length)
 assert(edits>0)
 const activeEdits=edits
 api.updateViewers([])
 assert.equal(api.playing.size,0)
 for(let tick=601;tick<=1200;tick++)api.advanceCaptions(system.currentTick=tick)
 assert.equal(edits,activeEdits)
 api.updateViewers(crowd);assert.equal(api.playing.size,1000)
 for(const e of entries)api.clearText(e)
 assert.equal(api.playing.size+screenShapes().length,0)
 debugDrawer.addShape=add;DebugText.prototype.setText=edit
 console.log('1000 screens / 16 viewers / 600 ticks:',created,'total shapes including re-entry, no animation allocations,',edits,'text edits, 0 hidden edits,',elapsed.toFixed(2),'ms animation only')
}


{
 const viewer={dimension:d,location:{x:0,y:0,z:5}}
 api.updateViewers([viewer])
 const b={permutation:perm({'minecraft:cardinal_direction':'south'})}
 for(let m=1;m<=6;m++)for(const loop of [false,true]){
  const e={x:0,y:0,z:0,kind:9,panelSettings:{captions:['一二三四五六七八九十甲乙丙丁戊己庚辛'],motion:[[m,1,1,loop]]}}
  system.currentTick=0;api.drawText(d,b,e,1)
  const p=e.playback,first=p.rows
  const ticks=p.period*p.count+40
  for(let i=1;i<=ticks;i++){
   api.advanceCaptions(system.currentTick=i)
   if(i<p.period+20)assert.equal(p.index,0)
  }
  assert.equal(api.playing.size,loop?1:0)
  if(loop)assert.deepEqual(p.rows,first)
  else assert(p.rows.join('').trim())
  api.clearText(e)
 }
 console.log('All six dynamic modes: exact cycle duration, endpoint holds and one-shot final frame passed')
}

{
 near=false;events.leave({playerId:'p'});records.clear();blocks.clear()
 near=true;system.currentTick=0;player.location={x:2,y:0,z:5};api=boot()
 place(0,'lds:box');legacyBox(box());place(1,'lds:timer');place(2,'lds:ped_column');place(3,'lds:led_arm')
 const number=x=>10*blocks.get(x).permutation.getState('lds:t')+blocks.get(x).permutation.getState('lds:u')
 const vertical=()=>screenShapes().sort((a,b)=>b.p.y-a.p.y).map(s=>s.line.slice(2)).join('')
 assert.equal(number(1),20);assert.equal(number(2),20)
 assert.equal(vertical(),'行人可以通行')
 assert.equal(box().list.find(e=>e.kind===16).group,3)
 await click(1);fields.at(-1).v=2;action('保存')
 assert.equal(number(1),0)
 await click(2);fields[1].v=true;action('保存')
 assert.equal(number(2),0);assert.equal(vertical(),'行人可以通行')
 for(const offset of [0,159])for(const n of [10,9,1])assert.equal(lib.columnValue(offset+n,0,true,true)%160,n>9?0:n)
 await click(2);assert.equal(fields[1].v,true);fields[1].v=false;fields[2].v='停止通行注意安全';fields[3].v='行人可以通行注意安全';fields[4].v=true;fields[5].v=2;action('保存')
 const front={x:2,y:0,z:5}
 player.location=front;api.updateViewers([player])
 const head=blocks.get(2)
 const columnLED=()=>box().list.find(e=>e.kind===16).led
 assert(columnLED().lamp&&columnLED().number)
 const getColumn=d.getBlock
 const extension={typeId:'lds:ped_base',dimension:d,location:{x:2,y:-1,z:0},permutation:perm({'minecraft:cardinal_direction':'west','lds:panel':false}),setPermutation(a){this.permutation=a}}
 d.getBlock=p=>p.x===2&&p.y===-1?extension:getColumn(p)
 events.place({player,block:extension})
 assert.equal(head.permutation.getState('lds:tall'),true)
 assert.equal(extension.permutation.getState('lds:panel'),true)
 assert.equal(extension.permutation.getState('minecraft:cardinal_direction'),'south')
 assert.equal(box().list.length,3)
 assert(screenShapes().every(t=>t.scale===.68))
 assert(screenShapes().some(t=>t.p.y<0))
 assert(columnLED().lamp.code===0xead9||columnLED().lamp.code===0xeada)
 assert.equal(columnLED().number.code,0xeb00+20)
 assert(columnLED().lamp.text.p.z>.5+2.22/16)
 api=boot()
 assert(columnLED().lamp&&columnLED().number)
 assert.equal(vertical(),'行人可以通行')
 const bottom={...extension,location:{x:2,y:-2,z:0}}
 const stackGet=p=>p.x===2&&p.y===-2?bottom:p.x===2&&p.y===-1?extension:getColumn(p)
 d.getBlock=stackGet
 events.place({player,block:bottom})
 assert(bottom.permutation.getState('lds:panel'))
 const checkStack=()=>{
  const ys=screenShapes().map(t=>t.p.y-.096*t.scale)
  assert.equal(ys.length,6)
  assert(Math.min(...ys)<-1.7&&Math.max(...ys)<5/16)
  assert(Math.abs((Math.min(...ys)+Math.max(...ys))/2-(5/16-2)/2)<1e-6)
 }
 checkStack();api=boot();checkStack()
 d.getBlock=p=>p.x===2&&p.y===-2?bottom:getColumn(p)
 events.break({block:{...extension,typeId:'minecraft:air'},brokenBlockPermutation:{type:{id:'lds:ped_base'}}})
 assert.equal(bottom.permutation.getState('lds:panel'),false)
 d.getBlock=getColumn
 assert.equal(head.permutation.getState('lds:tall'),false)
 console.log('Full-height panel, live extension, reload and gap cleanup passed')
 console.log('Pedestrian column: lit icon and digits, two-block caption, reload and base removal passed')
 const shapesBefore=screenShapes()
 assert.equal(shapesBefore.length,6)
 for(const text of shapesBefore){
  const center=(text.p.y-.096*text.scale)*16
  assert(center-1>=.2&&center+1<=15.8)
  assert(text.p.z>.5+1.5/16&&text.depthTest)
 }
 assert(Math.abs(shapesBefore.reduce((a,v)=>a+v.p.y-.096*v.scale,0)/6-8/16)<1e-8)
 assert.equal(api.playing.size,1)
 system.currentTick=15;timers[1]()
 assert.equal(vertical(),'人可以通行注')
 advance(1);assert(screenShapes().every(s=>shapesBefore.includes(s)))
 advance(20);assert(screenShapes().every(s=>!shapesBefore.includes(s)&&s.line.startsWith('§c')));assert.equal(number(1),0);assert.equal(number(2),0);assert.equal(signal(2),1)
 assert.equal(vertical(),'停止通行注意')
 advance(23);assert(number(1)>0);assert.equal(number(1),number(2))
 await click(2);fields[4].v=false;fields[0].v=false;action('保存')
 assert.equal(number(2),0);assert.equal(api.playing.size,0)
 assert.equal(vertical(),'停止通行注意')
 near=false;events.leave({playerId:'p'});near=true;player.location=front;api=boot();advance(25)
 assert.deepEqual(box().list.map(e=>e.kind).sort((a,b)=>a-b),[6,13,16])
 await click(1);assert.equal(fields.at(-1).v,2);fields.at(-1).v=3;action('保存')
 assert.equal(number(1),0)
 await click(2);assert.equal(fields[2].v,'停止通行注意安全');assert.equal(fields[4].v,false)
 fields[0].v=true;fields[2].v='';action('保存')
 assert.equal(screenShapes().length,0)
 advance(76);assert.equal(number(1),20);assert.equal(number(2),20)
 place(4,'lds:ped_button');assert.equal(signal(2),1)
 destroy(4);assert.equal(signal(2),2)
 destroy(2);assert.equal(api.playing.size+screenShapes().length,0)
 console.log('Column vertical captions, switch, colour, timer, mixed layout reload, button demand and removal passed')
}

{
 near=false;events.leave({playerId:'p'});records.clear();blocks.clear()
 near=true;system.currentTick=0;player.location={x:0,y:0,z:0};api=boot()
 place(0,'lds:box')
 const snapshot=[...records],activeTimers=Object.keys(timers)
 const list=['camera','flash','dome','rsu','radar','lidar'].map(k=>'lds:its_'+k)
 for(const support of ['lds:pole','lds:arm_x','lds:led_pole','lds:led_arm'])for(const typeId of list){
  const event={player,block:{typeId:support},itemStack:{typeId},isFirstEvent:true}
  events.click(event)
  assert(!event.cancel)
 }
 const original=d.getBlock
 let reads=0
 d.getBlock=p=>{reads++;return original(p)}
 for(let i=1;i<=10000;i++){
  const typeId=list[i%6],block={typeId,permutation:perm({'lds:fill':0}),setPermutation(v){this.permutation=v},location:{x:1+i%20,y:3,z:i%20},dimension:d}
  events.place({player,block})
  events.break({block:{...block,typeId:'minecraft:air'},brokenBlockPermutation:{type:{id:typeId}}})
 }
 d.getBlock=original
 assert.equal(reads,0)
 assert.equal(box().list.length,0)
 assert.deepEqual([...records],snapshot)
 assert.deepEqual(Object.keys(timers),activeTimers)
 assert.equal(shapes.size+api.playing.size,0)
 console.log('10,000 simulated mount placement/removal event pairs: 0 script block reads, added timers, shapes, bindings or saved properties')
}

{
 near=false;events.leave({playerId:'p'});records.clear();blocks.clear()
 near=true;system.currentTick=0;player.location={x:0,y:0,z:0}
 let clock=12499,clockReads=0
 world.getTimeOfDay=()=>{clockReads++;return clock}
 api=boot()
 const id='lds:its_flash',state='lds:fill'
 const lamp=place(-1,id),get=()=>lamp.permutation.getState(state)
 assert.equal(get(),1)
 assert.equal(records.size,1)
 assert.equal(Object.keys(timers).length,1)
 timers[60]()
 for(const [value,expected] of [[12500,2],[18000,2],[23499,2],[23500,1],[0,1],[12499,1]]){
  clock=value;timers[60]();assert.equal(get(),expected)
 }
 assert.equal(lamp.permutation.getState('minecraft:cardinal_direction'),'south')
 const saveMode=async mode=>{await click(-1);fields[0].v=mode;action('保存')}
 await saveMode(1);assert.equal(get(),3);assert.equal(records.size,0)
 clockReads=0
 for(const value of [13000,22000,1200]){clock=value;timers[60]();assert.equal(get(),3)}
 assert.equal(clockReads,0)
 await saveMode(2);assert.equal(get(),4)
 clock=17000;timers[60]();assert.equal(get(),4)
 near=false;events.leave({playerId:'p'});near=true;api=boot()
 await click(-1);assert.equal(fields[0].v,2);assert.equal(get(),4)
 await saveMode(0);assert.equal(get(),2)
 near=false;events.leave({playerId:'p'});clock=6000;near=true;api=boot()
 assert.equal(get(),1)
 player.location={x:-500,y:0,z:0};timers[60]();clock=12500;timers[60]()
 assert.equal(get(),1)
 player.location={x:0,y:0,z:0};timers[60]();assert.equal(get(),2)
 const old=d.getBlock
 d.getBlock=()=>undefined;clock=100;timers[60]();assert.equal(get(),2)
 d.getBlock=old;timers[60]();assert.equal(get(),1)
 player.hasTag=()=>false
 const denied={block:lamp,player}
 events.click(denied);assert(!denied.cancel)
 player.hasTag=()=>true
 destroy(-1);assert.equal(records.size,0)
 let init
 events.startup({blockComponentRegistry:{registerCustomComponent(k,v){if(k==='lds:fill_init')init=v}}})
 lamp.typeId=id;lamp.permutation=perm({[state]:0})
 clock=14000;init.onTick({block:lamp});assert.equal(get(),2)
 await saveMode(2);init.onTick({block:lamp});assert.equal(get(),4)
 await saveMode(0);timers[60]();lamp.typeId='minecraft:air';clock=10;timers[60]()
 assert.equal(records.size,0)
 console.log('Fill lights: both dusk/dawn boundaries, time jumps, manual isolation, negative coordinates, permission, reload, distance, unload retry, legacy init and stale cleanup passed')

 near=false;events.leave({playerId:'p'});records.clear();blocks.clear()
 near=true;player.location={x:0,y:0,z:0}
 const waiting=new Map()
 let seq=100,reads=0,writes=0,peak=0
 system.runTimeout=(fn,n)=>{assert.equal(n,1);waiting.set(++seq,fn);return seq}
 const previousClear=system.clearRun
 system.clearRun=k=>{waiting.delete(k);previousClear(k)}
 const people=Array.from({length:16},()=>({...player}))
 world.getAllPlayers=()=>near?people:[]
 d.getBlock=p=>{reads++;return blocks.get(p.x+1000*p.z)}
 const day=perm({[state]:1,'minecraft:block_face':'north'})
 api=boot()
 for(let z=-50;z<50;z++)for(let x=-50;x<50;x++){
  const location={x,y:4,z}
  const b={dimension:d,typeId:id,location,permutation:day,setPermutation(a){this.permutation=a;writes++}}
  blocks.set(x+1000*z,b)
  events.place({block:b,player})
 }
 function drain(){
  let ticks=1
  while(waiting.size){
   assert.equal(waiting.size,1)
   const [k,fn]=waiting.entries().next().value;waiting.delete(k)
   const prev=reads
   fn();peak=Math.max(peak,reads-prev)
   assert(++ticks<1000)
  }
  return ticks
 }
 timers[60]();drain();assert.equal(reads,10000)
 reads=writes=clockReads=0
 for(let i=0;i<100;i++)timers[60]()
 assert.equal(reads+writes,0);assert.equal(clockReads,100)
 clock=13000;const start=performance.now();timers[60]();peak=reads
 const ticks=drain()
 assert.equal(peak,32);assert.equal(reads,10000);assert.equal(writes,10000)
 assert.equal(ticks,313)
 assert([...blocks.values()].every(b=>b.permutation.getState(state)===2))
 console.log('10,000 automatic lights, 16 viewers:',records.size,'sections,',ticks,'slices, peak',peak,'reads,',writes,'writes,',(performance.now()-start).toFixed(2),'ms JS only; 100 stable refreshes: 0 block reads or writes')
 clock=1000;timers[60]()
 const last=blocks.get(49049)
 assert.equal(last.permutation.getState(state),2)
 player.location=last.location
 await events.click({player,block:last});fields[0].v=1;action('保存')
 assert.equal(last.permutation.getState(state),3)
 drain();assert.equal(last.permutation.getState(state),3)
 clock=12500;timers[60]();clock=23500;timers[60]();drain()
 assert([...blocks.values()].every(b=>b.permutation.getState(state)===(b===last?3:1)))
 clock=16000;timers[60]();assert.equal(waiting.size,1)
 near=false;events.leave({playerId:'p'})
 assert.equal(waiting.size+Object.keys(timers).length,0)
 console.log('Fill queue: manual override during transition, reversed world clock and last-player cleanup passed')
}

{
 records.clear();blocks.clear();near=true
 player.location={x:0,y:3,z:6};player.hasTag=()=>true;player.isSneaking=false
 world.getAllPlayers=()=>near?[player]:[]
 system.currentTick=0
 const pos=p=>[p.x,p.y,p.z].join(',')
 const direction='minecraft:cardinal_direction'
 const typeId='lds:vms'
 let reads=0,writes=0,day=6000
 world.getTimeOfDay=()=>day
 const glow=b=>b.permutation.getState('lds:glow')
 const all=value=>assert([...blocks.values()].every(b=>glow(b)===value))
 d.getBlock=p=>{reads++;return blocks.get(pos(p))}
 const add=(x,y,z=0,face='south')=>{
  const b={typeId,dimension:d,location:{x,y,z},permutation:perm({[direction]:face,'lds:glow':0}),setPermutation(a){this.permutation=a;writes++}}
  blocks.set(pos(b.location),b);events.place({player,block:b});return b
 }
 const remove=b=>{
  blocks.delete(pos(b.location))
  events.break({block:{...b,typeId:'minecraft:air'},brokenBlockPermutation:{type:{id:typeId}}})
 }
 const msg='南沙大桥往广州方向沙田互通至海鸥岛路段'
 const edit=async b=>{
  player.location={...b.location,z:b.location.z+2}
  const event={player,block:b};await events.click(event);assert(event.cancel)
 }
 const lines=()=>[...shapes].map(t=>t.line)
 api=boot()
 let align
 events.startup({blockComponentRegistry:{registerCustomComponent(k,c){if(k==='lds:align_vms')align=c}}})
 for(const mountType of ['lds:vms_truss','lds:arm_x'])for(const [side,dx,dz] of [['North',0,-1],['South',0,1],['East',1,0],['West',-1,0]]){
  const dim={getBlock(pos){assert.deepEqual(pos,{x:0,y:6,z:0});return {typeId:mountType}}}
  const mount={block:{dimension:dim,location:{x:dx,y:6,z:dz}},face:side,permutationToPlace:perm({[direction]:'unset'})}
  align.beforeOnPlayerPlace(mount)
  assert.equal(mount.permutationToPlace.getState(direction),side.toLowerCase())
 }
 console.log('Truss VMS attachment on four faces passed')
 for(let x=-5;x<=4;x++)for(let y=3;y<=4;y++)add(x,y)
 const mid=d.getBlock({x:0,y:3,z:0})
 const ev={block:{dimension:d,location:{x:0,y:5,z:0}},face:'Up',permutationToPlace:perm({[direction]:'west'})}
 align.beforeOnPlayerPlace(ev);assert.equal(ev.permutationToPlace.getState(direction),'south')
 const stack={player,block:mid,itemStack:{typeId}}
 events.click(stack);assert(!stack.cancel)
 assert.equal(records.size+shapes.size,0)
 await edit(mid);fields[1].v=msg;fields[2].v='小客车可临时借用应急车道通行';action('保存整屏')
 assert.equal(records.size,1);assert.equal(shapes.size,2)
 assert.equal(lines()[0],'§c'+msg)
 for(const t of shapes)assert(Math.abs(t.p.x-.012*t.scale)<1e-6&&t.depthTest)
 const end=add(5,3);add(5,4)
 assert.equal(records.size,1);assert.equal(shapes.size,2)
 assert([...records.keys()][0].endsWith('11,2,2'))
 await edit(end);assert.equal(fields[1].v,msg)
 fields[2].v='';fields[15].v=1;fields[16].v=2;action('保存整屏')
 api.updateViewers([player])
 timers[1]();all(1)
 const one=[...shapes][0]
 assert.equal(one.line,'§c'+msg.slice(0,6))
 assert.equal(one.scale,7.1)
 reads=0
 system.currentTick=5;timers[1]()
 assert.equal(one.line,'§c'+msg.slice(1,7))
 assert(shapes.has(one));assert.equal(reads,0)
 player.location={x:0,y:4,z:-8};api.updateViewers([player])
 assert.equal(api.playing.size,0)
 player.location={x:0,y:4,z:8};api.updateViewers([player])
 assert.equal(api.playing.size,1)
 day=12500;timers[60]();timers[1]();all(7);assert(shapes.has(one))
 day=23500;timers[60]();timers[1]();all(1)
 for(let i=0;i<6;i++){
  await edit(end);fields[4].v=i;action('保存整屏')
  timers[1]();all(i+1)
  day=16000;timers[60]();timers[1]();all(i+7)
  day=2000;timers[60]();timers[1]();all(i+1)
 }
 await edit(end);fields[24].v=false;action('保存整屏')
 all(0);assert.equal(shapes.size,0);assert.equal(records.size,1)
 near=false;events.leave({playerId:'p'});near=true;api=boot()
 all(0);assert.equal(shapes.size,0);assert(!timers[1])
 await edit(end);assert.equal(fields[1].v,msg);assert.equal(fields[15].v,1);assert.equal(fields[24].v,false)
 fields[24].v=true;fields[15].v=6;action('保存整屏');timers[1]();all(6)
 system.currentTick+=5;timers[1]();all(0)
 day=17000;timers[60]();timers[1]();all(0)
 system.currentTick+=5;timers[1]();all(12)
 day=4000;await edit(end);fields[15].v=1;action('保存整屏');timers[1]();all(6)
 remove(mid);assert.equal(records.size,1);assert(!shapes.has(one))
 timers[1]();for(const b of blocks.values())assert.equal(glow(b),b.location.y===4?6:0)
 add(0,3);assert([...records.keys()][0].endsWith('11,2,2'))
 near=false;events.leave({playerId:'p'});assert.equal(shapes.size,0)
 near=true;api=boot();assert.equal(shapes.size,1)
 for(const [mode,symbol] of [[1,'\ueadc'],[2,'§c§lX'],[4,'\ueadd'],[5,'\ueade']]){
  await edit(end);fields[0].v=mode;action('保存整屏');assert.deepEqual(lines(),[symbol]);timers[1]();all(0)
  if(mode!==2)assert(Math.abs([...shapes][0].scale*246/(2.1*135)*28/32/2-.805)<.0001)
 }
 {
  const now=Date.now
  try{
   Date.now=()=>Date.UTC(2026,11,27,11,31,23)
   await edit(end);fields[0].v=10
   assert(fields['显示秒'].visible.v&&!fields['日期后显示星期'].visible.v)
   action('保存整屏');assert.deepEqual(lines(),['§f19:31:23'])
   await edit(end);fields['显示日期（第二行）'].v=true
   assert(fields['日期后显示星期'].visible.v)
   fields['日期后显示星期'].v=true;fields['显示秒'].v=false;fields['时钟颜色'].v=1
   action('保存整屏');assert.deepEqual(lines(),['§e§l19:31','§e2026年12月27日 星期日'])
   Date.now=()=>Date.UTC(2026,11,27,16,0,0)
   timers[1]();assert.deepEqual(lines(),['§e§l00:00','§e2026年12月28日 星期一'])
   await edit(end);assert.equal(fields[0].v,10);assert(fields['日期后显示星期'].v)
  }finally{Date.now=now}
 }
 await edit(end);fields[0].v=7;action('保存整屏');timers[1]()
 assert.deepEqual(lines(),['\ueab0','\uead2'])
 assert([...shapes][1].p.z>[...shapes][0].p.z)
 await edit(end);fields[0].v=3;assert(fields[3].visible.v&&!fields[1].visible.v&&!fields[15].visible.v);fields[3].v='120';action('保存整屏')
 assert.deepEqual(lines(),['\ueab0','\uead3','§0120']);assert([...shapes][2].p.z>[...shapes][1].p.z&&[...shapes][1].p.z>[...shapes][0].p.z);timers[1]();all(1)
 player.location={x:500,y:4,z:8};timers[60]();assert.equal(shapes.size,0);assert(!timers[1])
 player.location={x:0,y:4,z:8};timers[60]();assert.equal(shapes.size,3)
 await edit(end);fields[0].v=6;fields[1].v=msg;action('保存整屏')
 assert.equal(shapes.size,4);assert.equal(lines()[3],'§0120')
 assert([...shapes][1].p.x<[...shapes][0].p.x)
 await edit(end);fields.find(v=>v.title.startsWith('固定显示右侧')).v=true;action('保存整屏')
 assert.equal(lines()[0],'§'+lines()[0][1]+msg)
 await edit(end);action('复制已保存内容')
 await edit(end);action('清空整屏');action('确认清空整屏')
 await edit(end);action('粘贴到此屏')
 assert(lines()[0].endsWith(msg))
 await edit(end);assert(fields.find(v=>v.title.startsWith('固定显示右侧')).v)
 await edit(end);action('粘贴并覆盖本屏内容')
 assert(lines()[0].endsWith(msg))
 await edit(end);action('清空整屏');action('确认清空整屏');assert.equal(records.size+shapes.size,0);all(0)
 await edit(end);fields[0].setData(8)
 assert(fields['国标车道数'].visible.v);assert(!fields['第 8 车道'].visible.v)
 fields['国标车道数'].v=7;assert(fields['第 8 车道'].visible.v)
 fields['第 1 车道'].v=13;fields['第 8 车道'].v=14;fields['车道图案颜色'].v=2
 action('保存整屏');assert.equal(shapes.size,17);assert(lines().every(s=>/^§a[\uec00-\uecb4]$/.test(s)))
 await edit(end);assert.equal(fields['第 1 车道'].v,13);assert.equal(fields['第 8 车道'].v,14);action('复制已保存内容')
 await edit(end);action('清空整屏');action('确认清空整屏');assert.equal(shapes.size,0)
 await edit(end);action('粘贴到此屏');assert.equal(shapes.size,17)
 await edit(end);action('清空整屏');action('确认清空整屏');assert.equal(shapes.size,0)
 console.log('PASS VMS plate menu save reopen copy paste cleanup')
 for(let z=100;z<132;z++)for(let y=1;y<=6;y++)add(0,y,z,'east')
 const edge=d.getBlock({x:0,y:5,z:130})
 await edit(edge);fields[1].v='请按规定车道行驶';action('保存整屏')
 assert.equal(shapes.size,1);assert.equal(records.size,1)
 assert([...records.keys()][0].endsWith('32,6,3'))
 assert.equal([...shapes][0].rotation.y,-90)
 for(let i=0;i<4;i++){
  writes=0;timers[1]();assert.equal(writes,48)
 }
 assert.equal(glow(edge),1)
 const pins=()=>[...blocks.values()].filter(b=>b.permutation.getState('lds:pin')).length
 assert.equal(pins(),4)
 const originalZ=[...shapes][0].p.z
 await edit(edge);action('文字居中微调');fields[0].v=29;action('应用微调')
 assert(Math.abs([...shapes][0].p.z-originalZ+.72)<1e-6)
 await edit(edge);action('文字居中微调');assert.equal(fields[0].v,29)
 fields[0].v=20;action('应用微调')
 assert.equal([...shapes][0].p.z,originalZ)
 console.log('PASS center shift, reopen, reset')
 await edit(edge);action('清空整屏');action('确认清空整屏');all(0);assert.equal(pins(),0)
 const corner=add(100,1,200)
 for(let x=100;x<228;x++)for(let y=1;y<=128;y++)if(x!==100||y!==1)add(x,y,200)
 await edit(corner);action('手动扩展与模型')
 const sizeField=k=>fields.find(v=>v.title.startsWith(k))
 sizeField('向东').v='128';action('应用尺寸和模型');assert.equal(records.size,0)
 const missing=pos({x:103,y:6,z:200}),saved=blocks.get(missing)
 blocks.delete(missing)
 sizeField('向东').v='127';sizeField('向上').v='127'
 action('应用尺寸和模型');assert.equal(records.size,0)
 blocks.set(missing,saved)
 const other=d.getBlock({x:227,y:128,z:200})
 await edit(other);fields[1].v='已有屏';action('保存整屏')
 await edit(corner);action('手动扩展与模型')
 sizeField('向东').v='127';sizeField('向上').v='127';action('应用尺寸和模型')
 assert.equal(records.size,1);assert(lines().some(l=>l.endsWith('已有屏')))
 await edit(other);action('清空整屏');action('确认清空整屏')
 await edit(corner);action('手动扩展与模型')
 sizeField('向东').v='127';sizeField('向上').v='127';sizeField('显示屏幕模型').v=false
 action('应用尺寸和模型')
 assert([...records.keys()].some(k=>k.endsWith('128,128,2')))
 const drainPanel=()=>{
  for(let t=0;t<342&&timers[1];t++){writes=0;timers[1]();assert(writes<=48)}
 }
 drainPanel()
 assert.equal(glow(corner),13)
 const far=d.getBlock({x:227,y:128,z:200})
 assert.equal(glow(far),13)
 await edit(far);fields[1].v='大屏';action('保存整屏')
 assert(lines().some(l=>l.endsWith('大屏')))
 near=false;events.leave({playerId:'p'});near=true;api=boot()
 assert(lines().some(l=>l.endsWith('大屏')))
 await edit(far);action('手动扩展与模型')
 assert.equal(sizeField('显示屏幕模型').v,false)
 sizeField('显示屏幕模型').v=true;action('应用尺寸和模型')
 drainPanel()
 assert.equal(glow(far),1)
 await edit(far);fields[1].v='单格';fields[4].v=2
 const beforeSplit=[...records],store=world.setDynamicProperty
 world.setDynamicProperty=(k,v)=>{
  if(k.endsWith(':227,128,200,1,1,2')&&v!==undefined)throw Error('simulated split failure')
  store(k,v)
 }
 action('只设置点击的这一格')
 world.setDynamicProperty=store
 assert.deepEqual([...records],beforeSplit)
 assert.equal(api.vmJobs.size,0)
 assert(lines().some(l=>l.endsWith('大屏')))
 action('只设置点击的这一格')
 assert.equal(records.size,2)
 assert.equal([...api.vmJobs].find(job=>job.retired).remaining,128,'only the detached strip needs clearing')
 for(let i=0;i<3;i++){writes=0;timers[1]();assert(writes<=48)}
 assert.equal(glow(far),3,'new single tile should not queue behind the 127x128 repaint')
 drainPanel()
 assert.equal(api.vmJobs.size,0,'split must drain the retired panel and both new jobs')
 assert.equal(glow(far),3);assert.equal(glow(corner),1)
 assert.equal(glow(d.getBlock({x:227,y:1,z:200})),0)
 await edit(corner);action('清空整屏');action('确认清空整屏')
 console.log('PASS 128x128 split cleanup and following light jobs')
 await edit(far);action('清空整屏');action('确认清空整屏');drainPanel();all(0)
 assert.equal(api.vmJobs.size,0)
 assert.equal(records.size,0)
 for(let x=100;x<228;x++)for(let y=1;y<=128;y++)blocks.delete(pos({x,y,z:200}))
 console.log('PASS manual 128x128, hide/show, far edge edit, 48 writes per tick and cleanup')
 // The queued rectangle must be exactly the complement of the retained screen.
 for(let face=0;face<4;face++){
  const panel=api.vmRecord(d,-31,6,-40,21,12,face)
  for(const i of [0,10,20,21*6,21*6+10,21*7-1,21*11,21*11+10,21*12-1]){
   const keep=api.vmRemainder(panel,api.vmTile(panel,i))
   api.vmBlackout(panel,keep)
   assert.equal(api.vmJobs.size,1)
   const [job]=api.vmJobs
   assert.equal(job.remaining,21*12-keep.w*keep.h)
   for(let j=0;j<21*12;j++){
    const p=api.vmTile(panel,j)
    assert.notEqual(api.vmContains(keep,p),api.vmContains(job,p))
   }
   api.vmJobs.delete(job)
  }
 }
 timers[1]()
 console.log('PASS 36 split positions across all faces, no skipped or duplicated cells')
 const banner=add(60,3)
 for(let x=61;x<68;x++)add(x,3)
 await edit(banner);fields[1].v='  未保存';fields[6].v=true;fields[7].v='第二屏'
 move('轮播页',2,'置顶')
 fields[0].v=8;fields['国标车道数'].v=7;fields['第 8 车道'].v=14
 fields[0].v=10;fields['显示日期（第二行）'].v=true;fields['日期后显示星期'].v=true
 for(const path of [['手动扩展','返回'],['智能模板','添加模板','取消','放弃修改'],['连接控制箱','返回'],['设置道路路况','返回']]){
  path.forEach(action)
  assert.equal(fields[0].v,10);assert(fields['日期后显示星期'].v)
  assert.equal(fields['第 8 车道'].v,14)
  assert.equal(fields[1].v,'第二屏');assert.equal(fields[7].v,'  未保存')
  assert(fields[6].v);assert.equal(records.size,0)
 }
 action('取消');await edit(banner);assert.equal(fields[1].v,'')
 console.log('PASS unsaved board draft, reordered pages, nested templates, clock, hidden lanes and cancel')
 await edit(banner);fields[1].v='这么近那么美';fields[2].v='周末到江北';fields[6].v=true;fields[7].v='下一屏';fields[5].v=true;action('保存整屏')
 api.updateViewers([player])
 const big=[...shapes][0]
 assert.equal(big.scale,3.05);assert(Math.abs(big.p.y-.096*big.scale-3.5)<1e-6)
 for(const expected of ['这么近那么美','周末到江北','下一屏']){
  assert.deepEqual(lines(),['§c'+expected]);assert(shapes.has(big))
  system.currentTick+=60;timers[1]()
 }
 await edit(banner);assert.equal(fields[5].v,true)
 assert(fields[7].visible.v)
 fields[0].v=1;assert(!fields[7].visible.v&&!fields[3].visible.v&&!fields[1].visible.v)
 fields[0].v=0;assert(fields[7].visible.v&&fields[1].v==='这么近那么美')
 assert.equal(move('轮播页',1,'下移'),2)
 assert.deepEqual([fields[7].v,fields[8].v],['这么近那么美','周末到江北'])
 assert.equal(move('轮播页',2,'置顶'),1)
 assert(orders.get('轮播页').buttons[0].options.disabled.v)
 fields[5].v=false;action('保存整屏')
 assert.deepEqual(lines(),['§c这么近那么美','§c周末到江北'])
 await edit(banner);action('清空整屏');action('确认清空整屏')
 // Native text editor: actual panel inputs, preview, validation, persistence and shape reuse.
 await edit(banner)
 fields[1].v='前方施工，请减速慢行，施工结束'
 fields[4].v=3
 fields[26].v=true;fields[27].v=1
 fields[28].v='施工';fields[29].v=1;fields[30].v=1;fields[31].v=true
 fields[32].v='减速';fields[34].v=2
 const expected='§f前方§r§c§l施工§r§f，请§r§e减速§r§f慢行，施工结束'
 assert(formLabels.some(x=>x?.v?.includes(expected)))
 assert.equal(move('样式',1,'下移'),2)
 assert.deepEqual(fields.slice(32,36).map(v=>v.v),['施工',1,1,true])
 fields[27].v=0;assert(!orders.get('样式').visible.v)
 fields[27].v=1;move('样式',2,'上移')
 fields[28].v='§l';action('保存整屏');assert.equal(records.size,0)
 fields[28].v='施工';action('保存整屏')
 assert.equal(shapes.size,1)
 assert.deepEqual(lines(),[expected])
 await edit(banner);assert.equal(fields[26].v,true);assert.equal(fields[31].v,true)
 assert.equal(fields[28].v,'施工')
 fields[26].v=false;action('保存整屏')
 assert.deepEqual(lines(),['§f前方施工，请减速慢行，施工结束'])
 await edit(banner);action('清空整屏');action('确认清空整屏')
 console.log('PASS rich DDUI, preview, unsafe input, reopen and disable')

 await edit(banner);action('智能模板与轮播')
 action('添加模板')
 const fieldBy=k=>fields.find(v=>v.title.startsWith(k))
 fields[2].v=9
 {
  fieldBy('区域 1 · 文字').v='甲'
  fieldBy('区域 1 · 调整排版').v=true
  fieldBy('区域 1 · 比例').v='12'
  fieldBy('区域 2 · 来源').v=1
  fieldBy('区域 2 · 信号前缀').v='乙'
  fieldBy('区域 2 · 信号方向').v=6
  move('分区',2,'左移')
  assert.equal(fieldBy('区域 1 · 信号前缀').v,'乙')
  assert.equal(fieldBy('区域 1 · 信号方向').v,6)
  assert.equal(fieldBy('区域 2 · 比例').v,'12')
  fieldBy('上下分区').v=true;move('分区',1,'下移')
  assert.equal(fieldBy('区域 1 · 文字').v,'甲')
  assert.equal(fieldBy('区域 2 · 信号前缀').v,'乙')
  action('取消');action('添加模板');fields[2].v=9
 }
 const realNow=Date.now
 try{
  Date.now=()=>Date.UTC(2026,11,31,15,59,59)
  fieldBy('区域 1 · 来源').v=4
  assert(!fieldBy('区域 1 · 文字').visible.v)
  fieldBy('区域 2 · 来源').v=0
  fieldBy('区域 2 · 文字').v='欢迎光临锦州银行山海有情'
  fieldBy('区域 2 · 播放').v=1
  action('确定并回到列表');action('保存并应用')
  assert(lines()[0].endsWith('23:59'))
  assert.equal(api.minuteSigns.size,1)
  const screen=[...api.minuteSigns][0],row=screen.text[1],anim=screen.animations[0]
  Date.now=()=>Date.UTC(2026,11,31,16,0,0)
  api.tickClocks()
  assert(lines()[0].endsWith('00:00'))
  assert.equal(screen.text[1],row);assert.equal(screen.animations[0],anim)
  await edit(banner);action('智能模板与轮播');action('1　')
  fieldBy('区域 1 · 显示秒').v=true
  assert(!fieldBy('区域 1 · 日期后').visible.v)
  fieldBy('区域 1 · 显示日期').v=true
  assert(fieldBy('区域 1 · 日期后').visible.v)
  Date.now=()=>Date.UTC(2026,11,27,11,31,23)
  action('确定并回到列表');action('保存并应用')
  assert(lines()[0].endsWith('§l19:31:23'))
  assert(lines()[1].endsWith('2026年12月27日'))
  await edit(banner);action('智能模板与轮播');action('1　')
  fieldBy('区域 1 · 日期后').v=true
  action('确定并回到列表');action('保存并应用')
  assert.equal(api.minuteSigns.size,0);assert.equal(api.secondSigns.size,1)
  assert(lines()[1].endsWith('2026年12月27日 星期日'))
  const current=[...api.secondSigns][0],notice=current.text[2]
  Date.now=()=>Date.UTC(2026,11,31,15,59,59)
  api.tickClocks();assert(lines()[1].endsWith('2026年12月31日 星期四'))
  Date.now=()=>Date.UTC(2026,11,31,16,0,1)
  api.tickClocks();assert(lines()[0].endsWith('00:00:01'))
  await edit(banner);action('智能模板与轮播');action('1　')
  assert(fieldBy('区域 1 · 显示秒').v&&fieldBy('区域 1 · 日期后').v)
  assert(lines()[1].endsWith('2027年01月01日 星期五'))
  assert.equal(current.text[2],notice)
  console.log('PASS date, optional weekday and Beijing new year')
  fieldBy('区域 2 · 播放').v=0
 }finally{Date.now=realNow}
 for(let j=1;j<=3;j++){
  const k='区域 '+j+' · '
  fieldBy(k+'来源').v=j===3?1:0
  fieldBy(k+(j===3?'信号前缀':'文字')).v=j===3?'123312':'321'
 }
 assert(!fieldBy('区域 3 · 文字').visible.v&&fieldBy('区域 3 · 信号前缀').visible.v)
 fieldBy('区域 3 · 信号方向').v=6
 action('确定并回到列表');action('保存并应用')
 assert.equal(api.secondSigns.size,0)
 console.log('PASS Beijing midnight, seconds, scroll retention and cleanup')
 assert(lines().some(l=>l.includes('123312 信号不可用')))
 await edit(banner);action('智能模板与轮播');action('1　')
 assert.equal(fieldBy('区域 3 · 信号方向').v,6)
 assert.equal(fieldBy('区域 3 · 信号前缀').v,'123312')
 fields[2].v=2
 assert(!fieldBy('道路 1').visible.v)
 action('确定并回到列表');action('保存并应用')
 assert(lines().includes('§7§l左转'))
 assert.equal(lines().filter(l=>l==='§7无信号').length,3)
 await edit(banner);action('智能模板与轮播');action('1　')
 assert(fieldBy('直行路名').visible.v)
 fieldBy('左转路名').v='集庆门大街'
 fieldBy('右转路名').v='云锦路'
 action('确定并回到列表');action('保存并应用')
 for(const name of ['集庆门大街','直行','云锦路'])assert(lines().includes('§7§l'+name))
 await edit(banner);action('智能模板与轮播');action('1　')
 assert.deepEqual(['左转','直行','右转'].map(k=>fieldBy(k+'路名').v),['集庆门大街','','云锦路'])
 fieldBy('左转路名').v=''
 fieldBy('直行路名').v='江东快速路'
 action('确定并回到列表');action('保存并应用')
 for(const name of ['左转','江东快速路','云锦路'])assert(lines().includes('§7§l'+name))
 console.log('PASS optional map names, gaps, reopen, clear and replace')
 await edit(banner);action('智能模板与轮播');action('1　')
 fields[2].v=14;fields['国标车道数'].v=7;fields['第 8 车道'].v=14;fields['车道图案颜色'].v=2
 action('确定并回到列表');action('保存并应用')
 assert.equal(shapes.size,17);assert(lines().every(x=>x.startsWith('§a')))
 await edit(banner);action('智能模板与轮播');action('1　')
 assert.equal(fields[2].v,14);assert.equal(fields['第 8 车道'].v,14)
 action('确定并回到列表');action('保存并应用')
 console.log('PASS smart template plate edit apply and reopen')
 const beforeLock=JSON.parse([...records.values()][0]),priorShapes=[...shapes]
 await edit(banner);fieldBy('锁定尺寸').v=true;action('保存整屏')
 assert.deepEqual(JSON.parse([...records.values()][0]),{...beforeLock,lock:true})
 assert([...shapes].every((shape,i)=>shape===priorShapes[i])&&shapes.size===17)
 await edit(banner);action('解锁整屏尺寸')
 assert.deepEqual(JSON.parse([...records.values()][0]),{...beforeLock,lock:false})
 await edit(banner);action('锁定整屏尺寸')
 assert.deepEqual(JSON.parse([...records.values()][0]),{...beforeLock,lock:true})
 await edit(banner);action('智能模板与轮播');action('1　')
 fields[2].v=15;fields['国标车道数'].v=2
 fieldBy('时段内 · 第 1').v=2;fields['第 1 车道'].v=0
 move('国标车道',1,'右移')
 assert.equal(fieldBy('时段内 · 第 2').v,2)
 assert.equal(fields['第 2 车道'].v,0)
 move('国标车道',2,'移至最左')
 fieldBy('生效时段').v='22:00-02:00,07:00-09:00'
 fieldBy('仅周一').v=true
 try{
  Date.now=()=>Date.UTC(2026,11,25,14,0)
  action('确定并回到列表');action('保存并应用')
  assert.equal(shapes.size,7)
  const art=()=>Math.floor((lines()[0].charCodeAt(2)-0xec00)/10)
  assert.equal(art(),1)
  for(const [day,h,m,id] of [[25,17,59,1],[25,18,0,0],[25,23,0,0],[27,23,0,1],[28,1,0,0]]){
   Date.now=()=>Date.UTC(2026,11,day,h,m)
   system.currentTick+=20-system.currentTick%20;timers[1]()
   assert.equal(art(),id)
  }
 }finally{Date.now=realNow}
 console.log('PASS lock preserves template and shapes, variable weekdays, midnight and exact boundaries')
 console.log('PASS zone 3 prefix, hidden controls, reopen, no controller, direction map')
 await edit(banner);action('智能模板与轮播')
 fields[1].v=true
 for(let j=0;j<10;j++){
  action(j?'添加模板':'1　')
  fields[2].v=j===1?7:0
  if(!j){
   fieldBy('车道 1').v=7;fieldBy('各车道偏移').v='-10,25,0,5'
   fieldBy('车道 1 · 控制').v=2
   fieldBy('车道 1 · 信号方向').v=4
   fieldBy('车道 2 · 控制').v=1
   fieldBy('车道 2 · 时段').v='22:00-06:00'
   move('控制车道',1,'右移')
   assert.equal(fieldBy('车道 2 · 信号方向').v,4)
   assert.equal(fieldBy('车道 2 · 控制').v,2)
   assert.equal(fieldBy('车道 1 · 时段').v,'22:00-06:00')
   assert.equal(fieldBy('车道 1 · 控制').v,1)
   assert.equal(fieldBy('车道 2').v,7)
   assert.equal(fieldBy('各车道偏移').v,'25,-10,0,5')
   move('控制车道',2,'左移')
   fieldBy('车道 1 · 控制').v=fieldBy('车道 2 · 控制').v=0
   fieldBy('车道 1').v=0;fieldBy('各车道偏移').v=''
  }
  fields[1].v=String(2+j)
  action('确定并回到列表')
 }
 assert(!Object.keys(buttons).some(k=>k.startsWith('添加模板')))
 action('调整模板顺序');move('模板',2,'置顶');action('取消')
 assert.equal(fields[2].v,0)
 action('调整模板顺序');move('模板',10,'置顶');action('确定顺序并返回')
 assert.equal(fields[2].v,1)
 action('调整模板顺序');move('模板',1,'下移');action('确定顺序并返回')
 assert.equal(fields[2].v,0)
 action('调整模板顺序');move('模板',3,'上移');action('确定顺序并返回')
 action('2　');action('保存并上移')
 action('保存并应用')
 const data=JSON.parse([...records.values()][0])
 assert.equal(data.guide.items.length,10);assert.equal(data.guide.items[0].type,7)
 assert.equal(data.guide.auto,true)
 await edit(banner);action('智能模板与轮播')
 fields[1].v=false;fields[2].v=1;action('保存并应用')
 assert.equal(shapes.size,4)
 // Guide subscriptions follow the last potential viewer, independently of the range scan.
 const board=[...api.activeBoards][0]
 const camera=(x,z)=>()=>({x,y:0,z})
 const observer={...player,id:'observer',getViewDirection:camera(0,-1)}
 player.getViewDirection=camera(0,1)
 player.location={...player.location,z:banner.location.z+10}
 observer.location=player.location
 api.updateViewers([player,observer])
 assert.equal(board.panelView.audience.length,1)
 assert.equal(board.panelView.audience[0],observer)
 observer.getViewDirection=camera(0,1)
 api.updateViewers([player,observer])
 assert.equal(board.panelView.audience.length,0)
 assert.notEqual(board.pausedAt,undefined)
 // A grazing line of sight must keep the wide panel visible.
 player.getViewDirection=camera(1,0)
 api.updateViewers([player,observer])
 assert(api.pending.has(board))
 player.getViewDirection=camera(0,1)
 api.updateViewers([player,observer]);timers[1]()
 assert.equal(board.panelView.audience.length,0)
 assert(!api.pending.has(board))
 player.getViewDirection=camera(0,-1)
 api.updateViewers([player]);timers[1]()
 assert.equal(board.panelView.audience.length,1)
 assert.equal(board.pausedAt,undefined)
 // The slow pass must probe stationary RTX occlusion, but never probe the old position too.
 let rays=0,wall=true
 player.graphicsMode='RayTraced'
 d.getBlockFromRay=()=>{rays++;if(wall)return {block:{typeId:'minecraft:stone',isSolid:true}}}
 timers[60]()
 assert.equal(rays,1);assert.equal(board.panelView.audience.length,0)
 wall=false;rays=0
 timers[60]();assert.equal(rays,1)
 timers[1]();assert.equal(board.panelView.audience.length,1)
 player.location={...player.location,z:player.location.z+1};rays=0
 timers[60]();assert.equal(rays,1)
 delete player.graphicsMode;delete d.getBlockFromRay
 console.log('PASS one RTX probe on movement, static occlusion and recovery')

 delete player.getViewDirection
 console.log('PASS front, partial viewer exit, look-away, grazing, stale resume and re-entry')

 await edit(banner);action('设置道路路况')
 fields[0].v='中路';fields[1].v=3;fields[2].v='18';action('保存路况')
 assert.equal(JSON.parse(records.get('ldroad1:中路')).minutes,18)
 records.set('ldroad1:环路',JSON.stringify({id:'环路',level:2,minutes:10,meters:500}))
 await edit(banner);action('智能模板与轮播');action('1　');fields[2].v=1
 fieldBy('道路 1').v=1;fieldBy('道路 2').v=2
 move('道路',2,'上移')
 assert.equal(fieldBy('道路 1').v,2);assert.equal(fieldBy('道路 2').v,1)
 action('取消');action('放弃修改')
 records.delete('ldroad1:环路')
 console.log('PASS sorting pages, styles, timed lanes, offsets, roads, zones, ten templates and fixed selection')
 records.delete('ldroad1:中路')
 {
  const [key,raw]=[...records.entries()].find(([k])=>k.startsWith('vb1:'))
  const cfg=JSON.parse(raw)
  await edit(banner);action('智能模板与轮播');action('调整模板顺序')
  move('模板',2,'置顶')
  const other=JSON.stringify({...cfg,lock:!cfg.lock})
  records.set(key,other);action('确定顺序并返回')
  assert.equal(records.get(key),other)
  records.set(key,raw)
  await edit(banner);action('智能模板与轮播');action('天气、时段')
  assert(!fieldBy('雨天限速').visible.v&&!fieldBy('行动提示').visible.v)
  fieldBy('临时事件').v=1
  fieldBy('从应用').v='2';fieldBy('持续分钟').v='5'
  try{
   Date.now=()=>1000;action('确定')
   Date.now=()=>11000;action('保存并应用')
   const g=JSON.parse(records.get(key)).guide
   assert.equal(g.start,131000);assert.equal(g.end,431000);assert(!g.pendingEvent)
  }finally{Date.now=realNow}
  await edit(banner);fieldBy('亮屏').v=false;action('保存整屏')
  await edit(banner);action('智能模板与轮播');action('保存并应用')
  assert.equal(JSON.parse(records.get(key)).enabled,false)
  await edit(banner);fields[1].v='未提交';action('文字居中微调');action('返回')
  assert.equal(fields[1].v,'未提交')
  action('复制已保存内容')
  const off=records.get(key)
  await edit(banner);fieldBy('亮屏').v=true;action('保存整屏')
  await edit(banner);action('粘贴并覆盖')
  assert.equal(JSON.parse(records.get(key)).enabled,true)
  await edit(banner);action('复制已保存内容')
  await edit(banner);fieldBy('亮屏').v=false;action('保存整屏')
  await edit(banner);action('粘贴并覆盖')
  assert.equal(JSON.parse(records.get(key)).enabled,false)
  assert.equal(records.get(key),off)
  console.log('PASS paste preserves target power both ways and calibration back restores draft')
  await edit(banner);fields[0].v=8
  assert(!fieldBy('按灯色').visible.v)
  fields[0].v=10;fieldBy('亮屏').v=true;action('切换到普通整屏')
  assert.equal(JSON.parse(records.get(key)).guide.enabled,false)
  assert.equal(JSON.parse(records.get(key)).guide.items.length,10)
  assert.equal(api.secondSigns.size,1)
  await edit(banner);action('清空整屏');action('取消')
  assert(records.has(key))
  console.log('PASS stale draft protection, delayed event, power, clock switch and clear cancellation')
 }
 console.log('PASS board entry: ten slots, reorder, toggle, manual road')

 await edit(banner);action('清空整屏');action('确认清空整屏')
 // Round-trip every entry from the DDUI selector to saved data and live rows.
 {
  records.set('ldroad1:中路',JSON.stringify({id:'中路',level:1,minutes:5,meters:1800}))
  const read=()=>JSON.parse([...records.entries()].find(([key])=>key.startsWith('vb1:'))[1])
  for(const [id,name] of lib.boardTypes.entries()){
   await edit(banner);action('智能模板与轮播');action('添加模板')
   fields[2].v=id
   if([1,3,4].includes(id))fieldBy('道路 1').v=1
   if(id===9)fieldBy('区域 1 · 文字').v='分区'
   if([10,11,12,13].includes(id))fieldBy('文字或行动').v='测试'
   if(id===15)fieldBy('时段内 · 第 1').v=1
   action('确定并回到列表');action('保存并应用')
   assert.equal(read().guide.items[0].type,id,name)
   assert(shapes.size>0,name)
   await edit(banner);action('智能模板与轮播');action('1　')
   assert.equal(fields[2].v,id,name)
   action('取消');action('放弃修改');action('清空整屏');action('确认清空整屏')
   assert.equal(shapes.size,0,name)
  }
  records.delete('ldroad1:中路')
  for(let style=0;style<=10;style++){
   await edit(banner);fields[0].v=style
   if(!style||style===6)fields[1].v='测试'
   action('保存整屏')
   assert.equal(read().style,style);assert(shapes.size>0,'preset '+style)
   await edit(banner);assert.equal(fields[0].v,style)
   action('清空整屏');action('确认清空整屏')
   assert.equal(shapes.size,0)
  }
  console.log('PASS 16 guide types and 11 screen presets: select, apply, render, reopen, clear')
 }
 for(let mode=0;mode<=6;mode++){
  const plan=api.fullPlan([['甲乙丙丁戊','己庚辛壬癸'],['','末']],mode,1,0,true,3)
  const frames=Array.from({length:plan.count},(_,i)=>lib.captionFrame(plan,i))
  assert(frames.every(r=>r.length===1))
  for(const ch of '甲乙丙丁戊己庚辛壬癸末')assert(frames.flat().join('').includes(ch))
 }
 console.log('Full-height 8x1 sign, row restoration and 7 playback modes passed')
 const solo=add(40,3),nextTile=add(41,3)
 await edit(solo);fields[1].v='甲';fields[6].v=true
 for(let i=0;i<4;i++)fields[7+i*2].v='乙丙丁戊'[i]
 action('只设置点击的这一格')
 api.updateViewers([player])
 assert.deepEqual(lines(),['§c甲'])
 for(const c of '乙丙丁戊甲'){
  system.currentTick+=60;timers[1]();assert.deepEqual(lines(),['§c'+c])
 }
 await edit(nextTile);fields[1].v='单';action('保存整屏')
 assert.equal(records.size,2)
 await edit(solo);assert.equal(fields[7].v,'乙');action('清空整屏');action('确认清空整屏')
 await edit(nextTile);action('清空整屏');action('确认清空整屏')
 const lockedFirst=add(263,3),lockedSecond=add(264,3)
 await edit(lockedFirst);fields[1].v='保留';action('保存整屏')
 await edit(lockedSecond);action('锁定整屏尺寸')
 const savedLock=[...records.entries()][0]
 assert(JSON.parse(savedLock[1]).lock&&savedLock[0].endsWith('263,3,0,2,1,2'))
 const separate=add(265,3)
 await edit(lockedSecond);fields[1].v='';action('保存整屏')
 assert.deepEqual([...records.entries()][0],savedLock)
 await edit(separate);fields[1].v='独立';action('保存整屏')
 assert.equal(records.size,2);assert.deepEqual([...records.entries()][0],savedLock)
 await edit(separate);action('清空整屏');action('确认清空整屏')
 await edit(lockedFirst);action('清空整屏');action('确认清空整屏')
 console.log('PASS locked 2x1, adjacent independent, blank save preserved bytes')
 const leftTile=add(50,3),rightTile=add(51,3)
 await edit(leftTile);fields[1].v='原';action('保存整屏')
 await edit(rightTile);fields[1].v='新';action('只设置点击的这一格')
 assert.deepEqual(lines().sort(),['§c原','§c新'].sort())
 await edit(leftTile);action('清空整屏');action('确认清空整屏')
 await edit(rightTile);action('清空整屏');action('确认清空整屏')
 console.log('Independent adjacent tiles and five-page loop passed')
 console.log('VMS backlight: all hues, dawn/dusk, blink, saved power switch, sign presets, split, clear and 192-tile batching passed')
 assert.equal(records.size+shapes.size+api.playing.size,0)
 console.log('VMS: blank tiles, shared text, side inheritance, seam scroll, resize, hole, reload, lane glyphs, 32x6 and sleep passed')
}

{
 near=false;events.leave({playerId:'p'});records.clear();blocks.clear()
 const original=d.getBlock,lookup=p=>[p.x,p.y,p.z].join(',')
 const observers=Array.from({length:16},(_,i)=>({...player,location:{x:i,y:4,z:10}}))
 world.getAllPlayers=()=>near?observers:[]
 let day=6000,writes=0,clockReads=0
 world.getTimeOfDay=()=>{clockReads++;return day}
 const row='遵守公共交通秩序文明出行安全驾驶注意前方路段'
 for(let i=0;i<100;i++){
  const x=(i%10)*12-60,z=-Math.floor(i/10)*4
  records.set('vb1:'+d.id+':'+[x,4,z,10,2,2].join(','),JSON.stringify({style:0,rows:[row,row],mode:1,speed:2}))
  for(let j=0;j<20;j++){
   const location={x:x+j%10,y:4+Math.floor(j/10),z}
   blocks.set(lookup(location),{typeId:'lds:vms',location,dimension:d,permutation:perm({'minecraft:cardinal_direction':'south','lds:glow':0}),setPermutation(a){this.permutation=a;writes++}})
  }
 }
 let reads=0
 d.getBlock=p=>{reads++;return blocks.get(lookup(p))}
 near=true;system.currentTick=0;api=boot()
 assert.equal(shapes.size,32*observers.length);assert.equal(api.playing.size,16)
 assert.equal(reads,32)
 const batch=()=>{
  writes=0
  for(let i=0;i<42;i++){
   const prev=writes;timers[1]();assert(writes-prev<=48)
  }
  assert.equal(writes,2000)
 }
 batch()
 assert.equal(shapes.size,200*observers.length);assert.equal(api.playing.size,100)
 const before=new Set(shapes)
 day=12500;timers[60]();batch()
 assert([...blocks.values()].every(b=>b.permutation.getState('lds:glow')===7))
 day=23500;timers[60]();batch()
 assert([...blocks.values()].every(b=>b.permutation.getState('lds:glow')===1))
 reads=writes=clockReads=0
 for(let i=1;i<=600;i++){
  system.currentTick=i
  if(i%60===0)timers[60]()
  timers[1]()
 }
 assert.equal(reads,1000)
 assert.equal(writes,0);assert.equal(clockReads,10)
 console.log('2,000 tiles: 42 ticks per transition, peak 48 writes, steady 600 ticks: 0 writes, 10 clock reads')
 assert([...shapes].every(t=>before.has(t)&&t.visibleTo.length===1))
 for(const o of observers)o.location={x:0,y:4,z:2000}
 timers[60]();assert(!timers[1])
 for(const o of observers)o.location={x:0,y:4,z:10}
 reads=writes=0;timers[60]();for(let j=0;j<6;j++)timers[1]()
 assert.equal(reads,200);assert.equal(writes,0)
 console.log('Same-day re-entry: 2 chunk checks per 20-tile board, no repaint')
 day=12500;timers[60]();timers[1]();assert.equal(writes,48)
 for(const o of observers)o.location={x:0,y:4,z:2000}
 timers[60]();assert(!timers[1])
 for(const o of observers)o.location={x:0,y:4,z:10}
 timers[60]();for(let i=0;i<42;i++)timers[1]()
 assert.equal(writes,2000)
 assert([...blocks.values()].every(b=>b.permutation.getState('lds:glow')===7))
 // A stationary viewer must not suppress retry after an unavailable chunk or a failed write.
 const victim=[...api.activeBoards][0],normalRead=d.getBlock
 d.getBlock=p=>p.x>=victim.p.x&&p.x<victim.p.x+victim.w&&p.z===victim.p.z?undefined:normalRead(p)
 timers[60]();assert.equal(api.activeBoards.size,99)
 d.getBlock=normalRead
 timers[60]();assert.equal(api.activeBoards.size,100)
 const broken=d.getBlock(victim.p),apply=broken.setPermutation
 broken.setPermutation=()=>{throw Error('simulated failed repaint')}
 day=6000;timers[60]();for(let i=0;i<43;i++)timers[1]()
 assert.equal(broken.permutation.getState('lds:glow'),7)
 broken.setPermutation=apply
 timers[60]();timers[1]()
 assert.equal(broken.permutation.getState('lds:glow'),1)
 console.log('PASS same-position chunk re-entry and failed repaint retry')

 for(const o of observers)o.location={x:0,y:4,z:2000}
 timers[60]();assert.equal(shapes.size+api.playing.size,0);assert(!timers[1])
 near=false;events.leave({playerId:'p'});d.getBlock=original
 console.log('100 VMS / 2000 tiles / 16 viewers / 600 ticks: 200 retained rows, 1 validation read per board per 60 ticks, 0 remaining shapes')
}

{
 records.clear();blocks.clear();near=true;player.location={x:0,y:0,z:0};player.hasTag=()=>true
 world.getAllPlayers=()=>near?[player]:[]
 system.currentTick=0;world.getTimeOfDay=()=>6000
 d.getBlock=p=>blocks.get(p.x)
 api=boot()
 place(0,'lds:box');place(1,'lds:round')
 place(96,'lds:box');place(97,'lds:through')
 const at=x=>[...api.boxes.values()].find(c=>c.p.x===x)
 legacyBox(at(0));legacyBox(at(96))
 const meta=x=>JSON.parse(records.get('jt:'+at(x).id)||'{}')
 const tools=async x=>{await click(x);action('路口工具')}
 await click(0);fields[1].v='38';fields[2].v='12';action('保存并运行')
 assert.equal(at(0).plan.total,76)
 assert(formLabels.some(t=>t.includes('南北直行')))
 action('取消');assert.equal(at(0).plan.total,76)
 await click(0);fields[1].v='38';fields[2].v='12';action('保存并运行');action('确认应用')
 assert.equal(at(0).plan.total,120)
 await tools(0);fields[0].v='临东大道一号';action('保存名称')
 assert.equal(meta(0).name,'临东大道一号')
 await tools(0);action('保存为常用模板');fields[0].v='干线 120';action('保存模板')
 assert.equal(JSON.parse(records.get('jt_templates'))[0].pattern,lib.standard(38,12))
 await tools(96);action('保存为常用模板');fields[0].v='支路';action('保存模板')
 await tools(0);action('粘贴');action('调整常用模板顺序')
 move('常用模板',2,'上移')
 assert.equal(JSON.parse(records.get('jt_templates'))[0].name,'干线 120')
 action('保存模板顺序')
 assert.equal(JSON.parse(records.get('jt_templates'))[0].name,'支路')
 await click(0);action('高级设置')
 const previous=at(0).pattern
 move('配时阶段',4,'置顶')
 assert.equal(fields[3].v.split(' / ')[0],previous.split(' / ')[3])
 action('配时预览');assert.equal(at(0).pattern,previous)
 action('返回修改');assert.equal(fields[3].v.split(' / ')[0],previous.split(' / ')[3])
 action('返回控制箱');assert.equal(at(0).pattern,previous)
 console.log('PASS shared templates and phase draft, preview, return, cancel')
 await tools(0);action('复制当前')
 await tools(96);action('粘贴');fields[1].v=1;action('预览并体检')
 assert.equal(at(96).plan.total,76)
 assert(formLabels.some(t=>t.includes('顺时针 90')))
 action('确认应用')
 assert.equal(at(96).plan.total,120);assert.equal(at(96).plan.rows[0].bits,'RRRRGRGG')
 assert.equal(at(96).list[0].x,97)
 await tools(96);action('恢复以前');action('预览恢复');action('确认应用')
 assert.equal(at(96).plan.total,76)
 await tools(0);action('设置主干道');action('记为绿波')
 await tools(96);action('设置主干道');fields[2].v='400';action('计算并预览')
 assert(formLabels.some(t=>t.includes('周期不同')))
 assert.equal(at(96).offset,0);action('确认应用')
 assert.equal(at(96).offset,84);assert.equal(at(96).plan.total,120)
 assert.equal(meta(96).history.length,3)
 advance(36);assert.equal(blocks.get(97).permutation.getState('lds:s'),1)
 await click(96);action('高级设置');fields[3].v='10 GRRRGRRR';action('保存并切换到自动')
 assert(formLabels.some(t=>t.includes('同时放行')))
 action('取消');assert.equal(at(96).offset,84)
 await click(96);fields[1].v='50';action('保存并运行')
 const oldPattern=at(96).pattern
 const write=world.setDynamicProperty
 world.setDynamicProperty=(k,v)=>{if(k.startsWith('ls1:'))throw Error('simulated storage limit');write(k,v)}
 action('确认应用');world.setDynamicProperty=write
 assert.equal(at(96).pattern,oldPattern);assert.equal(meta(96).history.length,3)
 near=false;events.leave({playerId:'p'});near=true;api=boot();advance(36)
 assert.equal(at(96).offset,84);assert.equal(meta(0).name,'临东大道一号')
 await tools(96);action('粘贴');action('预览并体检')
 assert(formLabels.some(t=>t.includes('支路')));action('取消')
 await tools(96);action('粘贴');fields[0].v=1;action('预览并体检')
 assert(formLabels.some(t=>t.includes('干线 120')));action('取消')
 console.log('Cabinet UI: cancel, named template, copy/rotate, history, 400 m wave, rollback, restart passed')

 const get=d.getBlock
 const road={typeId:'lds:vms',dimension:d,location:{x:3,y:0,z:0},permutation:perm({'minecraft:cardinal_direction':'south','lds:glow':0}),setPermutation(a){this.permutation=a}}
 blocks.set(3,road)
 d.getBlock=p=>p.y===0&&p.z===0?blocks.get(p.x):undefined
 await click(3);fields[1].v='临东大道欢迎您';fields[15].v=1;action('保存整屏')
 await click(0);action('绑定情报板');await click(3);action('取消')
 await click(0);action('绑定情报板');await click(3);action('确认联动')
 await click(3);action('更换控制箱');action('返回');action('解除控制箱联动')
 await click(3);fields[1].v='绑定时保留';action('连接控制箱')
 const boxName=Object.keys(buttons).find(k=>k!=='返回')
 assert(boxName);action(boxName)
 assert(buttons['更换控制箱']);assert.equal(fields[1].v,'绑定时保留')
 action('取消')
 await click(3);assert(buttons['更换控制箱']);action('解除控制箱联动')
 console.log('PASS both board link shortcuts, cancel and unlink')
 await tools(0);action('情报板联动');action('保存并点选');await click(3);action('确认联动')
 const readSign=()=>screenShapes().map(t=>t.line).join('')
 assert(readSign().startsWith('§c临东'))
 const switchMode=async n=>{await click(0);fields[0].v=n;action('保存并运行')}
 await click(3);fields[19].v=true;fields[21].v='停';fields[22].v='缓';fields[23].v='行';fields[15].v=0;action('保存整屏')
 assert(['§c停','§e缓','§a行'].includes(readSign()),readSign())
 const aspects=new Set()
 for(let i=0;i<130;i++){advance(i);aspects.add(readSign())}
 assert.deepEqual(aspects,new Set(['§c停','§e缓','§a行']))
 await switchMode(1);assert.equal(readSign(),'§e路口黄闪 减速慢行')
 await switchMode(0);assert(aspects.has(readSign()))
 await click(3);fields[19].v=false;fields[15].v=1;action('保存整屏')
 await switchMode(1);assert.equal(readSign(),'§e路口黄闪 减速慢行')
 await switchMode(2);assert.equal(readSign(),'§c交通管制 禁止通行')
 await switchMode(3);assert.equal(readSign(),'');assert.equal(road.permutation.getState('lds:glow'),0)
 await switchMode(0);assert(readSign().startsWith('§c临东'))
 await tools(0);action('情报板联动');fields[0].v=1;fields[3].v='前方施工';action('保存通知')
 assert.equal(readSign(),'§6前方施工');assert.equal(at(0).mode,0)
 await tools(0);action('情报板联动');fields[0].v=2;action('保存通知')
 assert.equal(readSign(),'§c左车道封闭')
 near=false;events.leave({playerId:'p'});near=true;api=boot();assert.equal(readSign(),'§c左车道封闭')
 await tools(0);action('情报板联动');fields[0].v=0;action('保存通知');assert(readSign().startsWith('§c临东'))
 await click(3);action('解除控制箱联动');await switchMode(1);assert(readSign().startsWith('§c临东'))
 near=false;events.leave({playerId:'p'});d.getBlock=get
 console.log('Board link: yellow, all-red, blackout, construction, closure, restart, original scrolling and unlink passed')
}

for(const w of [1,2,4,8,10,12,32,64])for(const h of [1,2,4])for(const mode of [1,2])for(const loop of [false,true])for(const full of [false,true]){
 for(const msg of ['临东','22.85分支把3×2路名牌和光追下显示整张','限速60 km/h → 下一出口','甲'.repeat(127)+'终','W'.repeat(128),'🚦公交车🚌']){
  const plan=lib.marqueePlan([[msg,'']],mode,1,1,loop,w,h,full)
  const frames=Array.from({length:plan.count},(_,i)=>lib.captionFrame(plan,i)[0])
  const chars=Array.from(msg)
  for(const ch of chars)assert(frames.join('').includes(ch))
  assert(frames[0][mode===1?'startsWith':'endsWith'](mode===1?chars[0]:chars.at(-1)))
  for(const line of frames){
   const row=Array.from(line)
   const size=row.reduce((n,c)=>n+(/[ ilI.,:;!|']/.test(c)?.42:/[0-9A-Za-z+\-_/()]/.test(c)?.66:1),0)
   assert(size<=plan.width+1e-7&&row.length<=64)
  }
 }
}
console.log('PASS 1152 horizontal marquee cases: width, start/end, Unicode, both directions, loop and full height')


{
 records.clear();blocks.clear();near=true;system.currentTick=0
 player.isSneaking=false;player.hasTag=()=>true;player.location={x:0,y:0,z:0}
 world.getAllPlayers=()=>[player];d.getBlock=p=>blocks.get(p.x)
 api=boot()
 place(0,'lds:box');place(1,'lds:through')
 assert.equal(box().pattern,lib.windowPreset())
 const field=name=>fields.find(f=>f.title===name)
 await click(0);action('独立放行');field('路口布局').v=2;action('早高峰')
 action('预览并检查');assert(formLabels.some(l=>String(l).includes('07:00 起')))
 action('返回修改');field('相位方案 1').v='B0-12 F0-12'
 action('预览并检查');assert(formLabels.some(l=>String(l).includes('清空不足')))
 assert(!Object.keys(buttons).some(k=>k.startsWith('确认')))
 action('返回修改');field('相位方案 1').v='A0-30 D0-18 C20-30/B0-10/F0-12 G0-12/H0-14'
 action('预览并检查');action('确认应用')
 const saved=box().pattern
 assert.equal(box().plan.slots.length,4)
 assert(saved.includes('A0-30 D0-18'))
 near=false;events.leave({playerId:'p'});near=true;api=boot();advance(1)
 assert.equal(box().pattern,saved)
 await click(0);action('简易配时');action('丁字路口')
 assert.equal(field('东西 · 直行').v,false)
 field('哪一侧没有道路？').v=0
 assert.equal(field('东西 · 直行').v,true)
 assert.equal(field('南北 · 直行').v,false)
 console.log('PASS W1 new box, DDUI, conflict block, edits, persistence and T orientation')
}
