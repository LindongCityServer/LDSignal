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
 const src=fs.readFileSync(process.env.SIGNAL_SOURCE||'BP/scripts/main.js','utf8').replace('wallNow=()=>Date.now()', 'wallNow=()=>system.currentTick*(system.ms||50)').replace(/^import .*$/gm,'')
 const api=Function('world','system','MolangVariableMap','DebugText','debugDrawer','CustomForm','ObservableString','ObservableBoolean','ObservableNumber',...Object.keys(lib),src+';return {vmLight,vmJobs,fillLevel,guideClock,holds:typeof holds==="undefined"?null:holds,retries:typeof retries==="undefined"?null:retries,zoneBoards,rowsByShape,ledHosts,register,render,boundary,sampleBox,extras,drainDigits,clearLED,cost,halt,playing,advanceCaptions,drawText,clearText,setAudience,renderSolar,illuminate,updateViewers,boxes,live,layout,unpack,ownerAt,fits}')(world,system,MolangVariableMap,DebugText,debugDrawer,CustomForm,ObservableString,ObservableString,ObservableString,...Object.values(lib))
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
const table=['GRGR','GRGR','GRGR','GRGR','YRRR','YRRR','YRRR','RRRR','RRRR','RGRG','RGRG','RGRG','RGRG','RYRR','RYRR','RYRR','RRRR','RRRR']
let fail=0
for(let i=0;i<720;i++){
 system.currentTick=i
 timers[1]()
 const sec=Math.floor(i/20)%18,exp=table[sec].split('')
 if(i%20>=10&&sec%9>=1&&sec%9<=3){exp[sec<9?0:1]='-';exp[sec<9?2:3]='-'}
 for(const c of boxList){
  const actual=c.list.map(e=>{
   const a=blocks.get(e.x).permutation
   const [s,t,u]=['s','t','u'].map(k=>a.getState('lds:'+k))
   if(e.kind===5)return '-RGG'[s]
   return u===10?'?RYG---'[t]:s?'G':t||u?'R':'-'
  }).join('')
  if(actual!==exp.join('')){if(fail<4)console.log('FAIL',i,actual,exp.join(''));fail++}
 }
}
console.log('720 ticks, 10 lanes, 4 lights, errors',fail)
assert.equal(fail,0)
if(process.argv.includes('--switch')){
 const tiles=Number(process.env.TILES||192)
 let writes=0,flips=0,peak=0,wrong=0,reads=0,secEdges=[],last,day=6000
 const panel=Array.from({length:tiles},()=>({typeId:'lds:vms',permutation:perm({'minecraft:cardinal_direction':'north'}),setPermutation(a){writes++;this.permutation=a}}))
 const vm={w:64,h:tiles/64,k:'x',p:{x:0,y:0,z:0},face:0,hue:1,d:{getBlock(p){reads++;return panel[p.y*64+p.x]}}}
 world.getTimeOfDay=()=>day
 const start=386019720
 system.ms=Number(process.env.MS||50)
 const minutes=60,limit=minutes*60000/system.ms
 const zone={plan:lib.captionPlan('ABCDEFGHIJKLMNOPQRST',[1,2,0,true]),index:0,next:start*system.ms/50+5,color:'',row:0}
 const text={setText(){}}
 api.rowsByShape.set(text,{line:'',copies:[]})
 api.zoneBoards.add({panelView:{audience:[player]},animations:[zone],text:[text]})
 let wrongZone=0
 const ref=new Uint16Array(8)
 for(let i=0;i<limit;i++){
  system.currentTick=start+i
  if(i%60===0){
   if(!process.env.FIXED){day=day===6000?18000:6000;flips++}
   t=day
   assert.equal(api.guideClock({real:false}).minute,day===6000?720:0)
   vm.night=api.fillLevel()===2
   api.vmLight(vm,true)
  }
  timers[1]()
  peak=Math.max(peak,api.vmJobs.size)
  if(i<60)continue
  const n=boxList[0].frames[0]
  if(last===163&&n===162)secEdges.push(i*system.ms)
  last=n
  if(i*system.ms%1000===0){
   lib.frame(boxList[0].plan,(start+i)*system.ms/500,0,0,ref)
   for(const c of boxList)if(c.frames.some((n,j)=>n!==ref[j]))wrong++
  }
  if(zone.index!==Math.floor(i*system.ms/250)%zone.plan.count)wrongZone++
 }
 const pending=vm.remaining
 let tail=0
 while(api.vmJobs.size&&tail<1000){system.currentTick++;timers[1]();tail++}
 const settledWrites=writes,settledReads=reads
 for(let i=0;i<6000;i++){
  system.currentTick++
  if(i%60===0)api.vmLight(vm,true)
  timers[1]()
 }
 assert.equal(reads,settledReads)
 assert.equal(writes,settledWrites)
 assert(panel.every(b=>b.permutation.getState('lds:glow')===(vm.night?7:1)))
 const cycle=(secEdges.at(-1)-secEdges[0])/(secEdges.length-1)
 console.log({tiles,flips,reads,writes,peak,pending,tail,cycle,wrong,wrongZone})
 assert.equal(api.vmJobs.size,0)
 if(!process.env.SIGNAL_SOURCE){assert.equal(cycle,18000);assert.equal(wrong,0);assert.equal(wrongZone,0)}
 api.zoneBoards.clear()
}
if(process.argv.includes('--soak')){
 player.location={x:1045,y:101,z:0}
 api.updateViewers([player])
 const logs=[],chars='ABCDEFGHIJKLMNOPQRST'
 let changes=0
 const plan=lib.captionPlan(chars,[1,2,0,true])
 const animation={plan,index:0,next:725,color:'',row:0}
 const text={setText(){changes++}}
 api.rowsByShape.set(text,{line:'',copies:[]})
 api.zoneBoards.add({panelView:{audience:[player]},animations:[animation],text:[text]})
 for(let hour=1;hour<=24;hour++){
  let start=performance.now(),peak=0,wrong=0
  for(let tick=720+(hour-1)*72000;tick<720+hour*72000;tick++){
   system.currentTick=tick
   timers[1]()
   peak=Math.max(peak,api.extras.size)
   if(!(tick%20)){
    const expected=new Uint16Array(8)
    lib.frame(boxList[0].plan,tick/10,0,0,expected)
    for(const c of boxList)if(c.frames.some((n,i)=>n!==expected[i]))wrong++
   }
   assert.equal(animation.index,Math.floor((tick-720)/5)%plan.count)
  }
  const ms=Math.round(performance.now()-start)
  const row={hour,ms,wrong,peak,queue:api.extras.size,holds:api.holds?.size??0,retries:api.retries?.size??0,hosts:api.ledHosts.size,shapes:shapes.size}
  logs.push(row)
  console.log(JSON.stringify(row))
  if(!process.env.SIGNAL_SOURCE)assert.equal(wrong,0)
  assert.equal(row.queue+row.holds+row.retries,0)
  assert(row.hosts<=40&&row.shapes<=80)
 }
 console.log('frames',changes,'first/last 6h ms',...[logs.slice(0,6),logs.slice(-6)].map(x=>x.reduce((s,r)=>r.ms+s,0)))
 api.zoneBoards.clear()
}
api.halt()
assert.equal(api.boundary.size,0)
