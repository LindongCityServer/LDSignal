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
 const api=Function('world','system','MolangVariableMap','DebugText','debugDrawer','CustomForm','ObservableString','ObservableBoolean','ObservableNumber',...Object.keys(lib),src+';return {scanCount:()=>epoch,refresh,autoLink,paint,sleep,wake,register,render,boundary,sampleBox,extras,drainDigits,clearLED,cost,halt,playing,advanceCaptions,drawText,clearText,setAudience,renderSolar,illuminate,updateViewers,boxes,live,layout,unpack,ownerAt,fits}')(world,system,MolangVariableMap,DebugText,debugDrawer,CustomForm,ObservableString,ObservableString,ObservableString,...Object.values(lib))
 events.load();return api
}


const api=boot()
const lamps=[]
const pattern='4 GRRGRRRR / 4 RRRRGRRG'
function perm(data){
 return {getState:k=>data[k],withState:(k,v)=>perm({...data,[k]:v})}
}
const boxList=[]
for(let i=0;i<10;i++){
 const p={x:1000+i*10,y:100+i,z:0}
 const list=[0,4,3,7].map((group,k)=>{
  const e={x:p.x+k+1,y:101,z:3,group,kind:k<2?0:5,show:true}
  blocks.set(e.x,{typeId:lib.kinds[e.kind],permutation:perm({'minecraft:cardinal_direction':'north'}),setPermutation(a){this.permutation=a}})
  return e
 })
 const c={p,d,pattern,plan:lib.compile(pattern),offset:0,dirty:true,extended:true,mode:0,list}
 api.register(c);api.render(c,0);boxList.push(c)
}

const c=boxList[0],e=c.list[0],b=blocks.get(e.x)
const initial=b.permutation
let writes=0
b.setPermutation=function(val){writes++;this.permutation=val}
for(let i=0;i<30;i++){c.dirty=true;api.render(c,0)}
assert.equal(writes,0)
assert.equal(e.last,163)
const at={x:e.x,y:e.y,z:e.z}
function replace(){
 const fresh={typeId:'lds:round',location:at,dimension:d,permutation:perm({'minecraft:cardinal_direction':'north'}),setPermutation:b.setPermutation}
 blocks.set(e.x,fresh)
 return fresh
}
const read=(block,k)=>block.permutation.getState('lds:'+k)
let fresh=replace()
api.autoLink(fresh,player,0)
assert.equal(read(fresh,'s'),1)
assert.equal(writes,1)
fresh=replace()
api.sleep(c);api.wake(c)
assert.equal(read(fresh,'s'),1)
assert.equal(writes,2)
c.mode=2;c.dirty=true;api.render(c,0)
assert.equal(read(fresh,'u'),10)
assert.equal(read(fresh,'t'),1)
const failed=replace()
failed.setPermutation=()=>{throw Error('unloaded')}
c.mode=0;c.dirty=true;api.render(c,0)
assert.equal(e.last,-1);assert(e.retry&&c.retry)
failed.setPermutation=b.setPermutation
player.location={...c.p}
api.updateViewers([player])
api.refresh()
assert(!e.retry&&c.dirty)
api.render(c,0)
assert.equal(read(failed,'s'),1)
assert.equal(e.last,163)
const last=writes
api.paint(d,e,163)
assert.equal(writes,last)
console.log('PASS unchanged x30, same-coordinate replacement, retained re-entry, mode transition, failed write and refresh retry; writes',writes)

// Stationary players reuse the spatial scan. Failed writes still retry.
api.refresh()
const scans=api.scanCount()
for(let i=0;i<30;i++)api.refresh()
assert.equal(api.scanCount(),scans)
failed.setPermutation=()=>{throw Error('unloaded')}
e.last=-1
failed.permutation=perm({'minecraft:cardinal_direction':'north'})
c.dirty=true;api.render(c,0)
assert(e.retry&&c.retry)
failed.setPermutation=b.setPermutation
api.refresh()
assert.equal(api.scanCount(),scans)
assert(!c.retry&&!e.retry&&c.dirty)
api.render(c,0)
assert.equal(read(failed,'s'),1)
const remote={...c,p:{x:9000,y:100,z:0},list:[],frames:undefined}
api.register(remote)
assert(api.live.has(remote))
api.refresh()
assert(!api.live.has(remote))
assert.equal(api.scanCount(),scans+1)
const here=player.location
player.location={...here,x:here.x+0.25}
api.updateViewers([player])
api.refresh()
assert.equal(api.scanCount(),scans+2)
assert(api.live.has(c))
console.log('PASS stationary scan reuse, failed write retry, new remote cabinet and sub-block movement')
