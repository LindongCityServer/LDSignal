import * as lib from './BP/scripts/phase.js'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const records=new Map(),events={},timers={},buttons={},fields=[],blocks=new Map()
let near=true,t=0
const event=k=>({subscribe(fn){events[k]=fn}})
const d={id:'minecraft:overworld',getBlock(p){return blocks.get(p.x)}}
const player={id:'p',dimension:d,isValid:true,location:{x:0,y:0,z:0},hasTag:()=>true,sendMessage(){}}
const world={getTimeOfDay:()=>6000,afterEvents:{playerSpawn:event('spawn'),playerPlaceBlock:event('place'),worldLoad:event('load'),playerLeave:event('leave'),playerBreakBlock:event('break')},
beforeEvents:{playerInteractWithBlock:event('click')},getAbsoluteTime:()=>t,getAllPlayers:()=>near?[player]:[],
getDynamicPropertyIds:()=>[...records.keys()],getDimension:()=>d,getDynamicProperty:k=>records.get(k),setDynamicProperty:(k,v)=>v===undefined?records.delete(k):records.set(k,v)}
const system={beforeEvents:{startup:event("startup")},currentTick:0,clearRun:n=>delete timers[n],run:f=>f(),runInterval:(f,n)=>{timers[n]=f;return n}}
class CustomForm {constructor(){fields.length=0;for(const k in buttons)delete buttons[k]}label(){} dropdown(k,v,options){fields.push(v)} textField(k,v){fields.push(v)} toggle(k,v){fields.push(v)} button(s,f){buttons[s]=f} close(){} show(){}}
class ObservableString {constructor(v){this.v=v}getData(){return this.v}}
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
 const src=fs.readFileSync('BP/scripts/main.js','utf8').replace(/^import .*$/gm,'')
 const api=Function('world','system','MolangVariableMap','DebugText','debugDrawer','CustomForm','ObservableString','ObservableBoolean','ObservableNumber',...Object.keys(lib),src+';return {setAudience,renderSolar,illuminate,updateViewers,boxes,live,layout,unpack,ownerAt,fits}')(world,system,MolangVariableMap,DebugText,debugDrawer,CustomForm,ObservableString,ObservableString,ObservableString,...Object.values(lib))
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
await click(0);action('高级设置');fields[3].v='159 GR-GRR-R / 6 RG-RRR-R';action('保存并切换到自动')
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
await click(-1115);assert.equal(fields.length,3);fields[1].v='6';fields[2].v='4';action('保存并运行')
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
assert(screenShapes().every(s=>s.depthTest&&!s.textBackfaceVisible&&!s.backfaceVisible))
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
assert([...shapes].every(s=>s.depthTest&&!s.textBackfaceVisible&&!s.backfaceVisible))
assert([...shapes].some(s=>s.line.charCodeAt(0)===0xea00+70))
api.illuminate(d,unit,0);assert.equal(shapes.size,0)
unit.kind=6;api.illuminate(d,unit,327)
assert.equal([...shapes][0].line.charCodeAt(0),0xeaa3)
assert(Math.abs(projected([...shapes][0])-168)<1)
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
assert.equal(shapes.size,2)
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
for(const shape of shapes)assert.deepEqual(shape.visibleTo,[centred[[180,90,0,-90].indexOf(shape.rotation.y)]])
console.log('Front-only audience, opposing players and four independent solar faces OK')
for(const yaw of [0,90,180,-90]){
 const stack=[...shapes].filter(v=>v.rotation.y===yaw)
 assert.equal(stack.length,3)
 assert(stack.every(v=>Math.abs(projected(v)-33)<1))
}
api.updateViewers([]);assert.equal(shapes.size,0)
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
place(0,'lds:box');place(1,'lds:ped');place(2,'lds:ped_button');place(3,'lds:ped_button');place(4,'lds:tram')
const signal=x=>blocks.get(x).permutation.getState('lds:s')
assert.equal(signal(1),1);assert.equal(signal(4),3)
api=boot()
assert.deepEqual(box().list.map(e=>e.kind),[5,10,10,11])
player.hasTag=()=>false
await click(2);await click(3)
assert.equal(box().call.pending,8)
function advance(sec){system.currentTick=20*sec;for(let i=0;i<10;i++)timers[1]()}
advance(20);assert.equal(signal(1),1)
advance(35);assert.equal(signal(4),2)
advance(38);assert.equal(signal(4),1)
advance(114);assert.equal(signal(1),2);assert.equal(box().call.pending,0)
await click(3);assert.equal(box().call.pending,0)
advance(149);assert.equal(signal(1),1);advance(228);assert.equal(signal(1),1)
destroy(3);assert.equal(signal(1),1)
player.hasTag=()=>true;player.isSneaking=true;await click(2);fields[0].v=false;action('保存')
assert.equal(signal(1),2);player.isSneaking=false
destroy(2);assert.equal(signal(1),2)
for(let i=0;i<3;i++)for(const n of [318,160,322,324])assert.equal(lib.visual(n,11,true,1,false,i),3+i)
console.log('Button demand, sharing, DDUI, full green, default restoration and tram sequence OK')

let arm
events.startup({blockComponentRegistry:{registerCustomComponent(id,obj){if(id==='lds:align_arm')arm=obj}}})
for(const [face,x,z,ns] of [['North',1,0,true],['South',1,0,true],['East',0,1,false],['West',0,1,false],['Up',0,1,true],['Down',1,0,false]]){
 const ev={face,player:{getViewDirection:()=>({x,z})},permutationToPlace:perm({'lds:ns':false})}
 arm.beforeOnPlayerPlace(ev)
 assert.equal(ev.permutationToPlace.getState('lds:ns'),ns)
}
console.log('Single arm item, six placement faces and two axes OK')
