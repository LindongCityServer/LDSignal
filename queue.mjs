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
const formLabels=[]
class CustomForm {constructor(){formLabels.length=0;fields.length=0;for(const k in buttons)delete buttons[k]}label(s){formLabels.push(s)} dropdown(k,v,options){fields.push(v)} textField(k,v){fields.push(v)} toggle(k,v){fields.push(v)} button(s,f){buttons[s]=f} close(){} show(){}}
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
 const src=fs.readFileSync('BP/scripts/main.js','utf8').replace('wallNow=()=>Date.now()', 'wallNow=()=>system.currentTick*50').replace(/^import .*$/gm,'')
 const api=Function('world','system','MolangVariableMap','DebugText','debugDrawer','CustomForm','ObservableString','ObservableBoolean','ObservableNumber',...Object.keys(lib),src+';return {sampleBox,extras,drainDigits,clearLED,cost,halt,playing,advanceCaptions,drawText,clearText,setAudience,renderSolar,illuminate,updateViewers,boxes,live,layout,unpack,ownerAt,fits}')(world,system,MolangVariableMap,DebugText,debugDrawer,CustomForm,ObservableString,ObservableString,ObservableString,...Object.values(lib))
 events.load();return api
}

const api=boot()
const watcher={dimension:d,location:{x:-1160,y:75,z:-215}}
blocks.set(-1160,{typeId:'lds:left'})
api.updateViewers([watcher])
const c={d,list:[],mode:0,rev:1}
api.live.add(c)
for(let i=0;i<140;i++){
 const e={kind:1,x:-1160,y:76,z:-209,face:0}
 c.list.push(e)
 api.illuminate(d,e,71,c)
 api.illuminate(d,e,70,c)
}
assert.equal(api.extras.size,128)
assert.equal(shapes.size,140)
api.drainDigits()
assert(shapes.size<=148&&shapes.size>140)
console.log('peak',128,'first batch',shapes.size-140)
c.rev++
while(api.extras.size)api.drainDigits()
assert(shapes.size<=148)
const e=c.list.at(-1)
api.illuminate(d,e,68,c)
c.mode=3
api.drainDigits()
assert(!e.led.number)
c.mode=0
api.illuminate(d,e,67,c)
watcher.dimension={id:'nether'}
api.drainDigits()
assert(!e.led.number)
watcher.dimension=d
api.illuminate(d,e,66,c)
api.clearLED(e)
assert(!api.extras.size)
api.halt()
assert.equal(shapes.size,0)
console.log('PASS',api.cost)

const p1={...watcher,id:'test1',isValid:true,hasTag:()=>true},p2={...watcher,id:'test2',isValid:true}
api.updateViewers([p1,p2])
api.live.add(c)
for(const e of c.list)api.illuminate(d,e,70,c)
assert.equal(api.extras.size,128)
const before=api.cost.retry
p2.location={x:50,y:76,z:0}
for(let i=0;i<80&&api.extras.size;i++){
 system.currentTick++
 p1.location={x:-1160+i*.01,y:75,z:-215}
 api.drainDigits()
}
const check=()=>c.list.filter(e=>e.led.number).length
assert.equal(check(),128)
for(const e of c.list.slice(0,128))assert.deepEqual(e.led.number.text.visibleTo,[p1])
for(const e of c.list)api.illuminate(d,e,70,c)
while(api.extras.size)api.drainDigits()
assert.equal(check(),140)
assert(api.cost.retry-before>=12)
console.log('PASS movement, partial exit, same value overflow recovery',check())
const target=c.list[0]
api.clearLED(target)
api.illuminate(d,target,70,c)
p1.location={x:-1160,y:75,z:-260}
api.drainDigits()
assert(!target.led.number)
p1.location=watcher.location
api.illuminate(d,target,70,c)
api.drainDigits()
assert(target.led.number)
api.updateViewers([])
assert.equal(api.extras.size,0)
assert.equal(shapes.size,0)
const messages=[]
p1.sendMessage=v=>messages.push(v)
let callback
system.runTimeout=(f,t)=>{assert.equal(t,200);callback=f}
c.p={x:0,y:0,z:0}
api.cost.index=421
api.sampleBox(p1,c)
assert.equal(messages.length,0)
api.cost.index+=7
system.currentTick+=200
callback()
assert.match(messages[0],/索引 7（含唤醒/)
assert(!messages[0].includes('428'))
console.log('PASS no viewers, distance cancellation, same value retry and diagnostic',messages)
