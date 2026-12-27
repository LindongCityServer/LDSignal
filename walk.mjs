import assert from 'node:assert/strict'
import {compile,frame,driveDelay,demandFrame,rotateTiming,waveOffset} from './BP/scripts/phase.js'
const v=[0,1,0,0,0,20,35,0,0,0,3,2,3,15,5,15,31]
const encode=v=>'S1:'+JSON.stringify(v)
const pattern=encode(v),plan=compile(pattern)
const flipped=compile(rotateTiming(pattern,5,1).pattern)
assert.deepEqual([flipped.car,flipped.walk],[0,7])
assert.throws(()=>waveOffset({pattern,offset:0},pattern,4,100,40))
assert.equal(driveDelay(plan,1),14)
assert.equal(driveDelay(plan,30),5)
assert.equal(driveDelay(compile(encode([...v.slice(0,16),29])),1),34)
for(const [i,bad] of [[2,10],[5,0],[10,4],[11,0],[12,4],[13,36],[14,0],[15,160],[16,64]])assert.throws(()=>compile(encode(v.map((n,j)=>i===j?bad:n))))
const out=new Uint16Array(8)
for(const a of [1,2,3])for(const r of [1,2,10])for(const blink of [0,1,3]){
 const q=compile(encode([...v.slice(0,10),a,r,blink,...v.slice(13)]))
 const state={step:0,start:0,end:35}
 for(let t=0;t<250;t++){
  demandFrame(q,state,t,out)
  const s=t>>1
  const car=s<35||s>=35+a+r*2+20,amber=s>=35&&s<35+a,walk=s>=35+a+r&&s<35+a+r+20
  const green=n=>n>=160&&n<=318||n>=321&&n<=324
  assert.equal(green(out[4]),car)
  assert.equal(green(out[3]),walk)
  assert.equal(out[4]>=325,amber)
  assert.equal(out[4]>=322&&out[4]<=324,s>=35-blink&&s<35&&!!(t%2))
  if(s<q.total){
   const fixed=new Uint16Array(8);frame(q,t,0,0,fixed)
   assert.equal(green(fixed[4]),car);assert.equal(green(fixed[3]),walk);assert.equal(fixed[4]>=325,amber)
  }
 }
 assert.equal(state.ready,35+a+2*r+20+15)
}
console.log('PASS 27 time combinations, fixed and actuated, 6750 half-seconds, rotation, invalid inputs and wave exclusion')
const fallback=compile(encode([...v.slice(0,16),63]))
const timed={step:4,start:0,end:2,initial:true}
demandFrame(fallback,timed,4,out)
assert.equal(timed.end,37)
demandFrame(fallback,timed,74,out)
assert.equal(timed.step,1)
demandFrame(fallback,timed,84,out)
assert.equal(timed.step,3)
const queued={step:4,start:0,end:2,initial:true,queued:17}
demandFrame(plan,queued,4,out)
assert(queued.requested&&queued.end===17)
console.log('PASS periodic fallback, early wake request retained')
