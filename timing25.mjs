import assert from 'node:assert/strict'
import {compile,windowFrame,windowPreset,visual,rotateTiming,timingReport,waveOffset} from './BP/scripts/phase.js'
const a=new Uint16Array(8),b=new Uint16Array(8)
let samples=0
for(let shape=0;shape<=4;shape++)for(const major of [-1,0,1])for(const daily of [true,false]){
 const pattern=windowPreset(shape,major,daily),p=compile(pattern)
 assert.equal(timingReport(p,shape,[]).risks.length,0)
 const r=rotateTiming(pattern,shape,1)
 assert.equal(rotateTiming(r.pattern,r.shape,3).pattern,pattern)
 for(const slot of p.slots){
  if(shape)assert.equal(slot.starts[shape%2?0:4].length,0)
  const state={}
  for(let t=0;t<slot.total*2;t++){
   windowFrame(p,t,0,a,state,slot.minute);samples++
   assert.equal(state.slot,slot)
   for(let g=0;g<8;g++){
    if(a[g]>0&&a[g]<=159){
     windowFrame(p,t+2*a[g],0,b,{},slot.minute)
     assert.equal(visual(b[g],9,true),3)
    }
    if(g%4===3)assert(a[g]<325)
   }
   for(const i of [0,4])assert(!(visual(a[i+2],9,true)===3&&visual(a[i+3],9,true)===3))
  }
 }
}
const s={},p=compile('W1:07:00=A0-10;09:00=E0-14')
windowFrame(p,0,0,a,s,539)
windowFrame(p,20,0,a,s,540)
assert.equal(a[0],327)
windowFrame(p,28,0,a,s,540)
assert.equal(a[4],1)
windowFrame(p,30,0,a,s,540)
assert.equal(a[4],173)
windowFrame(p,0,0,a,{},30)
assert.equal(a[4],173)
assert.throws(()=>waveOffset({pattern:windowPreset()},windowPreset(0,0,true),0,20,40))
for(const str of ['B0-10 F0-10','D0-8 C9-15','A0-10 E14-20','A0-12 H3-11','B0-12 G0-12'])
 assert(timingReport(compile('W1:00:00='+str),0,[]).risks.length)
for(const str of ['A0-3','A0-12 A14-22','A0-12;00:00=B0-12','A0-160','H5-4','X0-12'])
 assert.throws(()=>compile('W1:00:00='+str))
console.log('PASS',samples,'half-seconds, presets, red countdowns, conflicts, midnight and cycle boundaries')
