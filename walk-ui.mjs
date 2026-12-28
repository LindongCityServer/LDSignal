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
let sortRow
class CustomForm {
 slider(label,cursor,min,max,opts){sortRow={label,cursor,max,visible:opts.visible}}
 multiButtonRow(row){sortRow.buttons=row}
 constructor(){formLabels.length=0;fields.length=0;for(const k in buttons)delete buttons[k]}label(s){formLabels.push(s)} dropdown(k,v,options,o){v.visible=o?.visible;v.label=k;fields.push(v)} textField(k,v,o){v.visible=o?.visible;v.label=k;fields.push(v)} toggle(k,v,o){v.visible=o?.visible;v.label=k;fields.push(v)} button(s,f){buttons[s]=f} close(){} show(){}}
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
 const src=fs.readFileSync('BP/scripts/main.js','utf8').replace('wallNow=()=>Date.now()', 'wallNow=()=>system.currentTick*50').replace(/^import .*$/gm,'')
 const api=Function('world','system','MolangVariableMap','DebugText','debugDrawer','CustomForm','ObservableString','ObservableBoolean','ObservableNumber',...Object.keys(lib),src+';return {register,render,halt,fullPlan,joinArms,playlist,playing,advanceCaptions,drawText,clearText,setAudience,renderSolar,illuminate,updateViewers,boxes,live,layout,unpack,ownerAt,fits}')(world,system,MolangVariableMap,DebugText,debugDrawer,CustomForm,ObservableString,ObservableString,ObservableString,...Object.values(lib))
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
for(const [x,g] of [[3,4],[6,3],[11,3],[12,3]]){
 if(x===12)blocks.get(x).typeId=lib.kinds[10]
 c.list.push({x,y:0,z:0,kind:x===12?10:x-1,pole:x,group:g,show:true})
}
api.register(c);api.render(c,0)
const original=c.pattern
for(const name of ['十字路口','丁字路口','单向道路','铁路道口','自定义路口']){
 await click(0);action('简易配时');action(name)
 if(name==='十字路口'){
  const on=formValue('南北 · 左转')
  assert.equal(on.v,true);on.v=false
  assert.equal(formValue('南北 · 左转绿灯').visible.v,false)
 }
 action('预览并检查');assert(formLabels.some(l=>typeof l==='string'&&l.includes('体检')),name)
 action('返回修改');action('取消并返回');assert.equal(c.pattern,original)
}
for(const name of ['十字路口','丁字路口','单向道路','铁路道口','自定义路口']){
 await click(0);action('简易配时');action(name)
 if(name==='单向道路'){
  formValue('横穿道路的行人').v=true
  formValue('行车方向').v=0
 }
 formValue('调整放行阶段').v=true
 assert(sortRow.visible.v,name)
 sortRow.cursor.v=sortRow.max.v
 const first=sortRow.max.v
 sortRow.buttons[2].onClick()
 assert.equal(sortRow.cursor.v,1)
 action('预览并检查')
 const rows=formLabels.filter(l=>typeof l==='string'&&l.includes(' → 全红 '))
 assert.equal(rows.length,first,name)
 if(name==='单向道路')assert(rows[0].includes('东西 · 行人'))
 action('返回修改')
 assert.equal(c.pattern,original)
 action('预览并检查')
 assert.deepEqual(formLabels.filter(l=>typeof l==='string'&&l.includes(' → 全红 ')),rows)
 action('取消');assert.equal(c.pattern,original)
}
console.log('PASS phase ordering and preview round-trip for all five configurable junction types')
await click(0);action('简易配时');action('十字路口')
const groups=c.list.map(e=>e.group)
assert.equal(formValue('直左同时放行').v,false)
formValue('南北 · 左转绿灯').v='11'
formValue('直左同时放行').v=true
assert(!formValue('南北 · 左转绿灯').visible.v)
action('预览并检查');assert(formLabels.some(l=>typeof l==='string'&&l.includes('＋左转')))
action('返回修改');assert(formValue('直左同时放行').v)
action('预览并检查');action('确认冲突提示并应用')
assert.equal(c.plan.total,50)
assert.deepEqual(c.list.map(e=>e.group),groups)
assert.deepEqual(c.plan.rows.map(r=>r.bits),['GGRRRRRR','RRRRGGRR'])
for(let t=0;t<100;t++){
 const a=new Uint16Array(8)
 lib.frame(c.plan,t,0,0,a)
 assert.equal(a[0],a[1]);assert.equal(a[4],a[5])
 assert.equal(a[3],319);assert.equal(a[7],319)
}
await click(0);action('简易配时')
assert(formValue('直左同时放行').v)
formValue('直左同时放行').v=false
assert.equal(formValue('南北 · 左转绿灯').v,'11')
action('预览并检查');action('确认应用')
assert.equal(c.plan.total,79)
for(const kind of [1,2,3,4]){
 const v=[kind,0,20,9,12,0,0,0,0,15,3,2,3,15,5,15,64]
 const pattern='S1:'+JSON.stringify(v)
 const plan=lib.compile(pattern)
 assert.deepEqual(plan.rows.map(r=>r.bits),['GGRRRRRR','RRGRRRRR','RRRRRRRG'])
 assert.equal(lib.compile(lib.rotateTiming(pattern,5,1).pattern).rows.find(r=>r.pair).bits,'RRRRGGRR')
 v[2]=0
 assert.throws(()=>lib.simplePlan(v),/同方向/)
}
console.log('PASS paired DDUI, preview, return, apply, countdown, restore')
{
 const prior=c.pattern
 await click(0);action('简易配时')
 formValue('调整放行阶段').v=true
 assert(sortRow.visible.v);assert.equal(sortRow.max.v,4)
 formValue('直左同时放行').v=true
 assert.equal(sortRow.max.v,2)
 sortRow.cursor.v=2;sortRow.buttons[2].onClick()
 action('预览并检查');assert.equal(c.pattern,prior)
 action('返回修改');action('预览并检查');action('确认冲突提示并应用')
 assert.deepEqual(c.plan.rows.map(r=>r.g),[4,0])
 assert.deepEqual(c.list.map(e=>e.group),groups)
 assert.equal(c.plan.total,50)
 const rotated=lib.compile(lib.rotateTiming(c.pattern,0,1).pattern)
 assert.deepEqual(rotated.rows.map(r=>r.g),[0,4])
 const serialized=JSON.parse(c.pattern.slice(3))
 for(const bad of [0,8,-1])assert.throws(()=>lib.simplePlan([...serialized.slice(0,17),0,1,2,3,4,5,6,bad]),/顺序/)
 for(let t=0;t<100;t++){
  const frame=new Uint16Array(8)
  lib.frame(c.plan,t,0,0,frame)
  assert.equal(frame[4],frame[5]);assert.equal(frame[0],frame[1])
  assert.equal(frame[4]>=160&&frame[4]!==319,t<46)
 }
 await click(0);action('简易配时')
 formValue('直左同时放行').v=false
 action('预览并检查');action('确认应用')
 assert.deepEqual(c.plan.rows.map(r=>r.g),[4,5,0,1])
 assert.equal(c.plan.total,79)
 const beforeReset=c.pattern
 await click(0);action('简易配时')
 action('恢复默认放行顺序')
 action('预览并检查');assert.equal(c.pattern,beforeReset)
 action('确认应用')
 assert.deepEqual(c.plan.rows.map(r=>r.g),[0,1,4,5])
 assert.deepEqual(JSON.parse(c.pattern.slice(3)),JSON.parse(beforeReset.slice(3)).slice(0,17))
 assert.deepEqual(c.list.map(e=>e.group),groups)
 console.log('PASS restoring default sequence preserves timing and channel bindings')
 console.log('PASS reorder paired stages, preview, rotation and invalid permutation')
}

