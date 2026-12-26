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
 const src=fs.readFileSync('BP/scripts/main.js','utf8').replace(/^import .*$/gm,'')
 const api=Function('world','system','MolangVariableMap','DebugText','debugDrawer','CustomForm','ObservableString','ObservableBoolean','ObservableNumber',...Object.keys(lib),src+';return {register,render,boundary,sampleBox,extras,drainDigits,clearLED,cost,halt,playing,advanceCaptions,drawText,clearText,setAudience,renderSolar,illuminate,updateViewers,boxes,live,layout,unpack,ownerAt,fits}')(world,system,MolangVariableMap,DebugText,debugDrawer,CustomForm,ObservableString,ObservableString,ObservableString,...Object.values(lib))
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
api.halt()
assert.equal(api.boundary.size,0)
