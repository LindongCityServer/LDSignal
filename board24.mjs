import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {visual,timeOn,timeRanges} from './BP/scripts/phase.js'
const src=readFileSync('BP/scripts/main.js','utf8')
const fn=name=>src.match(new RegExp('function '+name+'\\([^]*?\\n}'))[0]
const boxes=new Map(),live=new Set(),screens=new Map(),normals=[[0,1]],vmColors=['r','y','g'],rows=[]
const tintBands=()=>{},setAudience=()=>{},addSignRow=(...args)=>rows.push(args[8])
let minute=1380
const guideClock=()=>({minute,day:1})
const [state,render]=eval(['signAspect','signalPart','guideState','renderGuide'].map(fn).join('\n')+'\n;[guideState,renderGuide]')
const ranges=timeRanges('22:00-06:00'),items=[{type:0,lanes:[2,0,3],controls:[{mode:1,ranges,other:1},{mode:2,group:0,other:1},null]}]
const e={guide:{items},slot:0,face:0,w:10,h:2,noticeId:1}
assert.deepEqual(state(e).lanes,[2,1,3])
const c={frames:[160]}
boxes.set(1,c);live.add(c)
minute=60
assert.deepEqual(state(e).lanes,[2,0,3])
c.frames[0]=320;minute=360
assert.deepEqual(state(e).lanes,[1,1,3])
items[0]={type:7,ranges}
render(e,state(e));minute=1380;render(e,state(e))
items[0]={type:9,parts:[{source:0,msg:'南北\\n快速干道',weight:1,color:1,pad:5,zoom:100,align:1}]}
render(e,state(e))
assert.deepEqual(rows.map(x=>x.replace(/^§e|^[yg]/,'')),['公交专用道','允许社会车辆通行','公交专用道','正在启用','南北','快速干道'])
console.log('PASS')