await click(0);action('设置人行横道')
const sense=formValue('按按钮申请')
assert(sense.v)
sense.v=false;assert(!formValue('按下后').visible.v)
sense.v=true
formValue('机动车最短').v='99'
action('预览并检查');assert(messages.at(-1).includes('最短'))
formValue('机动车最短').v='15'
formValue('行人绿灯').v='20'
action('预览并检查');action('模拟在车行')
assert.equal(c.plan.total,79)
action('返回修改');assert.equal(formValue('行人绿灯').v,'20')
action('预览并检查');action('确认应用')
assert(c.plan.smart,messages.at(-1));assert.equal(c.plan.walk,3)
const tick=n=>{while(system.currentTick<n){system.currentTick++;timers[1]()}}
tick(100)
assert.equal(c.demand.end,Infinity)
const before=messages.length
await click(11);const due=c.demand.end
assert.equal(due,17)
assert.equal(c.markers.size,2)
await click(12);assert.equal(c.demand.end,due)
assert(messages.at(-1).includes('重复'))
tick(340);assert.equal(c.demand.step,1)
tick(400);assert.equal(c.demand.step,2)
tick(440);assert.equal(c.demand.step,3)
await click(11);assert(messages.at(-1).includes('正在放行'))
tick(840);assert.equal(c.demand.step,4)
assert.equal(shapes.size,0)
tick(880);assert.equal(c.demand.end,Infinity)
await click(11);assert(messages.at(-1).includes('再申请'))
tick(1180);await click(12);assert.equal(c.demand.end,64)
for(const mode of [2,1,3,0]){
 c.mode=mode;c.dirty=true;api.render(c,system.currentTick/10)
 assert.equal(shapes.size,0)
 if(mode)assert(!c.demand)
}
c.list.filter(e=>e.kind===10).forEach(e=>e.show=false)
c.dirty=true;api.render(c,590)
assert(!c.demand&&c.frames.every(v=>v===319))
api.halt();assert.equal(shapes.size,0)
console.log('PASS DDUI 6 layouts, validation, preview/back, shared buttons, minimum, cooldown, markers, modes, disabled fail-red')
