import fs from 'node:fs'
import assert from 'node:assert/strict'
import {captionFrame,captionPlan} from './BP/scripts/phase.js'
const src=fs.readFileSync('BP/scripts/main.js','utf8')
const part=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)))
const test=Function('system','Date','live','playing','captionFrame','writeRow',
 part('const boundary=new Set()', 'function activate(')+part('function eightWayFrame(', 'function eightWayAspect(')+part('function advanceCaptions(', 'function clearText(')+
 'return {half,boardTick,inClearance,watchBoundary,eightWayFrame,advanceCaptions}')
for(const dt of [50,80,100,125,167,221]){
 let now=0,prev=-2,min=Infinity,max=0,phaseStart=0,aspect=0
 const system={currentTick:0},box={mode:0},arr=new Uint16Array(32)
 const p={...captionPlan('ABCDEFGHIJKLM',[1,2,0,true]),index:0,next:5,rows:[],color:''}
 const api=test(system,{now:()=>now},new Set([box]),new Set([{playback:p,text:[{}]}]),captionFrame,()=>{})
 for(;now<3600000;now+=dt,system.currentTick++){
  const t=api.half()&~1
  assert(Math.abs(now-t*500)<1000)
  api.advanceCaptions(api.boardTick())
  assert.equal(p.index,Math.floor(now/250)%p.count)
  if(t===prev||api.inClearance(box,t))continue
  assert.equal(t,prev+2);prev=t
  api.eightWayFrame(t,arr);api.watchBoundary(box,t,arr)
  if(t%2)continue
  const delay=now-t*500
  min=Math.min(min,delay);max=Math.max(max,delay)
  const a=t%60<50?1:t%60<56?2:3
  if(a!==aspect){
   if(aspect===2)assert(now-phaseStart>=3000)
   if(aspect===3)assert(now-phaseStart>=2000)
   aspect=a;phaseStart=now
  }
 }
 console.log('1h',dt,'ms callbacks, second edge error ms',min,max)
 now+=6500;system.currentTick++
 assert(api.half()<=prev+2)
}
