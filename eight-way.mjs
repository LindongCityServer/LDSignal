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
class CustomForm {constructor(){formLabels.length=0;fields.length=0;for(const k in buttons)delete buttons[k]}label(s){formLabels.push(s)} dropdown(k,v,options,o){v.visible=o?.visible;v.label=k;fields.push(v)} textField(k,v,o){v.visible=o?.visible;v.label=k;fields.push(v)} toggle(k,v,o){v.visible=o?.visible;v.label=k;fields.push(v)} button(s,f){buttons[s]=f} close(){} show(){}}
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
 const api=Function('world','system','MolangVariableMap','DebugText','debugDrawer','CustomForm','ObservableString','ObservableBoolean','ObservableNumber',...Object.keys(lib),src+';return {modelAngle,register,render,eightWayFrame,eightWayAspect,persist,halt,fullPlan,joinArms,playlist,playing,advanceCaptions,drawText,clearText,setAudience,renderSolar,illuminate,updateViewers,boxes,live,layout,unpack,ownerAt,fits}')(world,system,MolangVariableMap,DebugText,debugDrawer,CustomForm,ObservableString,ObservableString,ObservableString,...Object.values(lib))
 events.load();return api
}
function perm(states){return {getState:k=>states[k],withState:(k,v)=>perm({...states,[k]:v})}}
for(const [x,typeId] of ['lds:box',...lib.kinds].entries())blocks.set(x,{typeId,location:{x,y:0,z:0},dimension:d,permutation:perm({}),setPermutation(a){this.permutation=a}})
const click=async x=>{player.location=blocks.get(x).location;await events.click({player,block:blocks.get(x)})}
const action=s=>buttons[Object.keys(buttons).find(k=>k.startsWith(s))]()
let api=boot()
const messages=[]
player.sendMessage=x=>messages.push(x)
const formValue=s=>{const o=fields.find(o=>o.label.startsWith(s));assert(o,s);return o}
const c={d,p:{x:0,y:0,z:0},offset:0,extended:true,pattern:lib.DEFAULT,mode:0,dirty:true,plan:lib.compile(lib.DEFAULT),list:[]}
for(let i=0;i<32;i++){
 const kind=[2,1,3,5][i%4],x=i+1
 blocks.set(x,{typeId:lib.kinds[kind],location:{x,y:0,z:0},dimension:d,permutation:perm({'minecraft:cardinal_direction':'north'}),setPermutation(a){this.permutation=a}})
 c.list.push({x,y:0,z:0,kind,pole:x,group:i%4,show:true,last:-1})
}
api.register(c);api.persist(c);api.render(c,0)
for(let i=0;i<32;i++){
 await click(i+1)
 formValue('灯面朝向').v=i%8
 action('只改朝向')
 assert.equal(c.list[i].group,i%4)
 assert.equal(api.modelAngle(blocks.get(i+1).permutation,c.list[i].kind),i%8)
 await click(i+1);action('八向路口');formValue('进口').v=i>>2
 if(i%4!==3)formValue('放行组').v=i%4
 action('保存进口')
}
await click(0);action('八向路口');action('启用八向试验')
assert(c.eightWay.on,messages.at(-1))
const count=Array(32).fill(0)
for(let tick=0;tick<480;tick++){
 system.currentTick=tick*10;api.render(c,tick)
 const active=new Set()
 for(let i=0;i<32;i++){
  const n=c.eightWayFrames[i],color=api.eightWayAspect(n),b=blocks.get(i+1).permutation
  if(color===3){active.add(i>>2);count[i]++}
  if(i%4===3)assert.equal(b.getState('lds:s'),lib.visual(n,5,true,tick))
  else{
   const a=['s','t','u'].map(k=>b.getState('lds:'+k))
   assert.deepEqual(a,(i&1)?[1,color,10]:lib.states(lib.visual(n,c.list[i].kind,true,tick)),JSON.stringify({tick,i,n,e:c.list[i],r:c.eightWay.routes,m:messages.at(-1)}))
  }
 }
 assert(active.size<=1)
}
assert(count.every(n=>n>0))
// Drive the live scheduler, including staggered ticks, against the reference frame.
const expected=new Uint16Array(32)
for(let tick=4800;tick<9600;tick++){
 system.currentTick=tick
 timers[1]()
 if(tick%10)continue
 api.eightWayFrame(tick/10,expected)
 for(let i=0;i<32;i++){
  const b=blocks.get(i+1).permutation,n=expected[i]
  if(i%4===3){
   assert.equal(b.getState('lds:s'),lib.visual(n,5,true,tick/10))
   continue
  }
  const s=b.getState('lds:s'),t=b.getState('lds:t'),u=b.getState('lds:u')
  const actual=u===10?t<=3?t:0:t===0&&u===0?0:s===1?3:1
  assert.equal(actual,api.eightWayAspect(n),'signal '+i+' at tick '+tick)
 }
}
console.log('PASS 4800 scheduler ticks and 15360 aspect checks')
for(let n=0;n<328;n++){
 const [s,t,u]=lib.states(n)
 assert(!(s===1&&u===10&&t<=3))
}
api=boot()
await click(0);action('八向路口')
const restored=[...api.boxes.values()][0]
assert.equal(Object.keys(restored.eightWay.routes).length,32)
assert.equal(restored.eightWay.routes['32,0,0,5'],31)
action('退出试验')
assert(!restored.eightWay.on)
assert.equal(restored.pattern,lib.DEFAULT)
for(const e of restored.list)assert.equal(api.modelAngle(blocks.get(e.x).permutation,e.kind),(e.x-1)%8)
player.isSneaking=true
for(let j=1;j<=8;j++){
 await click(1)
 assert.equal(api.modelAngle(blocks.get(1).permutation,2),j%8)
}
for(const [i,name] of ['pole','arm_x','led_pole','led_arm'].entries()){
 const x=40+i*3
 const b={typeId:'lds:'+name,location:{x,y:0,z:0},dimension:d,permutation:perm({'minecraft:cardinal_direction':'north','lds:s':3,'lds:join':0,'lds:ns':false,'lds:diagonal':false}),setPermutation(a){this.permutation=a}}
 blocks.set(x,b)
 for(let j=1;j<=8;j++){
  await click(x)
  const a=b.permutation
  assert.equal(name==='led_arm'?a.getState('lds:join')===4:a.getState('lds:diagonal'),j%2===1)
  if(name==='arm_x')assert.equal(a.getState('lds:ns'),!!(j&2))
  if(i>=2){
   assert.equal(a.getState('lds:s'),3)
   assert.equal(a.getState('minecraft:cardinal_direction'),['north','west','south','east'][(j>>1)%4])
  }
 }
}
console.log('PASS independent 8-way facing, route edits, reload, 4 support types and LED colour')
console.log('PASS 32 channels, 480 half-seconds, 15360 lamp samples, 328 legacy codes, DDUI persistence and restore')
