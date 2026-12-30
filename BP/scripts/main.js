import {writeName,restoreNames} from './rejoin.js'
import {createRailGate} from './railGate.js'
import {gateSystem} from './gates.js'
import {scannerPages} from './scannerPages.js'
import {DebugText,debugDrawer} from '@minecraft/debug-utilities'
import {motionLayout} from './motion.js'
import {world,system,BlockPermutation} from '@minecraft/server'
import {CustomForm,ObservableString,ObservableBoolean,ObservableNumber} from '@minecraft/server-ui'
import {windowPreset,windowFrame,styledRows,roadLevels,boardTypes,laneMarks,incidents,cleanLabel,roadData,timeRanges,timeOn,routeAdvice,signalLabel,marqueePlan,driveDelay,demandFrame,solarPhase,frame,visual,states,compile,standard,legacy,DEFAULT,channels,kinds,titles,captionPlan,captionFrame,boardPlan,timerValue,columnValue,junctions,teeTiming,rotateTiming,timingReport,waveOffset} from './phase.js'

// One item, two axes. Set orientation before placement, with no later updates.
system.beforeEvents.startup.subscribe(({blockComponentRegistry})=>{
 blockComponentRegistry.registerCustomComponent('lds:mount_box',{
  beforeOnPlayerPlace(event){
   const f=directions.indexOf(String(event.face).toLowerCase())
   if(f<0)return
   const [x,z]=normals[f],b=event.block,p=b.location
   const id=b.dimension.getBlock({x:p.x-x,y:p.y,z:p.z-z})?.typeId
   if(id!=='lds:pole'&&id!=='lds:led_pole'&&id!=='lds:vms_leg')return
   event.permutationToPlace=event.permutationToPlace.withState('minecraft:cardinal_direction',directions[f]).withState('lds:mounted',true)
  }
 })
 blockComponentRegistry.registerCustomComponent('lds:align_vms',{
  beforeOnPlayerPlace(event){
   const f=directions.indexOf(String(event.face).toLowerCase())
   const [x,z]=normals[f]??[0,0]
   const b=event.block,p=b.location
   const support=b.dimension.getBlock({x:p.x-x,y:p.y+(f<0?(event.face==='Up'?-1:1):0),z:p.z-z})
   const dir=support?.typeId===vmType?support.permutation.getState(vmDir):
    f>=0&&(support?.typeId==='lds:vms_truss'||support?.typeId==='lds:arm_x'||isPole(support?.typeId??''))?directions[f]:undefined
   if(dir)event.permutationToPlace=event.permutationToPlace.withState(vmDir,dir)
  }
 })
 blockComponentRegistry.registerCustomComponent('lds:fill_init',{
  onTick({block}){if(block.permutation.getState(fillState)===0)setFill(block,0)}
 })
 blockComponentRegistry.registerCustomComponent('lds:rail_flash',{
  onTick({block}){
   const perm=block.permutation,aspect=perm.getState('lds:aspect')
   if(aspect)block.setPermutation(perm.withState('lds:aspect',3-aspect))
  }
 })
 blockComponentRegistry.registerCustomComponent('lds:align_arm',{
  beforeOnPlayerPlace(event){
   const face=event.face
   let ns=face==='North'||face==='South'
   if(face==='Up'||face==='Down'){
    const v=event.player?.getViewDirection()
    ns=!!v&&Math.abs(v.z)>Math.abs(v.x)
   }
   if(ns)event.permutationToPlace=event.permutationToPlace.withState('lds:ns',true)
  }
 })
})

const boxes=new Map(), cells=new Map(), live=new Set(), binding=new Map()
// One shared clock for all approaches and green waves. Only flashing heads
// and animated pedestrians need the intermediate half-second callback.
const boundary=new Set(),retries=new Set()
let cursor=0,lastHalf=-1
const wallNow=()=>Date.now()
const holds=new Set()
let clockTick=-1,wall=0,logical=0,debt=0
const boardTick=()=>Math.floor(wallNow()/50)
function clockMs(){
 const tick=system.currentTick
 if(tick===clockTick)return logical
 const now=wallNow()
 if(clockTick<0||tick<clockTick){
  logical=tick*50;debt=0;holds.clear()
 }else{
  // The physical clearance of one box must never slow unrelated clocks.
  // Suspend the phase clock on large jumps instead of skipping transitions.
  const delta=now-wall
  if(delta<0)for(const c of live)if(c.guardEnd)c.guardAt+=delta
  // Recover brief stalls at up to 5% over normal speed. Never repay a
  // suspended world or a wall-clock discontinuity as rapid countdowns.
  const elapsed=Math.max(0,Math.min(delta,500))
  const repay=Math.min(debt,Math.floor(elapsed/20),500-elapsed)
  logical+=elapsed+repay
  debt=delta<0||delta>5000?0:Math.min(5000,debt-repay+delta-elapsed)
 }
 clockTick=tick;wall=now
 return logical
}
const half=()=>Math.floor(clockMs()/500)
function inClearance(c,t){
 if(c.mode||c.dirty||!c.guardEnd||t<c.guardEnd||wall>=c.guardAt)return false
 // SECOND-01 independent red digits
 // Only the new green is interlocked. Other fixed red timers still have
 // absolute deadlines. Do not change frames, guard, links or grant time.
 if(!(t%2)&&(!holds.has(c)||t!==lastHalf)&&!c.guardAmber&&!c.solar&&!c.plan.simple&&
    !c.plan.smart&&!c.plan.slots&&!c.eightWay?.on&&!c.call){
  const next=heldFrame??=new Uint16Array(8)
  const long=heldLong??=new Uint16Array(8)
  long.fill(0)
  frame(c.plan,t,0,c.offset,next,long)
  for(const e of c.list){
   if(e.retry||!e.show||e.len||e.kind===9||e.kind>=10&&e.kind!==11&&e.kind!==16)continue
   const g=e.group,prev=c.frames[g],n=next[g]
   if((prev>0&&prev<=159||prev===319&&c.longRed?.[g])&&
      (n>0&&n<=159||n===319&&long[g]))
    timedHead(c,e,t,n,long[g])
  }
 }
 holds.add(c)
 return true
}
let heldFrame,heldLong
function watchBoundary(c,t,arr=c.frames){
 if(!live.has(c))return
 if(c.mode===1||!c.mode&&c.flash)boundary.add(c)
 else boundary.delete(c)
 if(c.mode){c.guardEnd=0;return}
 if(t%2||t!==Math.floor(logical/1000)*2)return
 let amber=0,green=false,red=Infinity
 for(let i=0;i<arr.length;i++){
  const n=arr[i]
  if(n>=325)amber=Math.max(amber,n-324)
  else if(n>=160&&n!==319&&n!==320)green=true
  else if(n>0&&n<=159)red=Math.min(red,n)
 }
 // Deadlines apply to the end of an interval, not every digit in it.
 // Keep the shared phase offset even when an approach needs extra clearance.
 const span=amber||(!green&&Number.isFinite(red)?red:0)
 const end=span?t+2*span:0
 if(end&&(end!==c.guardEnd||(amber>0)!==c.guardAmber)){
  c.guardAt=wall+span*1000
 }
 c.guardEnd=end;c.guardAmber=amber>0
}
function activate(c){
  if(live.has(c))return
  scannedView=-1
  live.add(c)
  ensureTimer()
}
function ensureTimer(){
 if(timer===undefined)timer=system.runInterval(()=>{
    const t=half()
    const signalEdge=t!==lastHalf&&live.size>0
    for(const c of holds){
     if(inClearance(c,t))continue
     holds.delete(c)
     render(c,t-t%2)
    }
    if(t!==lastHalf){
     const intermediate=t%2&&t===lastHalf+1
     lastHalf=t
     const start=profileUntil>=0?Date.now():0
     for(const box of intermediate?boundary:live)if((box.t!==t||box.dirty)&&!inClearance(box,t))render(box,t)
     if(start){
      cost.schedule+=Date.now()-start
      if(!(t%2)){
       if(cost.prev&&cost.prevT===t-2)cost.jitter=Math.max(cost.jitter,Math.abs(start-cost.prev-1000))
       cost.prev=start;cost.prevT=t
      }
     }
    }
    if(retries.size){
     for(const c of retries)if(c.dirty&&live.has(c))render(c,t)
     retries.clear()
    }
    if(++cursor%5===0&&(ledHosts.size||screens.size))refreshFaces(world.getAllPlayers())
    if(zoneBoards.size)advanceZones()
    if(playing.size)advanceCaptions(boardTick())
    if(vmJobs.size)vmDrain(signalEdge?16:48)
    drainDigits()
    if(secondSigns.size||minuteSigns.size)tickClocks()
    if(wakeBoards.size||guideQueue.size||clockBoards.size)boardTasks()
  },1)
}
function sleep(c){
 clearBoxSeconds(c)
 c.longRed=c.longEight=c.solarDigits=undefined
 if(c.demand)clearWalk(c)
  scannedView=-1
 boundary.delete(c)
 for(const [e,j] of extras)if(j.c===c)cancelDigit(e)
  clearLED(c.p)
  live.delete(c);holds.delete(c);c.guardEnd=0
  if(signLinks.size)syncSignals(c)
  if(!live.size&&!screens.size&&!wakeBoards.size&&!vmJobs.size&&timer!==undefined){system.clearRun(timer);timer=undefined}
}
// Binding checks run only on user interaction, never in the animation loop.
// Runs are stored from the lower coordinate, independent of build order.
const axis=e=>e.kind===12?'y':e.dir%2?'z':'x'
function contains(e,p){
 if(!e.len)return dist(e,p)===0
 const k=axis(e),delta=p[k]-e[k]
 return delta>=0&&delta<e.len&&dist(e,p)===delta*delta
}
function mergeRun(list,e){
 const k=axis(e)
 for(let i=list.length-1;i>=0;i--){
  const a=list[i]
  if(a.kind!==e.kind||a.dir!==e.dir||a.group!==e.group||a.pole!==e.pole||a.show!==e.show)continue
  if(a[k]+a.len!==e[k]&&e[k]+e.len!==a[k])continue
  if(dist(a,e)!==(a[k]-e[k])**2)continue
  // Existing neighbours already display their last colour. Paint only the gap.
  if(!a.retry&&a.last>=0&&(e.cached===undefined||e.cached===a.last))e.cached=a.last
  else e.cached=-1
  e[k]=Math.min(e[k],a[k]);e.len+=a.len
  list.splice(i,1)
 }
}
function paintRun(d,e,n){
 if(e.last===n)return
 const k=axis(e),p={x:e.x,y:e.y,z:e.z}
 const gap=e.cached===n&&e.gap!==undefined
 if(gap)p[k]=e.gap
 const count=gap?1:e.len
 e.cached=e.gap=undefined
 e.retry=false
 for(let i=0;i<count;i++,p[k]++){
  try{
   const b=d.getBlock(p)
   if(!b){e.retry=true;continue}
   if(b.typeId!==kinds[e.kind]){e.retry=true;continue}
   const a=b.permutation
   if(a.getState('lds:s')!==n)b.setPermutation(a.withState('lds:s',n))
  }catch{e.retry=true}
 }
 e.last=e.retry?-1:n
}
function ownerAt(d,p){
  for(const c of live)if(c.d.id===d.id&&fits(c,p)&&c.list.some(e=>contains(e,p)))return c
}
function includeY(set,y){
  set.lo=Math.min(set.lo??y,y)
  set.hi=Math.max(set.hi??y+15,y+15)
}
const modes=['自动','黄闪','全红','关闭']
const key=(d,p)=>d.id+':'+p.x+','+p.y+','+p.z
const cell=(d,x,z)=>d.id+':'+x+','+z
const dist=(p,q)=>(p.x-q.x)**2+(p.y-q.y)**2+(p.z-q.z)**2
function register(c){
  scannedView=-1
  const {d,p}=c
  c.id=key(d,p)
  c.cell=cell(d,Math.floor(p.x/128),Math.floor(p.z/128))
  if(!cells.has(c.cell))cells.set(c.cell,new Set())
  cells.get(c.cell).add(c)
  includeY(cells.get(c.cell),c.p.y)
  boxes.set(c.id,c)
  if(c.list)activate(c)
}
// Each property covers one 16x16x16 section. Identical layouts share the same string.
const section=(d,p)=>'ls1:'+d.id+':'+[p.x>>4,p.y>>4,p.z>>4].join(',')
const slot=p=>(p.x&15)+16*(p.z&15)+256*(p.y&15)
function layout(p,items,r=48){
 const base=2*r+1
 const wide=items.some(e=>e.kind>=7||e.single)
 const extra=wide&&items.some(e=>e.kind>=10)
 const spans=extra&&items.some(e=>e.kind>=12),column=spans&&items.some(e=>e.kind===16)
 let out=column?'#':spans?'~':extra?'?':wide?'!':''
 for(const e of items){
   const xyz=((e.x-p.x+r)*base+e.y-p.y+r)*base+e.z-p.z+r
   const n=(((xyz*(column?17:spans?16:extra?12:wide?10:7)+e.kind)*100+e.pole)*8+e.group)*2+Number(e.show)
   out+=(wide?n*2+Number(!!e.single):n).toString(36).padStart(wide?8:7,'0')
   if(e.kind>=12&&e.kind<16)out+=((e.len-1)*4+e.dir).toString(36).padStart(2,'0')
 }
 return out
}
function unpack(p,str,r=48){
 const base=2*r+1
 const list=[]
 const column=str.startsWith('#'),spans=column||str.startsWith('~'),extra=spans||str.startsWith('?'),wide=extra||str.startsWith('!'),width=wide?8:7
 for(let i=wide?1:0;i<str.length;i+=width){
   let n=parseInt(str.slice(i,i+width),36)
   const single=wide&&n%2===1
   if(wide)n=Math.floor(n/2)
   const show=!!(n%2),group=(n>>1)&7
   n=Math.floor(n/16)
   const pole=n%100
   n=Math.floor(n/100)
   const kind=n%(column?17:spans?16:extra?12:wide?10:7)
   n=Math.floor(n/(column?17:spans?16:extra?12:wide?10:7))
   const z=p.z+n%base-r
   n=Math.floor(n/base)
   const device={x:p.x+Math.floor(n/base)-r,y:p.y+n%base-r,z,kind,pole,group,show}
   if(kind>=12&&kind<16){
     const span=parseInt(str.slice(i+width,i+width+2),36)
     device.dir=span%4;device.len=1+Math.floor(span/4);i+=2
   }
   if(single)device.single=true
   list.push(device)
 }
 return list
}
function readPage(id){
 return JSON.parse(world.getDynamicProperty(id)||'[[],{}]')
}
// Prepare only affected ls1 sections. Never retain a preview across a form callback.
const sectionLimit=32000
function storageBytes(raw){
 if(!raw)return 0
 if(!/[^\x00-\x7f]/.test(raw))return raw.length
 let bytes=0
 for(const ch of raw){
  const n=ch.codePointAt(0)
  bytes+=n<128?1:n<2048?2:n<65536?3:4
 }
 return bytes
}
function prepareSections(controllers,remove=false){
 const pages=new Map()
 for(const c of controllers){
  const id=section(c.d,c.p),k=slot(c.p)
  let page=pages.get(id)
  if(!page){
   const old=world.getDynamicProperty(id)
   const [templates,rows]=JSON.parse(old??'[[],{}]')
   if(!Array.isArray(templates)||!rows||typeof rows!=='object'||Array.isArray(rows))throw Error('区段格式异常，未覆盖旧档。')
   page={id,old,templates,rows}
   pages.set(id,page)
  }
  const {templates,rows}=page
  if(remove)delete rows[k]
  else{
   const code=layout(c.p,c.list,radius(c))
   let i=templates.indexOf(code)
   if(i<0)i=templates.push(code)-1
   rows[k]=[c.mode,c.pattern,c.offset,i,c.extended,Number(!!c.large)]
   if(c.solar)rows[k].push(1)
  }
 }
 const writes=[]
 for(const {id,old,templates,rows} of pages.values()){
  const compact=[],indices=new Map()
  for(const row of Object.values(rows)){
   const t=row?.[3]
   if(!Array.isArray(row)||!Number.isInteger(t)||typeof templates[t]!=='string')throw Error('区段布局索引损坏，未覆盖旧档。')
   if(!indices.has(t))indices.set(t,compact.push(templates[t])-1)
   row[3]=indices.get(t)
  }
  const raw=compact.length?JSON.stringify([compact,rows]):undefined
  const bytes=storageBytes(raw)
  if(bytes>sectionLimit&&bytes>=storageBytes(old))throw Error('该区段配置已满，预计 '+bytes+' / '+sectionLimit+' 字节，超出 '+(bytes-sectionLimit)+' 字节。请精简配时或将部分控制箱移到其他 16×16×16 区段。')
  writes.push({id,old,raw,bytes})
 }
 return writes
}
function writeChanges(writes){
 const done=[]
 try{
  for(const w of writes){
   if(w.raw===w.old)continue
   try{writeName(world,w.id,w.raw)}
   catch(err){
    // A host may have accepted the value before reporting a write error.
    if(world.getDynamicProperty(w.id)===w.raw)done.push(w)
    throw err
   }
   done.push(w)
  }
 }catch(err){
  let failed=false
  for(const w of done.reverse()){
   try{writeName(world,w.id,w.old)}catch{failed=true}
  }
  if(failed)throw Error('存储回滚失败，请暂停修改并检查区段和配时历史。')
  throw err
 }
}
function persistAll(controllers,remove=false,metadata){
 const writes=prepareSections(controllers,remove)
 if(metadata)writes.unshift({...metadata,old:world.getDynamicProperty(metadata.id)})
 writeChanges(writes)
 scannedView=-1
 for(const c of controllers){
  c.paged=!remove
  if(!remove)cells.get(c.cell)?.add(section(c.d,c.p))
 }
}
function persist(c,remove=false){
 persistAll([c],remove)
}
// Plans are immutable. Bound the cache even if every junction is unique.
const plans=new Map()
function sharedPlan(pattern){
 let plan=plans.get(pattern)
 if(!plan){
  plan=compile(pattern)
  if(plans.size>=16)plans.delete(plans.keys().next().value)
  plans.set(pattern,plan)
 }
 return plan
}
// At most four relative layouts per refresh. Do not share live device state.
let batchLayout
function readDevices(p,code,r){
 if(!batchLayout||!code||code.length>513||code[0]==='#'||code[0]==='~')return unpack(p,code,r)
 let items
 for(const entry of batchLayout)if(entry.r===r&&entry.code===code){items=entry.items;break}
 if(!items){
  if(batchLayout.length>=4)return unpack(p,code,r)
  items=unpack({x:0,y:0,z:0},code,r)
  batchLayout.push({code,r,items})
 }
 const list=new Array(items.length)
 for(let i=0;i<items.length;i++){
  const a=items[i]
  list[i]={x:p.x+a.x,y:p.y+a.y,z:p.z+a.z,kind:a.kind,pole:a.pole,group:a.group,show:a.show,
   single:a.single,face:undefined,last:-1,retry:false,led:undefined,timerFilter:undefined}
 }
 return list
}
// Invalidate only volatile observations. Never reuse a block or permutation
// after a replacement, a mode change or re-entry with a retained list.
function forgetAspect(e){
 if(e.secondsView)clearSeconds(e)
 clearLED(e)
 e.last=-1;e.retry=false
 if(e.len){e.cached=undefined;e.gap=undefined}
 if(e.kind===16)e.captionColor=undefined
}
function wake(c,page){
 const entering=!live.has(c)
 if(entering&&c.list&&c.rev){
  if(c.solar){clearLED(c.p);c.lastPhase=-1}
  else for(const e of c.list)forgetAspect(e)
 }
 if(!c.list){
   const [templates,rows]=page||readPage(section(c.d,c.p))
   let [mode,pattern,offset,i,extended]=rows[slot(c.p)]
   if(pattern===legacy)pattern=standard(35,12)
   if(c.solar)c.lastPhase=-1
   Object.assign(c,{mode,pattern,offset,extended,plan:sharedPlan(pattern),dirty:true,list:readDevices(c.p,templates[i],radius(c))})
 }
 activate(c)
 if(entering){c.dirty=true;render(c,half())}
}

// Keep only section IDs for distant junctions. Parse a section once on approach.
const loaded=new Map()
function expand(id,d,p,r){
  if(loaded.has(id))return
  const [x,y,z]=id.slice(id.lastIndexOf(':')+1).split(',').map(v=>Number(v)*16)
  if(dist(p,{x:x+7.5,y:y+7.5,z:z+7.5})>(r+14)**2)return
  const page=readPage(id)
  loaded.set(id,{d,x,y,z})
  for(const n of Object.keys(page[1])){
    const pos={x:x+(n&15),y:y+(n>>8),z:z+((n>>4)&15)}
    if(boxes.has(key(d,pos)))continue
    const c={d,p:pos,paged:true,large:!!page[1][n][5],solar:!!page[1][n][6]}
    register(c)
    if(dist(p,pos)<=r*r){const stamp0=profileUntil>=0?Date.now():0;wake(c,page);if(stamp0)cost.wake+=Date.now()-stamp0;c.seen=epoch}
  }
}
function nearby(d,p,r){
  if(!batchLayout)scannedView=-1
  const x=Math.floor(p.x/128),z=Math.floor(p.z/128)
  for(let i=x-1;i<=x+1;i++)for(let j=z-1;j<=z+1;j++){
    const set=cells.get(cell(d,i,j))
    if(set&&p.y+r>=set.lo&&p.y-r<=set.hi)for(const c of set){
      if(typeof c==='string'){expand(c,d,p,r);continue}
      if((batchLayout&&c.seen===epoch)||dist(p,c.p)>r*r)continue
      const stamp1=profileUntil>=0?Date.now():0;wake(c);if(stamp1)cost.wake+=Date.now()-stamp1
      c.seen=epoch
    }
  }
} 
function saveItems(c,items,change){
 const selected=new Set(items)
 persist({...c,list:c.list.map(e=>selected.has(e)?{...e,...change}:e)})
 for(const e of items)Object.assign(e,change)
 c.dirty=true
 render(c,half())
}
function save(c,changes){
 persist({...c,...changes})
 Object.assign(c,changes,{paged:true})
 activate(c)
 c.dirty=true
 render(c,half())
}
// Only active signs are checked. Never remove another pack's shapes.
const screens=new Map(),playing=new Set()
function resumeCaption(e){
 const p=e.playback
 if(!p||p.done)return
 if(!e.panelView.audience?.length){
  if(playing.delete(e))p.remaining=Math.max(1,p.next-boardTick())
 }else if(!playing.has(e)){
  p.next=boardTick()+p.remaining
  playing.add(e)
 }
}
function moveBanner(e,p,now){
 const m=p.glide
 const left=p.next-now
 const hold=p.hold&&p.atEdge
 // Three positions per character. Keep pauses and final frames centered.
 let phase=0
 if(!p.done&&left>0&&left<=p.period){
  if(left<=p.period/3&&(p.loop||p.index<p.count-1))phase=-1
  else if(left>p.period*2/3&&!hold)phase=1
 }
 if(m.phase===phase)return
 const text=e.text[0],row=rowsByShape.get(text)
 const delta=phase*m.step
 const loc={...row.loc,x:m.x+delta*m.nz,z:m.z-delta*m.nx}
 text.setLocation(loc)
 for(const copy of row.copies)copy.setLocation(loc)
 row.loc=loc
 m.phase=phase
}

function advanceCaptions(now){
 for(const e of playing){
  const p=e.playback
  if(now<p.next){
   if(p.glide)try{moveBanner(e,p,now)}catch{vmSleep(e)}
   continue
  }
  const end=p.count-1
  let rows,steps=0
  // Skip intermediate writes, retaining endpoint pauses and one-shot playback.
  do{
   if(p.index===end&&!p.loop&&p.mode!==6){p.done=true;playing.delete(e);break}
   const restore=!p.loop&&p.mode===6&&p.index===end
   p.index=restore?end-1:(p.index+1)%p.count
   rows=p.chars?columnRows(p,p.index):captionFrame(p,p.index)
   p.next+=p.period+(p.parts?p.atEdge?p.hold:0:!p.index||p.index===(p.pauseAt??(p.mode===6?end-1:end))?p.hold:0)
   if(restore){p.done=true;playing.delete(e);break}
  }while(now>=p.next&&++steps<32)
  if(!rows){
   if(p.glide&&p.done)try{moveBanner(e,p,now)}catch{vmSleep(e)}
   continue
  }
  if(now>=p.next)p.next=now+p.period
  try{
   for(let i=0;i<rows.length;i++)if(rows[i]!==p.rows[i])writeRow(e.text[i],p.color+((p.paint?p.paint(rows[i],p.color):rows[i])||' '))
   if(p.glide)moveBanner(e,p,now)
   if(e.vm&&p.mode===6)vmLight(e,rows.some(Boolean))
   p.rows=rows
  }catch{if(e.vm)vmSleep(e);else{clearText(e);e.last=-1}}
 }
}
function clearText(e){
 if(e?.secondsView)clearSeconds(e)
 if(e?.clocks){stopClock(e);e.clocks=undefined}
 if(e?.animations){zoneBoards.delete(e);e.animations=undefined}
 if(e)clearLED(e)
 clearCaption(e)
}
function clearCaption(e){
 if(e?.steelSecond!==undefined)stopSteel(e)
 if(e?.gateClock)detachGateClock(e)
 if(!e?.text)return
 for(const text of e.text){
  clearCopies(text)
  try{text.remove()}catch{
  try{debugDrawer.removeShape(text)}catch(err){
   try{text.setText('')}catch{}
   console.warn('LD Signal text cleanup '+String(err))
  }
 }
 }
 playing.delete(e);e.playback=undefined
 screens.delete(e)
 e.panelView=undefined
 e.text=undefined
}
// Explicit line breaks take priority. Old one-line messages need no migration.
function captionRows(msg){
 const rows=msg.split('\n').map(t=>t.trim()).filter(Boolean)
 if(rows.length!==1)return rows
 const chars=Array.from(rows[0])
 if(chars.length<=6)return rows
 const i=Math.ceil(chars.length/2)
 return [chars.slice(0,i).join('').trim(),chars.slice(i).join('').trim()].filter(Boolean)
}
const columnCaptions=['行人禁止通行','','行人可以通行']
function columnRows(plan,i){
 const chars=plan.chars.slice(i,i+6)
 return Array.from({length:6},(_,j)=>chars[j]||'')
}
// DebugText faces north at zero yaw. Order matches directions, not player yaw.
const textYaw=[0,90,180,-90]
function orientText(text,face){
 text.useRotation=true
 text.rotation={x:0,y:face.yaw??textYaw[face],z:0}
 text.depthTest=true
 // Keep glyphs two-sided on all axes. audience() filters rear viewers.
 if("textBackfaceVisible" in text)text.textBackfaceVisible=true
 if("backfaceVisible" in text)text.backfaceVisible=false
 text.backgroundColorOverride={red:0,green:0,blue:0,alpha:0}
}
// Give each client a separate DebugText. Multi-recipient shapes can vanish on BDS.
const rowsByShape=new WeakMap()
function clearCopies(text){
 const row=rowsByShape.get(text)
 if(!row)return
 for(const copy of row.copies){
  try{debugDrawer.removeShape(copy)}catch{try{copy.setText('')}catch{}}
 }
 row.copies.length=0
}
function writeRow(text,line){
 const row=rowsByShape.get(text)
 text.setText(line)
 if(!row)return
 row.line=line
 for(const copy of row.copies)copy.setText(line)
}
function showRow(text,list){
 const row=rowsByShape.get(text)
 text.visibleTo=list.length>1?[list[0]]:list
 if(!row)return
 clearCopies(text)
 for(let i=1;i<list.length;i++){
  const copy=new DebugText(row.loc,row.line)
  orientText(copy,row.face)
  copy.scale=text.scale
  copy.defaultVisibleToAll=false
  copy.visibleTo=[list[i]]
  debugDrawer.addShape(copy,row.loc.dimension)
  row.copies.push(copy)
 }
}
// Existing EA atlas. All overlapping marks use the same face transform.
// addSignRow subtracts depth along the front normal. Smaller depth is closer to the viewer.
function boardGlyph(e,line,offset,dy,size,layer=0){
 const [x,z]=normals[e.face]
 addSignRow(e.d,e,e.face,x,z,.35-layer*.008,e.y+.5+dy+.107*size,size,line,true,offset)
}
function addLimit(e,limit,offset,span=Math.min(e.w,e.h)){
 const diameter=.84*span
 boardGlyph(e,'\ueab0',offset,0,diameter*ledScale)
 if(!limit){
  boardGlyph(e,'\uead2',offset,0,diameter*.72*ledScale*32/26,1)
  return
 }
 boardGlyph(e,'\uead3',offset,0,diameter*.78*ledScale*32/12,1)
 const [x,z]=normals[e.face],size=diameter*(String(limit).length===3?1.26:1.7)
 addSignRow(e.d,e,e.face,x,z,.334,e.y+.5+.096*size,size,'§0'+limit,false,offset)
}
function laneIcon(e,a,offset,span){
 const size=.92*ledScale*span
 if(a===1){
  const [x,z]=normals[e.face],scale=span*3.18
  addSignRow(e.d,e,e.face,x,z,.35,e.y+.5+.096*scale,scale,'§c§lX',false,offset)
 }else if(a===8)boardGlyph(e,'\uecb5',offset,0,size/4)
 else if(a===7)addLimit(e,null,offset,span)
 else if(a===4||a===5){
  const [x,z]=normals[e.face],scale=span*(a===4?3.25:1.36)
  addSignRow(e.d,e,e.face,x,z,.35,e.y+.5+.096*scale,scale,a===4?'§e§l↓':'§f§lBUS',false,offset)
 }else if(a!==6)boardGlyph(e,['\ueadc','','\ueadd','\ueade'][a],offset,0,size)
}
// Use unlit panels behind lane symbols, including in PBR and RTX.
const laneTint=[0,0,0,0,0,0,0,1,0]
function tintBands(e,vertical,pick){
 const n=vertical?e.h:e.w
 let band=''
 for(let i=0;i<n;i++)band+=pick((i+.5)/n)
 e.tint=(vertical?'v':'h')+band
}
function tileGlow(e,pos,value){
 if(value===13||!value||!e.tint)return value
 const j=e.tint[0]==='v'?e.h-1-(pos.y-e.p.y):
  e.face===0||e.face===3?e.w-1-(pos[e.k]-e.p[e.k]):pos[e.k]-e.p[e.k]
 const hue=Number(e.tint[j+1])
 return hue?hue+(value>6?6:0):0
}
function addSignRow(d,e,face,x,z,depth,y,scale,line,icon=false,offset=0){
   const shift=offset+(icon?-.025:.012)*scale
   const loc={dimension:d,x:e.x+.5-x*depth+z*shift,y,z:e.z+.5-z*depth-x*shift}
   const text=new DebugText(loc,line)
   rowsByShape.set(text,{loc,line,face,copies:[]})
   orientText(text,face)
   text.scale=scale
   e.text.push(text)
   text.defaultVisibleToAll=false
   debugDrawer.addShape(text,d)
}
function drawText(d,b,e,n){
 if(!n){clearText(e);return}
 const prefs=e.panelSettings??=settingsAt(d,e)
 const column=e.kind===16
 const msg=(prefs.captions??(column?columnCaptions:captions))[n-1]?.replace(/\u3000/g,' ')
 if(!msg){clearText(e);return}
 const opt=prefs.motion?.[n-1]
 const chars=column?Array.from(msg):null
 const scrolling=column&&prefs.scroll
 if(scrolling&&chars.length<=6)chars.push(...Array(6-chars.length).fill(' '),' ',...chars)
 const plan=column?(scrolling?{chars,period:[15,10,5][prefs.speed??1],count:chars.length-5,hold:10,loop:true}:null):opt?.[0]?captionPlan(msg,opt):null
 const rows=column?(plan?columnRows(plan,0):chars.slice(0,6)):plan?captionFrame(plan,0):captionRows(msg)
 if(!rows.length){clearText(e);return}
 const color=['','§c','§e','§a'][n]
 const longest=plan?6:Math.max(...rows.map(t=>Array.from(t).length))
 const sections=column?e.sections||0:0
 const scale=column?(sections>1?Math.min(1.85,(sections+5/16)*.50):sections?.68:.50):Math.min(rows.length===2?1.31:1.65,6.42/longest)
 const old=e.playback
 // Retire all six rows and viewer copies together on a column aspect change.
 if(column&&e.text&&e.captionColor!==n||e.text?.length!==rows.length||!!old!==!!plan||!plan&&e.panelScale!==scale)clearCaption(e)
 playing.delete(e)
 e.panelScale=scale
 e.playback=plan?Object.assign(plan,{index:0,remaining:plan.period+plan.hold,color,rows}):undefined
 if(!e.text){
  const face=Math.max(0,directions.indexOf(b.permutation.getState('minecraft:cardinal_direction')))
  const [x,z]=normals[face]
  e.text=[]
  screens.set(e,d)
  const depth=column?-.15:.522
  e.panelView={face,depth,range:Infinity,parts:e.text}
  // DebugText anchors above the visual centre of its glyphs. Calibrated from
  // the 1-block panel: 82 px of vertical drift at 735 px/block and scale 7/6.
  const center=sections?(5/16-sections)/2:.5
  const pitch=sections?(sections+5/16)/6:.15
  for(const [i,row] of rows.entries()){
   // Each row shares the same optical centre, including asymmetric 4+3 captions.
   const y=e.y+center+.096*scale+(rows.length-1-2*i)*(column?pitch/2:.188)
   addSignRow(d,e,face,x,z,depth,y,scale,color+(row||' '))
  }
  setAudience(d,e,e.panelView)
 }else{
  for(const [i,text] of e.text.entries()){
   writeRow(text,color+(rows[i]||' '))
   text.scale=scale
   for(const copy of rowsByShape.get(text).copies)copy.scale=scale
  }
 }
 if(plan)resumeCaption(e)
}
// Join the contiguous bases on placement, wake or rotation, never per second.
function columnPair(d,p,head){
 let count=0
 const min=d.heightRange?.min??-64
 for(let y=p.y-1;y>=min;y--){
  const base=d.getBlock({x:p.x,y,z:p.z})
  if(base?.typeId!=='lds:ped_base')break
  count++
  const a=base.permutation
  let next=a
  if(!!a.getState('lds:panel')!==!!head)next=a.withState('lds:panel',!!head)
  const dir=head?.permutation.getState(vmDir)
  if(dir&&a.getState(vmDir)!==dir)next=next.withState(vmDir,dir)
  if(next!==a)base.setPermutation(next)
 }
 const tall=count>0
 if(head&&!!head.permutation.getState('lds:tall')!==tall)
  head.setPermutation(head.permutation.withState('lds:tall',tall))
 return count
}
function baseChanged(d,p){
 const pos={x:p.x,y:p.y+1,z:p.z}
 const max=d.heightRange?.max??320
 let head
 while(pos.y<max){
  head=d.getBlock(pos)
  if(head?.typeId!=='lds:ped_base')break
  pos.y++
 }
 if(head?.typeId!==kinds[16])return
 columnPair(d,pos,head)
 const c=ownerAt(d,pos),e=deviceAt(c,pos)
 if(e?.kind===16){
  clearText(e);forgetAspect(e);c.dirty=true;render(c,half())
 }
}
function paint(d,e,n){
 if(e.len)return paintRun(d,e,n)
 if(e.kind===10)return
 if(!n)clearLED(e)
 // The after-break event already sees air. Removing a label must never depend on the block.
 if(e.kind===9&&!n){clearText(e);e.last=0;e.retry=false;return}
 if(e.last===n&&!(e.kind===9&&n&&!e.text&&!e.blankCaption))return
 // Slanted vehicle heads store only the aspect. Still update the logical
 // countdown, but do not read the block until its visible aspect changes.
 if(e.diagonal&&e.kind!==5&&e.kind!==11&&e.last>=0&&!e.retry&&eightWayAspect(e.last)===eightWayAspect(n)){
  e.last=n;return
 }
 try{
  const b=d.getBlock(e)
  if(!b||b.typeId!==kinds[e.kind]){clearText(e);e.last=-1;e.retry=true;return}
  if(e.kind===9){drawText(d,b,e,n);e.blankCaption=!e.text;e.last=n;e.retry=false;return}
  if(e.kind===16&&(e.last===-1||e.sections===undefined))e.sections=columnPair(d,e,b)
  const original=b.permutation
  e.face=directions.indexOf(original.getState('minecraft:cardinal_direction'))
  let a=original
  const simple=e.kind===5||e.kind===11
  e.diagonal=isSlanted(original,e.kind)
  const state=simple?null:e.diagonal?[1,eightWayAspect(n),10]:encoding[n]
  const s=simple?n:e.kind===16?Math.floor(n/160):state[0]
  // A blinking column hides the glyph. With the lamp off only 1–3 remain visible.
  // Keep the logical aspect for the caption and LED overlay.
  const stored=e.kind===16&&s===4?0:s
  if(a.getState('lds:s')!==stored)a=a.withState('lds:s',stored)
  if(!simple){
   const t=e.kind===16?Math.floor(n%160/10):state[1],u=e.kind===16?n%10:state[2]
   if(a.getState('lds:t')!==t)a=a.withState('lds:t',t)
   if(a.getState('lds:u')!==u)a=a.withState('lds:u',u)
  }
  if(a!==original)b.setPermutation(a)
  if(e.kind===16){
   const color=!s?0:s===1?1:3
   if(e.captionColor!==color||color&&!e.text&&!e.blank){
    drawText(d,b,e,color)
    e.captionColor=color;e.blank=!!color&&!e.text
   }
  }
  e.last=n;e.retry=false
 }catch(err){
  clearText(e);e.last=-1
  e.retry=true
  if(!String(err).toLowerCase().includes('unloaded')&&!e.warned){
   console.warn('LD Signal '+String(err));e.warned=true
  }
 }
}
const encoding=Array.from({length:328},(_,i)=>states(i))
// Night overlays share the fixed, depth-tested DebugText path used by signs.
// One retained shape per visible lens or complete number. Only changes are sent.
let viewers=[],ledWarning=false
const ledHosts=new Set()
// Bounded tile cache for interleaved cabinets. Refill lazily after movement.
// Bucket entries hold viewer records, never copies of player locations.
const tiles=new Array(64)
let viewRevision=0,tileRevision=0
function viewerCandidates(d,p){
 if(viewers.length<4)return viewers
 const x=p.x>>7,z=p.z>>7,index=(x+z*31)&63
 const tile=tiles[index]??={list:[]}
 if(tile.rev===tileRevision&&tile.x===x&&tile.z===z&&tile.d===d.id)return tile.list
 tile.rev=tileRevision;tile.x=x;tile.z=z;tile.d=d.id
 // A 128-block tile plus the 48-block lens radius and half a viewer chunk.
 const cx=x*128+64,cz=z*128+64,list=tile.list
 list.length=0
 for(const v of viewers)if(v.d===d.id&&Math.abs((v.p.x>>4)*16+8-cx)<=120&&Math.abs((v.p.z>>4)*16+8-cz)<=120)list.push(v)
 return list
}
function nearLED(d,p,r=48){
 const list=r<=48?viewerCandidates(d,p):viewers
 for(let i=0;i<list.length;i++){
  const v=list[i]
  if(v.d===d.id&&dist(p,v.p)<=r*r)return true
 }
 return false
}
function dropLED(host,k){
 const slot=host.faces?k:k===0?'lamp':'number'
 const part=host[slot]
 if(!part)return
 clearCopies(part.text);try{part.text.remove()}catch{try{debugDrawer.removeShape(part.text)}catch{}}
 host[slot]=undefined
}
// Only first creation of a redundant countdown, never the physical signal.
const extras=new Map(),cost={schedule:0,jitter:0,prev:0,prevT:0,wake:0,index:0,phase:0,paint:0,text:0,view:0,drop:0,cancel:0,retry:0,age:0,stale:0,error:'无'}
function cancelDigit(e){
 if(!extras.size)return
 const job=extras.get(e)
 if(!job)return
 extras.delete(e)
 cost.age=Math.max(cost.age,system.currentTick-job.at)
 cost.cancel++
 if(e.led)repairLED=e.led.retryDigit=true
}
function queueDigit(e,h,n){
 if(extras.size>=128&&!extras.has(e)){cost.drop++;repairLED=h.retryDigit=true;return}
 if(h.retryDigit)cost.retry++
 h.retryDigit=false
 extras.set(e,{h,n,c:h.box,mode:h.box.mode,gen:h.box.rev,face:e.face,at:extras.get(e)?.at??system.currentTick})
}
let profileUntil=-1,audienceDirty=false
const sampling=new Set()
function sampleBox(p,c){
 if(sampling.has(p.id))return p.sendMessage('正在采样，请等待本次结果。')
 if(!sampling.size){cost.jitter=cost.prev=0}
 const id=p.id,base={...cost},start=system.currentTick,started=Date.now()
 sampling.add(id)
 profileUntil=start+200
 system.runTimeout(()=>{
  sampling.delete(id)
  if(!sampling.size)profileUntil=-1
  if(!p.isValid||!p.hasTag('ldsignal.edit'))return
  const elapsed=Math.max(1,Date.now()-started)
  const delta=k=>cost[k]-base[k]
  const phase=live.has(c)&&c.frames?c.frames.join('/'):'未激活'
  p.sendMessage('控制箱 '+[c.p.x,c.p.y,c.p.z].join(',')+' · '+modes[c.mode]+' · 相位 '+phase+
   ' · 活动 '+live.size+' · 排队 '+extras.size+'\n采样 '+elapsed+' ms · TPS '+((system.currentTick-start)*1000/elapsed).toFixed(2)+' · 最大秒差 '+cost.jitter+' ms · 调度 '+delta('schedule')+' ms · 索引 '+delta('index')+
   '（含唤醒 '+delta('wake')+'）· 相位 '+delta('phase')+' · 绘制 '+delta('paint')+
   ' · 字形 '+delta('text')+' · 观看者 '+delta('view')+'。绘制含内部操作，嵌套计时不可相加。'+
   '\n丢弃 '+delta('drop')+' · 取消 '+delta('cancel')+' · 重试 '+delta('retry')+' · 过期写入 '+delta('stale')+ (cost.error===base.error?'':' · 新错误 '+cost.error))
 },200)
}
function drainDigits(){
 if(!extras.size)return
 const start=Date.now()
 let count=0
 const snapshots=new Map()
 for(const [e,j] of extras){
  if(count++>=8||Date.now()-start>=2)break
  extras.delete(e)
  const {h,n,c,mode,gen,face}=j
  cost.age=Math.max(cost.age,system.currentTick-j.at)
  try{
   if(!live.has(c)||c.rev!==gen||c.mode!==mode||e.led!==h||h.value!==n||face!==e.face||
      c.d!==h.d||!c.list.includes(e)){
     cost.cancel++;if(e.led===h)repairLED=h.retryDigit=true;continue
   }
   // Reuse the normal face, distance and RTX rules, with live positions.
   const now=[]
   for(const player of h.digits){
    try{
     if(player.isValid===false||player.dimension.id!==h.d.id)continue
     let view=snapshots.get(player)
     if(!view){
      const p=player.location,mode=player.graphicsMode,rtx=mode==='RayTraced'
      view={player,d:h.d.id,p,rtx,deferred:mode==='Deferred',eye:rtx?player.getHeadLocation?.()??p:p}
      snapshots.set(player,view)
     }
     now.push(view)
    }catch{}
   }
   const previous=h.digits
   audience(h.d,e,face,ledDepth(e,false),2304,h.audience,h,now)
   if(previous!==h.digits)audienceDirty=true
   if(!h.digits.length){cost.cancel++;repairLED=h.retryDigit=true;continue}
   drawLED(h,e,n,true)
   if(h.number&&(e.led!==h||h.value!==n||c.rev!==gen||c.mode!==mode)){
    cost.stale++;dropLED(h,1);repairLED=h.retryDigit=true
   }
  }catch(err){repairLED=h.retryDigit=true;cost.error=String(err)}
 }
}
function clearLED(e){
 if(extras.size)cancelDigit(e)
 const host=e.led
 if(!host)return
 if(host.faces){for(let i=0;i<host.length;i++)dropLED(host,i)}
 else{dropLED(host,0);dropLED(host,1)}
 e.led=undefined;ledHosts.delete(e)
}
const nobody=[]
// An array replaces the per-device Map. One audience per emitting face.
function ledDepth(e,solar){
 return solar?-.167:e.kind===16?-.147:.54
}
function syncFace(d,e,host,face,solar){
 const slot=solar?face:0
 const prev=solar?host.faces[slot]:host.audience
 const small=!solar&&e.kind!==5&&e.kind!==6&&e.kind!==11
 const oldDigits=host.digits
 const list=audience(d,e,face,ledDepth(e,solar),solar?1024:2304,prev,small?host:null)
 if(list===prev&&oldDigits===host.digits)return false
 if(oldDigits!==host.digits&&!host.digits?.length)cancelDigit(e)
 if(solar)host.faces[slot]=list
 else host.audience=list
 const start=slot*3,end=start+(solar?3:2)
 for(let k=start;k<end;k++){
  const part=solar?host[k]:k===0?host.lamp:host.number
  if(!part)continue
  const digit=small&&k===1
  const target=digit?host.digits:list
  if(target===(digit?oldDigits:prev))continue
  if(!target.length)dropLED(host,k)
  else showRow(part.text,target)
 }
 return (!prev?.length&&list.length>0)||(small&&!oldDigits?.length&&host.digits.length>0)
}
function makeHost(d,e,solar){
 const host=solar?[]:{d,type:kinds[e.kind],face:undefined,box:undefined,value:undefined,
  audience:undefined,digits:undefined,retryDigit:false,lamp:undefined,number:undefined}
 if(solar){host.d=d;host.type=solarId;host.faces=[]}
 e.led=host;ledHosts.add(e)
 return host
}
// Test against the actual emitting plane, not the block centre. The pole
// mount is behind the anchor, while each solar lens projects outwards.
function setAudience(d,e,view,verified){
 const list=verified??audience(d,e,view.face,view.depth,view.range,view.audience)
 if(list===view.audience)return
 if(e.guide){
  // Keep hidden until the scheduler has resolved the current source values.
  if(list.length&&e.pausedAt!==undefined&&!verified){guideQueue.add(e);return}
  if(!list.length&&e.pausedAt===undefined){
   e.pausedAt=boardTick()
   unwatchGuide(e)
  }
  if(e.animations){
   if(list.length)zoneBoards.add(e)
   else zoneBoards.delete(e)
  }
 }
 if(e.clocks){
  if(list.length){
   refreshClock(e,Date.now())
   const signs=e.clocks.some(c=>c.seconds)?secondSigns:minuteSigns
   signs.add(e)
  }else stopClock(e)
 }
 for(const text of view.parts)showRow(text,list)
 view.audience=list
 if(e.playback)resumeCaption(e)
}
// One centre-line probe per RTX viewer and sign, never per glyph or lamp.
function blockedPanel(d,e,v,x,z,depth){
 const eye=v.eye
 const dx=e.x+.5-x*depth-eye.x,dy=e.y+.5-eye.y,dz=e.z+.5-z*depth-eye.z
 const length=Math.sqrt(dx*dx+dy*dy+dz*dz)
 if(length<.2||length>64)return false
 try{
  const hit=d.getBlockFromRay(eye,{x:dx/length,y:dy/length,z:dz/length},
   {maxDistance:length-.08,includePassableBlocks:true,includeLiquidBlocks:false})
  if(!hit)return false
  const b=hit.block
  if(e.vm&&b.typeId===vmType&&vmContains(e,b.location??b))return false
  return (b.x!==e.x||b.y!==e.y||b.z!==e.z)&&(b.typeId.startsWith('lds:')||b.isSolid===true)
 }catch{return false}
}
function audience(d,e,face,depth,range,prev,small,current,required=false){
 const [x,z]=face.normal??normals[face]
 const old=small?.digits
 let i=0,next,j=0,digits
 const list=current??(range<=2304?viewerCandidates(d,e):viewers)
 if(e.vm)e.inRange=false
 for(let k=0;k<list.length;k++){
  const v=list[k]
  // RTX uses native lamps and digits. Infinite-range rows carry panel content.
  if(v.d!==d.id||(range!==Infinity&&(v.rtx||v.deferred&&!required)))continue
  const r2=dist(e,v.p)
  if(r2>range||range===Infinity&&r2>128*128)continue
  if(e.vm)e.inRange=true
  const dx=v.p.x-e.x-.5,dz=v.p.z-e.z-.5
  const front=dx*x+dz*z+depth
  if(front<=.025)continue
  // Reject only panels wholly behind the horizontal view. Keep a margin
  // for camera offset, very close players and small changes in yaw.
  if(e.vm&&v.look&&dx*v.look.x+dz*v.look.z>2+e.w*.5*Math.abs(z*v.look.x-x*v.look.z))continue
  // Keep the physical model at oblique angles where RTX draws overlays over the visor.
  const panel=range===Infinity,side=Math.abs(dx*z-dz*x)
  if(v.rtx){
   const rise=v.eye.y-e.y-(depth<0?1.36:.5)
   const hood=depth>0&&!e.vm
   if(front<(hood?.82:.55)*side||rise>(hood?.32:.56)*front||rise < -1.1*front)continue
   if(panel&&blockedPanel(d,e,v,x,z,depth))continue
  }else if(!panel&&front<.18*side)continue
  // Shared immutable-by-convention audience for an isolated viewer.
  if(!current&&list.length===1){
   const only=v.only??=[v.player]
   if(small)small.digits=r2<=576||r2<=676&&old?.includes(v.player)?only:nobody
   return only
  }
  // Enter at 24 blocks, exit at 26. Reuse the face's distance calculation.
  if(small&&(r2<=576||(r2<=676&&old?.includes(v.player)))){
   if(!digits&&old?.[j]!==v.player)digits=old?old.slice(0,j):[]
   if(digits)digits.push(v.player)
   j++
  }
  if(!next&&prev?.[i]!==v.player)next=prev?prev.slice(0,i):[]
  if(next)next.push(v.player)
  i++
 }
 if(small)small.digits=!j?nobody:digits??(old.length===j?old:old.slice(0,j))
 if(!i)return nobody
 if(!next&&prev?.length===i)return prev
 return next??prev.slice(0,i)
}
function refreshFaces(players,verify=false){
 let regroup=players.length!==viewers.length
 // Restrict movement-only refreshes to the union of old and new viewer
 // bounds. Replacements, exits and queued glyph repairs require a full pass.
 let full=audienceDirty||regroup,movedDim,minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity
 let turned=false,changed=full
 audienceDirty=false
 for(let i=0;i<players.length;i++){
  const player=players[i],p=player.location,d=player.dimension.id,v=viewers[i]
  let eye=p,rtx=false,deferred=false
  try{const mode=player.graphicsMode;deferred=mode==='Deferred';rtx=mode==='RayTraced';if(rtx)eye=player.getHeadLocation?.()??p}catch{}
  let look=v?.look
  if(vmCells.size){
   let next
   try{next=player.getViewDirection?.()}catch{}
   if(Boolean(next)!==Boolean(look)||next&&(Math.abs(next.x-look.x)>.035||Math.abs(next.z-look.z)>.035)){
    look=next;turned=true
    if(v)v.look=look
   }
  }
  if(v&&v.player===player&&v.d===d&&v.p.x===p.x&&v.p.z===p.z&&v.p.y===p.y&&v.eye.y===eye.y&&v.rtx===rtx&&v.deferred===deferred)continue
  if(!v||v.player!==player||v.d!==d||(movedDim!==undefined&&movedDim!==d))full=true
  if(!full){
   movedDim=d
   minX=Math.min(minX,v.p.x,p.x);maxX=Math.max(maxX,v.p.x,p.x)
   minZ=Math.min(minZ,v.p.z,p.z);maxZ=Math.max(maxZ,v.p.z,p.z)
  }
  if(!v||v.d!==d||(v.p.x>>4)!==(p.x>>4)||(v.p.z>>4)!==(p.z>>4))regroup=true
  if(v){if(v.player!==player)v.only=undefined;v.player=player;v.p=p;v.d=d;v.eye=eye;v.rtx=rtx;v.deferred=deferred}
  else viewers[i]={player,p,d,eye,rtx,deferred,look}
  changed=true
 }
 if(!changed){
  if(verify&&occlusionDirty){occlusionDirty=false;refreshPanels(false)}
  else if(turned)refreshPanels(true)
  return
 }
 viewRevision++
 if(regroup)tileRevision++
 if(players.length<viewers.length)tiles.fill(undefined)
 viewers.length=players.length
 for(const e of ledHosts){
  const host=e.led
  if(!full&&(host.d.id!==movedDim||e.x<minX-49||e.x>maxX+49||e.z<minZ-49||e.z>maxZ+49))continue
  try{
   if(host.faces){
    for(let i=0;i<4;i++)if(syncFace(host.d,e,host,i,true))solarFace(host,e,i)
   }else if(syncFace(host.d,e,host,host.face,false))drawLED(host,e,host.value)
  }catch(err){ledError(e,err)}
 }
 if(full||turned||verify)refreshPanels(false)
 else refreshPanels(false,movedDim,minX-129,maxX+129,minZ-129,maxZ+129)
}
function refreshPanels(turnOnly,dim,x0,x1,z0,z1){
 for(const [e,d] of screens){
  if(dim!==undefined&&(d.id!==dim||e.x<x0||e.x>x1||e.z<z0||e.z>z1))continue
  if(turnOnly&&!e.vm)continue
  try{
   setAudience(d,e,e.panelView)
   if(!turnOnly&&e.vm&&!e.inRange&&vmLive.has(e))vmSleep(e)
  }catch{if(e.vm)vmSleep(e);else{clearText(e);e.last=-1}}
 }
}
let ledRevision=-1,repairLED=false,occlusionDirty=false
function updateViewers(players,verify=false){
 refreshFaces(players,verify)
 if(verify&&ledRevision===viewRevision&&!repairLED)return
 ledRevision=viewRevision;repairLED=false
 for(const e of ledHosts){
  const host=e.led
  let keep=false
  try{keep=nearLED(host.d,e,host.faces?32:48)&&(verify||host.d.getBlock(e)?.typeId===host.type)}catch{}
  if(!keep)clearLED(e)
  else if(host.retryDigit&&host.digits?.length&&!host.number&&host.box?.list?.includes(e))drawLED(host,e,host.value)
  if(host.retryDigit)repairLED=true
 }
}
// EA/EB glyphs occupy 246 px at scale 2.1 with a 135 px/block projection.
// Keep the measured glyph advance separate from ordinary CJK screen text.
const ledScale=135*2.1/246
function glyph(host,e,slot,face,h,code,width,solar=false){
 const d=host.d,scale=width*ledScale
 if(!code){dropLED(host,slot);return}
 const field=solar?slot:slot===0?'lamp':'number'
 const prev=host[field]
 if(prev&&prev.face===face&&prev.h===h&&prev.scale===scale){
  if(prev.code!==code){writeRow(prev.text,String.fromCharCode(code));prev.code=code}
  return
 }
 if(prev)dropLED(host,slot)
 const [x,z]=normals[face],depth=ledDepth(e,solar)
 const loc={dimension:d,x:e.x+.5-depth*x-z*.025*scale,
  y:e.y+.5+h+.107*scale,z:e.z+.5-depth*z+x*.025*scale}
 const stamp6=profileUntil>=0?Date.now():0;const text=new DebugText(loc,String.fromCharCode(code));if(stamp6)cost.text+=Date.now()-stamp6
 orientText(text,face)
 text.scale=scale
 const part={text,face,h,scale,code}
 text.defaultVisibleToAll=false
 rowsByShape.set(text,{loc,line:String.fromCharCode(code),face,copies:[]})
 showRow(text,solar?host.faces[face]:slot===1?(host.digits??host.audience):host.audience)
 debugDrawer.addShape(text,d)
 host[field]=part
}
function ledError(e,err){
 cost.error=String(err)
 clearLED(e)
 if(!ledWarning){console.warn('LD Signal LED '+String(err));ledWarning=true}
}
function illuminate(d,e,n,box){
 if(e.kind===9||e.kind>=12&&e.kind!==16)return
 if(e.led&&e.led.value===n&&!e.led.retryDigit&&e.led.face===e.face&&!e.diagonal)return
 if(e.diagonal||!n||!normals[e.face]||!nearLED(d,e)){clearLED(e);return}
 try{
  let host=e.led
  if(!host||host.face!==e.face){
   if(host)clearLED(e)
   host=makeHost(d,e,false)
   host.box=box;host.face=e.face
   syncFace(d,e,host,e.face,false)
  }else if(host.retryDigit&&!host.digits?.length){
   syncFace(d,e,host,e.face,false)
  }else if(host.value===n&&!host.retryDigit)return
  host.value=n
  if(host.audience.length)drawLED(host,e,n)
 }catch(err){ledError(e,err)}
}
function drawLED(host,e,n,ready=false){
  if(e.kind===16){
   const aspect=Math.floor(n/160),seconds=n%160,tall=e.sections>0
   glyph(host,e,0,e.face,(tall?19:21.9)/16-.5,aspect===4?0:0xead7+aspect,(tall?8:3.4)/16)
   if(host.digits?.length)glyph(host,e,1,e.face,(tall?10:18)/16-.5,seconds?(aspect===1?0xea00:0xeb00)+seconds:0,4.48*(tall?1.65:.6)/16)
   return
  }
  if(e.kind===11){
   glyph(host,e,0,e.face,n===1?.5859375:n===2?0:-.5859375,0xead1+n,.525)
   return
  }
  if(e.kind===5){
   const style=n===1?5:n===2?6:9
   glyph(host,e,0,e.face,n===1?.30625:-.30625,0xeab0+style*3+(n===1?0:2),.56)
   return
  }
  const color=n===320||n>=325?1:n<=159||n===319?0:2
  const num=n>=325?n-324:n>=322?n-321:n>=319?0:n>=160?n-159:n
  const base=color===1?0xeaa0:color===2?0xeb00:0xea00
  if(e.kind!==6)glyph(host,e,0,e.face,(1-color)*.5859375,n<=321?0xeab0+3*e.kind+color:0,.525)
  if(!ready&&host.box&&e.kind!==6&&host.digits.length&&num&&!host.number)return queueDigit(e,host,n)
  cancelDigit(e);host.retryDigit=false
  if(e.kind===6||host.digits.length)glyph(host,e,1,e.face,0,num?base+num:0,e.kind===6?1.2458:.5355)
}
// A companion number only where the native lens cannot draw the current value.
// No polling: update from the active cabinet frame, dispose on sleep or unknown duration.
const slopedFaces=axes=>axes.map(([x,z],i)=>{
 const [u,v]=axes[(i+1)%4]
 return {normal:[(x+u)*Math.SQRT1_2,(z+v)*Math.SQRT1_2],yaw:[45,135,-135,-45][i]}
})
function clearSeconds(e){
 const row=e?.secondsView
 if(!row)return
 clearCaption(row)
 row.owner.delete(e)
 e.secondsView=undefined
}
function clearBoxSeconds(c){
 if(c.secondsViews)for(const e of c.secondsViews)clearSeconds(e)
}
function showSeconds(c,e,code,long,solar=false){
 if(e.kind===5||code===320||(code>=325&&e.kind!==6)||!e.show||e.retry||!viewers.length||!normals[e.face]||c.mode||(!code&&!long))return clearSeconds(e)
 const amber=code>=325,green=code>=160&&code<=318||code>=322&&code<=324
 const n=amber?code-324:green?code-(code>321?321:159):code<=159?code:long
 if(!n||n>9&&e.single||n>99&&!c.extended||
    e.kind===6&&(amber?e.timerFilter>0&&e.timerFilter!==4:e.timerFilter>1&&e.timerFilter!==(green?3:2)))return clearSeconds(e)
 try{
  const face=e.diagonal?slopedNormals[e.face]:e.face
  const [x,z]=face.normal??normals[face]
  // The angled model pivots about z=15.375, not the block centre.
  const pivot=e.diagonal?7.375/16:0
  const depth=solar?-.19:e.kind===16?-.17:.531-pivot
  const side=solar?.35:0
  const [u,v]=normals[e.face]
  let row=e.secondsView
  const h=solar?e.height:e.kind===11?-1.13:e.kind===16?(e.sections>0?10:18)/16-.5:amber&&e.kind!==6?-.01:0
  const atlas=n<=99
  const size=(solar?.34:e.kind===6?1.12:e.kind===16?.32:.50)*(atlas?ledScale:n>=1000?.65:.85)
  const offset=side+(amber&&!solar&&e.kind!==11?.65:0)
  if(row&&(row.face!==face||row.h!==h||row.offset!==offset||row.size!==size))clearSeconds(e)
  row=e.secondsView
  const anchor=row??{x:e.x-u*pivot+z*offset,y:e.y,z:e.z-v*pivot-x*offset}
  const list=audience(c.d,anchor,face,depth,solar?1024:2304,row?.audience,null,undefined,true)
  if(!list.length)return clearSeconds(e)
  const value=atlas?String.fromCharCode((amber?0xeaa0:green?0xeb00:0xea00)+n):(green?'§a':'§c')+n
  if(!row){
   row=e.secondsView=Object.assign(anchor,{face,h,size,offset,text:[],owner:c.secondsViews??=new Set()})
   row.owner.add(e)
   addSignRow(c.d,row,face,x,z,depth,e.y+.5+h+.107*size,size,value,atlas)
  }else if(row.value!==value)writeRow(row.text[0],value)
  if(row.audience!==list)showRow(row.text[0],list)
  row.audience=list;row.value=value
 }catch(err){clearSeconds(e);cost.error=String(err)}
}
function companion(c,e,code,long){
 if(e.diagonal||e.kind===5||e.kind===11||code>=325&&e.kind!==6||long&&code===319||code>=100&&code<=159||code>=259&&code<=318)
  showSeconds(c,e,code,long)
 else if(e.secondsView)clearSeconds(e)
}
function solarSeconds(c,arr){
 if(c.mode||c.retry||!nearLED(c.d,c.p,32))return clearBoxSeconds(c)
 const items=c.solarDigits??=Array.from({length:8},(_,i)=>({
  x:c.p.x,y:c.p.y,z:c.p.z,face:i>>1,height:(i%2?26.04:21.8)/16-.5,show:true
 }))
 for(let i=0;i<8;i++){
  const group=(i>>1)%2*4+i%2
  showSeconds(c,items[i],arr[group],c.longRed?.[group],true)
 }
}
function renderSolar(c,t,arr){
 const phase=c.mode===3?1:c.mode===2?0:c.mode===1?(t%2?1:2):solarPhase(arr)
 c.flash=arr[0]>=160&&arr[0]<=162||arr[1]>=160&&arr[1]<=162||
         arr[4]>=160&&arr[4]<=162||arr[5]>=160&&arr[5]<=162
 if(phase!==c.lastPhase){
  try{
   const b=c.d.getBlock(c.p)
   if(b?.typeId!==solarId){c.retry=true;return}
   if(b.permutation.getState('lds:phase')!==phase)b.setPermutation(b.permutation.withState('lds:phase',phase))
   c.lastPhase=phase
  }catch{c.retry=true;return}
 }
 const p=c.p
 if(phase===1||!nearLED(c.d,p,32)){clearLED(p);return}
 try{
  let host=p.led
  if(host?.value===phase)return
  if(!host){
   host=makeHost(c.d,p,true)
   for(let i=0;i<4;i++)syncFace(c.d,p,host,i,true)
  }
  host.value=phase
  for(let i=0;i<4;i++)if(host.faces[i].length)solarFace(host,p,i)
 }catch(err){ledError(p,err)}
}
function solarFace(host,p,i){
 const phase=host.value
 for(let j=0;j<3;j++){
  const start=3+6*(i%2)+(j===0?3:0)
  const color=phase===2||phase===start+2?1:phase===start?2:0
  const code=phase===start+1?0:0xeab0+(j+1)*3+color
  glyph(host,p,i*3+j,i,(26.04-j*4.24)/16-.5,code,3.88/16,true)
 }
}
// Only junctions with buttons allocate transient request state. Never advance a vehicle phase.

// Transient state belongs to one active box. No button owns a timer.
function clearWalk(c){
 if(c.markers){
  for(const mark of c.markers.values())try{mark.remove()}catch{try{debugDrawer.removeShape(mark)}catch{}}
  c.markers=undefined
 }
 c.demand=undefined
}
function crossingHeads(c,plan,check=false){
 let car=false,ped=false,button=false
 for(const e of c.list){
  if(e.group!==plan.car&&e.group!==plan.walk)continue
  if(check){
   try{if(c.d.getBlock(e)?.typeId!==kinds[e.kind])continue}catch{continue}
  }
  if(e.group===plan.car&&[0,2,11].includes(e.kind))car=true
  if(e.group===plan.walk){
   if(e.kind===5||e.kind===16)ped=true
   if(e.kind===10&&e.show)button=true
  }
 }
 return !car?'请连接'+labels[plan.car]+'灯。':!ped?'请连接'+labels[plan.walk]+'灯。':!button?'请启用'+labels[plan.walk]+'控制钮。':''
}
function walkFeedback(c,t){
 const a=c.demand,plan=c.plan
 if(!a||!(plan.flags&4))return
 const active=a.step===3,waiting=a.initial?a.queued!==undefined:a.step<3&&a.requested
 if(!active&&!waiting){
  if(c.markers){const keep=c.demand;clearWalk(c);c.demand=keep}
  return
 }
 const left=(a.queued??a.end)-Math.floor(t/2)+(a.step===0||a.initial?plan.yellow+plan.red:a.step===1?plan.red:0)
 const text=(active?'§a● 绿灯':left<=3&&t%2?'§6○ 请等待':'§e● 已申请')+((plan.flags&16)?' '+left+' 秒':'')
 const markers=c.markers??=new Map()
 for(const e of c.list){
  if(e.kind!==10||!e.show||e.group!==plan.walk)continue
  const audience=[]
  for(const {player} of viewerCandidates(c.d,e)){
   if(player.isValid&&player.dimension.id===c.d.id&&dist(player.location,e)<=144)audience.push(player)
  }
  let mark=markers.get(e)
  if(!audience.length||c.d.getBlock(e)?.typeId!==kinds[10]){
   if(mark){mark.remove();markers.delete(e)}
   continue
  }
  if(!mark){
   mark=new DebugText({dimension:c.d,x:e.x+.5,y:e.y+1.16,z:e.z+.5},text)
   mark.defaultVisibleToAll=false
   mark.visibleTo=audience
   mark.scale=.48
   debugDrawer.addShape(mark,c.d)
   markers.set(e,mark)
  }else{mark.visibleTo=audience;mark.setText(text)}
 }
}
function askCrossing(c,e,p){
 const plan=c.plan,t=half(),now=Math.floor(t/2)
 if(!plan.smart)return p.sendMessage('这里按固定时间放行，无需申请。')
 if(e.group!==plan.walk)return p.sendMessage('此按钮未连接到'+labels[plan.walk]+'。')
 const issue=crossingHeads(c,plan,true)
 if(issue)return p.sendMessage(issue)
 if(c.dirty||c.t!==t)render(c,t)
 const a=c.demand
 if(!a||c.retry)return p.sendMessage('灯具尚未就绪，请稍后重试。')
 if(a.step===3)return p.sendMessage('正在放行，请看行人灯。')
 if(a.initial){
  const repeat=a.queued!==undefined
  a.queued??=a.end+Math.min(plan.fallback?plan.rows[0].green:Infinity,driveDelay(plan,0))
  if(!repeat){c.dirty=true;render(c,t)}
  if(!repeat&&(plan.flags&8))try{p.playSound('random.click',{volume:.6})}catch{}
  return p.sendMessage((repeat?'已受理，无需重复按下。':'已申请过街。')+((plan.flags&16)?'预计等待 '+(a.queued-now+plan.yellow+plan.red)+' 秒。':'请等行人绿灯。'))
 }
 if(a.step===4||now<a.ready)return p.sendMessage('请在 '+((a.step===4?a.end+plan.cool:a.ready)-now)+' 秒后再申请。')
 const repeat=a.requested||a.step>0
 if(!repeat){
  // Round a fractional start upwards so a late click cannot shorten preparation.
  const start=Math.ceil(clockMs()/1000)
  a.end=Math.min(a.end,start+driveDelay(plan,start-a.start))
  a.requested=true
  c.dirty=true;render(c,t)
  if(plan.flags&8)try{p.playSound('random.click',{volume:.6})}catch{}
 }
 const wait=a.end-now+(a.step===0?plan.yellow+plan.red:a.step===1?plan.red:0)
 p.sendMessage((repeat?'已受理，无需重复按下。':'已申请'+labels[plan.walk]+'过街。')+((plan.flags&16)?'预计等待 '+wait+' 秒。':'请等行人绿灯。'))
}


function crossing(c){
 if(c.demand&&(!c.plan.smart||c.mode!==0||c.demand.plan!==c.plan))clearWalk(c)
 if(c.plan.simple){
  c.call=null
  if(c.plan.smart&&c.mode===0){
   const fault=crossingHeads(c,c.plan)
   if(fault){clearWalk(c);return}
   if(!c.demand){
    const start=Math.ceil(clockMs()/1000)
    c.demand={step:4,start,end:start+c.plan.red,ready:0,plan:c.plan,initial:true}
   }else if(c.markers){
    const keep=c.demand;clearWalk(c);c.demand=keep
   }
  }
  return
 }
 let mask=0
 if(c.mode===0)for(const e of c.list)if(e.kind===10&&e.show)mask|=1<<e.group
 if(!mask){if(c.call)c.call=null;return}
 const a=c.call??={pending:0,walk:0,green:0}
 a.mask=mask;a.pending&=mask;a.walk&=mask;a.green&=mask
}
function requestWalk(c,pos,p){
 const e=deviceAt(c,pos)
 if(!e||e.kind!==10)return p.sendMessage('按钮尚未连接控制箱。')
 if(!e.show||c.mode!==0)return p.sendMessage('按键过街已停用，请看行人灯。')
 if(c.plan.simple)return askCrossing(c,e,p)
 if(!c.list.some(l=>(l.kind===5||l.kind===16)&&l.group===e.group)||!c.plan.rows.some(r=>r.bits[e.group]==='G'))
  return p.sendMessage('该方向缺少行人灯或绿灯配时。')
 const bit=1<<e.group,t=half()
 if(c.t!==t||c.dirty)render(c,t)
 const a=c.call
 if(a.walk&bit)return p.sendMessage('正在放行，请看行人灯。')
 if(a.pending&bit)return p.sendMessage('已申请，请等行人绿灯。')
 a.pending|=bit
 p.sendMessage('已申请 '+labels[e.group]+'，下一轮绿灯放行。')
}
// Both ordinary and eight-way routing use the same presentation and retry policy.
function timedHead(c,e,t,code,overflow,retry=false){
 const forced=roadAspect(c.d,e)
 if(forced!==undefined){code=forced;overflow=0}
 const extended=code>=100&&code<=159||code>=259&&code<=318
 if(e.kind===6)e.timerFilter??=settingsAt(c.d,e).timerFilter??0
 // When a decimal is visible blank only the redundant native A0-F9 segments.
 // No eligible viewer or unavailable DebugText: keep the compatible native fallback.
 if(extended&&e.kind!==9){
  if((e.last===-1||e.face===undefined)&&viewers.length){
   try{
    const a=c.d.getBlock(e)?.permutation
    if(a){e.face=directions.indexOf(a.getState(vmDir));e.diagonal=isSlanted(a,e.kind)}
   }catch{}
  }
  companion(c,e,code,overflow)
  if(!c.extended||e.secondsView)code=code<=159?319:321
 }
 const value=e.kind===16?columnValue(c.mode===1?0:code,t,e.show,e.single):
  e.kind===6?timerValue(code,e.show,e.single,e.timerFilter):
  c.mode===1&&e.kind===5?0:visual(code,e.kind,e.show,t,e.single,e.group)
 const start=profileUntil>=0?Date.now():0
 paint(c.d,e,value)
 if(start)cost.paint+=Date.now()-start
 if(e.retry){
  if(retry||e.kind===9){c.retry=true;return}
  // A one-tick loss on a transition to an indefinite wait must not freeze the old number.
  system.run(()=>{
   if(!e.retry||!live.has(c)||!c.list?.includes(e))return
   e.retry=false
   if(c.eightWay?.on)renderRoute(c,e,c.t,true)
   else renderChannel(c,e,c.t,true)
  })
  return
 }
 if(!c.eightWay?.on&&viewers.length)illuminate(c.d,e,value,c)
 if(!extended&&e.kind!==9)companion(c,e,code,overflow)
}
function renderChannel(c,e,t,retry=false){
 const a=c.call
 let code=c.frames[e.group],overflow=c.longRed?.[e.group]
 if(a&&(a.mask&(1<<e.group))&&(e.kind===5||e.kind===6||e.kind===9||e.kind>=14)&&!(a.walk&(1<<e.group))){
  if(!(a.pending&(1<<e.group))||code>159&&!overflow){code=319;overflow=0}
 }
 if(e.kind!==11&&code>=160&&(code<=162||((e.kind===5||e.kind===16)&&code<=318)))c.flash=true
 if(e.len){
  const walk=e.group%4===3&&e.kind>=14
  const color=!e.show||!code||code>=322&&code<=324?0:
   code===320||code>=325?walk?(c.mode===1?0:1):2:
   code<=159||code===319?1:3
  paintRun(c.d,e,color)
  if(e.retry)c.retry=true
  return
 }
 timedHead(c,e,t,code,overflow,retry)
}
function renderRoute(c,e,t,retry=false){
 const code=e.eightWayId>=0?c.eightWayFrames[e.eightWayId]:c.mode===3?0:319
 timedHead(c,e,t,code,c.longEight?.[e.eightWayId],retry)
}
function render(c,t){
 if(!c.dirty&&c.demand&&c.mode===0&&c.demand.end===Infinity&&!c.retry){c.t=t;return}
 if(!c.dirty&&(c.mode===3||(c.mode===2&&(!viewers.length||t%2))||(c.mode===0&&t%2&&c.t===t-1&&!c.flash)))return
 if(c.dirty){
  if(c.rev&&c.observedMode!==c.mode){
   if(c.solar){clearLED(c.p);c.lastPhase=-1}
   else for(const e of c.list)forgetAspect(e)
  }
  c.observedMode=c.mode
  // A never-rendered cabinet cannot own any pending digits.
  if(c.rev&&extras.size)for(const [e,j] of extras)if(j.c===c)cancelDigit(e)
  c.rev=(c.rev||0)+1
 }
 if(!c.solar&&c.eightWay===undefined)c.eightWay=toolMeta(c).eightWay??null
 if(c.eightWay?.on&&!c.solar){
  c.longRed?.fill(0)
  const partial=!c.dirty&&!c.mode&&t%2===1&&c.t===t-1
  if(c.dirty||!c.approaches)indexApproaches(c)
  c.dirty=false;c.t=t
  return eightWayRender(c,t,partial)
 }
 if(c.dirty&&!c.solar){crossing(c);if(c.windowState?.owner!==c.plan)c.windowState=undefined}
 c.t=t;c.dirty=false
 const arr=c.frames??=new Uint16Array(8)
 const long=c.plan.total>159||c.plan.smart||c.plan.slots?(c.longRed??=new Uint16Array(8)):c.longRed
 if(long)long.fill(0)
 const stamp2=profileUntil>=0?Date.now():0
 if(c.plan.smart&&c.mode===0){
  if(c.demand)c.urgent=demandFrame(c.plan,c.demand,t,arr,long)
  else{arr.fill(319);c.urgent=false}
 }else if(c.plan.slots&&!c.mode){
  c.urgent=windowFrame(c.plan,t,c.offset,arr,c.windowState??={},undefined,long)
 }else c.urgent=frame(c.plan,t,c.mode,c.offset,arr,long)
 if(stamp2)cost.phase+=Date.now()-stamp2
 if(c.solar){renderSolar(c,t,arr);solarSeconds(c,arr);watchBoundary(c,t);return}
 const a=c.call
 if(a){
  let green=0
  for(let g=3;g<=7;g+=4){
   const n=arr[g]
   if(n>=160&&n<=318||n>=322&&n<=324)green|=1<<g
  }
  green&=a.mask
  const grant=green&~a.green&a.pending
  a.walk=(a.walk&green)|grant
  a.pending&=~grant
  a.green=green
 }
 if(signLinks.size)syncSignals(c)
 c.flash=false
 for(const e of c.list){
   if(e.retry||e.kind===10)continue
   renderChannel(c,e,t)
 }
 if(c.demand&&(c.markers||c.demand.step!==0||c.demand.end!==Infinity)){
  try{walkFeedback(c,t)}catch{cost.error='过街提示暂不可用'}
 }
 watchBoundary(c,t)
}

// Only automatic floodlights need a spatial index. One UTF-16 code unit per
// local 12-bit position, with a shared property for each occupied section.
const fillId='lds:its_flash',fillState='lds:fill'
const fillCells=new Map(),fillQueue=new Map()
let fillNear=new Set(),fillTarget,fillTask,fillView=[]
function fillLevel(){
 const time=world.getTimeOfDay()
 return time>=12500&&time<23500?2:1
}
function fillIndex(id,d,add){
 fillView.length=0
 const [x,,z]=id.slice(id.lastIndexOf(':')+1).split(',').map(Number)
 const k=cell(d,x>>3,z>>3)
 let bucket=fillCells.get(k)
 if(add){
  if(!bucket)fillCells.set(k,bucket=new Set())
  bucket.add(id)
 }else{
  bucket?.delete(id)
  if(!bucket?.size)fillCells.delete(k)
  fillNear.delete(id);fillQueue.delete(id)
 }
}
function trackFill(d,p,auto){
 const id='lf1:'+d.id+':'+[p.x>>4,p.y>>4,p.z>>4].join(',')
 const ch=String.fromCharCode(0x4e00+slot(p)),old=world.getDynamicProperty(id)||''
 if(old.includes(ch)===auto)return
 const data=auto?old+ch:old.replace(ch,'')
 writeName(world,id,data||undefined)
 if(!old||!data)fillIndex(id,d,!!data)
}
function setFill(b,mode){
 const original=b.permutation,old=original.getState(fillState)??0
 const value=mode?mode+2:fillLevel()
 trackFill(b.dimension,b.location,!mode)
 try{
  if(old!==value)b.setPermutation(original.withState(fillState,value))
 }catch(err){
  trackFill(b.dimension,b.location,old===1||old===2)
  throw err
 }
}
function drainFill(){
 fillTask=undefined
 let budget=32
 while(budget>0&&fillQueue.size){
  const [id,q]=fillQueue.entries().next().value
  if(!q.data){
   q.data=world.getDynamicProperty(id)||''
   if(!q.data){fillQueue.delete(id);budget--;continue}
  }
  while(q.i<q.data.length&&budget>0){
   budget--
   const n=q.data.charCodeAt(q.i++)-0x4e00
   const pos={x:q.x+(n&15),y:q.y+(n>>8),z:q.z+((n>>4)&15)}
   try{
    const b=q.d.getBlock(pos)
    if(!b){q.retry=true;break}
    const a=b.permutation,s=b.typeId===fillId?a.getState(fillState):undefined
    if(s!==1&&s!==2){trackFill(q.d,pos,false);continue}
    if(s!==fillTarget)b.setPermutation(a.withState(fillState,fillTarget))
   }catch{q.retry=true;break}
  }
  if(q.retry||q.i===q.data.length){
   fillQueue.delete(id)
   if(q.retry){fillNear.delete(id);fillView.length=0}
  }
 }
 if(fillQueue.size)fillTask=system.runTimeout(drainFill,1)
}
function refreshFill(players){
 // A stationary audience only needs one shared clock read. Cache by section,
 // including dimension and height. A section diagonal of slack covers movement.
 let changed=players.length!==fillView.length
 for(let i=0;i<players.length;i++){
  const d=players[i].dimension,p=players[i].location,v=fillView[i]
  const x=Math.floor(p.x/16),y=Math.floor(p.y/16),z=Math.floor(p.z/16)
  if(v&&v.d.id===d.id&&v.x===x&&v.y===y&&v.z===z)continue
  fillView[i]={d,x,y,z};changed=true
 }
 fillView.length=players.length
 let level=fillNear.size&&players.length?fillLevel():undefined
 if(!changed&&level===fillTarget)return level
 const next=new Set()
 for(const v of fillView){
  const d=v.d,p={x:v.x*16+7.5,y:v.y*16+7.5,z:v.z*16+7.5},cx=v.x>>3,cz=v.z>>3
  for(let x=cx-1;x<=cx+1;x++)for(let z=cz-1;z<=cz+1;z++){
   const bucket=fillCells.get(cell(d,x,z))
   if(!bucket)continue
   for(const id of bucket){
    if(next.has(id))continue
    const [x,y,z]=id.slice(id.lastIndexOf(':')+1).split(',').map(v=>Number(v)*16)
    if((x+7.5-p.x)**2+(y+7.5-p.y)**2+(z+7.5-p.z)**2>156**2)continue
    next.add(id)
    level??=fillLevel()
    if(level!==fillTarget||!fillNear.has(id))fillQueue.set(id,{d,x,y,z,i:0})
   }
  }
 }
 for(const id of fillQueue.keys())if(!next.has(id))fillQueue.delete(id)
 fillNear=next;fillTarget=next.size?level:undefined
 if(fillQueue.size&&fillTask===undefined)drainFill()
 return level
}
async function fillPanel(p,b){
 const d=b.dimension,pos=b.location
 const old=b.permutation.getState(fillState)??0
 const f=new CustomForm(p,'北辰交通 · '+('LED 补光灯'))
 const mode=dropdown(f,'照明模式',['昼夜自动','常亮','常灭'],old<3?0:old-2)
 f.label('自动模式在世界时间 12500 开灯，23500 关灯。')
 f.button('保存',()=>{
  try{
   if(!p.isValid||!p.hasTag('ldsignal.edit')||p.dimension.id!==d.id||dist(pos,p.location)>100)throw Error('请靠近补光灯后重新设置')
   const current=d.getBlock(pos)
   if(current?.typeId!==fillId)throw Error('补光灯已移除')
   const state=current.permutation.getState(fillState)??0
   if((state<3?0:state-2)!==(old<3?0:old-2))throw Error('补光模式已变更，请重新打开。')
   const selection=mode()
   setFill(current,selection)
   p.sendMessage('补光灯已设为'+['昼夜自动','常亮','常灭'][selection])
   f.close()
  }catch(err){p.sendMessage(String(err))}
 })
 f.button('取消',()=>f.close())
 await f.show()
}

// A board stores one rectangle and one editable message, never one record per tile.
const vmType='lds:vms',vmCells=new Map(),vmLive=new Set()
const vmDir='minecraft:cardinal_direction'
const vmColors=['§c','§e','§a','§f','§b','§6']
function vmRecord(d,x,y,z,w,h,face){
 const k=face%2?'z':'x',p={x,y,z},mid={x,y:y+(h-1)/2,z}
 mid[k]+=(w-1)/2
 return {...mid,d,p,k,w,h,face,vm:true,id:'vb1:'+d.id+':'+[x,y,z,w,h,face].join(','),cell:cell(d,Math.floor(mid.x/128),Math.floor(mid.z/128))}
}
let boardRevision=-1,boardNight
function vmIndex(e){
 boardRevision=-1
 if(!vmCells.has(e.cell))vmCells.set(e.cell,new Set())
 vmCells.get(e.cell).add(e)
}
function vmNear(d,p,visit){
 const x=Math.floor(p.x/128),z=Math.floor(p.z/128)
 for(let i=x-1;i<=x+1;i++)for(let j=z-1;j<=z+1;j++){
  const set=vmCells.get(cell(d,i,j))
  if(set)for(const e of set)visit(e)
 }
}
function vmContains(e,p,margin=0){
 const k=e.k,b=e.p
 return (k==='x'?p.z===b.z:p.x===b.x)&&p[k]>=b[k]-margin&&p[k]<b[k]+e.w+margin&&p.y>=b.y-margin&&p.y<b.y+e.h+margin
}
function vmAt(d,p){
 let found
 vmNear(d,p,e=>{if(vmContains(e,p))found=e})
 return found
}
function vmTile(e,i){
 return {...e.p,[e.k]:e.p[e.k]+i%e.w,y:e.p.y+Math.floor(i/e.w)}
}
function vmMatch(b,face){
 return b?.typeId===vmType&&b.permutation.getState(vmDir)===directions[face]
}
// Only a build/edit operation explores the connected surface.
function vmScan(b,editing=false,single=false){
 const owner=editing?vmAt(b.dimension,b.location):undefined
 if(editing&&owner){
  const {d,p,w,h,face}=owner
  return {r:vmRecord(d,p.x,p.y,p.z,w,h,face),old:owner}
 }
 const isolated=()=>({r:vmRecord(d,p.x,p.y,p.z,1,1,face)})

 const d=b.dimension,p=b.location,face=directions.indexOf(b.permutation.getState(vmDir))
 if(single)return isolated()
 const k=face%2?'z':'x',seen=new Set(),todo=[[0,0]]
 let left=0,right=0,low=0,high=0,count=0
 while(todo.length){
  const [i,j]=todo.pop(),id=i+128*j
  if(seen.has(id))continue
  seen.add(id)
  const pos={...p,[k]:p[k]+i,y:p.y+j}
  const tile=d.getBlock(pos)
  if(!vmMatch(tile,face)||editing&&vmAt(d,pos))continue
  count++
  left=Math.min(i,left);right=Math.max(i,right);low=Math.min(j,low);high=Math.max(j,high)
  if(editing&&(right-left>=32||high-low>=6))return isolated()
  if(right-left>=32||high-low>=6)throw Error('自动拼屏最多 32 × 6，可手动扩展至 128 × 128。')
  todo.push([i+1,j],[i-1,j],[i,j+1],[i,j-1])
 }
 const w=right-left+1,h=high-low+1
 if(editing&&count!==w*h)return isolated()
 if(count!==w*h)throw Error('请将同向屏块拼成完整矩形，再设置整屏。')
 const r=vmRecord(d,p.x+(k==='x'?left:0),p.y+low,p.z+(k==='z'?left:0),w,h,face)
 const existing=[]
 vmNear(d,r.p,e=>{
  if(e.face!==face)return
  if(vmContains(r,e.p)||vmContains(e,r.p))existing.push(e)
 })
 if(existing.length>1)throw Error('这里有多块已设置的屏幕。请拆开连接处，先清除多余屏幕的设置。')
 return {r,old:existing[0]}
}
// One pending entry per board. Text moves independently of the solid panel.
// A changed target supersedes the pending colour without allocating per tile.
const vmJobs=new Set()
function vmLight(e,lit){
 const value=e.hidden?13:lit?(e.hue===14?14:e.hue+(e.night?6:0)):0
 if(e.target===value&&(e.hidden||e.lastTint===e.tint))return
 // Zero-tint lanes stay unlit in both modes. Keep the initial pin pass.
 if(value>0&&value<13&&e.target>0&&e.target<13&&e.tint&&e.lastTint===e.tint&&/^[hv]0+$/.test(e.tint))return
 e.lastTint=e.tint;e.target=value
 if(!vmJobs.has(e))e.lightIndex=0
 e.remaining=e.w*e.h
 vmJobs.add(e);ensureTimer()
}
function vmPaintTile(e,pos,value,clearing=false){
 value=tileGlow(e,pos,value)
 const b=e.d.getBlock(pos)
 if(!b)return false
 if(vmMatch(b,e.face)){
  // The existing paint pass updates both states in a single block write.
  const u=pos[e.k]-e.p[e.k],v=pos.y-e.p.y
  const pin=value!==13&&!e.retired&&!clearing&&(u===0||u===e.w-1)&&(v===0||v===e.h-1)
  const old=b.permutation
  let next=old
  if(old.getState('lds:glow')!==value)next=next.withState('lds:glow',value)
  if(!!old.getState('lds:pin')!==pin)next=next.withState('lds:pin',pin)
  if(next!==old)b.setPermutation(next)
 }
 return true
}
function vmDrain(budget=48){
 for(const e of vmJobs){
  const n=e.w*e.h
  while(budget&&e.remaining){
   budget--
   const pos=vmTile(e,e.lightIndex)
   // Skipped tiles consume a visit too. Otherwise a retained tile blocks all later jobs.
   e.lightIndex=(e.lightIndex+1)%n
   e.remaining--
   if(e.retired&&(e.retain&&vmContains(e.retain,pos)||vmAt(e.d,pos)))continue
   try{if(!vmPaintTile(e,pos,e.target))e.retryLight=true}
   catch{e.retryLight=true}
  }
  if(e.retryLight){if(!e.lightMiss)boardRevision=-1;e.lightMiss=true}
  else e.lightMiss=false
  if(!e.remaining)vmJobs.delete(e)
  if(!budget){
   // A large or continuously changing screen must yield to the other screens.
   if(e.remaining&&vmJobs.size>1){vmJobs.delete(e);vmJobs.add(e)}
   break
  }
 }
 if(!screens.size&&!live.size&&!wakeBoards.size&&!vmJobs.size&&timer!==undefined){system.clearRun(timer);timer=undefined}
}
// A cleared or detached tile will no longer be indexed after the edit.
function vmBlackout(e,retain){
 if(retain&&vmContains(retain,e.p)&&vmContains(retain,vmTile(e,e.w*e.h-1)))return
 if(e.w*e.h>192){
  // vmRemainder keeps a full-width or full-height rectangle against one edge.
  // Visit just the discarded strip and keep no references to old shapes or captions.
  const {d,face,k}=e
  let {p,w,h}=e
  if(retain&&retain.h===h&&retain.w<w){
   if(retain.p[k]===p[k])p=vmTile(e,retain.w)
   w-=retain.w
  }else if(retain&&retain.w===w&&retain.h<h){
   if(retain.p.y===p.y)p=vmTile(e,w*retain.h)
   h-=retain.h
  }
  const task={d,face,k,p,w,h,retired:true,retain,lightIndex:0,remaining:w*h,target:0}
  vmJobs.add(task);ensureTimer()
  return
 }
 for(let i=0;i<e.w*e.h;i++){
  const pos=vmTile(e,i)
  if(retain&&vmContains(retain,pos))continue
  try{vmPaintTile(e,pos,0,true)}catch{}
 }
}
function vmSleep(e){
 boardRevision=-1
 wakeBoards.delete(e)
 if(e.guide)unsubscribeGuide(e)
 if(e.noticeId){dropNotice(e);e.disabled=false}
 // An uninterrupted, fully applied colour survives a short trip out of range.
 if(vmJobs.delete(e)||e.retryLight)e.target=undefined
 e.retryLight=false
 clearText(e);vmLive.delete(e)
 if(!screens.size&&!live.size&&!wakeBoards.size&&!vmJobs.size&&timer!==undefined){system.clearRun(timer);timer=undefined}
}
function vmForget(e){
 writeName(world,e.id,undefined)
 vmRetire(e)
}
function vmRetire(e,replacement){
 if(e.id!==replacement?.id)vmBlackout(e,replacement)
 vmSleep(e)
 const bucket=vmCells.get(e.cell)
 bucket?.delete(e)
 if(!bucket?.size)vmCells.delete(e.cell)
}
function playlist(pages,mode,speed,hold,loop,cols){
 const parts=pages.map(pair=>{
  const lines=pair.filter(Boolean)
  return mode?boardPlan(lines.join('\n'),[mode,speed,0,false],cols):{lines,count:1,height:lines.length}
 })
 const height=Math.max(...parts.map(p=>p.height))
 const width=mode?cols:Math.max(...pages.flat().map(s=>Array.from(s).length))
 const period=mode?parts[0].period:[80,60,40][speed]
 return {parts,height,width,mode,period,hold:hold*20,loop,count:parts.reduce((n,p)=>n+p.count,0)}
}
// One reusable DebugText row for every full-height page, including vertical playback.
function fullPlan(pages,mode,speed,hold,loop,cols){
 const chunks=[]
 for(const page of pages)for(const line of page){
  const chars=Array.from(line.replace(/\u3000/g,' '))
  if(!chars.length)continue
  if(!mode||mode<=2)chunks.push(chars)
  else for(let i=0;i<chars.length;i+=cols)chunks.push(chars.slice(i,i+cols))
 }
 if(!chunks.length)return null
 if(mode===4)chunks.reverse()
 const step=[15,10,5][speed]
 const period=[ [80,60,40][speed],step,step,step*2,step*2,step*4,step ][mode]
 const parts=chunks.map(chars=>{
  const count=mode===6?2:mode===1||mode===2?Math.max(1,chars.length-cols+1):1
  return {mode,height:1,columns:cols,lines:[mode===1||mode===2?chars:chars.join('')],count,reverse:mode===2}
 })
 const width=mode?cols:Math.max(...chunks.map(c=>c.length))
 return {mode,parts,height:1,width,period,hold:hold*20,loop,count:parts.reduce((n,p)=>n+p.count,0)}
}
function plateLayout(cfg){
 if(Array.isArray(cfg.plateLanes)&&cfg.plateLanes.length)return cfg.plateLanes.slice(0,8).map(a=>Number.isInteger(a)&&a>=0&&a<17?a:1)
 if(cfg.art===17)return [0,1,1,2]
 if(cfg.art===18)return [0,3,1,1,2]
 return [Number.isInteger(cfg.art)&&cfg.art>=0&&cfg.art<17?cfg.art:1]
}
// A block belongs to the lane containing its centre. Ties go to the right.
function laneEdges(width,count){
 return Array.from({length:count+1},(_,i)=>width<count?i*width/count:Math.ceil(i*width/count-.5))
}
function drawLanes(e,cfg){
 const ids=plateLayout(cfg),n=ids.length,w=e.w/n,edges=laneEdges(e.w,n)
 const color=Number.isInteger(cfg.plateColor)&&vmColors[cfg.plateColor]?cfg.plateColor:3
 e.hue=14;e.tint=undefined;e.text=[]
 e.panelView={face:e.face,depth:.35,range:Infinity,parts:e.text}
 screens.set(e,e.d)
 // EA uses 32px glyphs. EC uses 128px glyphs at the same debug font pixel pitch.
 const laneScale=ledScale*32/128
 const draw=(code,x,size)=>boardGlyph(e,vmColors[color]+String.fromCharCode(code),x,0,size*laneScale)
 // Independent lane centres. Match the nearest ink aspect to the lane viewport.
 const width=.74*(e.w>=n?Math.floor(w):w),height=.84*e.h,ratio=width/height
 const aspects=[.2,.28,.4,.56,.8,1.12,1.6,2.24,3.2,4.48]
 let k=0
 while(k+1<aspects.length&&ratio*ratio>aspects[k]*aspects[k+1])k++
 for(const [j,id] of ids.entries()){
  const r=aspects[k]*(id===1?.65:1)
  const span=Math.min(width/Math.min(1,r),height*Math.max(1,r))
  draw(0xec00+10*id+k,(edges[j]+edges[j+1]-e.w)/2,span)
 }
 // Adjacent lanes share one dashed separator. Outer strokes sit inside the screen.
 const h=Math.min(.88*e.h,8*w)
 const stroke=Math.max(1,Math.min(11,Math.round(6*w/h)))
 for(let j=0;j<=n;j++)draw(0xeca9+stroke,edges[j]-e.w/2+(j===0?.065:j===n?-.065:0)*w,h)
 setAudience(e.d,e,e.panelView)
}
function vmRender(e,cfg){
 if(cfg.style===10)return renderGuide(e,{type:9,parts:[{
  source:4,weight:1,color:cfg.clock?.color??3,zoom:100,align:1,pad:5,
  seconds:cfg.clock?.seconds??true,date:!!cfg.clock?.date,weekday:!!cfg.clock?.weekday
 }]})
 if(cfg.style===8)return drawLanes(e,cfg)
 const combined=cfg.style===6&&e.w>=3*e.h&&cfg.rows[0]
 const reserved=combined?1.14*e.h:0
 if(cfg.style===6)cfg=combined?{...cfg,style:0,mode:cfg.fixed?0:1,full:false,pages:undefined,rows:[cfg.rows[0]]}:{...cfg,style:3}
 const {mode=0,color=0,speed=1,hold=0,loop=true,style=0}=cfg
 const rich=!style&&cfg.styles?.length?styledRows([cfg.rows,...(cfg.pages??[])],cfg.styles):undefined
 if(rich)cfg={...cfg,rows:rich.pages[0],pages:cfg.pages?rich.pages.slice(1):undefined}
 const pages=!style&&cfg.pages?[cfg.rows,...cfg.pages].filter(pair=>pair.some(Boolean)).map(pair=>pair.map(s=>s.replace(/\u3000/g,' '))):null
 const rows=(pages?.[0]??cfg.rows).filter(Boolean).map(s=>s.replace(/\u3000/g,' '))
 if(!style&&!rows.length)return
 const cols=Math.min(64,Math.max(2,Math.floor(2.25*e.w/e.h)))
 const cycle=pages?.length>1
 const full=!style&&cfg.full
 const banner=!style&&(mode===1||mode===2)&&(full||(pages??[rows]).every(pair=>pair.filter(Boolean).length===1))
 const plan=banner?marqueePlan(pages??[rows],mode,speed,hold,loop,e.w-reserved,e.h,full,rich?.glyphs):full?fullPlan(pages??[rows],mode,speed,hold,loop,Math.max(1,Math.min(64,Math.floor(1.13*e.w/e.h)))):cycle?playlist(pages,mode,speed,hold,loop,cols):!style&&mode?boardPlan(rows.join('\n'),[mode,speed,hold,loop],cols):null
 const lines=style?[]:plan?captionFrame(plan,0):rows
 e.tint=undefined
 e.hue=style?([2,3,1,1,3,3,2,1][style]??2):color+1
 const tint=vmColors[e.hue-1]
 if([1,2,4,5,9].includes(style))tintBands(e,false,()=>0)
 if(combined)tintBands(e,false,u=>u*e.w<reserved?1:e.hue)
 const longest=plan?plan.width??cols:Math.max(1,...lines.map(s=>Array.from(s).length))
 // Reserve symmetric room for the requested displacement, in local face coordinates.
 const dx=!style&&!banner&&mode!==1&&mode!==2?(e.centerSteps||0)*e.w/400:0
 // Match marqueePlan's bold advance. Formatting codes are never visible glyphs.
 let fit=longest
 if(rich&&!banner){
  let extra=0
  for(const pair of rich.pages)for(const line of pair){
   let bold=0
   for(const ch of line)if(rich.glyphs.get(ch)?.style[1]==='l')bold++
   if(plan)extra=Math.max(extra,Math.min(bold,longest)*.08)
   else fit=Math.max(fit,Array.from(line).length+bold*.08)
  }
  fit+=extra
 }
 const cap=(lines.length===1?3.05:1.49)*e.h
 const glide=banner&&plan?.count>1&&plan.parts.length===1&&longest>=4
 const scale=banner?Math.min(3.55*e.h,3.91*(e.w-reserved)/(longest+(glide ? .68:0))):Math.min(cap,3.45*Math.max(.1,e.w-reserved-2*Math.abs(dx))/fit)
 const anchor=banner?scale:Math.min(cap,3.45*(e.w-reserved)/longest)
 const [x,z]=normals[e.face],depth=.334
 e.text=[]
 e.panelView={face:e.face,depth,range:Infinity,parts:e.text}
 screens.set(e,e.d)
 if(plan&&(!full||plan.count>1))e.playback=Object.assign(plan,{index:0,remaining:plan.period+hold*20,color:tint,paint:rich?.paint,rows:lines})
 for(const [i,line] of lines.entries()){
  const size=scale
  const y=e.y+.5+.096*size+(lines.length-1-2*i)*.218*e.h
  addSignRow(e.d,e,e.face,x,z,depth,y,size,tint+((rich?rich.paint(line,tint):line)||' '),false,reserved/2+dx+.012*(anchor-size))
 }
 if(glide&&e.playback){
  const {loc}=rowsByShape.get(e.text[0])
  e.playback.glide={x:loc.x,z:loc.z,nx:x,nz:z,phase:0,step:(mode===2?-1:1)*scale/(3*3.91)}
 }
 if(combined||style===3)addLimit(e,String(cfg.limit),combined?(reserved-e.w)/2:0)
 else if(style)laneIcon(e,[0,0,1,0,2,3,0,7,0,8][style],0,Math.min(e.w,e.h))
 setAudience(e.d,e,e.panelView)
}
function vmWake(e,config,level){
 if(e.text||e.disabled)return
 try{
  if(!config){
   // Verify each crossed chunk on approach, not each tile on every tick.
   const verify=i=>{
    const pos=vmTile(e,i),b=wireBlock(e.d,wirePos(pos))
    if(!b){if(!e.missed)boardRevision=-1;e.missed=true;return false}
    if(vmMatch(b,e.face)){
     if(e.target!==undefined&&b.permutation.getState('lds:glow')!==tileGlow(e,pos,e.target))e.target=undefined
     return true
    }
    vmRemove(e,pos);return false
   }
   for(let i=0;i<e.w;i+=16)if(!verify(i))return
   if((e.h>1||(e.w-1)%16)&&!verify(e.w*e.h-1))return
   config=JSON.parse(world.getDynamicProperty(e.id))
  }
  e.centerSteps=config.centerSteps
  e.hidden=!!config.hidden
  const closure=closureBoards.get(e.id)
  if(closure&&closure.state.mode!=='通行'){
   config={...config,enabled:true,hidden:false,styles:undefined,guide:undefined,pages:undefined,style:0,rows:[closure.state.name+'封闭','请绕行'],color:1,mode:0}
   e.hidden=false
  }else if(config.enabled!==false&&config.follow)config=boardNotice(e,config)
  if(config.enabled===false){
   if(e.noticeId)vmLive.add(e)
   e.disabled=true
   if(e.hidden||e.target===13||e.w*e.h>192)vmLight(e,false)
   else{if(e.target!==0)vmBlackout(e);e.target=0}
   return
  }
  if(config.guide?.enabled){subscribeGuide(e,config.guide);updateGuide(e)}else vmRender(e,config)
  if(!e.text){e.disabled=true;vmLive.add(e);vmLight(e,false)}
  if(e.text){
   e.night=(level??fillLevel())===2
   e.missed=false;vmLive.add(e);vmLight(e,true);ensureTimer()
  }
 }catch(err){if(e.guide)console.warn("LD guide "+err);const rev=boardRevision;vmSleep(e);if(e.missed)boardRevision=rev;e.missed=true}
}
function vmSave(r,old,cfg,part){
 // When changing bounds, persist both new rectangles before retiring the original.
 // These IDs must be unused. Roll back only records created by this operation.
 if(old&&old.id!==r.id){
  const created=[]
  const add=(id,value)=>{
   if(world.getDynamicProperty(id)!==undefined)throw Error('目标屏幕已变更，请重新打开。')
   writeName(world,id,JSON.stringify(value))
   created.push(id)
  }
  try{
   add(r.id,cfg)
   if(part)add(part.r.id,part.cfg)
   writeName(world,old.id,undefined)
  }catch(err){
   for(const id of created)writeName(world,id,undefined)
   throw err
  }
 }else writeName(world,r.id,JSON.stringify(cfg))
 if(old){
  vmRetire(old,r)
  if(old.id===r.id){r.target=old.target;r.lastTint=old.lastTint}
 }
 vmIndex(r)
 vmWake(r,cfg)
 if(part){vmIndex(part.r);vmWake(part.r,part.cfg)}
}
function refreshBoardLight(e,night){
 if(e.night===night&&!e.retryLight)return
 e.night=night
 if(e.retryLight){e.retryLight=false;e.target=undefined}
 vmLight(e,e.playback?.mode!==6||e.playback.rows.some(Boolean))
}
function vmRefresh(level){
 if(vmLive.size)level??=fillLevel()
 if(boardRevision===viewRevision){
  if(!vmLive.size||boardNight===(level===2))return
  boardNight=level===2
  for(const e of vmLive)if(e.text&&!e.disabled)refreshBoardLight(e,boardNight)
  return
 }
 boardRevision=viewRevision
 const next=new Set()
 for(const v of viewers)vmNear(v.player.dimension,v.p,e=>{
  if(!next.has(e)&&dist(e,v.p)<=128*128)next.add(e)
 })
 for(const e of vmLive)if(!next.has(e))vmSleep(e)
 for(const e of wakeBoards)if(!next.has(e))wakeBoards.delete(e)
 let immediate=16
 for(const e of next){
  if(e.disabled)continue
  level??=fillLevel()
  boardNight=level===2
  if(!e.text){
   if(immediate-->0){wakeBoards.delete(e);vmWake(e,undefined,level)}
   else if(wakeBoards.size<1024){wakeBoards.add(e);ensureTimer()}
   else boardRevision=-1
  }
  else refreshBoardLight(e,boardNight)
 }
}
function vmExtend(b){
 if(pendingPanel?.r.d.id===b.dimension.id&&vmContains(pendingPanel.r,b.location))pendingPanel.changed=true
 let touching=false
 vmNear(b.dimension,b.location,e=>{if(e.w<=32&&e.h<=6&&vmContains(e,b.location,1))touching=true})
 if(!touching)return
 try{
  const {r,old}=vmScan(b)
  if(old&&old.id!==r.id){
   const cfg=readTool(old.id)
   if(!cfg.lock)vmSave(r,old,cfg)
  }
 }catch{} // A partial new row leaves the old display intact.
}
function vmRemainder(e,p){
 // Preserve the message on the largest complete piece, never across a hole.
 const i=p[e.k]-e.p[e.k],j=p.y-e.p.y
 const [u,v,w,h]=[[0,0,i,e.h],[i+1,0,e.w-i-1,e.h],[0,0,e.w,j],[0,j+1,e.w,e.h-j-1]]
   .sort((a,b)=>b[2]*b[3]-a[2]*a[3])[0]
 if(!w||!h)return
 const q=vmTile(e,u+v*e.w)
 return vmRecord(e.d,q.x,q.y,q.z,w,h,e.face)
}
function vmRemove(e,p){
 const rest=vmRemainder(e,p)
 if(rest)vmSave(rest,e,JSON.parse(world.getDynamicProperty(e.id)))
 else vmForget(e)
}
// Manual bounds never enlarge automatic flood fill. Only one validation runs at once.
let pendingPanel
function panelSize(p,b,resume){
 const {f,r,old,cfg,button,number,flag}=boardForm(p,b,'手动扩展与模型')
 f.label('当前 '+r.w+' × '+r.h+'。先铺好同向矩形屏块，再填各边增加的格数。每边总长最多 128 格。')
 const along=r.k==='x'?['向西','向东']:['向北','向南']
 const read=[...along,'向下','向上'].map(name=>number(name+'增加',0,0,127))
 const model=flag('显示屏幕模型',!cfg.hidden)
 f.label('关闭后隐藏面板和背架，保留内容和点击区域。扩展后锁定尺寸。')
 button('应用尺寸和模型',()=>{
  const [lo,hi,down,up]=read.map(get=>get())
  const w=r.w+lo+hi,h=r.h+down+up
  if(w>128||h>128)throw Error('宽和高均不能超过 128 格。')
  const q=vmRecord(r.d,r.p.x-(r.k==='x'?lo:0),r.p.y-down,r.p.z-(r.k==='z'?lo:0),w,h,r.face)
  const next={rows:['',''],...cfg,hidden:!model.getData(),lock:q.id!==r.id||cfg.lock}
  validatePanel(p,b.location,q,old,next)
 })
 button('返回',()=>nextForm(p,()=>vmPanel(p,b,resume)))
 return f.show()
}
function validatePanel(p,anchor,r,old,cfg){
 if(pendingPanel)throw Error('正在检查另一块屏幕，请稍后再试。')
 const job=pendingPanel={r}
 const raw=old&&world.getDynamicProperty(old.id)
 let index=0
 function step(){
  if(job!==pendingPanel)return
  try{
   if(job.changed||!p.isValid||!p.hasTag('ldsignal.edit')||p.dimension.id!==r.d.id||dist(p.location,anchor)>100||
      old&&(!vmCells.get(old.cell)?.has(old)||world.getDynamicProperty(old.id)!==raw))throw Error('屏幕、权限或位置已变更，请重新打开。')
   const end=Math.min(index+128,r.w*r.h)
   for(;index<end;index++){
    const pos=vmTile(r,index)
    if(!vmMatch(r.d.getBlock(pos),r.face))throw Error('请检查 '+coords(pos)+' 的屏块、朝向和区块加载情况。')
   }
   if(index<r.w*r.h){system.run(step);return}
   vmNear(r.d,r,e=>{
    const k=r.k
    if(e!==old&&k===e.k&&e.p[k]<r.p[k]+r.w&&r.p[k]<e.p[k]+e.w&&e.p.y<r.p.y+r.h&&r.p.y<e.p.y+e.h&&
       (k==='x'?e.p.z===r.p.z:e.p.x===r.p.x))throw Error('范围内有其他已设置的屏幕，请先清空或缩小范围。')
   })
   vmSave(r,old,cfg)
   pendingPanel=undefined
   p.sendMessage('已连接 '+r.w+' × '+r.h+'，模型'+(cfg.hidden?'已关闭':'已开启')+'。')
  }catch(err){pendingPanel=undefined;if(p.isValid)p.sendMessage(String(err))}
 }
 if(r.w*r.h>128)p.sendMessage('正在检查 '+r.w+' × '+r.h+'，请留在原处。')
 step()
}


function calibratePanel(p,b,resume){
 const {f,r,old,cfg,button}=boardForm(p,b,'文字居中微调')
 f.label('当前屏幕 '+r.w+' × '+r.h+'。正对屏幕查看，先确认两端属于同一块屏幕。')
 f.label('调整整屏文字和翻页。横滚、分区和图标位置不变。')
 const steps=Array.from({length:41},(_,i)=>i-20)
 const selected=dropdown(f,'水平微调（占屏宽）',steps.map(n=>n?(n<0?'向左 ':'向右 ')+Math.abs(n)/4+'%':'默认居中'),20+(cfg.centerSteps||0))
 button('应用微调',()=>{
  const centerSteps=steps[selected()]
  vmSave(r,old,{...cfg,centerSteps:centerSteps||undefined})
  p.sendMessage(centerSteps?'已向'+(centerSteps>0?'右':'左')+'调整 '+Math.abs(centerSteps)/4+'%。':'已恢复默认居中。')
 })
 button('返回',()=>nextForm(p,()=>vmPanel(p,b,resume)))
 return f.show()
}
const panelCopies=new Map()
const panelPresets=['自定义文字','↓ 车道通行','× 车道关闭','限速','↙ 向左并道','↘ 向右并道','左侧限速＋右侧提示','禁止驶入（红底白横杠）','国标车道指示牌','禁止驶入（黑底红圈红横杠）','时钟（北京时间）']
function pastePanel(raw,cfg,r){
 const next=JSON.parse(raw)
 if((next.guide?.enabled?next.guide.items.some(s=>s.type===12):next.style===6)&&r.w<3*r.h)throw Error('限速组合需要宽高比至少 3∶1。')
 for(const key of ['follow','hidden','lock','centerSteps'])next[key]=cfg[key]
 next.enabled=cfg.enabled!==false
 if(JSON.stringify(next).length>10000)throw Error('内容过长，请精简模板。')
 return next
}
// DDUI 2.4 has no draggable list. Each click changes only the local form draft.
// Snapshot the entire row before writing: a row may own hidden fields or a timed override.
function orderEditor(f,name,{visible,watch=[],read,write,describe,vertical=true,open=false}){
 const available=new ObservableBoolean(false),expanded=new ObservableBoolean(false)
 const toggle=new ObservableBoolean(open,{clientWritable:true})
 const cursor=new ObservableNumber(1,{clientWritable:true}),max=new ObservableNumber(2)
 const first=new ObservableBoolean(true),last=new ObservableBoolean(false)
 const before=new ObservableString(''),after=new ObservableString(''),top=new ObservableString('')
 const preview=new ObservableString('')
 let busy=false
 function refresh(){
  if(busy)return
  const show=!visible||visible.getData()
  const rows=show?read():[]
  const n=rows.length,active=n>1&&toggle.getData()
  available.setData(n>1)
  expanded.setData(active)
  if(!active)return
  const y=typeof vertical==='boolean'?vertical:vertical.getData()
  before.setData(y?'上移':'左移');after.setData(y?'下移':'右移');top.setData(y?'置顶':'移至最左')
  const index=Math.max(1,Math.min(n,Math.round(cursor.getData())||1))
  max.setData(n)
  if(index!==cursor.getData())cursor.setData(index)
  first.setData(index===1);last.setData(index===n)
  const begin=Math.max(0,Math.min(n-5,index-3))
  preview.setData(rows.slice(begin,begin+5).map((row,j)=>{
   const i=begin+j
   const value=String(describe(row,i)||'空白').replace(/[§\r\n]/g,' ')
   const short=Array.from(value).slice(0,20).join('')
   return (i+1===index?'§e▶ ':'§7')+(i+1)+'  '+short+(short!==value?'…':'')+'§r'
  }).join('\n'))
 }
 function move(step){
  if(busy||!expanded.getData())return
  const rows=read(),i=cursor.getData()-1,j=step?i+step:0
  if(!Number.isInteger(i)||i<0||i>=rows.length||j<0||j>=rows.length||i===j)return
  rows.splice(j,0,rows.splice(i,1)[0])
  busy=true
  try{write(rows);cursor.setData(j+1)}finally{busy=false;refresh()}
 }
 if(!open)f.toggle('调整'+name+'顺序',toggle,{visible:available})
 f.slider('移动'+name+' · 选择序号',cursor,1,max,{step:1,visible:expanded})
 f.label(preview,{visible:expanded})
 f.multiButtonRow([[-1,before,first],[1,after,last],[0,top,first]].map(([step,label,disabled])=>({
  label,options:{disabled},onClick:()=>move(step)
 })),{visible:expanded})
 for(const v of [visible,toggle,cursor,...watch])v?.subscribe(refresh)
 refresh()
 return refresh
}
function orderFields(f,name,groups,options){
 // Every row has the same schema. Set the source selector before its dependent values.
 orderEditor(f,name,{
  ...options,watch:[...groups.flat(),...(options.watch??[])],
  read:()=>groups.slice(0,options.count?.()??groups.length).map(group=>group.map(v=>v.getData())),
  write:rows=>rows.forEach((row,i)=>row.forEach((value,j)=>groups[i][j].setData(value)))
 })
}
function plateFields(f,cfg,plate,variable){
 const initial=plateLayout(cfg)
 const count=dropdown(f,'国标车道数',Array.from({length:8},(_,i)=>(i+1)+' 车道'),initial.length-1,plate)
 const ink=dropdown(f,'车道图案颜色',['红','黄','绿','白','青','橙'],cfg.plateColor??3,plate)
 f.label('面对屏幕，从左到右设置。与同宽、同车道数的车道控制共用分界。',{visible:plate})
 const overrides=[]
 const picks=Array.from({length:8},(_,i)=>{
  const visible=new ObservableBoolean(false)
  const update=()=>visible.setData(plate.getData()&&i<=count.source.getData())
  count.source.subscribe(update);plate.subscribe(update);update()
  const normal=dropdown(f,'第 '+(i+1)+' 车道',plateNames.slice(0,17),initial[i]??1,visible)
  if(variable){
   const alt=new ObservableBoolean(false)
   const sync=()=>alt.setData(variable.getData()&&visible.getData())
   variable.subscribe(sync);visible.subscribe(sync);sync()
   overrides.push(dropdown(f,'时段内 · 第 '+(i+1)+' 车道',['同常规',...plateNames.slice(0,17)],(cfg.overrides?.[i]??-1)+1,alt))
  }
  return normal
 })
 orderFields(f,'国标车道',picks.map((get,i)=>variable?[get.source,overrides[i].source]:[get.source]),{
  visible:plate,vertical:false,watch:[count.source,...(variable?[variable]:[])],
  count:()=>count.source.getData()+1,
  describe:([id,alt])=>plateNames[id]+(variable?.getData()&&alt?' → '+plateNames[alt-1]:'')
 })
 const read=()=>({plateLanes:picks.slice(0,count()+1).map(read=>read()),plateColor:ink(),overrides:variable?.getData()?overrides.slice(0,count()+1).map(read=>read()-1):undefined})
 read.sources=[count.source,ink.source,...picks.map(get=>get.source),...overrides.map(get=>get.source)]
 return read
}
function checkBoardDraft(draft,r,old,raw){
 if(!draft||draft.id!==r.id||draft.old!==old||draft.raw!==raw)throw Error('屏幕已变更，旧草稿未覆盖新内容。请重新打开。')
}
async function vmPanel(p,b,resume){
 const {r,old}=vmScan(b,true)
 const original=old?world.getDynamicProperty(old.id):undefined
 if(resume)checkBoardDraft(resume,r,old,original)
 const cfg=original?JSON.parse(original):{}
 const f=new CustomForm(p,'北辰交通 · '+('电子情报板 · '+r.w+' × '+r.h))
 const flag=v=>new ObservableBoolean(v,{clientWritable:true})
 const clockVisible=new ObservableBoolean(false),weekdayVisible=new ObservableBoolean(false)
 const allowSync=new ObservableBoolean(true),showSync=new ObservableBoolean(false)
 const seconds=flag(cfg.clock?.seconds??true),date=flag(!!cfg.clock?.date),weekday=flag(!!cfg.clock?.weekday)
 const plate=new ObservableBoolean(cfg.style===8)
 const choice=new ObservableNumber(cfg.style??0,{clientWritable:true})
 const style=()=>choice.getData()
 const multi=flag(!!cfg.pages),sync=flag(!!cfg.signal),full=flag(!!cfg.full)
 const text=new ObservableBoolean(false),more=new ObservableBoolean(false),playback=new ObservableBoolean(false)
 const colored=new ObservableBoolean(false),combined=new ObservableBoolean(false),speedLimit=new ObservableBoolean(false),play=new ObservableBoolean(false)
 const fixed=flag(!!cfg.fixed)
 const motion=new ObservableNumber(cfg.mode??0,{clientWritable:true})
 const mode=()=>motion.getData()
 function refresh(){
  clockVisible.setData(style()===10)
  weekdayVisible.setData(style()===10&&date.getData())
  allowSync.setData(style()!==10&&style()!==8)
  showSync.setData(allowSync.getData()&&sync.getData())
  plate.setData(style()===8)
  text.setData(style()===0)
  combined.setData(style()===6)
  colored.setData(style()===0||style()===6)
  speedLimit.setData(style()===3||style()===6)
  more.setData(style()===0&&multi.getData())
  playback.setData(style()===0||showSync.getData())
  play.setData(style()===6&&!fixed.getData()||playback.getData()&&(mode()!==0||more.getData()))
 }
 for(const state of [choice,multi,sync,motion,full,date,fixed])state.subscribe(refresh)
 refresh()
 const select=(name,v,items,visible)=>f.dropdown(name,v,items.map((label,value)=>({label,value})),visible?{visible}:{})
 function saveLock(value){
  if(!old)throw Error('先保存整屏，再锁定尺寸。')
  writeName(world,old.id,JSON.stringify({...cfg,lock:value}))
  p.sendMessage(value?'已锁定整屏尺寸，保留原内容。':'已解除尺寸锁定，保留原内容。')
 }
 if(resume)f.label('已恢复未保存的整屏设置，请确认后保存。')
 const boxInfo=cfg.follow&&readTool(toolboxKey(cfg.follow.id))
 const linked=boxInfo?.uid&&boxInfo.uid===cfg.follow.uid
 if(cfg.enabled===false)f.label('当前已关屏。打开「亮屏」并保存后恢复显示。')
 if(cfg.follow){
  const position=cfg.follow.id.split(':').pop().replace(/,/g,'，')
  f.label(linked?'控制箱 · '+(boxInfo.name||position)+(boxInfo.notice?' · '+reportNames[boxInfo.notice]+'优先':''):'控制箱连接已失效，请重新选择。')
 }
 button(cfg.follow?'更换控制箱':'连接控制箱',()=>navigate(draft=>chooseBoardBox(p,b,draft)))
 button('智能模板与轮播',()=>navigate(draft=>guideMenu(p,b,undefined,draft)))
 if(old)button(cfg.lock?'解锁整屏尺寸':'锁定整屏尺寸',()=>saveLock(!cfg.lock))
 if(cfg.guide?.enabled)f.label('当前使用智能模板。下方预设需点「切换到普通整屏并保存」才会生效。')
 select('屏幕显示',choice,panelPresets)
 f.toggle('显示秒',seconds,{visible:clockVisible})
 f.toggle('显示日期（第二行）',date,{visible:clockVisible})
 f.toggle('日期后显示星期',weekday,{visible:weekdayVisible})
 const clockColor=dropdown(f,'时钟颜色',['红','黄','绿','白','青','橙'],cfg.clock?.color??3,clockVisible)
 const example=new ObservableString('')
 const clockPreview=()=>{
  if(style()!==10)return
  const ms=Date.now()
  example.setData('北京时间预览　'+clockText(ms,seconds.getData())+(date.getData()?'\n'+dateText(beijingDay(ms),weekday.getData()):''))
 }
 for(const v of [choice,seconds,date,weekday])v.subscribe(clockPreview)
 clockPreview()
 f.label(example,{visible:clockVisible})
 const readPlate=plateFields(f,cfg,plate)
 const input=(name,initial,visible)=>{
  const v=new ObservableString(initial,{clientWritable:true})
  f.textField(name,v,{visible})
  const read=()=>v.getData().replace(/\u3000/g,' ').trim()
  read.source=v
  return read
 }
 f.label('每行最多 128 字。只填一行时自动居中。',{visible:text})
 f.label('上行用作右侧提示。屏宽至少为高度的 3 倍。',{visible:combined})
 const top=input('上行',cfg.rows?.[0]??'',colored),bottom=input('下行',cfg.rows?.[1]??'',text)
 const preview=new ObservableString('')
 function updatePreview(){
  const lines=[top(),bottom()].filter(Boolean)
  preview.setData(lines.length?'§b文字预览§r\n'+lines.join(full.getData()||mode()===5?'  →  ':'\n'):'输入文字后可在这里预览。')
 }
 for(const state of [top.source,bottom.source,full,motion])state.subscribe(updatePreview)
 updatePreview()
 f.label(preview,{visible:text})
 const limit=input('限速（1–199 km/h）',cfg.limit??'100',speedLimit)
 const hint=top
 const color=dropdown(f,'文字颜色',['红','黄','绿','白','青','橙'],cfg.color??0,colored)
 f.toggle('满屏大字',full,{visible:text})
 f.label('单行横滚自动放大。开启后每行单独播放，翻页始终按上行、下行依次播放。',{visible:text})
 f.toggle('添加轮播内容',multi,{visible:text})
 f.label('上面是第 1 屏。最多 5 屏，留空自动跳过。',{visible:more})
 const pages=Array.from({length:4},(_,i)=>[0,1].map(j=>input('第 '+(i+2)+' 屏 · '+(j?'下行':'上行'),cfg.pages?.[i]?.[j]??'',more)))
 orderFields(f,'轮播页',[[top.source,bottom.source],...pages.map(pair=>pair.map(get=>get.source))],{
  visible:more,describe:rows=>rows.filter(Boolean).join(' / ')
 })
 select('播放方式',motion,['固定显示','向左滚动','向右滚动','向上滚动','向下滚动','翻页','闪烁'],playback)
 const speed=dropdown(f,'播放速度',['慢','正常','快'],cfg.speed??1,play)
 const hold=dropdown(f,'停留时间',['0 秒','1 秒','2 秒','3 秒','4 秒','5 秒'],cfg.hold??0,play)
 const loop=flag(cfg.loop??true)
 f.toggle('循环播放',loop,{visible:play})
 f.label('§b信号灯联动§r',{visible:allowSync})
 f.toggle('按灯色切换字幕',sync,{visible:allowSync})
 f.label(cfg.follow?'联动字幕优先显示。关闭联动后恢复上方内容。':'保存后，在控制箱选择「情报板联动」，再点这块屏。',{visible:showSync})
 const group=dropdown(f,'跟随哪组灯',labels,cfg.signal?.group??0,showSync)
 const signals=captions.map((msg,i)=>input(['红灯时显示','黄灯时显示','绿灯时显示'][i],cfg.signal?.texts[i]??msg,showSync))
 f.label('§b屏幕设置§r')
 const enabled=flag(cfg.enabled!==false),lock=flag(!!cfg.lock)
 f.toggle('亮屏（关闭后保留内容）',enabled)
 f.toggle('锁定尺寸，旁边的新屏单独设置',lock)
 function button(title,fn,visible){
  f.button(title,()=>{
   try{
    if(!p.isValid||!p.hasTag('ldsignal.edit')||p.dimension.id!==r.d.id||dist(b.location,p.location)>100)throw Error('请靠近情报板后重试。')
    const current=r.d.getBlock(b.location)
    if(!vmMatch(current,r.face))throw Error('屏块已移除或朝向已变更。')
    const now=vmScan(current,true)
    if(now.r.id!==r.id||now.old!==old||old&&world.getDynamicProperty(old.id)!==original)throw Error('屏幕已变更，请重新打开。')
    fn();f.close()
   }catch(err){p.sendMessage(String(err))}
  },visible?{visible}:{})
 }
 const readStyles=textStyles(f,colored,cfg.styles,()=>style()===6?[top()]:[top(),bottom(),...(multi.getData()?pages.flat().map(get=>get()):[])],color,[top.source,bottom.source,color.source,multi,choice,...pages.flat().map(get=>get.source)])
 f.toggle('固定显示右侧提示（不滚动）',fixed,{visible:combined})
 // Carry raw input only along this form's return path. Do not save, trim or validate
 // unfinished fields, and never keep a player-wide draft after the form closes.
 const controls=[choice,multi,sync,full,motion,seconds,date,weekday,clockColor.source,
  top.source,bottom.source,limit.source,color.source,...pages.flat().map(get=>get.source),
  speed.source,hold.source,loop,group.source,...signals.map(get=>get.source),
  enabled,lock,fixed,...readPlate.sources,...readStyles.sources]
 const initial=controls.map(v=>v.getData())
 if(resume)resume.values.forEach((value,i)=>{
  if(value!==initial[i])controls[i].setData(value)
 })
 function navigate(open){
  const values=controls.map(v=>v.getData())
  const draft=values.some((v,i)=>v!==initial[i])?{id:r.id,old,raw:original,values}:undefined
  nextForm(p,()=>open(draft))
 }
 function saveBoard(one=false,ordinary=false){
  if(!one&&!ordinary&&cfg.guide?.enabled){
   if(enabled.getData()===(cfg.enabled!==false)){
    if(lock.getData()!==!!cfg.lock)return saveLock(lock.getData())
    throw Error('仍在显示智能模板。要使用上方预设，请点「切换到普通整屏并保存」。')
   }
   vmSave(r,old,{...cfg,lock:lock.getData(),enabled:enabled.getData()})
   return
  }
  if(!Number.isInteger(style())||style()<0||style()>10||!Number.isInteger(mode())||mode()<0||mode()>6)throw Error('请重新选择显示内容和播放方式。')
  const rows=style()===6?[hint(),cfg.rows?.[1]??'']:style()===0?[top(),bottom()]:cfg.rows??['','']
  if(style()===6&&(!hint()||one||r.w<3*r.h))throw Error('请填写提示，并选择宽度至少为高度 3 倍的整屏。')
  const extra=style()!==0?cfg.pages:multi.getData()?pages.map(pair=>pair.map(get=>get())):undefined
  const signal=showSync.getData()?{group:group(),texts:signals.map(get=>get())}:undefined
  if([...rows,...(extra?.flat()??[]),...(signal?.texts??[])].some(s=>Array.from(s).length>128||/[§\x00-\x1f]/.test(s)))throw Error('每行最多 128 字，请勿输入格式符或控制符。')
  if((style()===3||style()===6)&&!/^[1-9]\d?$|^1\d\d$/.test(limit()))throw Error('限速请填 1–199 的整数。')
  if(!style()&&!signal&&!extra?.flat().some(Boolean)&&!rows.some(Boolean)){
   if(one)throw Error('请先填写单格内容。')
   if(old&&!ordinary&&lock.getData()!==!!cfg.lock)return saveLock(lock.getData())
   throw Error('请先填写内容。原屏幕已保留，删除请点「清空整屏」。')
  }
  const styles=colored.getData()?readStyles():cfg.styles
  const target=one?vmScan(b,false,true).r:r
  const next={
   centerSteps:one?undefined:cfg.centerSteps,hidden:cfg.hidden,styles,
   guide:cfg.guide?{...cfg.guide,enabled:false}:undefined,
   full:full.getData(),pages:extra,signal,lock:one||lock.getData(),follow:cfg.follow,
   rows,enabled:enabled.getData(),style:style(),art:cfg.art,
   clock:style()===10?{
    seconds:seconds.getData(),date:date.getData(),weekday:weekday.getData(),color:clockColor()
   }:cfg.clock,
   ...(style()===8?readPlate():{plateLanes:cfg.plateLanes,plateColor:cfg.plateColor}),
   fixed:fixed.getData(),limit:style()===3||style()===6?limit():cfg.limit??'100',
   color:color(),mode:mode(),speed:speed(),hold:hold(),loop:loop.getData()
  }
  if(JSON.stringify(next).length>10000)throw Error('内容过长，请精简文字或模板。')
  if(one&&old)vmSave(vmRemainder(old,b.location),old,cfg,{r:target,cfg:next})
  else vmSave(target,old,next)
  p.sendMessage('已保存 '+target.w+' × '+target.h+' 情报板。'+(signal&&!cfg.follow?'请在控制箱的情报板联动中点选此屏。':''))
 }
 if(cfg.guide?.enabled)button('切换到普通整屏并保存',()=>saveBoard(false,true))
 button(cfg.guide?.enabled?'保存整屏亮屏与锁定（保留模板）':'保存整屏',()=>saveBoard())
 if(r.w*r.h>1){
  if(old){
   const rest=vmRemainder(old,b.location),lost=r.w*r.h-rest.w*rest.h-1
   f.label('单独设置此格后，原内容保留在 '+rest.w+' × '+rest.h+' 屏。'+(lost?'另有 '+lost+' 格将清空显示。':'其余格全部保留。'))
  }
  button('只设置点击的这一格',()=>saveBoard(true))
 }

 f.label('§b屏幕工具§r · 以下操作使用已保存的内容。')
 if(old)button('复制已保存内容',()=>{
  panelCopies.set(p.id,world.getDynamicProperty(old.id))
  p.sendMessage('已复制。打开另一块屏即可粘贴，离线后清空。')
 })
 const clip=panelCopies.get(p.id)
 if(clip){
  const source=JSON.parse(clip)
  const summary=source.guide?.enabled?'智能模板 × '+source.guide.items.length:source.signal?'联动字幕':panelPresets[source.style??0]
  f.label('剪贴板 · '+summary+'。'+(old?'将覆盖本屏内容和模板。':'')+'保留目标屏的亮屏状态、尺寸、锁定、模型、微调和控制箱。')
  button(old?'粘贴并覆盖本屏内容':'粘贴到此屏',()=>{
   if(panelCopies.get(p.id)!==clip)throw Error('剪贴板已变化，请重新打开。')
   vmSave(r,old,pastePanel(clip,cfg,r))
   p.sendMessage('已粘贴，可继续粘贴到其他屏。')
  })
 }
 if(old)button('文字居中微调',()=>navigate(draft=>calibratePanel(p,b,draft)))
 button('手动扩展与模型',()=>navigate(draft=>panelSize(p,b,draft)))
 button('设置道路路况',()=>navigate(draft=>roadMenu(p,b,'',draft)))
 if(cfg.follow)button('解除控制箱联动',()=>{
  vmSave(r,old,{...cfg,follow:undefined});p.sendMessage('已解除控制箱联动，保留屏幕内容。')
 })
 if(old){
  const confirm=new ObservableBoolean(false)
  f.button('清空整屏',()=>confirm.setData(true))
  f.label('将删除整屏内容、模板、尺寸锁定和控制箱连接。只想熄屏请关闭「亮屏」。',{visible:confirm})
  button('确认清空整屏',()=>{vmForget(old);p.sendMessage('已清空整屏。')},confirm)
 }
 f.button('取消',()=>f.close())
 await f.show()
}

let epoch=0,scannedView=-1
function retryDevices(c){
 for(const e of c.list)e.retry=false
 c.retry=false;c.dirty=true;retries.add(c)
}
// Share controller buckets. Only the old and new neighbourhoods participate
// when an observer moves. No second world-wide device registry.
let machineCount=0,machineView=[]
function watchMachine(e,d,p,radius,visit){
 const k=cell(d,p.x>>7,p.z>>7)
 if(!cells.has(k))cells.set(k,new Set())
 const bucket=cells.get(k),group=bucket.machines??=new Set()
 group.add(e);machineCount++
 e.spatial={d,p,radius,visit}
 e.unwatch=()=>{
  if(!group.delete(e))return
  machineCount--
  if(!group.size&&!bucket.size)cells.delete(k)
 }
}
function visitMachines(players){
 if(machineView.length===players.length&&players.every((p,i)=>{
  const v=machineView[i]
  return p===v.player&&v.d.id===p.dimension.id&&dist(p.location,v.p)<.01
 }))return
 const next=players.map(player=>({player,d:player.dimension,p:{...player.location}}))
 const local=new Set()
 for(const {d,p} of [...machineView,...next]){
  const x=p.x>>7,z=p.z>>7
  for(let i=x-2;i<=x+2;i++)for(let j=z-2;j<=z+2;j++){
   const group=cells.get(cell(d,i,j))?.machines
   if(group)for(const e of group)local.add(e)
  }
 }
 machineView=next
 for(const e of local){
  const m=e.spatial
  let zone
  for(const v of next)if(m.d.id===v.d.id&&dist(m.p,v.p)<m.radius**2){
   zone=(zone??'')+v.player.id+'/'+(v.p.x>>4)+'/'+(v.p.z>>4)+';'
  }
  if(zone||m.zone)try{m.visit(e,zone?players:null,zone!==m.zone)}catch(err){console.warn("LD Signal viewer "+err);continue}
  m.zone=zone
 }
}
function refresh(){
  if(!cells.size&&!live.size&&!fillCells.size&&!vmCells.size)return
  const players=world.getAllPlayers()
  if(machineCount)visitMachines(players)
  const level=fillCells.size?refreshFill(players):undefined
  if(!cells.size&&!live.size&&!vmCells.size)return
  const stamp4=profileUntil>=0?Date.now():0;updateViewers(players,true);if(stamp4)cost.view+=Date.now()-stamp4
  if(vmCells.size)vmRefresh(level)
  if(!cells.size&&!live.size)return
  // No spatial changes. Keep validation and retries on their normal cadence.
  if(scannedView===viewRevision){
   for(const c of live)if(c.retry)retryDevices(c)
   return
  }
  epoch++
  const stamp5=profileUntil>=0?Date.now():0;
  batchLayout=[]
  try{for(const v of viewers)nearby(v.player.dimension,v.p,128)}
  finally{batchLayout=undefined}
  if(stamp5)cost.index+=Date.now()-stamp5
  let expired,affected
  for(const [id,{d,x,y,z}] of loaded){
    const center={x:x+7.5,y:y+7.5,z:z+7.5}
    if(nearLED(d,center,160))continue
    const set=cells.get(cell(d,x>>7,z>>7))
    if(set){
      (expired??=new Set()).add(id);
      (affected??=new Set()).add(set)
    }
    loaded.delete(id)
  }
  if(affected)for(const set of affected)for(const c of set){
    if(typeof c!=='string'&&c.paged&&expired.has(section(c.d,c.p))){
      set.delete(c);boxes.delete(c.id)
    }
  }
  for(const c of live){
    if(c.seen!==epoch){
      if(screens.size||ledHosts.size)for(const e of c.list)clearText(e)
      c.list=null;c.plan=null;c.frames=null;if(c.call)c.call=null
      sleep(c)
    }else if(c.retry)retryDevices(c)
  }
  scannedView=viewRevision
}
let timer,scan,indexed=false
// Dedicated road groups share only the device ownership checks.
const roads=[],roadIndex=new Map(),roadHeads=new Map(),roadDoors=new Map(),closureBoards=new Map()
const remoteGroup='lds:road_group'
const controlled=e=>roadDoors.has(e.id)
const roadPermit=e=>roadDoors.get(e.id)?.roadPermit(e)??false
function roadAspect(d,e){
 if(roadHeads.size)return roadHeads.get(key(d,e))?.roadAspect(d,e)
}
function roadIndexState(slot,old,next){
 const r=roadIndex.get(slot)
 for(const [field,map] of [['heads',roadHeads],['doors',roadDoors],['boards',closureBoards]]){
  if(old[field]===next[field])continue
  for(const v of old[field])map.delete(v.id??v)
  for(const v of next[field])map.set(v.id??v,r)
 }
}
function registerRoad(slot){
 const r=makeRoad(slot)
 roads.push(r);roadIndex.set(slot,r)
 return r
}
function loadRoads(){
 for(const r of roads)r.stop()
 roads.length=0
 for(const m of [roadIndex,roadHeads,roadDoors,closureBoards])m.clear()
 for(const id of world.getDynamicPropertyIds()){
  const match=/^lds:municipal(?:_(\d+))?$/.exec(id)
  if(match)registerRoad(Number(match[1]??0))
 }
 roads.sort((a,b)=>a.slot-b.slot)
 for(const r of roads)r.restore()
}
function createRoad(raw){
 const name=raw.trim()
 if(!name||name.length>16||/[§\r\n]/.test(name)||roads.some(r=>r.state.name===name))throw Error('请输入唯一组名，限 1–16 字。')
 const slot=Math.max(4,(roads.at(-1)?.slot??0)+1)
 const r=registerRoad(slot)
 try{r.roadSave({...r.state,name})}catch(err){roadIndex.delete(slot);roads.pop();throw err}
 return r
}
function remoteInHand(p,token){
 if(!p.isValid||!p.hasTag('ldsignal.edit')||p.selectedSlotIndex!==token.index)throw Error('请保持手持原遥控器，并检查权限。')
 const inv=p.getComponent('minecraft:inventory').container,item=inv.getItem(token.index)
 if(item?.typeId!=='bct:remote'||item.getDynamicProperty(remoteGroup)!==token.id)throw Error('遥控器已更换，请重新操作。')
 return {inv,item}
}
function writeRemote(p,token,r){
 const {inv,item}=remoteInHand(p,token)
 item.setDynamicProperty(remoteGroup,r?.slot)
 item.setLore(r?['管制组 #'+r.slot+' · '+r.state.name]:[])
 inv.setItem(token.index,item)
 token.id=r?.slot
 if(remoteInHand(p,token).item.getDynamicProperty(remoteGroup)!==token.id)throw Error('写入失败。')
}
function roadMenuRemote(p,token,page=0){
 const f=new CustomForm(p,'交通管制 · 写入遥控器')
 const input=new ObservableString('',{clientWritable:true})
 f.textField('新管制组名称',input)
 function button(label,fn){
  f.button(label,()=>{
   f.close()
   try{remoteInHand(p,token);fn()}catch(err){if(p.isValid)p.sendMessage(String(err.message??err))}
  })
 }
 function choose(r){
  writeRemote(p,token,r)
  p.sendMessage(r?'已写入「'+r.state.name+'」':'已清除本遥控器的绑定。')
 }
 button('创建并写入',()=>choose(createRoad(input.getData())))
 if(token.id!==undefined)button('仅清除本遥控器绑定',()=>choose(undefined))
 for(const r of roads.slice(page*10,page*10+10))
  button('#'+r.slot+' · '+r.state.name+' · '+r.state.mode,()=>choose(r))
 const flip=n=>system.run(()=>{if(p.isValid)roadMenuRemote(p,token,n).catch(err=>p.sendMessage(String(err)))})
 if(page)button('上一页',()=>flip(page-1))
 if(roads.length>(page+1)*10)button('下一页',()=>flip(page+1))
 return f.show()
}
function cabinetClosures(c){
 const groups=new Set()
 for(const head of c.list??[]){
  const r=roadHeads.get(key(c.d,head))
  if(r&&r.state.mode!=='通行')groups.add(r.state.name+' · '+r.state.mode)
 }
 return [...groups]
}
function makeRoad(slot){
 const suffix=slot?'_'+slot:''
 const remoteKey='lds:municipal'+suffix
 const defaultName=slot?'专用组 '+(slot+1):'市府大路'
 const emptyRoad=()=>({name:defaultName,doors:[],heads:[],boards:[],mode:'通行'})
 let roadControl=emptyRoad(),roadTimer,roadReady=0
 const controlled=e=>roadControl.doors.includes(e.id)
 const roadGates=()=>roadControl.doors.map(id=>gateManager?.gates.get(id))
 // Limit temporary chunk tickets to the two entrances. Persist only successful adds.
 const areaKey='lds:municipal_areas'+suffix
 function roadAreas(add){
  const areas=JSON.parse(world.getDynamicProperty(areaKey)??'[]'),keep=[]
  if(!add){
   for(const a of areas){
    if(!/^lds_road_[0-9]+_[0-9]+$/.test(a.name))continue
    try{world.getDimension(a.dim).runCommand('tickingarea remove '+a.name)}catch{keep.push(a)}
   }
   if(areas.length)world.setDynamicProperty(areaKey,keep.length?JSON.stringify(keep):undefined)
   return
  }
  const sites=roadGates()
  if(!sites.length){
   const seen=new Set()
   for(const h of roadControl.heads){
    const id=h.dim+':'+(h.pos.x>>4)+','+(h.pos.z>>4)
    if(seen.has(id))continue
    seen.add(id)
    sites.push({d:world.getDimension(h.dim),g:{p:h.pos,n:1,axis:0}})
   }
  }
  sites.forEach((e,i)=>{
   if(!e||areas.some(a=>a.i===i))return
   const {p,axis,n}=e.g,d=e.d,name='lds_road_'+Date.now()+''+slot+'_'+i
   const x=p.x+(axis?0:n-1),z=p.z+(axis?n-1:0)
   try{
    if(d.runCommand('tickingarea add '+[p.x-32,p.y,p.z-32,x+32,p.y,z+32,name].join(' ')).successCount){
     areas.push({i,dim:d.id,name})
     world.setDynamicProperty(areaKey,JSON.stringify(areas))
    }
   }catch(err){console.warn('LD Signal 区块加载失败 '+err)}
  })
 }
 function roadAspect(d,e){
  if(roadControl.mode==='通行'||!roadControl.heads.some(h=>h.id===key(d,e)))return
  return e.kind===6?0:roadControl.mode==='黄灯'&&e.roadAmber?320:319
 }
 function roadRefresh(){
  for(const c of live){
   let changed=false
   for(const e of c.list)if(roadControl.heads.some(h=>h.id===key(c.d,e))){
    e.roadAmber=roadControl.mode==='黄灯'&&eightWayAspect(e.last)===3
    forgetAspect(e);changed=true
   }
   if(changed){c.dirty=true;render(c,half())}
  }
  for(const set of vmCells.values())for(const e of set)if(roadControl.boards.includes(e.id)){
   vmSleep(e);e.disabled=false;boardRevision=-1
  }
 }
 function roadSave(next){
  world.setDynamicProperty(remoteKey,JSON.stringify(next))
  roadIndexState(slot,roadControl,next)
  roadControl=next
 }
 // Sleeping cabinets will resume their current phase when a viewer returns.
 function roadOffline(amber){
  for(const h of roadControl.heads){
   try{
    const d=world.getDimension(h.dim),b=d.getBlock(h.pos)
    if(!b||b.typeId!==kinds[h.kind]||ownerAt(d,h.pos))continue
    const a=b.permutation,green=a.getState('lds:u')===10?a.getState('lds:t')===3:a.getState('lds:s')===1
    const yellow=a.getState('lds:u')===10&&a.getState('lds:t')===2
    paint(d,{...h.pos,kind:h.kind,last:-1},h.kind===6?0:amber&&(green||yellow)?320:319)
   }catch{}
  }
 }
 function hasLights(){return roadControl.heads.some(h=>h.kind!==6)}
 function validateGroup(){
  if(!roadControl.doors.length&&!hasLights())throw Error('请至少绑定一扇门或一盏入口灯。倒计时和情报板不能单独封路。')
  roadGates().forEach((e,i)=>{
   if(!e||e.g.removing)throw Error('第 '+(i+1)+' 扇门缺失，请检查绑定。')
   if(e.g.source)throw Error('第 '+(i+1)+' 扇门仍有独立控制源。')
  })
 }
 function beginClosure(){
  checkRemote()
  validateGroup()
  roadSet(hasLights()?'黄灯':'关门中')
 }
 function redConfirmed(){
  if(!roadControl.heads.length)return roadControl.doors.length>0
  try{
   return roadControl.heads.every(h=>{
    const b=world.getDimension(h.dim).getBlock(h.pos)
    if(b?.typeId!==kinds[h.kind])return false
    const a=b.permutation
    const expect=isSlanted(a,h.kind)?[1,h.kind===6?0:1,10]:encoding[h.kind===6?0:319]
    return ['lds:s','lds:t','lds:u'].every((k,i)=>a.getState(k)===expect[i])
   })
  }catch{return false}
 }
 // A missing block or unloaded chunk is never a falling edge.
 let wireTask
 function wireLevel(input=roadControl.input){
  if(!input)return false
  try{
   const b=world.getDimension(input.dim).getBlock(input.pos)
   if(b?.typeId!==input.type)return
   if(input.type==='minecraft:lever')return b.permutation.getState('open_bit')
   const power=b.permutation.getState('redstone_signal')??b.getRedstonePower()
   if(typeof power==='number')return power>0
  }catch{}
 }
 function checkRemote(){
  if(roadControl.wired||wireLevel()!==false)throw Error('红石优先，请检查输入并等待断电解封完成。')
 }
 function wireUpdate(){
  const high=wireLevel(),s=roadControl
  if(high===undefined)return
  if(!high){
   if(s.wired&&s.mode!=='解封中')roadSet('解封中',true)
   return
  }
  if(!s.wired||s.mode==='解封中'){
   // Reassertion while opening keeps the entrance red throughout.
   roadSet(!hasLights()?'关门中':s.mode==='通行'?'黄灯':['解封中','调节中','悬停'].includes(s.mode)?'清场':s.mode,true,0)
   return
  }
  if(s.mode==='清场'&&system.currentTick>=roadReady){
   if(!redConfirmed()){
    if(system.currentTick%20<2)roadOffline(false)
    return
   }
   if(roadGates().every(e=>e&&!e.g.removing&&!e.g.source))roadSet('关门中')
  }
  if(s.mode==='关门中'&&system.currentTick%20<2){
   for(const e of roadGates())if(e?.stop&&!e.g.removing&&!e.g.source&&system.currentTick>=e.next)gateService().remote(e,false)
  }
 }
 function watchInput(){
  if(wireTask!==undefined)system.clearRun(wireTask)
  wireTask=roadControl.input?system.runInterval(wireUpdate,2):undefined
 }
 function bindInput(b){
  const input={dim:b.dimension.id,pos:b.location,type:b.typeId}
  if(roadControl.input){
   if(key(b.dimension,b.location)!==roadControl.input.id)throw Error('请先在菜单移除旧输入。')
   roadSave({...roadControl,input:undefined});watchInput()
   return '已解绑红石输入'
  }
  validateGroup()
  if(wireLevel(input)!==false)throw Error('请先断电再绑定。')
  input.id=key(b.dimension,b.location)
  const xyz=[input.pos.x,input.pos.y,input.pos.z].join('/')
  for(const e of gateService().gates.values())if(e.d.id===input.dim&&e.g.output===xyz)throw Error('不能使用门的输出拉杆。')
  if(roads.some(r=>r.state.input?.id===input.id))throw Error('输入已被其他组使用。')
  roadSave({...roadControl,input});watchInput()
  return '已绑定红石输入 · '+roadControl.name
 }
 // Reacquiring a ticket can take several ticks. Start the group together.
 let readyForMotion=false,checkedAt=-1,releaseJob
 function spansLoaded(){
  if(readyForMotion)return true
  if(checkedAt===system.currentTick)return false
  checkedAt=system.currentTick
  try{
   for(const gate of roadGates()){
    if(!gate||gate.g.removing)return false
    const {p,n,axis}=gate.g
    for(let i=0;i<n;i+=16){
     if(!gate.d.getBlock({x:p.x+(axis?0:i),y:p.y,z:p.z+(axis?i:0)}))return false
    }
    if(!gate.d.getBlock({x:p.x+(axis?0:n-1),y:p.y,z:p.z+(axis?n-1:0)}))return false
   }
  }catch{return false}
  readyForMotion=true
  return true
 }
 function roadPermit(e){
  if(!spansLoaded())return false
  if(roadControl.input&&(roadControl.wired?wireLevel()!==!e.g.target:wireLevel()!==false))return false
  if(roadControl.mode==='调节中')return e.g.target===roadControl.goal&&redConfirmed()
  return e.g.target===1?roadControl.mode==='解封中':roadControl.mode==='关门中'&&redConfirmed()
 }
 function positionRoad(percent){
  checkRemote()
  validateGroup()
  if(!roadControl.doors.length)throw Error('本组没有门。')
  if(percent===null)return roadSet('悬停')
  if(!Number.isInteger(percent)||percent<0||percent>100)throw Error('请输入 0–100 的整数。')
  if(percent===100)return roadSet('解封中')
  const goal=percent/100
  if(hasLights()){
   if(roadControl.mode==='通行')return roadSet('黄灯',false,goal)
   if(roadControl.mode==='黄灯'||system.currentTick<roadReady||!redConfirmed())throw Error('请等待清场并确认入口红灯。')
  }
  roadSet(goal?'调节中':'关门中',false,goal)
 }
 function roadSet(mode,wired=roadControl.wired,goal=roadControl.goal){
  readyForMotion=false;checkedAt=-1
  if(mode==='关门中')goal=0
  if(mode==='解封中')goal=1
  if(mode==='通行'||mode==='已封闭'||mode==='悬停')goal=undefined
  if(!roadControl.doors.length&&mode==='解封中')mode='通行'
  if(!roadControl.doors.length&&mode==='清场')mode='关门中'
  roadSave({...roadControl,mode,goal,wired:mode==='通行'?undefined:wired})
  roadReady=system.currentTick+(mode==='黄灯'?60:mode==='清场'?100:0)
  if(roadTimer!==undefined)system.clearRun(roadTimer)
  roadTimer=undefined
  if(['黄灯','关门中','解封中','调节中'].includes(mode))roadTimer=system.runInterval(roadTick,10)
  // A short stop followed by a reverse must not unload the distant gate in between.
  if(releaseJob!==undefined)system.clearRun(releaseJob)
  releaseJob=undefined
  if(mode==='悬停')releaseJob=system.runTimeout(()=>{
   releaseJob=undefined
   if(roadControl.mode==='悬停')roadAreas(false)
  },100)
  else roadAreas(mode!=='通行'&&mode!=='已封闭')
  roadRefresh()
  if(mode!=='通行')roadOffline(mode==='黄灯')
  if(['关门中','解封中','调节中','悬停'].includes(mode)){
   for(const e of roadGates())if(e&&!e.g.removing&&!e.g.source)gateService().remote(e,mode==='悬停'?e.g.progress:goal)
  }
 }
 function roadTick(){
  const mode=roadControl.mode
  if(mode==='黄灯'){
   if(system.currentTick>=roadReady)roadSet('清场')
   else if(system.currentTick===roadReady-50)roadOffline(true)
   return
  }
  const open=mode==='解封中'
  if(!open&&mode!=='关门中'&&mode!=='调节中')return
  const goal=roadControl.goal
  const doors=roadGates()
  for(const e of doors)if(e&&!e.g.removing&&e.stop?.startsWith('区块未加载')&&system.currentTick>=e.next)gateService().remote(e,goal)
  if(roadControl.input&&(roadControl.wired?wireLevel()!==!open:wireLevel()!==false))return
  if(!doors.length&&!open&&!redConfirmed()){roadOffline(false);return}
  if(doors.every(e=>e&&!e.g.removing&&!e.stop&&e.check&&e.g.target===goal&&e.g.progress===goal))
   roadSet(open?'通行':goal?'悬停':'已封闭')
 }
 function roadBind(b){
  checkRemote()
  if(roadControl.mode!=='通行')throw Error('请先完成解封。')
  const d=b.dimension,pos=b.location,k=kinds.indexOf(b.typeId)
  if(b.typeId==='minecraft:lever'||b.typeId==='minecraft:redstone_wire')return bindInput(b)
  if(roadControl.input)throw Error('修改设备前请先移除红石输入。')
  let field,id,value
  if((b.typeId==='bct:gate'||b.typeId==='bct:steel_gate')){
   const e=gateService().owner(d,pos)
   if(!e||e.g.removing||e.g.source||e.g.progress!==1||e.g.target!==1)throw Error('请先断开控制源并将门完全打开。')
   field='doors';id=value=e.id
  }else if(b.typeId===vmType){
   field='boards';id=value=vmAt(d,pos)?.id
  }else if([0,1,2,3,4,6,7,8].includes(k)&&ownerAt(d,pos)){
   field='heads';id=key(d,pos);value={id,dim:d.id,pos,kind:k}
  }
  if(!id)throw Error('请选择已打开的门、已接线的机动车灯、非机动车灯、倒计时或已配置的情报板。')
  const old=roadControl[field],rest=old.filter(v=>(v.id??v)!==id),add=rest.length===old.length
  const other=roads.find(r=>r.slot!==slot&&r.state[field].some(v=>(v.id??v)===id))
  if(other)throw Error('设备已属于「'+other.state.name+'」，请先在那里解绑。')
  if(add&&field!=='doors'&&rest.length>=64)throw Error('此类设备已达 64 个。')
  if(add)rest.push(value)
  roadSave({...roadControl,[field]:rest})
  return roadControl.name+' · '+(add?'已绑定 ':'已解绑 ')+id
 }
 function roadPanel(p,token){
  const state=roadControl,f=new CustomForm(p,roadControl.name+' · '+state.mode)
  const action=(name,fn,admin=false)=>f.button(name,()=>{
   f.close()
   if(!p.isValid||!p.hasTag('ldsignal.edit'))return
   try{
    remoteInHand(p,token)
    if(!admin)checkRemote()
    if(state!==roadControl)throw Error('状态已改变，请重新查看。')
    fn()
    p.sendMessage(roadControl.name+' · '+roadControl.mode)
   }catch(err){p.sendMessage(String(err.message??err))}
  })
  action('更换或新建管制组',()=>system.run(()=>roadMenuRemote(p,token).catch(err=>p.sendMessage(String(err)))),true)
  f.label('潜行点设备绑定或解绑 · 门 '+state.doors.length+' · 入口灯 '+state.heads.filter(h=>h.kind!==6).length+' · 情报板 '+state.boards.length)
  roadGates().forEach((e,i)=>f.label('门 '+(i+1)+' · '+(e?(e.stop||'开度 '+Math.round(e.g.progress*100)+'%'):'设备缺失')))
  if(state.input){
   const level=wireLevel()
   f.label('红石 '+state.input.id+' · '+(level===undefined?'输入不可读，请恢复原输入':level?'通电接管':state.wired?'等待所有门全开':'断电 · 遥控可用'))
   if(!state.wired&&state.mode==='通行'&&level!==true)action('移除红石输入',()=>{
    if(wireLevel()===true)throw Error('请先断电。')
    roadSave({...state,input:undefined});watchInput()
   },true)
   if(state.wired||level!==false)return f.show()
  }else f.label('潜行点断电的拉杆或红石粉，绑定封路输入。')
  if(state.doors.length&&!['黄灯','清场'].includes(state.mode)){
   if(['调节中','关门中','解封中'].includes(state.mode))action('停止 · 保持当前开度',()=>positionRoad(null))
   const percent=new ObservableString('50',{clientWritable:true})
   f.textField('目标开度（0–100%）',percent)
   action('半开 · 50%',()=>positionRoad(50))
   action('执行指定开度',()=>{
    const v=percent.getData().trim()
    if(!/^\d{1,3}$/.test(v))throw Error('请输入 0–100 的整数。')
    positionRoad(Number(v))
   })
   if(state.mode!=='通行'&&state.mode!=='已封闭')action('确认清场 · 全关',()=>positionRoad(0))
  }
  if(state.mode==='通行'){
   action(!hasLights()?'关闭已绑定的门':state.doors.length?'准备封路 · 入口转红':'仅管制入口灯',beginClosure)
   const field=new ObservableString(state.name,{clientWritable:true})
   f.textField('分组名称',field)
   action('保存组名',()=>{
    const name=field.getData().trim()
    if(!name||name.length>16||/[§\r\n]/.test(name)||roads.some(r=>r.slot!==slot&&r.state.name===name))
     throw Error('组名须唯一，长度 1–16，不能含换行或颜色代码。')
    roadSave({...state,name});writeRemote(p,token,roadIndex.get(slot))
    p.sendMessage('已保存组名 '+name)
   })
   action('清空绑定…',()=>{
    const confirm=new CustomForm(p,'清空「'+state.name+'」的设备绑定？')
    confirm.button('确认清空',()=>{confirm.close();try{remoteInHand(p,token);checkRemote();if(roadControl===state){roadSave({...emptyRoad(),name:state.name});watchInput()}}catch{}})
    confirm.show().catch(()=>{})
   })
  }else{
   if(state.doors.length&&state.mode==='清场'){
    roadOffline(false)
    if(!redConfirmed())f.label('入口红灯尚未确认，请检查灯具及区块。')
    action('确认道路已清空 · '+(state.goal>0&&state.goal<1?'开度 '+Math.round(state.goal*100)+'%':'全关'),()=>{
     if(system.currentTick<roadReady||!redConfirmed())throw Error('请等待清场并确认所有入口红灯。')
     positionRoad(state.goal>0&&state.goal<1?Math.round(state.goal*100):0)
    })
   }
   action(!state.doors.length?'解除入口灯管制':hasLights()?'解封 · 全部门开启后恢复':'打开已绑定的门',()=>roadSet('解封中'))
  }
  return f.show()
 }

 function restore(){
   roadControl=JSON.parse(world.getDynamicProperty(remoteKey)??'null')??emptyRoad()
   roadControl.name??=defaultName
   roadIndexState(slot,emptyRoad(),roadControl)
   watchInput()
   if(roadControl.mode==='通行'&&world.getDynamicProperty(areaKey))roadAreas(false)
   if(roadControl.mode!=='通行')roadSet(['解封中','已封闭','悬停'].includes(roadControl.mode)?roadControl.mode:'清场')
 }
 function stop(){
   if(releaseJob!==undefined)system.clearRun(releaseJob)
   if(wireTask!==undefined)system.clearRun(wireTask)
   wireTask=undefined
   roadAreas(false)
   if(roadTimer!==undefined)system.clearRun(roadTimer)
   roadTimer=undefined
 }
 return {slot,get state(){return roadControl},restore,stop,controlled,checkRemote,beginClosure,positionRoad,roadPermit,roadAspect,roadPanel,roadBind,roadSet,roadSave,redConfirmed,roadGates,areaKey}
}

let gateManager
// Shared wall clock for visible gate screens only. No block reads, writes or world scan.
const gateClocks=new Set()
let gateClockTimer,gateClockSecond,gateClockPage,lastGatePulse
// Per row: vertical offset in model units, DebugText scale. Index 0 is portrait.
const gateTimeLayout=[
 [[4,.36],[1.65,.40],[-1.65,.34],[-4,.36]],
 [[1.18,.39],[-1.18,.36]]
]
const gateWelcomeLayout=[
 [[1.8,.59],[-1.8,.59],[0,.46],[0,.40]],
 [[0,.48],[0,.36]]
]
const gateWelcomePage={layout:gateWelcomeLayout,lines:[['§l欢迎','§l光临','',''],['§l欢迎光临','']]}
function gateClockLines(ms){
 const sec=Math.floor(ms/1000)
 if(sec!==gateClockSecond){
  gateClockSecond=sec
  if(sec%9>=6)gateClockPage=gateWelcomePage
  else{
   const t=new Date(ms+28800000)
   const two=n=>String(n).padStart(2,'0')
   const time=clockText(ms,true)
   const date=two(t.getUTCMonth()+1)+'-'+two(t.getUTCDate())
   const weekday='星期'+'日一二三四五六'[t.getUTCDay()]
   gateClockPage={layout:gateTimeLayout,lines:[
    ['§l'+time.slice(0,5),'§l'+time.slice(6),date,weekday],
    ['§l'+time,date+' '+weekday]
   ]}
  }
 }
 return gateClockPage
}
function detachGateClock(v){
 gateClocks.delete(v);v.gateClock=undefined
 if(!gateClocks.size&&gateClockTimer!==undefined){
  system.clearRun(gateClockTimer);gateClockTimer=undefined
 }
}
function gateRowY(type,base,offset,scale){
 return base+((type?19.5:19.2)+offset)/16+.115*scale
}
// Keep the same shapes and per-viewer copies when pages change or the gate moves.
function placeGateRow(v,text,layout){
 const row=rowsByShape.get(text),[dy,size]=layout
 const loc={...row.loc,x:v.x+.5+v.dx*5.12/16,z:v.z+.5+v.dz*5.12/16,y:gateRowY(v.gateType,v.y,dy,size)}
 row.loc=loc
 text.scale=size;text.setLocation(loc)
 for(const copy of row.copies){copy.scale=size;copy.setLocation(loc)}
}
function refreshGateClock(v,page){
 if(v.gateClock===page)return
 const type=v.gateType,lines=page.lines[type],layout=page.layout[type]
 const resize=v.gateLayout!==layout
 for(let i=0;i<lines.length;i++){
  const text=v.text[i],line=lines[i]?v.clockTint+lines[i]:' '
  if(resize)placeGateRow(v,text,layout[i])
  if(rowsByShape.get(text).line!==line)writeRow(text,line)
 }
 v.gateLayout=layout;v.gateClock=page
}
function pulseGateClocks(){
 const ms=Date.now(),second=Math.floor(ms/1000)
 if(lastGatePulse===second)return
 lastGatePulse=second
 const page=gateClockLines(ms)
 for(const v of gateClocks){
  try{refreshGateClock(v,page)}catch{clearCaption(v)}
 }
}
const steelViews=new Set()
const steelInk={red:1,green:.49,blue:.40,alpha:1}
const steelSize=.265
let steelTimer
function steelLine(ms,label){
 const d=new Date(ms+28800000),two=n=>String(n).padStart(2,'0')
 return label+' '+d.getUTCFullYear()+'年'+two(d.getUTCMonth()+1)+'月'+two(d.getUTCDate())+'日 星期'+'日一二三四五六'[d.getUTCDay()]+' '+two(d.getUTCHours())+':'+two(d.getUTCMinutes())+':'+two(d.getUTCSeconds())+' '
}
function stopSteel(v){
 steelViews.delete(v)
 if(!steelViews.size&&steelTimer!==undefined){system.clearRun(steelTimer);steelTimer=undefined}
}
function scrollSteel(v,ms){
 const second=Math.floor(ms/1000)
 if(v.steelSecond!==second){
  v.chars=Array.from(steelLine(ms,v.label))
  v.steelSecond=second
 }
 updateRing(v,ms)
 const phase=ms/400,base=Math.floor(phase),fraction=phase-base
 for(let i=0;i<4;i++){
  const shape=v.text[i],row=rowsByShape.get(shape)
  const glyph=v.chars[(base+i)%v.chars.length],line=glyph===' '?' ':'§l'+glyph
  if(row.line!==line)writeRow(shape,line)
  const offset=(i-1.5-fraction+.5)*1.04/16
  const loc={...row.loc,x:v.x+.5+v.dx*5.12/16+v.dz*offset,z:v.z+.5+v.dz*5.12/16-v.dx*offset,y:v.y+22.39/16+.115*steelSize}
  row.loc=loc
  shape.setLocation(loc)
  for(const copy of row.copies)copy.setLocation(loc)
 }
}
function steelCaption(v,d,pos,x,z,list,label){
 const yaw=x?-90*x:z>0?180:0
 const signature='steel|'+yaw+'|'+label
 Object.assign(v,{x:pos.x,y:pos.y,z:pos.z,dx:x,dz:z})
 if(!v.text||v.signature!==signature){
  clearCaption(v)
  Object.assign(v,{signature,label,steelSecond:undefined,text:[],list:[]})
  for(let i=0;i<4;i++)addSignRow(d,v,{yaw},x,z,-5.12/16,pos.y+22.39/16,steelSize,' ')
  for(const text of v.text)text.color=steelInk
  v.ledX=v.ledStep=undefined
  for(let i=0;i<12;i++)addSignRow(d,v,{yaw},x,z,-5.12/16,pos.y+22.39/16,.148,' ')
  steelViews.add(v)
  if(steelTimer===undefined)steelTimer=system.runInterval(()=>{
   const ms=Date.now()
   for(const view of steelViews)try{scrollSteel(view,ms)}catch{clearCaption(view)}
  },1)
 }
 scrollSteel(v,Date.now())
 if(v.list.length!==list.length||list.some((p,i)=>p!==v.list[i])){
  for(const text of v.text)showRow(text,list)
  for(let i=0;i<4;i++)for(const copy of rowsByShape.get(v.text[i]).copies)copy.color=steelInk
  v.list=list
 }
}
const steelColors='ceab9d6'
const steelLeds=Array.from({length:12},(_,i)=>{
 const angle=i*Math.PI/6
 return [Math.sin(angle)*2.90/16,Math.cos(angle)*2.86/16]
})
function ringFrame(i,step){
 const phase=step%72
 if(phase>=48)return Math.random()<.42?' ':'§'+steelColors[Math.floor(Math.random()*steelColors.length)]+'●'
 const travel=phase<24?phase:48-phase
 const tail=(phase<24?travel-i:i-travel)+36
 return tail%6<4?'§'+steelColors[(i+Math.floor(step/12))%steelColors.length]+'●':' '
}
function updateRing(v,ms){
 const step=Math.floor(ms/180)
 const move=v.ledX!==v.x||v.ledY!==v.y||v.ledZ!==v.z
 if(!move&&v.ledStep===step)return
 for(let i=0;i<12;i++){
  const shape=v.text[i+4],row=rowsByShape.get(shape)
  if(move){
   const [dx,dy]=steelLeds[i]
   const loc={...row.loc,x:v.x+.5+v.dx*5.12/16+v.dz*dx,z:v.z+.5+v.dz*5.12/16-v.dx*dx,y:v.y+22.39/16+dy+.115*.148}
   row.loc=loc
   shape.setLocation(loc)
   for(const copy of row.copies)copy.setLocation(loc)
  }
  if(v.ledStep!==step){
   const line=ringFrame(i,step)
   if(row.line!==line)writeRow(shape,line)
  }
 }
 v.ledStep=step;v.ledX=v.x;v.ledY=v.y;v.ledZ=v.z
}

function gateCaption(v,d,pos,x,z,list,lines,type,clock=false,steel=false){
 if(steel)return steelCaption(v,d,pos,x,z,list,lines.join(""))
 const page=clock?gateClockLines(Date.now()):null
 const yaw=x?-90*x:z>0?180:0
 const signature=clock?'clock|'+yaw+'|'+type:[yaw,type,...lines].join('|')
 const moved=v.x!==pos.x||v.y!==pos.y||v.z!==pos.z
 v.x=pos.x;v.y=pos.y;v.z=pos.z;v.dx=x;v.dz=z;v.gateType=type
 if(!v.text||v.signature!==signature){
  clearCaption(v)
  if(clock)lines=page.lines[type]
  const layout=clock?page.layout[type]:lines.map((line,i)=>{
   const n=Array.from(line).length
   const size=type?(n>=4 ? .47 : .55):(n>=4 ? .30 : n===3 ? .40 : .59)
   return [lines.length===1?0:(i?-1:1)*(type?1.25:1.8),size]
  })
  Object.assign(v,{text:[],signature,list:[],gateLayout:layout,clockTint:type?'§f':'§c'})
  for(const [i,line] of lines.entries()){
   const [dy,size]=layout[i],y=gateRowY(type,pos.y,dy,size)
   // Cancel the sign helper's lateral inset for a centered equipment display.
   addSignRow(d,v,{yaw},x,z,-5.12/16,y,size,line?v.clockTint+line:' ',false,-.012*size)
  }
 }else if(moved){
  for(const [i,text] of v.text.entries())placeGateRow(v,text,v.gateLayout[i])
 }
 if(clock){
  refreshGateClock(v,page)
  gateClocks.add(v)
  if(gateClockTimer===undefined)gateClockTimer=system.runInterval(pulseGateClocks,4)
 }
 if(v.list.length!==list.length||list.some((p,i)=>p!==v.list[i])){
  for(const text of v.text)showRow(text,list)
  v.list=list
 }
}
function gateService(){
 return gateManager??=gateSystem({world,system,BlockPermutation,CustomForm,ObservableString,dropdown,dist,controllerAt,boxes,signAspect,labels,caption:gateCaption,clearCaption,setOutput,watchMachine,managed:controlled,permit:roadPermit})
}
function index(){
  if(indexed)return
  for(const id of restoreNames(world)){
    if(id.startsWith("rg1:")){railGate.restore(id);continue}
    if(id.startsWith("bct1:")){gateService().restore(id);continue}
    if(id.startsWith("xc2:")){restorePost(id);continue}
    if(id.startsWith('vb1:')){
     const split=id.lastIndexOf(':')
     try{vmIndex(vmRecord(world.getDimension(id.slice(4,split)),...id.slice(split+1).split(',').map(Number)))}catch{}
     continue
    }
    const fill=id.startsWith('lf1:')
    if(!fill&&!id.startsWith('ls1:'))continue
    try{
      const split=id.lastIndexOf(':')
      const [x,y,z]=id.slice(split+1).split(',').map(Number)
      const d=world.getDimension(id.slice(4,split))
      if(fill){fillIndex(id,d,true);continue}
      {
        const bucket=cell(d,x>>3,z>>3)
        if(!cells.has(bucket))cells.set(bucket,new Set())
        cells.get(bucket).add(id)
        includeY(cells.get(bucket),y*16)
      }
    }catch(err){console.warn('LD Signal '+String(err))}
  }
  loadRoads()
  indexed=true
}
function halt(){
 railGate.halt()
  for(const e of posts.values()){
   if(e.travel!==e.target&&e.data.progress!==e.travel)e.save()
   sleepPost(e)
  }
  postGroups=undefined;posts.clear();postWork.clear();blockedPosts.clear();wiredCrossings.clear();scanWork.clear()
  for(const t of [postTimer,wireTimer,scanTimer])if(t!==undefined)system.clearRun(t)
  postTimer=wireTimer=scanTimer=undefined
  machineCount=0;machineView=[]
  for(const r of roads)r.stop()
  gateManager?.halt();gateManager=undefined
 pendingPanel=undefined
 for(const c of live){clearBoxSeconds(c);if(c.demand)clearWalk(c)}
  scannedView=-1
 boundary.clear();retries.clear();holds.clear();clockTick=lastHalf=-1
  extras.clear()
  if(fillTask!==undefined)system.clearRun(fillTask)
  fillTarget=fillTask=undefined
  fillQueue.clear();fillCells.clear();fillNear.clear();fillView.length=0
  signLinks.clear();timingCopies.clear();waveStarts.clear()
  wakeBoards.clear();clockBoards.clear();roadBoards.clear();weatherBoards.clear();guideQueue.clear()
  boardRevision=-1;vmJobs.clear();vmCells.clear();vmLive.clear()
  playing.clear()
  tiles.fill(undefined)
  viewers=[]
  for(const e of ledHosts.keys())clearLED(e)
  for(const e of screens.keys())clearText(e)
  if(timer!==undefined)system.clearRun(timer)
  if(scan!==undefined)system.clearRun(scan)
  timer=scan=undefined
  indexed=false
  plans.clear();loaded.clear();boxes.clear();cells.clear();live.clear();binding.clear()
}
function start(){
  updateViewers(world.getAllPlayers())
  if(indexed||!world.getAllPlayers().length)return
  index()
  refresh()
  scan=system.runInterval(refresh,60)
}
world.afterEvents.worldLoad.subscribe(start)
world.afterEvents.playerSpawn.subscribe(start)
function detach(c,p,broken=false){
  const i=c.list.findIndex(e=>contains(e,p))
  if(i<0)return
  const list=c.list.slice(),[e]=list.splice(i,1)
  if(broken&&e.len){
   const k=axis(e),left=p[k]-e[k],right=e.len-left-1
   if(left)list.push({...e,len:left})
   if(right)list.push({...e,[k]:p[k]+1,len:right})
  }
  save(c,{list})
  if(!broken||!e.len){e.last=-1;paint(c.d,e,0)}
}
world.afterEvents.playerBreakBlock.subscribe(({block:b,brokenBlockPermutation:old,player})=>{
 if(screens.size&&viewers.some(v=>v.rtx&&v.d===b.dimension.id&&dist(v.p,b.location)<130**2))occlusionDirty=true
  if(machineCount){
   const {x,y,z}=b.location
   gateManager?.obstacle(b)
   if(old.type.id===movingType||blockedPosts.size){
    const point=x+' '+y+' '+z
    for(const e of blockedPosts)if(e.dimension.id===b.dimension.id&&e.obstacle===point)schedulePost(e)
    if(old.type.id===movingType){
     for(let i=(x>>7)-1;i<=(x>>7)+1;i++)for(let j=(z>>7)-1;j<=(z>>7)+1;j++){
      const machines=cells.get(cell(b.dimension,i,j))?.machines
      if(machines)for(const e of machines)if(e.data?.parts?.some(([a,h,c])=>e.pos.x+a===x&&e.pos.y+h===y&&e.pos.z+c===z)){
       e.audit=0;schedulePost(e)
      }
     }
    }
   }
  }
  if((old.type.id==='bct:gate'||old.type.id==='bct:steel_gate')){gateManager?.broken(b);return}
  if(old.type.id===postType){posts.get(postKey(b.dimension,b.location))?.remove(false);return}
  if(old.type.id===kinds[16])columnPair(b.dimension,b.location,null)
  if(old.type.id==='lds:ped_base'){
   columnPair(b.dimension,b.location,null)
   baseChanged(b.dimension,b.location)
  }
  if(old.type.id==='lds:pole'||old.type.id==='lds:led_pole')joinArms(b.dimension,b.location)
  if(old.type.id===vmType){if(pendingPanel?.r.d.id===b.dimension.id&&vmContains(pendingPanel.r,b.location))pendingPanel.changed=true;const sign=vmAt(b.dimension,b.location);if(sign)vmRemove(sign,b.location);return}
  if(old.type.id===fillId){trackFill(b.dimension,b.location,false);return}
  if(cabinetTypes.includes(old.type.id))expand(section(b.dimension,b.location),b.dimension,b.location,0)
  const id=key(b.dimension,b.location),c=boxes.get(id)
  if(c && cabinetTypes.includes(old.type.id)){
    wake(c)
    try{
     const id=toolboxKey(c.id)
     persistAll([c],true,c.solar?undefined:{id,raw:undefined})
    }catch(err){
     player?.sendMessage('控制箱记录删除失败，请在原位置补放同型号控制箱并核对。'+String(err))
     return
    }
    for(const e of c.list){paint(c.d,e,0)}
    boxes.delete(id);sleep(c)
    const bucket=cells.get(c.cell)
    bucket.delete(c)
    if(!bucket.size&&!bucket.machines?.size)cells.delete(c.cell)
    if(!c.solar)notifyBoards(c.id)
  }else if(kinds.includes(old.type.id)){
    writeName(world,displayKey(b.dimension,b.location),undefined)
    writeName(world,pending(b.dimension,b.location),undefined)
    writeName(world,preference(b.dimension,b.location),undefined)
    nearby(b.dimension,b.location,72)
    const owner=ownerAt(b.dimension,b.location)
    if(owner)detach(owner,b.location,true)
  }
})
world.afterEvents.playerLeave.subscribe(e=>{
 gateManager?.leave(e.playerId)
 railClicks.delete(e.playerId);railUndo.delete(e.playerId)
 selectingSource.delete(e.playerId)
  panelCopies.delete(e.playerId);timingCopies.delete(e.playerId);waveStarts.delete(e.playerId)
  binding.delete(e.playerId);openForms.delete(e.playerId);clicks.delete(e.playerId)
  system.run(()=>{if(!world.getAllPlayers().length)halt()})
})
const solarId='lds:solar'
const cabinetTypes=['lds:box','lds:large_box',solarId]
const radius=c=>c.large?72:48
const cabinetName=c=>c.large?'大型控制箱':'小型控制箱'
const fits=(c,p)=>!c.solar&&dist(c.p,p)<=radius(c)**2
const coords=p=>[p.x,p.y,p.z].join(', ')
const hasDigits=k=>k===16||k!==5&&k<9
const displayKey=(d,p)=>'display:'+key(d,p)
const captions=['请按信号通行','停止进入待行区','左转进入待行区']
function settingsAt(d,p){
 const text=world.getDynamicProperty(displayKey(d,p))
 return text?JSON.parse(text):{}
}
const preference=(d,p)=>'local:'+key(d,p)
const clicks=new Map(),openForms=new Set()
const directions=['north','west','south','east']
const normals=[[0,-1],[-1,0],[0,1],[1,0]]
const slopedNormals=slopedFaces(normals)
const labels=['南北 · 主灯','南北 · 左转','南北 · 右转','南北 · 行人','东西 · 主灯','东西 · 左转','东西 · 右转','东西 · 行人'].map(s=>s.replace('主灯','直行'))
function dropdown(f,label,options,selected,visible){
 const v=new ObservableNumber(Math.max(0,selected),{clientWritable:true})
 f.dropdown(label,v,options.map((label,value)=>({label,value})),visible?{visible}:{})
 const get=()=>{
  const i=v.getData()
  if(!Number.isInteger(i)||i<0||i>=options.length)throw Error('请重新选择'+label)
  return i
 }
 get.source=v
 return get
}
function validBox(c){
 return boxes.get(c.id)===c&&c.d.getBlock(c.p)?.typeId===(c.solar?solarId:cabinetTypes[Number(!!c.large)])
}
function controllerAt(b){
 const d=b.dimension,p=b.location,id=key(d,p)
 expand(section(d,p),d,p,0)
 if(!boxes.has(id)){
  const solar=b.typeId===solarId,pattern=solar?DEFAULT:windowPreset(),plan=sharedPlan(pattern)
  const offset=solar?(plan.total-Math.floor(half()/2)%plan.total)%plan.total:0
  const fresh={d,p,solar,large:b.typeId===cabinetTypes[1],mode:0,pattern,plan,extended:true,offset,list:[]}
  persist(fresh)
  register(fresh)
  cells.get(fresh.cell).add(section(d,p))
  fresh.dirty=true
  render(fresh,half())
 }
 const c=boxes.get(id)
 wake(c)
 if(!c.paged)save(c)
 return c
}
function isPole(type){
 return type==='ldsy:pole'||type==='mtc:ts_post'||/^roadstuff:zz[1-9]$/.test(type)||/(pole|ganzi|_post|_rod|_fence|iron_bars|_pillar|crossbar|_arm)/i.test(type)
}
function rememberPlace(e){
 const id=e.itemStack?.typeId
 if(!kinds.includes(id))return
 const face=directions.indexOf(String(e.blockFace??e.face).toLowerCase())
 if(face<0)return
 const p=e.block.location,[x,z]=normals[face]
 const target=key(e.block.dimension,{x:p.x+x,y:p.y,z:p.z+z})
 const hit={target,id,face}
 const uid=e.player.id
 clicks.set(uid,hit)
 system.run(()=>{if(clicks.get(uid)===hit)clicks.delete(uid)})
}
const compass8=['北','西北','西','西南','南','东南','东','东北']
const modelHeads=[0,1,2,3,4,5,7,8,11]
const rods=['lds:pole','lds:arm_x','lds:led_pole','lds:led_arm']
function isSlanted(a,k){
 if(!modelHeads.includes(k))return false
 if(k===5||k===11)return !!a.getState('lds:diagonal')
 return a.getState('lds:s')===1&&a.getState('lds:u')===10&&a.getState('lds:t')<=3
}
function modelAngle(a,k){
 return 2*Math.max(0,directions.indexOf(a.getState(vmDir)))+Number(isSlanted(a,k))
}
function setHeadAngle(b,k,angle){
 const d=b.dimension,pos=b.location,c=ownerAt(d,pos),e=deviceAt(c,pos)
 const diagonal=!!(angle%2),a=b.permutation
 let next=a.withState(vmDir,directions[angle>>1])
 if(k===5||k===11)next=next.withState('lds:diagonal',diagonal)
 else if(isSlanted(a,k)!==diagonal){
  const t=a.getState('lds:t')??0,u=a.getState('lds:u')??0
  const color=diagonal?(u===10?(t<=3?t:0):t||u?(a.getState('lds:s')?3:1):0):t
  next=next.withState('lds:s',Number(diagonal)).withState('lds:t',color).withState('lds:u',color||diagonal?10:0)
 }
 b.setPermutation(next)
 if(e){
  forgetAspect(e)
  c.dirty=true
  render(c,half())
 }
}
function turnSupport(b){
 const a=b.permutation,id=b.typeId
 const arm=id==='lds:arm_x',strip=id==='lds:led_arm'
 const slant=strip?a.getState('lds:join')===4:!!a.getState('lds:diagonal')
 let next=strip?a.withState('lds:join',slant?0:4):a.withState('lds:diagonal',!slant)
 if(slant&&arm)next=next.withState('lds:ns',!a.getState('lds:ns'))
 if(slant&&id.startsWith('lds:led_'))next=next.withState(vmDir,directions[(directions.indexOf(a.getState(vmDir))+1)%4])
 b.setPermutation(next)
 if(strip&&slant){
  const [nx,nz]=normals[directions.indexOf(next.getState(vmDir))]
  const pole=s=>['lds:pole','lds:led_pole'].includes(b.dimension.getBlock({x:b.location.x+s*nz,y:b.location.y,z:b.location.z-s*nx})?.typeId)
  b.setPermutation(next.withState('lds:join',Number(pole(-1))+2*Number(pole(1))))
 }
}
function orient(b,face){
 const state='minecraft:cardinal_direction'
 if(b.permutation.getState(state)!==directions[face])b.setPermutation(b.permutation.withState(state,directions[face]))
}
const pending=(d,pos)=>'waiting:'+key(d,pos)
function bestGroup(c,b,kind,face){
 const base=face%2?4:0
 if((kind===10||kind>=14)&&c){
  let nearest=26,chosen=base+3
  for(const e of c.list)if((e.kind===5||e.kind===16)&&(e.group===3||e.group===7)){
   const n=dist(e,b.location)
   if(n<nearest){nearest=n;chosen=e.group}
  }
  return chosen
 }
 if(kind===6&&c){
  const near=c.list.filter(e=>(e.kind<5||e.kind===7||e.kind===8)&&dist(e,b.location)<=36&&Math.floor(e.group/4)===base/4)
  near.sort((a,z)=>dist(a,b.location)-dist(z,b.location))
  if(near.length)return near[0].group
 }
 return groupFor(kind,base)
}
function candidates(d,pos){
 nearby(d,pos,72)
 return [...live].filter(c=>c.d.id===d.id&&fits(c,pos)).sort((a,b)=>dist(a.p,pos)-dist(b.p,pos))
}
// Local placement/break events only. Geometry is mirrored in X in Bedrock.
function joinArms(d,pos,placed){
 const arm='lds:led_arm',faceOf=b=>directions.indexOf(b.permutation.getState(vmDir))
 const get=(x,z)=>{try{return d.getBlock({x,y:pos.y,z})}catch{}}
 function update(b){
  if(b.permutation.getState('lds:join')===4)return
  const face=faceOf(b)
  if(face<0)return
  const [nx,nz]=normals[face],{x,z}=b.location
  const pole=s=>['lds:led_pole','lds:pole'].includes(get(x+s*nz,z-s*nx)?.typeId)
  const join=Number(pole(-1))+2*Number(pole(1))
  if(b.permutation.getState('lds:join')!==join)b.setPermutation(b.permutation.withState('lds:join',join))
 }
 if(placed?.typeId===arm){
  let face=faceOf(placed)
  for(const [dx,dz] of normals){
   const other=get(pos.x+dx,pos.z+dz)
   if(!other||other===placed)continue
   const f=other.typeId===arm||other.typeId==='lds:led_pole'?faceOf(other):-1
   if(other.typeId===arm&&(f%2===0)!==!!dx)continue
   if(other.typeId!==arm&&!['lds:pole','lds:led_pole'].includes(other.typeId))continue
   if(f>=0&&(f%2===0)===!!dx)face=f
   else if((face%2===0)!==!!dx)face=(face+1)%4
   break
  }
  orient(placed,face);update(placed)
 }else for(const [dx,dz] of normals){
  const b=get(pos.x+dx,pos.z+dz)
  if(b?.typeId===arm)update(b)
 }
}
function autoLink(b,p,face){
 const d=b.dimension,pos=b.location,kind=kinds.indexOf(b.typeId)
 const options=candidates(d,pos)
 const existing=ownerAt(d,pos)
 if(existing){
  const e=deviceAt(existing,pos)
  if(e?.kind===kind){
   clearText(e);forgetAspect(e)
   existing.dirty=true;render(existing,half())
  }
  return
 }
 if(!options.length){
  writeName(world,pending(d,pos),kind)
  p.sendMessage('在附近放一个控制箱，这盏灯就会自动连接。')
  return
 }
 if(options.length>1){p.sendMessage('附近有多个控制箱，请右键这盏灯选择。');return}
 const c=options[0],group=bestGroup(c,b,kind,face)
 link(d,pos,kind,c,{group,pole:face+1,show:world.getDynamicProperty(preference(d,pos))!==false})
 p.sendMessage('已连接 · '+labels[group]+' · '+modes[c.mode]+(kind===10?' · 右键申请，潜行右键设置':''))
}
const deviceLimit=c=>c?.large?128:64
function collect(c,p){
 const prefix='waiting:'+c.d.id+':'
 for(const id of world.getDynamicPropertyIds()){
  if(!id.startsWith(prefix))continue
  const [x,y,z]=id.slice(prefix.length).split(',').map(Number),pos={x,y,z}
  if(!fits(c,pos)||c.list.length>=deviceLimit(c)&&world.getDynamicProperty(id)<12)continue
  let b
  try{b=c.d.getBlock(pos)}catch{continue}
  if(!b)continue
  if(b.typeId!==kinds[world.getDynamicProperty(id)]){writeName(world,id,undefined);continue}
  try{autoLink(b,p,Math.max(0,directions.indexOf(b.permutation.getState('minecraft:cardinal_direction'))))}
  catch(err){p.sendMessage(String(err))}
 }
}
// Change only a complete sign + signal, optionally on its two vertical supports.
function railAlignedHead(base,head){
 if(base?.typeId!=='lds:rail_base'||head?.typeId!=='lds:rail_signal')return
 const state='minecraft:cardinal_direction',dir=base.permutation.getState(state)
 if(!['north','east','south','west'].includes(dir))return
 const perm=head.permutation
 if(perm.getState(state)!==dir)return perm.withState(state,dir)
}
function repairRailSupport(b,p){
 if(!p.isValid||!b.isValid||!p.hasTag('ldsignal.edit')||p.dimension.id!==b.dimension.id||dist(p.location,b.location)>100)return
 const {x,y,z}=b.location,d=b.dimension
 const at=n=>{
  if(n<(d.heightRange?.min??-64)||n>=(d.heightRange?.max??320))return
  const part=d.getBlock({x,y:n,z})
  if(!part)throw Error('区块未加载')
  return part
 }
 const sign='lds:rail_base',signal='lds:rail_signal',pole='lds:pole'
 const invalid=()=>p.sendMessage('请检查告知牌、上方信号机和下方两节支撑是否完整。')
 let base
 if(b.typeId===sign)base=b
 else if(b.typeId===signal)base=at(y-1)
 else if(b.typeId===pole){
  const above=at(y+1)
  base=above?.typeId===pole?at(y+2):above
  if(base?.typeId!==sign)return
 }else return
 if(base?.typeId!==sign)return invalid()
 const h=base.location.y,head=at(h+1),lower=at(h-1)
 if(head?.typeId!==signal)return invalid()
 const aligned=railAlignedHead(base,head)
 if(lower?.typeId!==pole){
  if(lower?.isAir&&at(h-2)?.typeId===pole)return invalid()
  if(aligned){head.setPermutation(aligned);railNotice(p,'已校正灯头朝向')}
  return
 }
 const foot=at(h-2)
 if(foot?.typeId!==pole||h-3<(d.heightRange?.min??-64)||at(h-3)?.typeId===pole)return invalid()
 const dir=base.permutation.getState('minecraft:cardinal_direction')
 if(!['north','east','south','west'].includes(dir))return invalid()
 if([lower,foot].some(t=>t.permutation.getState('lds:diagonal')!==false))return invalid()
 const parts=[lower,foot].filter(t=>t.permutation.getState('lds:striped')===false)
 if(aligned)parts.push(head)
 const before=parts.map(t=>t.permutation)
 let done=0
 try{
  for(const t of parts){t.setPermutation(t===head?aligned:before[done].withState('lds:striped',true));done++}
 }catch(err){
  while(done){done--;parts[done].setPermutation(before[done])}
  throw err
 }
 if(done)railNotice(p,aligned?'已校正灯头朝向并检查黑黄支撑':'已修复黑黄支撑')
}
// The help preference belongs to the editor, never the pole or its permutation.
const railHintKey='lds:rail_help',railClicks=new Map(),railUndo=new Map()
const railTips='点告知牌修复黑黄支撑 · 点灯头切灯\n潜行空手点矮杆告知牌升高 · 潜行点灯头看帮助'
function railNotice(p,msg){
 if(p.getDynamicProperty?.(railHintKey)==='off')return
 if(p.onScreenDisplay)p.onScreenDisplay.setActionBar(msg)
 else p.sendMessage(msg)
}
function railWelcome(p){
 if(!p.hasTag('ldsignal.edit')||p.getDynamicProperty?.(railHintKey)!==undefined)return
 railNotice(p,railTips)
 p.setDynamicProperty?.(railHintKey,'seen')
}
function railAccess(p,b,id,requireEditor=true){
 return p.isValid&&b.isValid&&b.typeId===id&&(!requireEditor||p.hasTag('ldsignal.edit'))&&
  p.dimension.id===b.dimension.id&&dist(p.location,b.location)<=100
}
function undoRaise(p,head,job){
 if(!p.isValid)return
 if(job.until<system.currentTick){
  if(railUndo.get(p.id)===job)railUndo.delete(p.id)
  return p.sendMessage('撤销已超时，灯杆未改动。升杆后请在 30 秒内撤销。')
 }
 if(railUndo.get(p.id)!==job)return p.sendMessage('撤销记录已更新，灯杆未改动。')
 if(!railAccess(p,head,'lds:rail_signal'))return p.sendMessage('无法撤销，请检查权限、距离和原灯头。')
 railUndo.delete(p.id)
 const {x,y,z}=head.location,d=head.dimension
 const parts=[-3,-2,-1,0].map(n=>d.getBlock({x,y:y+n,z}))
 if(key(d,head.location)!==job.key||parts.some((part,i)=>!part||!part.permutation.matches(job.types[i],job.states[i])))
  return p.sendMessage('灯杆已调整，已取消撤销。')
 const before=parts.map(b=>b.permutation)
 try{
  parts[0].setPermutation(before[2])
  parts[1].setPermutation(before[3])
  parts[2].setType('minecraft:air')
  parts[3].setType('minecraft:air')
  moveRailLinks(head,parts[1])
 }catch(err){
  parts.forEach((b,i)=>b.setPermutation(before[i]))
  throw err
 }
 p.sendMessage('已恢复矮杆，保留当前灯色和联动。')
}
function railHelp(p,b){
 const f=new CustomForm(p,'北辰交通 · '+('铁路道口 · 操作帮助'))
 f.label('空手点告知牌或用刷子修复黑黄支撑。\n空手点灯头切换月白与双红。')
 f.label('潜行放置告知牌可分件搭建。潜行空手点矮杆告知牌升高，上方需留空。\n在机箱选连接控制源，再空手点灯头。潜行空手点灯头或告知牌可取消选择。')
 const job=railUndo.get(p.id)
 if(job&&job.until>=system.currentTick&&job.key===key(b.dimension,b.location)){
  f.button('撤销刚才的升杆',()=>{f.close();undoRaise(p,b,job)})
 }
 const muted=p.getDynamicProperty?.(railHintKey)==='off'
 f.button(muted?'恢复操作提示':'关闭操作提示',()=>{
  f.close()
  if(!railAccess(p,b,'lds:rail_signal'))return
  p.setDynamicProperty?.(railHintKey,muted?'seen':'off')
  if(muted)railNotice(p,railTips)
  else p.sendMessage('个人提示已关闭。潜行空手点灯头可恢复。')
 })
 f.button('返回',()=>f.close())
 return f.show()
}
function railInteraction(e,b,p,held){
 const id=b.typeId,sign=id==='lds:rail_base',head=id==='lds:rail_signal'
 if(!(sign||head||id==='lds:pole'&&held==='minecraft:brush')||held&&held!=='minecraft:brush')return false
 const sneak=p.isSneaking,editor=p.hasTag('ldsignal.edit')
 if(!editor&&!(head&&!held&&!sneak))return false
 if(id==='lds:pole'&&!railSupport(b))return false
 e.cancel=true
 if(e.isFirstEvent===false||railClicks.get(p.id)===system.currentTick)return true
 railClicks.set(p.id,system.currentTick)
 const job=selectingSource.get(p.id)
 if(job){
  if(editor&&!held&&!sneak&&job.until>=system.currentTick){
   if(head&&!job.output)return pairCrossing(p,b,true)
   system.run(()=>{
    if(p.isValid&&selectingSource.get(p.id)===job)p.sendMessage((job.output?'请点原版拉杆选择输出':'请点上方灯头继续绑定')+'，潜行空手点告知牌可取消。')
   })
   return true
  }
  selectingSource.delete(p.id)
  system.run(()=>{if(p.isValid)p.sendMessage(job.until<system.currentTick?'选择已超时，灯杆未改动。':'已取消选择，原联动和灯杆不变。')})
  return true
 }
 if(held||sign&&!sneak)return railRepairClick(e,b,p,held)
 system.run(async()=>{
  if(!railAccess(p,b,id,editor))return
  try{
   if(sign){
    const {x,y,z}=b.location,d=b.dimension
    const short=y+1<(d.heightRange?.max??320)&&d.getBlock({x,y:y+1,z})?.typeId==='lds:rail_signal'
    const parts=raiseRail(b,p,true)
    if(!parts)return
    if(short){
     const states=parts.map(part=>part.permutation.getAllStates())
     delete states[3]['lds:aspect'] // alternating red is not an edit
     railUndo.set(p.id,{key:key(d,parts[3].location),types:parts.map(part=>part.typeId),states,until:system.currentTick+600})
     railNotice(p,'已升高 · 30 秒内潜行空手点灯头可撤销')
    }else railWelcome(p)
   }else if(sneak)await railHelp(p,b)
   else{
    const perm=b.permutation,open=!!perm.getState('lds:aspect')
    b.setPermutation(perm.withState('lds:aspect',open?0:1))
    relayCrossing(b.dimension,b.location,railSource(b),open)
   }
  }catch(err){if(p.isValid)p.sendMessage('道口操作未完成，请检查灯杆。'+String(err))}
 })
 return true
}


function railSupport(b){
 if(b.typeId==='lds:pole'){
  // Leave ordinary roadside posts available to other brush handlers.
  const {x,y,z}=b.location,d=b.dimension
  try{
   const upper=d.getBlock({x,y:y+1,z})?.typeId
   if(upper!=='lds:rail_base'&&(upper!=='lds:pole'||d.getBlock({x,y:y+2,z})?.typeId!=='lds:rail_base'))return false
  }catch{return false}
 }
 return true
}
function railRepairClick(e,b,p,held){
 const brush=held==='minecraft:brush'
 if(!(brush&&['lds:rail_base','lds:rail_signal','lds:pole'].includes(b.typeId)||
      !held&&!p.isSneaking&&b.typeId==='lds:rail_base'))return false
 if(!p.hasTag('ldsignal.edit'))return false
 if(!railSupport(b))return false
 e.cancel=true
 if(e.isFirstEvent!==false){
  const id=b.typeId
  system.run(()=>{
   try{if(b.isValid&&b.typeId===id)repairRailSupport(b,p)}
   catch(err){if(p.isValid)p.sendMessage('修复未完成，请检查灯杆和区块。')}
  })
 }
 return true
}
// Assemble the full-height crossing using the existing pole, sign and head.
function raiseRail(base,p,upgrade){
 const d=base.dimension,{x,y,z}=base.location
 const at=dy=>d.getBlock({x,y:y+dy,z})
 if(base.typeId!=='lds:rail_base')return
 const min=d.heightRange?.min??-64
 if(y>min&&at(-1)?.typeId==='lds:pole'){
  if(upgrade)p.sendMessage(y-2>=min&&at(-2)?.typeId==='lds:pole'&&y+1<(d.heightRange?.max??320)&&at(1)?.typeId==='lds:rail_signal'?'已是高杆。':'支撑或灯头不完整，请先修复。')
  return
 }
 if(y-2>=min&&at(-1)?.isAir&&at(-2)?.typeId==='lds:pole')return p.sendMessage('支撑不完整，请先修复。')
 if(y+3>=d.heightRange?.max)return p.sendMessage('上方空间不足。')
 const head=at(1),sign=at(2),top=at(3)
 const existing=head?.typeId==='lds:rail_signal'
 if(!head||!sign?.isAir||!top?.isAir||!head.isAir&&!(upgrade&&existing))
  return p.sendMessage('请清空灯杆上方三格，再潜行空手点击告知牌。')
 const old=base.permutation,dir=old.getState('minecraft:cardinal_direction')
 const prev=existing?head.permutation:undefined
 const parts=[base,head,sign,top],before=parts.map(b=>b.permutation)
 try{
  if(existing)top.setPermutation(railAlignedHead(base,head)??prev)
  else{
   top.setType('lds:rail_signal')
   top.setPermutation(top.permutation.withState('minecraft:cardinal_direction',dir))
  }
  sign.setPermutation(old)
  head.setType('lds:pole')
  base.setType('lds:pole')
  {
   for(const part of [base,head,sign,top])part.setPermutation(part.permutation.withState('lds:striped',true))
  }
  if(existing)moveRailLinks(head,top)
 }catch(err){
  parts.forEach((b,i)=>b.setPermutation(before[i]))
  throw err
 }
 return parts
}
function moveRailLinks(head,top){
  const d=head.dimension,oldKey=railSource(head)
  const linked=[]
  try{
   for(const e of nearPosts(d,head.location)){
    if(e.getDynamicProperty(crossLink)!==oldKey)continue
    linked.push(e)
    e.setDynamicProperty(crossLink,railSource(top))
   }
  }catch(err){
   for(const e of linked)e.setDynamicProperty(crossLink,oldKey)
   throw err
  }
}
const crossingTools=['lds:place_boom','lds:place_scan','lds:place_fence','lds:place_parking']
function placeCrossing(p,b,index){
 if(!p.isValid||!b.isValid||p.dimension.id!==b.dimension.id||dist(p.location,b.location)>100)return
 if(!p.hasTag('ldsignal.edit'))return p.sendMessage('北辰交通 · 放置设备需要 ldsignal.edit 标签。')
 const d=b.dimension,{x,y,z}=b.location,location={x:x+.5,y:y+1,z:z+.5}
 if(!d.getBlock(location)?.isAir||!d.getBlock({...location,y:y+2})?.isAir)return p.sendMessage('机箱上方需要两格空间。')
 const pos={x,y:y+1,z}
 const face=((Math.round(-p.getRotation().y/45)%8)+8)%8
 const block=d.getBlock(pos)
 if(!block?.isAir)return
 const stale=posts.get(postKey(d,pos))
 if(stale){
  stale.remove(false)
  if(posts.has(stale.id))return p.sendMessage('旧设备尚未拆完，请加载整段后重试。')
 }
 block.setType(postType)
 try{
  const device=createPost(d,pos,{[crossMode]:index*2,face})
  device.apply()
  device.save()
 }catch(err){block.setType('minecraft:air');const e=posts.get(postKey(d,pos));if(e)forgetPost(e);throw err}
}
world.afterEvents.playerPlaceBlock.subscribe(({block:b,player:p})=>{
 if(screens.size&&viewers.some(v=>v.rtx&&v.d===b.dimension.id&&dist(v.p,b.location)<130**2))occlusionDirty=true
 if(b.typeId!==vmType&&vmCells.size){
  const board=vmAt(b.dimension,b.location)
  if(board)vmRemove(board,b.location)
 }
 if(b.typeId==='lds:rail_base'&&!p.isSneaking&&p.hasTag('ldsignal.edit')){
  if(raiseRail(b,p,false))railWelcome(p)
  return
 }
 if(b.typeId==='lds:rail_signal'){
  const {x,y,z}=b.location
  if(y>(b.dimension.heightRange?.min??-64)){
   const base=b.dimension.getBlock({x,y:y-1,z})
   const aligned=railAlignedHead(base,b)
   if(aligned)b.setPermutation(aligned)
   if(base?.typeId==='lds:rail_base'&&p.hasTag('ldsignal.edit'))railWelcome(p)
  }
  return
 }
 if((b.typeId==='lds:ped_base'||b.typeId===kinds[16])&&b.location.y>(b.dimension.heightRange?.min??-64)){
  const {x,y,z}=b.location
  const below=b.dimension.getBlock({x,y:y-1,z})
  if(below?.typeId==='lds:ped_base'&&below!==b){
   const dir=directions.indexOf(below.permutation.getState(vmDir))
   if(dir>=0)orient(b,dir)
  }
 }
 if(b.typeId==='lds:ped_base'){baseChanged(b.dimension,b.location);return}
 if(b.typeId===kinds[16])columnPair(b.dimension,b.location,b)
 if(['lds:led_arm','lds:led_pole','lds:pole'].includes(b.typeId))joinArms(b.dimension,b.location,b)
 if(b.typeId===vmType){if(vmCells.size)vmExtend(b);return}
 if(b.typeId===fillId){setFill(b,0);return}
 if(cabinetTypes.includes(b.typeId)){
  let c
  try{c=controllerAt(b)}catch(err){p?.sendMessage(String(err));return}
  if(c.solar){p.sendMessage('太阳能信号灯已启动，右键底座调整配时。');return}
  try{collect(c,p)}catch(err){p.sendMessage(String(err))}
  if(!c.list.length)p.sendMessage('控制箱已启动。在 '+radius(c)+' 格内装灯即可。')
  return
 }
 if(!kinds.includes(b.typeId))return
 const d=b.dimension,pos=b.location,hit=clicks.get(p.id)
 const facing=directions.indexOf(b.permutation.getState('minecraft:cardinal_direction'))
 if(kinds.indexOf(b.typeId)>=12){
  try{autoLink(b,p,Math.max(0,facing))}catch(err){p.sendMessage(String(err))}
  return
 }
 let first=hit?.target===key(d,pos)&&hit.id===b.typeId?hit.face:Math.max(0,facing)
 for(const i of [first,(first+1)%4,(first+3)%4,(first+2)%4]){
  const [x,z]=normals[i]
  const back=d.getBlock({x:pos.x-x,y:pos.y,z:pos.z-z})
  if(back&&isPole(back.typeId)){first=i;break}
 }
 orient(b,first)
 try{autoLink(b,p,first)}catch(err){p.sendMessage(String(err))}
})
function deviceAt(c,pos){return c?.list?.find(e=>contains(e,pos))}
function groupFor(kind,base){
 return base+[0,1,0,2,1,3,0,0,1,0,3,0,0,0,3,3,3][kind]
}
function link(d,pos,kind,target,settings){
 if(target&&kind===11&&settings.group%4===3)throw Error('电车灯请选择直行、左转或右转通道')
 if(target&&(kind===10||kind===16)&&![3,7].includes(settings.group))throw Error('行人设备只能绑定南北行人或东西行人')
 const current=ownerAt(d,pos),prev=deviceAt(current,pos)
 if(target&&(!validBox(target)||!fits(target,pos)))throw Error('目标箱已失效或超出绑定半径')
 const run=kind>=12&&kind<16
 if(run&&prev)pos={x:prev.x,y:prev.y,z:prev.z}
 if(run&&target&&prev&&!fits(target,{...pos,[axis(prev)]:pos[axis(prev)]+prev.len-1}))throw Error('整段超出绑定半径')
 const touched=[...new Set([current,target].filter(Boolean))]
 const capacity=Math.max(deviceLimit(target),target?.list.length??0)
 const snapshots=touched.map(c=>[c,c.list])
 try{
  for(const c of touched)c.list=c.list.filter(e=>dist(e,pos)!==0)
  if(target){
   const entry={...pos,kind,pole:settings.pole,group:settings.group,show:settings.show,single:settings.single??prev?.single??(hasDigits(kind)&&settingsAt(d,pos).single),last:-1}
   if(run){
    entry.dir=prev?.dir??Math.max(0,directions.indexOf(d.getBlock(pos).permutation.getState('minecraft:cardinal_direction')))
    entry.len=prev?.len??1
    mergeRun(target.list,entry)
    if(!prev&&entry.len>1)entry.gap=pos[axis(entry)]
   }
   if(target.list.length>=capacity)throw Error('目标箱已满，最多 '+capacity+' 台或段')
   target.list.push(entry)
  }
  // Coalesce same-section transfers before testing capacity.
  persistAll(touched.slice().reverse())
 }catch(err){
  for(const [c,list] of snapshots)c.list=list
  throw err
 }
 clearText(prev)
 for(const c of touched){c.dirty=true;render(c,half())}
 writeName(world,pending(d,pos),undefined)
 if(!target&&(!run||prev))paint(d,{...prev,...pos,kind,last:-1},0)
 writeName(world,preference(d,pos),!target&&!settings.show?false:undefined)
}
async function devicePanel(p,b,chosen=null,draft=null){
 const pos=b.location,d=b.dimension,kind=kinds.indexOf(b.typeId)
 if(kind<0)return
 nearby(d,pos,72)
 const source=ownerAt(d,pos),item=deviceAt(source,pos)
 const snapshot=item&&[item.group,item.pole,item.show,item.single,item.len].join('|')
 const desired=chosen||source
 const options=candidates(d,pos).sort((a,b)=>Number(b===desired)-Number(a===desired)).slice(0,12)
 const face=Math.max(0,directions.indexOf(b.permutation.getState('minecraft:cardinal_direction')))
 const target=desired||options[0]
 const initialShow=draft?.show??item?.show??(world.getDynamicProperty(preference(d,pos))!==false)
 const f=new CustomForm(p,'北辰交通 · '+(titles[kind]+(kind===6?'器':kind>=9?'':'灯')))
 f.label(source?'已连接 · '+labels[item.group]+' · '+modes[source.mode]+(source.mode===3?'，请右键控制箱启动':''):target?'选择控制箱后点「连接并保存」。':'未连接。请在附近放置控制箱。')
 if(!p.hasTag('ldsignal.edit')){
  f.label('仅供查看，请联系路口管理员。')
  return await f.show()
 }
 const rotatable=modelHeads.includes(kind),initialAngle=rotatable?modelAngle(b.permutation,kind):0
 if(kind===12||kind===13)f.button('旋转 45°',()=>{
  const block=d.getBlock(pos)
  if(p.isValid&&p.hasTag('ldsignal.edit')&&p.dimension.id===d.id&&dist(p.location,pos)<=100&&block?.typeId===kinds[kind])turnSupport(block)
  f.close()
 })
 if(source&&!source.solar&&eightWayKinds.includes(kind))f.button('八向路口 · 设置进口',()=>{
  f.close()
  nextForm(p,()=>eightWayMenu(p,b))
 })
 const show=new ObservableBoolean(initialShow,{clientWritable:true})
 if(kind===10)f.label('右键申请，潜行右键设置。感应过街至少需要一个同向按钮，固定简易配时无需申请。')
 if(kind===11)f.label('横线停车，圆点过渡。选择直行、左转或右转通道，放行时显示对应的白线。')
 if(kind>=12&&kind<16)f.label('同向连续铺设自动合并。设置和解绑作用于整段（'+(item?.len??1)+' 格）。朝向由放置方向决定。')
 f.toggle(kind===16?'显示行人读秒':kind>=12?'启用灯带或地灯':kind===11?'启用电车信号':kind===10?'启用按键过街':kind===5?'绿灯时交替迈步':kind===9?'开启提示屏':kind===6?'显示剩余秒数':'显示倒计时',show)
 const original=world.getDynamicProperty(displayKey(d,pos))
 const local=settingsAt(d,pos)
 const single=new ObservableBoolean(!!(draft?.single??item?.single??local.single),{clientWritable:true})
 if(hasDigits(kind))f.toggle('仅最后 9 秒显示',single)
 const lines=[],controls=[]
 let scroll,columnSpeed
 if(kind===16){
  f.label('竖屏从上到下排字。最多 64 字，关闭滚动时显示前 6 字。留空可关闭对应灯色的文字。')
  const prefs=draft??local
  for(const i of [0,2]){
   const v=new ObservableString((prefs.captions??columnCaptions)[i],{clientWritable:true})
   f.textField(i?'绿灯字幕':'红灯字幕',v)
   lines.push([v])
  }
  scroll=new ObservableBoolean(prefs.scroll??false,{clientWritable:true})
  f.toggle('向上滚动字幕',scroll)
  columnSpeed=dropdown(f,'滚动速度',['慢','正常','快'],prefs.speed??1,scroll)
 }
 if(kind===9){
  f.label('字幕仅在屏幕正面显示。若朝向不对，可展开下方方向设置。')
  f.label('静态每行 6 字，单栏可自动分两行。动态每种灯色共 64 字，横向按行滚动，翻页先播上行，再播下行，每页最多 6 字。留空熄屏。')
  for(const [i,label] of ['红灯','黄灯','绿灯'].entries()){
   const msg=(draft?.captions??local.captions??captions)[i]
   const rows=(draft?.motion??local.motion)?.[i]?.[0]?msg.split('\n'):captionRows(msg)
   lines.push(['上行','下行'].map((name,j)=>{
    const v=new ObservableString(rows[j]??'',{clientWritable:true})
    f.textField(label+' · '+name,v)
    return v
   }))
  }
  for(const [i,label] of ['红灯','黄灯','绿灯'].entries()){
   const [mode,speed,hold,loop]=(draft?.motion??local.motion)?.[i]??[0,1,0,true]
   const m=dropdown(f,label+' · 显示方式',['静态','向左','向右','向上','向下','翻页','闪烁'],mode)
   const moving=new ObservableBoolean(mode!==0)
   m.source.subscribe(()=>moving.setData(m.source.getData()!==0))
   const s=dropdown(f,label+' · 速度',['慢','正常','快'],speed,moving)
   const h=dropdown(f,label+' · 首尾额外停留',['0 秒','1 秒','2 秒','3 秒','4 秒','5 秒'],hold,moving)
   const l=new ObservableBoolean(loop,{clientWritable:true})
   f.toggle(label+' · 循环播放',l,{visible:moving})
   controls.push(()=>[m(),s(),h(),l.getData()])
  }
 }
 const names=options.map(c=>(toolMeta(c).name||cabinetName(c))+' · '+Math.round(Math.sqrt(dist(c.p,pos)))+' 格 · '+coords(c.p))
 if(names.length===1)f.label('控制箱 · '+names[0])
 const boxChoice=names.length>1?dropdown(f,'连接到',names,0):()=>0
 const more=new ObservableBoolean(false,{clientWritable:true})
 const angle=rotatable?dropdown(f,'灯面朝向',compass8,draft?.angle??initialAngle):null
 if(angle)f.button('只改朝向',()=>{
  const block=d.getBlock(pos)
  if(p.isValid&&p.hasTag('ldsignal.edit')&&p.dimension.id===d.id&&dist(p.location,pos)<=100&&block?.typeId===kinds[kind])setHeadAngle(block,kind,angle())
  f.close()
 })
 f.toggle(kind>=12&&kind<16?'调整整段分组':rotatable?'调整信号分组':'调整方向和灯杆分组',more)
 const direction=angle?()=>angle()>>1:kind>=12&&kind<16?()=>face:dropdown(f,'灯面朝向',['北','西','南','东'],draft?.direction??face,more)
 const choice=draft?.group??item?.group??-1
 const walk=kind===10||kind===16?dropdown(f,'过街方向',['自动匹配',labels[3],labels[7]],[-1,3,7].indexOf(choice),more):null
 const channel=walk?()=>[0,4,8][walk()]:dropdown(f,kind===6||kind===9?'跟随哪组灯':'和哪组灯同步',['按朝向和灯型自动选择',...labels],(draft?.group??item?.group??-1)+1,more)
 const pole=new ObservableString(String(draft?.pole??item?.pole??face+1),{clientWritable:true})
 f.textField('灯杆编号（1–99）',pole,{visible:more})
 const filter=kind===6?dropdown(f,'读秒灯色',['红、黄、绿','红和绿','仅红灯','仅绿灯','仅黄灯'],draft?.timerFilter??local.timerFilter??0):null
 const values=()=>{
  const n=Number(pole.getData()),dir=direction()
  if(!Number.isInteger(n)||n<1||n>99)throw Error('灯杆编号请填 1–99')
  const group=channel()===0||(!angle&&dir!==face&&item&&channel()===item.group+1)?bestGroup(options[boxChoice()],b,kind,dir):channel()-1
  const motion=controls.map(read=>read())
  const messages=lines.map((pair,i)=>{
   const rows=pair.map(v=>v.getData().trim()).filter(Boolean)
   if(kind===16){
    const text=rows[0]??'',limit=64
    if(/[§\x00-\x1f]/.test(text)||Array.from(text).length>limit)throw Error('竖屏每种灯色最多 '+limit+' 字，请勿输入格式符或控制符')
    return text
   }
   if(motion[i][0]){
    if(rows.some(t=>/[§\x00-\x1f]/.test(t))||Array.from(rows.join('')).length>64)throw Error('动态字幕每种灯色最多 64 字，请勿输入格式符或控制符')
    return rows.join('\n')
   }
   if(rows.some(t=>/[§\x00-\x1f]/.test(t)||Array.from(t).length>(rows.length===1?12:6)))throw Error('每行最多 6 个字，请删减文字或分两行填写')
   return captionRows(rows.join('\n')).join('\n')
  })
  if(kind===16)messages.splice(1,0,'')
  return {pole:n,group,show:show.getData(),kind,direction:dir,angle:angle?.(),single:single.getData(),captions:messages,motion,scroll:scroll?.getData(),speed:columnSpeed?.(),timerFilter:filter?.()}
 }
 function button(label,fn){
  f.button(label,()=>{
   try{
    if(!p.isValid||!p.hasTag('ldsignal.edit')||p.dimension.id!==d.id||dist(pos,p.location)>(chosen?82:10)**2)throw Error('请靠近设备后重新打开')
    const block=d.getBlock(pos)
    if(block?.typeId!==kinds[kind]||deviceAt(ownerAt(d,pos),pos)!==item||item&&snapshot!==[item.group,item.pole,item.show,item.single,item.len].join('|')||world.getDynamicProperty(displayKey(d,pos))!==original||Math.max(0,directions.indexOf(block.permutation.getState(vmDir)))!==face)throw Error('设备已变更，请重新打开')
    fn(block,values());f.close()
   }catch(err){p.sendMessage(String(err))}
  })
 }
 button(source||!target?'保存':'连接并保存',(block,data)=>{
  const next=options[boxChoice()]
  if(!next&&source)throw Error('如需移除连接，请点下方的解除绑定')
  const previous=world.getDynamicProperty(displayKey(d,pos))
  const face=directions.indexOf(block.permutation.getState('minecraft:cardinal_direction'))
  try{
   writeName(world,displayKey(d,pos),kind===16?JSON.stringify({single:data.single,captions:data.captions,scroll:data.scroll,speed:data.speed}):
    kind===6&&data.timerFilter?JSON.stringify({timerFilter:data.timerFilter,single:data.single}):kind===9?JSON.stringify({captions:data.captions,motion:data.motion.some(m=>m[0])?data.motion:undefined}):data.single?'{"single":true}':undefined)
   if(angle)setHeadAngle(block,kind,data.angle)
   else if(kind<12||kind===16)orient(block,data.direction)
   link(d,pos,kind,next,data)
  }catch(err){
   writeName(world,displayKey(d,pos),previous)
   if(angle)setHeadAngle(block,kind,initialAngle)
   else if(face>=0)orient(block,face)
   throw err
  }
  p.sendMessage(next?'已保存 · '+labels[data.group]+' · '+modes[next.mode]:'已保存，等待连接控制箱')
 })
 button('去现场选择其他控制箱',(block,data)=>{
  binding.set(p.id,{pick:true,pos,d,kind,data,until:system.currentTick+1200})
  p.sendMessage('60 秒内右键目标控制箱，返回设备菜单确认。右键其他灯具取消点选。')
 })
 if(source)button('断开连接并熄灯',(block,data)=>{
  link(d,pos,kind,null,data);p.sendMessage('设备已解绑并熄灭')
 })
 f.button('取消',()=>f.close())
 await f.show()
}


// All management data lives outside the cabinet pages. Only an editor or a
// linked board reads it. No template, route or history scan on world load.
const timingCopies=new Map(),waveStarts=new Map(),signLinks=new Map()
const toolboxKey=id=>'jt:'+id,templateKey='jt_templates'
const readTool=(id,fallback={})=>JSON.parse(world.getDynamicProperty(id)||'null')??fallback
const toolMeta=c=>readTool(toolboxKey(c.id))
const stamp=c=>[c.pattern,c.offset,c.extended,c.mode,layout(c.p,c.list,radius(c))].join('|')
const settingsOf=(c,m)=>({pattern:c.pattern,offset:c.offset,extended:c.extended,shape:m.shape??0,mode:c.mode})
const describePlan=s=>junctions[s.shape]+' · '+planName(compile(s.pattern))
const reportNames=['正常内容','黄闪','全红','关灯','施工','临时封道']
const reportText=['','路口黄闪　减速慢行','交通管制　禁止通行','','前方施工　注意避让','左车道封闭']
function boardNotice(e,cfg){
 if(!cfg.follow)return cfg
 const {id,uid}=cfg.follow,m=readTool(toolboxKey(id))
 if(!uid||uid!==m.uid)return cfg
 e.noticeId=id
 if(!signLinks.has(id))signLinks.set(id,new Set())
 signLinks.get(id).add(e)
 const n=m.notice??0
 if(!n){
  e.wave=m.wave
  if(cfg.guide?.enabled)return cfg
  if(!cfg.signal)return cfg
  e.signalConfig=cfg
  return signalContent(e,boxes.get(id))
 }
 if(n===3)return {...cfg,enabled:false}
 const text=m.messages?.[n]||reportText[n]
 return {...cfg,styles:undefined,guide:undefined,pages:undefined,style:0,rows:[text,''],color:n===1?1:n===4?5:0,mode:0}
}
function signAspect(c,g){
 if(!c?.frames||!live.has(c))return 0
 const a=c.call
 return visual(a&&(a.mask&(1<<g))&&!(a.walk&(1<<g))?319:c.frames[g],9,true)
}
function signalContent(e,c){
 const cfg=e.signalConfig,n=e.aspect=signAspect(c,cfg.signal.group)
 const msg=cfg.signal.texts[n-1]
 return msg?{...cfg,styles:undefined,rows:cfg.mode||cfg.full?[msg]:captionRows(msg),style:0,pages:undefined,color:n-1}:{enabled:false}
}
function syncSignals(c){
 const linked=signLinks.get(c.id)
 if(!linked)return
 for(const e of linked){
  if(e.guide){
   if(e.pausedAt!==undefined)continue
   const s=e.guide.items[e.slot]
   if(s.controls?.some(c=>c?.mode===2)||s.type===2||s.type===5||s.type===6||s.type===9&&s.parts.some(p=>p.source===1))guideQueue.add(e)
   continue
  }
  const cfg=e.signalConfig
  if(!cfg||e.aspect===signAspect(c,cfg.signal.group))continue
  try{
   const next=signalContent(e,c)
   clearText(e)
   e.disabled=next.enabled===false
   if(!e.disabled){
    vmRender(e,next)
    e.night=fillLevel()===2
    ensureTimer()
   }
   vmLight(e,!e.disabled)
  }catch{vmSleep(e)}
 }
}
function dropNotice(e){
 e.signalConfig=e.aspect=undefined
 if(!e.noticeId)return
 const set=signLinks.get(e.noticeId)
 set?.delete(e)
 if(!set?.size)signLinks.delete(e.noticeId)
 e.noticeId=undefined
}
function notifyBoards(id){
 const set=signLinks.get(id)
 if(!set)return
 for(const e of [...set]){
  vmSleep(e);e.disabled=false
  vmWake(e)
 }
}
function inspectTiming(c,s){
 const heads=[]
 for(const e of c.list){
  if(![0,1,2,3,4,5,7,8,10,11,16].includes(e.kind))continue
  let b
  try{b=c.d.getBlock(e)}catch{}
  const gone=!!b&&b.typeId!==kinds[e.kind]
  heads.push({kind:e.kind,group:e.group,pole:e.pole,show:e.show,unloaded:!b,gone,
   face:b&&!gone?directions.indexOf(b.permutation.getState('minecraft:cardinal_direction')):-1})
 }
 return timingReport(compile(s.pattern),s.shape,heads)
}
// Existing standard patterns and explicitly paired S1 plans keep their warning workflow.
function explicitReview(plan,pattern){
 const [a,b]=plan.rows
 return plan.rows.some(r=>r.pair)||pattern===teeTiming||!!b&&pattern===standard(a.green,b.green)
}
function commitTiming(c,s,m,extra={}){
 const previous=settingsOf(c,m)
 const next={...m,...extra,shape:s.shape}
 if(s.pattern!==previous.pattern||s.offset!==previous.offset||s.extended!==previous.extended||s.shape!==previous.shape){
  next.history=[previous,...(m.history||[])].slice(0,3)
 }
 if(next.uid)next.notice=next.override||s.mode
 const plan=sharedPlan(s.pattern)
 if(m.eightWay?.on&&s.pattern!==c.pattern)throw Error('请先退出八向试验，再更换配时。')
 if(!s.mode&&(plan.slots||s.pattern!==c.pattern)&&!explicitReview(plan,s.pattern)&&inspectTiming(c,s).risks.length)throw Error('配时冲突，请先修改放行时间。')
 if(plan.smart&&s.mode===0){
  const error=crossingHeads(c,plan,true)
  if(error)throw Error(error)
  if(s.offset)throw Error('感应过街不能设置周期偏移。')
 }
 const id=toolboxKey(c.id)
 const state={pattern:s.pattern,offset:s.offset,mode:s.mode,extended:s.extended,plan}
 persistAll([{...c,...state}],false,{id,raw:JSON.stringify(next)})
 Object.assign(c,state,{paged:true})
 c.dirty=true
 render(c,half())
 if(next.uid&&(m.notice!==next.notice||extra.wave))notifyBoards(c.id)
}
function editor(p,c,title,anchor=c.p){
 const f=new CustomForm(p,title),snapshot=stamp(c),key=toolboxKey(c.id),raw=world.getDynamicProperty(key)
 const m=JSON.parse(raw||'{}')
 const field=(name,value)=>{
  const v=new ObservableString(String(value),{clientWritable:true})
  f.textField(name,v)
  return ()=>v.getData().trim()
 }
 const button=(name,fn)=>f.button(name,()=>{
  try{
   if(!p.isValid||!p.hasTag('ldsignal.edit')||p.dimension.id!==c.d.id||dist(p.location,anchor)>100||!validBox(c)||!c.list)throw Error('请靠近控制箱重新打开。')
   if(snapshot!==stamp(c)||raw!==world.getDynamicProperty(key))throw Error('路口已变更，请重新打开。')
   fn();f.close()
  }catch(err){p.sendMessage(String(err))}
 })
 return {f,field,button,m}
}
function nextForm(p,show){
 system.run(()=>{try{Promise.resolve(show()).catch(err=>p.sendMessage(String(err)))}catch(err){p.sendMessage(String(err))}})
}
const simpleKinds=['人行横道','十字路口','丁字路口','单向道路','自定义路口','铁路道口']
function planName(plan){
 if(plan.slots?.length>1)return '北京时间分时 · '+plan.slots.length+' 套周期'
 return plan.smart?(plan.fallback?'按键优先 · 定时放行':'感应过街 · 无人申请时车行常绿'):plan.total+' 秒一轮'
}
function windowMenu(p,c){
 const {f,button,m}=editor(p,c,'独立放行与分时配时')
 const old=settingsOf(c,m)
 const edit=(pattern,shape)=>nextForm(p,()=>windowEdit(p,c,{...old,pattern,shape}))
 if(c.plan.slots)button('修改当前时段和灯组',()=>edit(c.pattern,old.shape))
 const shape=dropdown(f,'路口布局',junctions.slice(0,5),old.shape<5?old.shape:0)
 const major=dropdown(f,'道路等级',['同等级','南北主干道','东西主干道'],0)
 f.label('丁字路口自动沿贯通道路放行直行，支路仅放转向。')
 for(const daily of [false,true])button(daily?'早高峰、平峰、晚高峰、夜间':'全天统一方案',()=>{
  const id=shape(),axis=id?(id%2?1:0):major()-1
  edit(windowPreset(id,axis,daily),id)
 })
 button('返回控制箱',()=>nextForm(p,()=>panel(p,c)))
 return f.show()
}
function windowEdit(p,c,s){
 const {f,button,field}=editor(p,c,'灯组绿灯起止秒数')
 f.label(junctions[s.shape]+' · 北京时间，每日循环。时段到点后走完当前周期再切换。空白方案不参与。')
 f.label('南北 A直行 B左转 C右转 D行人，东西 E直行 F左转 G右转 H行人。')
 f.label('斜杠 / 分隔相位，每段从 0 秒起算。A0-28 D0-18 C20-28 表示直行 28 秒，行人先走 18 秒，间隔 2 秒再放右转。')
 f.label('每组至少 4 秒，结束不超过 159 秒。末 3 秒绿闪，机动车另加 3 秒黄灯，冲突方向间隔至少 2 秒。')
 const entries=s.pattern.slice(3).split(';')
 const fields=['早高峰','平峰','晚高峰','夜间'].map((label,i)=>{
  const [time,data]=entries[i]?.split('=')??[['07:00','09:00','17:00','19:00'][i],'']
  const start=field((entries.length===1?'时段 '+(i+1):label)+' · 起始时刻',time)
  const rows=field('相位方案 '+(i+1),data)
  return ()=>rows()?start()+'='+rows().toUpperCase():''
 })
 const shift=field('周期偏移秒数 0–1979',s.offset)
 const mode=dropdown(f,'应用后模式',modes,s.mode)
 button('预览并检查',()=>{
  const pattern='W1:'+fields.map(read=>read()).filter(Boolean).join(';')
  compile(pattern)
  if(!/^\d{1,4}$/.test(shift())||+shift()>1979)throw Error('偏移范围 0–1979 秒。')
  const draft={...s,mode:mode(),offset:+shift(),pattern}
  nextForm(p,()=>previewTiming(p,c,draft,'',{},()=>windowEdit(p,c,draft)))
 })
 button('取消并返回',()=>nextForm(p,()=>windowMenu(p,c)))
 return f.show()
}
function chooseSimple(p,c){
 const {f,button}=editor(p,c,'选择路口类型')
 f.label('先选现场布局。预览并确认后才会替换当前配时。')
 button('人行横道 · 车辆与行人交替',()=>nextForm(p,()=>easyForm(p,c,0)))
 for(const k of [1,2,3,5,4])button(simpleKinds[k],()=>nextForm(p,()=>easyForm(p,c,k)))
 button('返回控制箱',()=>nextForm(p,()=>panel(p,c)))
 return f.show()
}
function easyForm(p,c,k,draft){
 const {f,button,m}=editor(p,c,simpleKinds[k]+' · 简易配时')
 const old=draft||settingsOf(c,m),plan=compile(old.pattern)
 const v=plan.simple?.[0]===k?plan.simple:null
 const switches=(title,on,visible)=>{
  const obs=new ObservableBoolean(!!on,{clientWritable:true})
  f.toggle(title,obs,visible?{visible}:{})
  return obs
 }
 const seconds=(label,n,visible)=>{
  const obs=new ObservableString(String(n),{clientWritable:true})
  f.textField(label+'（秒）',obs,visible?{visible}:{})
  return ()=>{
   const s=obs.getData().trim()
   if(!/^\d{1,3}$/.test(s))throw Error(label+'请填整数秒数。')
   return Number(s)
  }
 }
 const green=(title,value,visible)=>{
  const read=seconds(title,value,visible)
  return ()=>{
   const n=read()
   if(n<4||n>159)throw Error(title+'请填 4–159 秒。')
   return n
  }
 }
 const auto=switches('应用后自动运行（关闭则全红）',old.mode===0)
 if(!v)f.label('新方案不会改动灯具分组。未启用的方向保持红灯。')
 let read,shape=()=>k===1?0:5
 if(k===0){
  const axis=v?.[1]??(c.list.some(e=>e.group===0&&[0,2].includes(e.kind))&&!c.list.some(e=>e.group===4&&[0,2].includes(e.kind))?0:1)
  const road=dropdown(f,'通行方向',['南北行车 · 东西过街','东西行车 · 南北过街'],axis)
  f.label('行人方向按行走路线判断。请把两侧行人灯和按钮设为同一个过街方向。')
  const drive=green('机动车正常绿灯',v?.[2+4*axis]??20)
  const walk=green('行人绿灯（含绿闪）',v?.[9-4*axis]??20)
  const sense=switches('按按钮申请过街',v?v[16]&1:c.list.some(e=>e.kind===10&&e.show))
  const hold=switches('无人申请时保持机动车绿灯',!v||!(v[16]&32),sense)
  f.label('关闭常绿后，车行时间到也会放行行人。两侧按钮共享一次申请。',{visible:sense})
  const early=switches('收到申请后提前结束机动车绿灯',v?v[16]&2:true,sense)
  f.label('提前结束时只需满足最短绿灯和准备时间。关闭后至少放完正常绿灯。',{visible:sense})
  const both=new ObservableBoolean(false)
  const refresh=()=>both.setData(!!(sense.getData()&&early.getData()))
  sense.subscribe(refresh);early.subscribe(refresh);refresh()
  const min=seconds('机动车最短绿灯',v?.[13]??15,both)
  const prep=seconds('按下后至少等待',v?.[14]??5,sense)
  const cool=seconds('恢复车行后再次申请间隔',v?.[15]??15,sense)
  const marker=switches('在两侧按钮上方显示状态',v?v[16]&4:true,sense)
  const tone=switches('受理时播放提示音',v?v[16]&8:true,sense)
  const eta=switches('显示预计等待时间',v?v[16]&16:true,sense)
  read=()=>{
   const dir=road(),a=Array(8).fill(0),n=drive(),on=sense.getData()
   a[dir*4]=n;a[7-dir*4]=walk()
   return [k,dir,...a,...gaps(),both.getData()?min():Math.min(15,n),on?prep():5,on?cool():15,
    [sense,early,marker,tone,eta].reduce((s,x,i)=>s+(x.getData()?1<<i:0),hold.getData()?0:32)]
  }
 }else{
  if(k===5)f.label('适用于已编组的电车专用灯和道路灯。列车与车辆分开放行。独立铁路信号机仍由现场操作。')
  if(k===2){
   const missing=dropdown(f,'哪一侧没有道路？',['北侧','东侧','南侧','西侧'],old.shape>=1&&old.shape<=4?old.shape-1:0)
   shape=()=>missing()+1
   shape.source=missing.source
   if(!v)f.label('更改缺口会重设直行和支路转向开关。')
  }
  if(k===1||k===2)button('按布局生成直行、行人和右转错时方案',()=>{
   const id=shape()
   nextForm(p,()=>windowEdit(p,c,{...old,shape:id,pattern:windowPreset(id),mode:auto.getData()?0:2}))
  })
  const dir=k===3?dropdown(f,'行车方向',['南北','东西'],v?.[1]??1):()=>0
  const paired=k!==5&&switches('直左同时放行',v?.[16]===64)
  if(paired)f.label('已开启的左转灯跟随同向直行，不再单独放行。关闭后恢复左转秒数。请核对对向来车。',{visible:paired})
  const inputs=[],switchesByGroup=[]
  for(let g=0;g<8;g++){
   if(k===3&&g>=4)break
   if(k===5&&g%4!==0)continue
   const id=k===3?g+4*(v?.[1]??1):g
   const name=k===3?['直行','左转','右转','横穿道路的行人'][g]:labels[g]
   const on=switches(name,v?v[k===3&&g===3?9-4*v[1]:2+id]:g%4===0||k===1&&g%4===1)
   const initial=v?.[k===3&&g===3?9-4*v[1]:2+id]||[20,8,12,20][g%4]
   const left=paired&&g%4===1
   let visible=on
   if(left){
    visible=new ObservableBoolean(false)
    const refresh=()=>visible.setData(on.getData()&&!paired.getData())
    on.subscribe(refresh);paired.subscribe(refresh);refresh()
   }
   switchesByGroup[g]=on
   const n=green(name+'绿灯',initial,visible)
   inputs[g]=()=>{
    if(!on.getData())return 0
    if(left&&paired.getData()){
     try{return n()}catch{return initial}
    }
    return n()
   }
  }
  if(k===2){
   const reset=()=>{
    const branch=shape()%2?0:4
    for(const g of [0,1,2,4,5,6])switchesByGroup[g].setData(g%4===0?g!==branch:(g>>2)===(branch>>2))
   }
   shape.source.subscribe(reset)
   if(!v)reset()
  }
  // Store channel IDs, never seconds or the current position of a switch.
  // Keep disabled channels in the permutation so re-enabling a light is reversible.
  const channel=(g,axis)=>k===3?(g===3?7-axis*4:g+axis*4):g
  let axis=k===3?dir():0
  const defaultOrder=()=>Array.from({length:8},(_,i)=>i)
  let order=v?.length===25?v.slice(17):defaultOrder()
  const reordered=()=>order.some((id,i)=>id!==i)
  const canReset=new ObservableBoolean(reordered())
  if(k===3)dir.source.subscribe(()=>{
   const next=dir.source.getData()
   if(next!==axis&&reordered())order=order.map(id=>id^4)
   canReset.setData(reordered())
   axis=next
  })
  function active(id){
   const g=switchesByGroup.findIndex((on,i)=>on&&channel(i,axis)===id)
   return g>=0&&switchesByGroup[g].getData()&&!(g%4===1&&paired&&paired.getData())
  }
  const refreshOrder=orderEditor(f,'放行阶段',{
   watch:[...switchesByGroup.filter(Boolean),...(paired?[paired]:[]),...(k===3?[dir.source]:[])],
   read:()=>order.filter(active),
   write:rows=>{
    let n=0
    order=order.map(id=>active(id)?rows[n++]:id)
    if(paired&&paired.getData()){
     for(const g of [0,4]){
      if(!active(g)||!switchesByGroup[k===3?1:g+1]?.getData())continue
      order.splice(order.indexOf(g+1),1)
      order.splice(order.indexOf(g)+1,0,g+1)
     }
    }
    canReset.setData(reordered())
   },
   describe:id=>labels[id]+(id%4===0&&paired&&paired.getData()&&switchesByGroup[k===3?1:id+1]?.getData()?'＋左转':'')
  })
  f.button('恢复默认放行顺序',()=>{
   order=defaultOrder()
   canReset.setData(false)
   refreshOrder()
  },{visible:canReset})
  read=()=>{
   const a=Array(8).fill(0),axis=dir()
   inputs.forEach((get,g)=>{a[channel(g,axis)]=get()})
   const data=[k,axis,...a,...gaps(),15,5,15,paired&&paired.getData()?64:0]
   if(reordered())data.push(...order)
   return data
  }
 }
 const more=switches('调整黄灯、全红和绿闪',false)
 const yellow=seconds('机动车黄灯 1–3',v?.[10]??3,more)
 const red=seconds('全红 1–10',v?.[11]??2,more)
 const blink=seconds('绿灯末尾闪烁 0–3',v?.[12]??3,more)
 const gaps=()=>[yellow(),red(),blink()]
 button('预览并检查',()=>{
  const pattern='S1:'+JSON.stringify(read()),chosen=compile(pattern)
  const s={...old,pattern,shape:shape(),offset:chosen.smart?0:old.offset,mode:auto.getData()?0:2}
  nextForm(p,()=>previewTiming(p,c,s,'',{},()=>easyForm(p,c,k,s)))
 })
 button('重选路口类型',()=>nextForm(p,()=>chooseSimple(p,c)))
 button('取消并返回控制箱',()=>nextForm(p,()=>panel(p,c)))
 return f.show()
}
function explainSimple(f,plan){
 if(plan.smart){
  const at=Math.min(5,plan.rows[0].green-1),delay=Math.min(plan.fallback?plan.rows[0].green-at:Infinity,driveDelay(plan,at))
  f.label(labels[plan.car]+(plan.fallback?'按时放行，按键可申请提前过街。':'无人申请时保持绿灯。'))
  f.label('车行至少 '+((plan.flags&2)?plan.min:plan.rows[0].green)+' 秒，申请后预留 '+plan.prep+' 秒。')
  const hint=new ObservableString('模拟不会改变现场灯色。')
  f.button('模拟在车行开始后 '+at+' 秒按下',()=>hint.setData('已受理 → '+delay+' 秒后黄灯 → '+(delay+plan.yellow+plan.red)+' 秒后行人绿灯。'))
  f.label(hint)
  f.label('恢复车行后 '+plan.cool+' 秒可再次申请。')
 }else f.label('按下表循环，无需按过街按钮。')
 for(const r of plan.rows)f.label(labels[r.g]+(r.pair?'＋左转 ':'')+(plan.smart&&!plan.fallback&&r.g===plan.car?'按申请结束':'绿灯 '+r.green+' 秒')+(r.amber?' → 黄灯 '+r.amber+' 秒':'')+' → 全红 '+plan.red+' 秒')
 f.label('绿灯最后 '+plan.blink+' 秒闪烁，已计入绿灯时间。')
}


function previewTiming(p,c,s,reason='',extra={},back){
 const plan=compile(s.pattern),{lines,risks,notes}=inspectTiming(c,s)
 const {f,m,button}=editor(p,c,'配时预览 · '+planName(plan))
 f.label((plan.simple?simpleKinds[plan.simple[0]]:junctions[s.shape])+' · '+modes[s.mode]+(plan.smart?'':' · 偏移 '+s.offset+' 秒'))
 if(reason)f.label(reason)
 if(plan.simple)explainSimple(f,plan)
 else if(plan.slots)f.label('北京时间 · 每段列出周期内绿灯起止秒数，机动车黄灯 3 秒，清空至少 2 秒。')
 else f.label('按自动模式列出绿灯。每段后有 3 秒黄灯和 2 秒全红，行人按钮按申请放行。')
 if(!plan.simple)for(const line of lines)f.label(line)
 const blocked=plan.smart&&s.mode===0&&crossingHeads(c,plan,true)
 if(blocked)f.label('§c无法启用感应过街。'+blocked)
 f.label('体检 · '+risks.length+' 项冲突提示，'+notes.length+' 项待核对')
 for(const t of risks)f.label('§c核查 · '+t)
 for(const t of notes.slice(0,10))f.label('§e提示 · '+t)
 if(notes.length>10)button('查看其余提示',()=>nextForm(p,()=>showChecks(p,c,notes,()=>previewTiming(p,c,s,reason,extra,back))))
 f.label('仅检查本箱记录与灯面方向。特殊车道和未接入的设备需现场核对。')
 const unsafe=risks.length&&!explicitReview(plan,s.pattern)
 if(unsafe)f.label('§c检测到放行冲突，请修改后再应用。')
 let full=false
 try{
  const [page]=prepareSections([{...c,pattern:s.pattern,mode:s.mode,offset:s.offset,extended:s.extended}])
  if(page.bytes>sectionLimit*.9)f.label('区段预计占用 '+page.bytes+' / '+sectionLimit+' 字节。')
 }catch(err){
  full=true
  f.label('§c'+String(err)+' 草稿保留在本页。')
  button('重新检查容量',()=>nextForm(p,()=>previewTiming(p,c,s,reason,extra,back)))
 }
 if(!full&&!blocked&&!unsafe)button(risks.length?'确认冲突提示并应用':'确认应用',()=>{
  try{commitTiming(c,s,m,extra)}catch(err){throw Error(String(err)+' 草稿仍在本页，可返回修改或重试。')}
  p.sendMessage('已应用 · '+modes[s.mode]+' · '+planName(plan))
 })
 if(back)button('返回修改',()=>nextForm(p,back))
 f.button('取消，不改变路口',()=>f.close())
 return f.show()
}
function showChecks(p,c,notes,back){
 const {f,button}=editor(p,c,'全部检查提示')
 for(const note of notes)f.label(note)
 button('返回预览',()=>nextForm(p,back))
 return f.show()
}
function timingTools(p,c){
 const {f,button,m,field}=editor(p,c,'路口工具')
 const current=settingsOf(c,m)
 f.label((m.name||coords(c.p))+' · '+describePlan(current))
 const name=field('路口名（可留空）',m.name||'')
 const shape=dropdown(f,'路口类型',junctions,current.shape)
 button('保存名称和路口类型',()=>{
  if(Array.from(name()).length>32||/[§\x00-\x1f]/.test(name()))throw Error('路口名最多 32 字。')
  const meta={...m,name:name(),shape:shape()}
  if(shape()!==current.shape)meta.history=[current,...(m.history||[])].slice(0,3)
  writeName(world,toolboxKey(c.id),JSON.stringify(meta))
  p.sendMessage('已保存路口信息，配时未改动。')
 })
 button('复制当前配时',()=>{
  timingCopies.set(p.id,{...current,shape:shape()})
  p.sendMessage('已复制。到下一只控制箱打开路口工具，选择粘贴或旋转。')
 })
 button('粘贴、旋转或选模板',()=>nextForm(p,()=>templatesPanel(p,c)))
 button('保存为常用模板',()=>{const s={...current,shape:shape()};nextForm(p,()=>storeTemplate(p,c,s))})
 button('设置主干道绿波',()=>nextForm(p,()=>wavePanel(p,c)))
 button('情报板联动',()=>nextForm(p,()=>noticePanel(p,c)))
 if(m.history?.length)button('恢复以前的配时',()=>nextForm(p,()=>historyPanel(p,c)))
 button('返回控制箱',()=>nextForm(p,()=>panel(p,c)))
 return f.show()
}
function storeTemplate(p,c,s){
 const {f,field,button,m}=editor(p,c,'保存常用模板')
 const name=field('模板名（全服编辑员共用）',m.name||'')
 f.label(describePlan(s)+'。模板保留灯色顺序、时长和路口类型，目标箱保留自己的灯具和偏移。')
 button('保存模板',()=>{
  const list=readTool(templateKey,[])
  if(!name()||Array.from(name()).length>24||/[§\x00-\x1f]/.test(name()))throw Error('模板名请填 1–24 字。')
  if(list.some(t=>t.name===name()))throw Error('已有同名模板，请换一个名字。')
  if(list.length>=24)throw Error('最多 24 个模板，请先删除不用的模板。')
  list.push({name:name(),pattern:s.pattern,shape:s.shape,extended:s.extended})
  writeName(world,templateKey,JSON.stringify(list))
  p.sendMessage('已保存模板 · '+name())
 })
 return f.show()
}
function templatesPanel(p,c){
 const {f,m,button}=editor(p,c,'粘贴配时')
 const saved=readTool(templateKey,[]),copy=timingCopies.get(p.id)
 const options=[...(copy?[{...copy,name:'刚复制的配时'}]:[]),...saved,
  {name:'标准十字',pattern:windowPreset(),shape:0},{name:'标准丁字（北侧无路）',pattern:windowPreset(1),shape:1},
  {name:'南北主干道',pattern:windowPreset(0,0),shape:0},{name:'东西主干道',pattern:windowPreset(0,1),shape:0},
  {name:'旧版十字',pattern:DEFAULT,shape:0},{name:'旧版丁字',pattern:teeTiming,shape:1}]
 const pick=dropdown(f,'使用方案',options.map(t=>t.name+' · '+planName(compile(t.pattern))),0)
 const angle=dropdown(f,'顺时针旋转',['不旋转','90°','180°','270°'],0)
 f.label('旋转只交换南北、东西通道并转动缺口，保留本箱灯具、运行模式和偏移。')
 button('预览并体检',()=>{
  const src=options[pick()],turns=angle()
  const s={...settingsOf(c,m),...rotateTiming(src.pattern,src.shape,turns),extended:src.extended??c.extended}
  if(compile(s.pattern).smart)s.offset=0
  nextForm(p,()=>previewTiming(p,c,s,src.name+' · 顺时针 '+turns*90+'°',{},()=>templatesPanel(p,c)))
 })
 if(saved.length>1)button('调整常用模板顺序',()=>nextForm(p,()=>orderTemplates(p,c)))
 if(saved.length)button('管理已存模板',()=>nextForm(p,()=>deleteTemplate(p,c)))
 return f.show()
}
function orderTemplates(p,c){
 const {f,button}=editor(p,c,'调整常用模板顺序')
 const raw=world.getDynamicProperty(templateKey)
 const list=JSON.parse(raw||'[]')
 if(list.length<2)throw Error('至少需要两个常用模板。')
 f.label('常用模板由全服编辑员共享。保存后只改变列表顺序。')
 orderEditor(f,'常用模板',{open:true,read:()=>list.slice(),write:rows=>list.splice(0,list.length,...rows),describe:t=>t.name})
 button('保存模板顺序',()=>{
  if(raw!==world.getDynamicProperty(templateKey))throw Error('模板已变更，请重新打开。')
  writeName(world,templateKey,JSON.stringify(list))
  nextForm(p,()=>templatesPanel(p,c))
 })
 button('取消',()=>nextForm(p,()=>templatesPanel(p,c)))
 return f.show()
}
function deleteTemplate(p,c){
 const {f,button}=editor(p,c,'删除常用模板')
 const list=readTool(templateKey,[])
 if(!list.length)return
 const pick=dropdown(f,'只删除模板，已应用的路口不受影响',list.map(t=>t.name),0)
 button('确认删除所选模板',()=>{
  if(JSON.stringify(list)!==world.getDynamicProperty(templateKey))throw Error('模板已变更，请重新打开。')
  list.splice(pick(),1)
  writeName(world,templateKey,list.length?JSON.stringify(list):undefined)
 })
 return f.show()
}
function historyPanel(p,c){
 const {f,m,button}=editor(p,c,'恢复以前的配时')
 const pick=dropdown(f,'最近三次修改前的方案',m.history.map((s,i)=>(i+1)+' · '+describePlan(s)+' · 偏移 '+s.offset),0)
 button('预览恢复',()=>{
  const s={...m.history[pick()],mode:c.mode}
  nextForm(p,()=>previewTiming(p,c,s,'保留当前运行模式和设备绑定。'))
 })
 return f.show()
}
function wavePanel(p,c){
 if(c.plan.smart)return p.sendMessage('感应过街没有固定周期，请先关闭按键申请。')
 const {f,m,button,field}=editor(p,c,'主干道绿波')
 const start=waveStarts.get(p.id)
 f.label('先在起点选方向和车速，再到沿线各箱填距起点的累计米数。按首次直行绿灯对齐，时间取整秒。')
 const axis=dropdown(f,'起点主方向',['南北直行','东西直行'],start?.g===4?1:0)
 const speed=field('起点车速（km/h）',start?.speed??40)
 button('记为绿波起点',()=>{
  const g=axis()*4,ref=settingsOf(c,m)
  if(c.mode!==0)throw Error('起点请先切换到自动。')
  waveOffset(ref,c.pattern,g,0,+speed())
  waveStarts.set(p.id,{...ref,speed:+speed(),g,name:m.name||coords(c.p),dim:c.d.id})
  p.sendMessage('已记住绿波起点，本次在线有效。')
 })
 if(start){
  const total=compile(start.pattern).total
  f.label('已记住 '+start.name+' · '+labels[start.g]+' · '+start.speed+' km/h · '+total+' 秒')
  const meters=field('沿道路距起点累计米数','')
  button('计算并预览偏移',()=>{
   if(start.dim!==c.d.id||!meters())throw Error('请在同一维度填写累计距离。')
   if(c.plan.slots?.length>1)throw Error('请先改用全天统一方案，再设置绿波。')
   const same=c.plan.total===total
   const pattern=same?c.pattern:start.pattern
   const calc=waveOffset(start,pattern,start.g,+meters(),start.speed)
   const s={...settingsOf(c,m),pattern,offset:calc.offset}
   const text=(same?'保留本箱配时。':'周期不同，确认后将使用起点配时。')+'行驶 '+calc.travel+' 秒，周期第 '+calc.start+' 秒转绿。'+(c.mode?'切至自动后生效。':'')
   nextForm(p,()=>previewTiming(p,c,s,text,{wave:{speed:start.speed,pattern,offset:calc.offset}},()=>wavePanel(p,c)))
  })
 }
 return f.show()
}
function noticePanel(p,c){
 const {f,m,button,field}=editor(p,c,'情报板联动')
 f.label('默认跟随控制箱。施工和封道只换字幕，不改变路口灯色。切回跟随后恢复原显示。')
 const pick=dropdown(f,'显示方式',['跟随控制箱','施工通知','临时封道'],m.override?m.override-3:0)
 const fields=[1,2,4,5].map(i=>[i,field(reportNames[i]+'字幕',m.messages?.[i]||reportText[i])])
 function apply(){
  const messages=reportText.slice()
  for(const [i,read] of fields){
   messages[i]=read()||reportText[i]
   if(Array.from(messages[i]).length>32||/[§\x00-\x1f]/.test(messages[i]))throw Error('通知最多 32 字，请勿使用格式符。')
  }
  const override=pick()?pick()+3:0
  const meta={...m,uid:m.uid||String(Date.now())+'-'+p.id,override,notice:override||c.mode,messages}
  writeName(world,toolboxKey(c.id),JSON.stringify(meta))
  if(meta.notice!==m.notice||JSON.stringify(m.messages)!==JSON.stringify(messages))notifyBoards(c.id)
  return meta
 }
 button('保存通知设置',()=>{apply();p.sendMessage('已保存通知设置。')})
 button('保存并点选情报板',()=>{
  const meta=apply()
  binding.set(p.id,{notice:{id:c.id,uid:meta.uid},dimension:c.d.id,until:system.currentTick+1200})
  p.sendMessage('60 秒内右键已设置的情报板，再确认联动。')
 })
 return f.show()
}
function boardRef(c){
 if(!validBox(c)||c.solar)throw Error('控制箱已失效。')
 const m=toolMeta(c)
 if(!m.uid){
  m.uid=String(Date.now())+'-'+Math.random()
  m.notice=m.override||c.mode
  writeName(world,toolboxKey(c.id),JSON.stringify(m))
 }
 return {id:c.id,uid:m.uid}
}
function chooseBoardBox(p,b,resume){
 const {f,r,old,cfg,button,raw}=boardForm(p,b,'连接控制箱')
 if(resume)checkBoardDraft(resume,r,old,raw)
 const list=candidates(r.d,b.location).filter(c=>!c.solar)
 if(!list.length)f.label('附近没有可用控制箱。也可以在控制箱首页选择绑定情报板。')
 else f.label('按距离由近到远。选择后立即绑定，保留屏幕内容。')
 for(const c of list)button((toolMeta(c).name||cabinetName(c))+' · '+Math.round(Math.sqrt(dist(c.p,b.location)))+' 格 · '+coords(c.p),()=>{
  vmSave(r,old,{rows:['',''],...cfg,follow:boardRef(c)})
  if(resume){
   const updated={...resume,old:r,raw:world.getDynamicProperty(r.id)}
   nextForm(p,()=>vmPanel(p,b,updated))
  }
  p.sendMessage('已连接。可在智能模板中选择方向信号图。')
 })
 button('返回',()=>nextForm(p,()=>vmPanel(p,b,resume)))
 return f.show()
}
function linkNotice(p,b,sel){
 const {r,old}=vmScan(b,true)
 if(old&&old.id!==r.id)throw Error('请重新选择整屏。')
 if(sel.dimension!==b.dimension.id)throw Error('请选择同一维度的情报板。')
 const original=world.getDynamicProperty(r.id)
 const f=new CustomForm(p,'北辰交通 · '+('绑定情报板'))
 f.label('普通运行时保留原字幕和滚动。启用通知后临时显示预设内容。'+(old&&readTool(old.id).follow?'本次会更换联动控制箱。':''))
 f.button('确认联动',()=>{
  try{
   const current=r.d.getBlock(b.location)
   if(!vmMatch(current,r.face)||vmScan(current,true).r.id!==r.id||world.getDynamicProperty(r.id)!==original)throw Error('屏幕已变更，请重新选择。')
   const m=readTool(toolboxKey(sel.notice.id))
   if(!p.isValid||!p.hasTag('ldsignal.edit')||m.uid!==sel.notice.uid||p.dimension.id!==r.d.id||dist(b.location,p.location)>100||vmAt(b.dimension,b.location)!==old)throw Error('设备已变更，请重新选择。')
   const cfg=old?readTool(old.id):{rows:['','']}
   vmSave(r,old,{...cfg,follow:sel.notice})
   f.close();p.sendMessage('已联动。可在情报板菜单中解除。')
  }catch(err){p.sendMessage(String(err))}
 })
 f.button('取消',()=>f.close())
 return f.show()
}

async function panel(p,c,advanced=false,draft=null){
 if(!validBox(c)||!p.hasTag('ldsignal.edit'))return
 const meta=c.solar?{}:toolMeta(c)
 const f=new CustomForm(p,c.solar?'北辰交通 · '+'太阳能四向信号灯':meta.name||'北辰交通 · '+cabinetName(c)+' · '+radius(c)+' 格')
 if(!c.solar)for(const status of cabinetClosures(c))f.label('入口管制 · '+status)
 const original=c.solar?JSON.stringify([c.mode,c.pattern,c.offset]):stamp(c)
 const current=draft??settingsOf(c,meta)
 const review=s=>nextForm(p,()=>previewTiming(p,c,s,'',{},()=>panel(p,c,advanced,s)))
 const submit=s=>{
  if(s.pattern!==c.pattern||s.offset!==c.offset||s.extended!==c.extended)return review(s)
  if(s.mode!==c.mode)commitTiming(c,s,meta)
  p.sendMessage('已保存 · '+modes[c.mode])
 }
 const field=(label,value)=>{
   const v=new ObservableString(String(value),{clientWritable:true})
   f.textField(label,v)
   const read=()=>v.getData().trim()
   read.source=v
   return read
 }
 const toggle=(label,value)=>{
   const v=new ObservableBoolean(value,{clientWritable:true})
   f.toggle(label,v)
   return ()=>v.getData()
 }
 f.label(c.solar?'独立运行 · '+modes[c.mode]+'\n上排左转，中排直行，下排右转。':'已连接 '+c.list.length+'/'+deviceLimit(c)+' 台 · '+modes[c.mode]+(c.list.length?'':'。在附近放灯就能自动连接。'))
 function button(name,fn){
   f.button(name,()=>{
     try{
       if(!p.hasTag('ldsignal.edit')||boxes.get(c.id)!==c||p.dimension.id!==c.d.id||dist(p.location,c.p)>100||!validBox(c))return
       if(c.solar&&JSON.stringify([c.mode,c.pattern,c.offset])!==original)throw Error('信号灯设置已变更，请重新打开。')
       if(!c.solar&&(!c.list||stamp(c)!==original||JSON.stringify(meta)!==JSON.stringify(toolMeta(c))))throw Error('路口已变更，请重新打开。')
       fn();f.close()
     }catch(err){p.sendMessage(String(err))}
   })
 }
 if(!advanced){
  const mode=dropdown(f,'运行方式',['自动切换红绿灯','只闪黄灯','全部红灯','关闭所有灯'],current.mode)
  const active=compile(current.pattern)
  if(!c.solar){
   button('绑定情报板',()=>{
    binding.set(p.id,{notice:boardRef(c),dimension:c.d.id,until:system.currentTick+1200})
    p.sendMessage('60 秒内空手点击情报板，再确认联动。')
   })
   const k=active.simple?.[0]
   if(active.smart)f.label(c.mode?'感应过街已暂停':!c.demand?'灯具不齐，保持全红':c.demand.step===3?'行人正在过街':c.demand.end===Infinity?'等待申请 · 机动车常绿':c.demand.step===0&&!c.demand.requested?'定时车行 · 可按键申请':'正在切换灯色')
   button('八向路口 · '+(meta.eightWay?.on?'运行中':'试验设置'),()=>nextForm(p,()=>eightWayMenu(p,c.d.getBlock(c.p))))
   if(meta.eightWay?.on)f.label('八向试验接管灯组，退出后恢复原配时。')
   button('独立放行与分时配时',()=>nextForm(p,()=>windowMenu(p,c)))
   if(active.slots){
    const slot=c.windowState?.slot
    f.label(planName(active)+(active.slots.length>1&&slot?' · 当前周期 '+slot.total+' 秒':'')+' · 已绑定的行人按钮仍按申请放行')
   }
   button(k===undefined?'简易配时 · 选择路口类型':'简易配时 · '+simpleKinds[k],()=>nextForm(p,()=>k===undefined?chooseSimple(p,c):easyForm(p,c,k)))
   if(k!==undefined)button('更换路口类型',()=>nextForm(p,()=>chooseSimple(p,c)))
   if(k!==0)button('设置人行横道',()=>nextForm(p,()=>easyForm(p,c,0)))
  }
  const [a,b]=active.rows
  const simple=b&&current.pattern===standard(a.green,b.green)
  let straight,left
  if(simple){
   straight=field('直行绿灯（秒）',a.green)
   left=field('左转绿灯（秒）',b.green)
   f.label(c.solar?'南北、东西轮流放行。右转跟随直行。':'南北、东西轮流放行。右转和行人跟随同向直行。')
  }else f.label(active.simple?planName(active):'正在使用自定义配时。保存会保留原方案。')
  function readSimple(){
   const pattern=simple?standard(Number(straight()),Number(left())):c.pattern
   if(simple&&![straight(),left()].every(v=>Number.isInteger(+v)&&+v>=4&&+v<=159))throw Error('绿灯时长请填 4–159 秒的整数')
   return {...current,pattern,mode:mode()}
  }
  button('保存并运行所选模式',()=>{
   const s=readSimple()
   if(!c.solar)return submit(s)
   const {pattern}=s,plan=sharedPlan(pattern)
   const offset=pattern!==c.pattern?(plan.total-Math.floor(half()/2)%plan.total)%plan.total:c.offset
   save(c,{mode:mode(),pattern,plan,offset})
   p.sendMessage('已保存 · '+modes[c.mode]+(c.solar?' · 独立运行':' · '+c.list.length+'/'+deviceLimit(c)+' 台'))
  })
  button('开始采样 200 tick',()=>sampleBox(p,c))
  if(c.solar)return await f.show()
  button('配时预览与体检',()=>review(readSimple()))
  button('路口工具 · 模板、绿波、联动',()=>nextForm(p,()=>timingTools(p,c)))
  button('连接已有的灯',()=>{
   binding.set(p.id,{id:c.id,auto:true,until:system.currentTick+2400})
   p.sendMessage('依次右键灯具，自动识别方向。右键控制箱结束。')
  })
  button('高级设置 · 设备编组与专家模式',()=>system.run(()=>panel(p,c,true).catch(err=>p.sendMessage(String(err)))))
  return await f.show()
 }
 const poles=new Map()
 for(const e of c.list)poles.set(e.pole,(poles.get(e.pole)||'')+'  '+titles[e.kind]+'['+channels[e.group]+']')
 for(const [n,line] of [...poles].sort(([a],[b])=>a-b))f.label(n+' 号杆'+line)
 f.label('灯杆编组  ·  同杆可选不同通道，同通道同步')
 const pole=field('杆号 1–99',1),group=dropdown(f,'同步通道',labels,0)
 const show=toggle('绑定时开启灯头内置读秒',true)
 function selection(){
   const n=Number(pole()),g=group()
   if(!Number.isInteger(n)||n<1||n>99||g<0)throw Error('请填杆号 1–99 和一个 A–H 通道')
   return {id:c.id,pole:n,group:g,show:show()}
 }
 function begin(sel){
   binding.set(p.id,{...sel,until:system.currentTick+2400})
   p.sendMessage('依次右键灯具，右键控制箱结束。潜行可正常放置方块。')
 }
 button('连续绑定到指定通道',()=>begin(selection()))
 button('三联编组 · 左转 / 中灯 / 右转',()=>{
   const s=selection()
   if(s.group!==0&&s.group!==4)throw Error('三联请选择 A 或 E 作为中灯通道')
   begin({...s,trio:true})
 })
 button('整杆同步到指定通道',()=>{
   const s=selection(),items=c.list.filter(e=>e.pole===s.pole&&e.kind!==10)
   if(!items.length)throw Error('未找到该杆号')
   if(s.group%4!==3&&items.some(e=>e.kind===16))throw Error('立柱式行人灯只能绑定行人通道')
   if(s.group%4===3&&items.some(e=>e.kind===11))throw Error('电车灯不能绑定行人通道')
   saveItems(c,items,{group:s.group});p.sendMessage('已同步 '+items.length+' 台设备到 '+labels[s.group])
 })
 button('整杆应用读秒开关',()=>{
   const items=c.list.filter(e=>e.pole===Number(pole())&&hasDigits(e.kind))
   if(!items.length)throw Error('未找到该杆的机动车灯具')
   saveItems(c,items,{show:show()});p.sendMessage('已更新 '+items.length+' 台设备的读秒设置。')
 })
 button('解绑设备',()=>begin({id:c.id,group:-1}))
 if(compile(current.pattern).slots){
  button('编辑独立放行与分时配时',()=>nextForm(p,()=>windowEdit(p,c,current)))
  f.label('下方保留 W1 原始方案。改填专家灯态后将替换独立放行方案。')
 }
 if(compile(current.pattern).simple){
  f.label('当前使用简易配时。改用专家模式会新建方案，确认前保留原设置。')
  button('改用专家模式',()=>nextForm(p,()=>panel(p,c,true,{...current,pattern:DEFAULT})))
  button('返回控制箱',()=>nextForm(p,()=>panel(p,c)))
  return await f.show()
 }
 f.label('配时  ·  A 到 H 顺序。G 绿，R 红，- 熄灭。每段另加 3 秒黄灯和 2 秒全红。')
 f.label('默认 A/B/C/D 为南北中灯、左转、右转、行人，E/F/G/H 为东西同序。')
 const pattern=field('每段填秒数和 8 个灯态，用 / 分隔',current.pattern)
 const phases=()=>/^W1:/i.test(pattern())?[]:pattern().split(/[/;；]/).map(x=>x.trim())
 orderEditor(f,'配时阶段',{
  watch:[pattern.source],read:()=>{const a=phases();return a.length<=12&&a.every(Boolean)?a:[]},
  write:rows=>pattern.source.setData(rows.join(' / ')),describe:text=>text
 })
 const offset=field('周期偏移秒数 0–1979',current.offset)
 const extended=toggle('显示 100 秒及以上的倒计时（关闭后从 99 秒开始）',current.extended)
 function readAdvanced(mode){
  const seconds=Number(offset())
  if(!offset()||!Number.isInteger(seconds)||seconds<0||seconds>1979)throw Error('偏移范围 0–1979 秒')
  const text=pattern().toUpperCase()
  if(text.startsWith('S1:')&&text!==current.pattern)throw Error('请在简易配时里修改此方案。')
  compile(text)
  return {...current,mode,pattern:text,offset:seconds,extended:extended()}
 }
 button('配时预览与体检',()=>review(readAdvanced(current.mode)))
 for(const [mode,name] of modes.entries())button('保存并切换到'+name,()=>submit(readAdvanced(mode)))
 button('恢复默认配时并全红',()=>review({...current,mode:2,pattern:DEFAULT,offset:0,extended:true}))
 button('返回控制箱',()=>nextForm(p,()=>panel(p,c)))
 await f.show()
}

world.beforeEvents.playerInteractWithBlock.subscribe(e=>{
 const p=e.player,b=e.block
 const held=e.itemStack?.typeId
 if(held==='bct:remote'){
  e.cancel=true
  if(e.isFirstEvent!==false){
   const bind=p.isSneaking,token={index:p.selectedSlotIndex,id:e.itemStack.getDynamicProperty(remoteGroup)}
   system.run(async()=>{
    if(!p.isValid)return
    if(!p.hasTag('ldsignal.edit'))return p.sendMessage('需要 ldsignal.edit 权限。')
    try{
     const {item}=remoteInHand(p,token)
     const group=roadIndex.get(token.id)
     if(group&&item.getLore()[0]!==('管制组 #'+group.slot+' · '+group.state.name))writeRemote(p,token,group)
     if(bind&&group)p.sendMessage(group.roadBind(b))
     else if(group)await group.roadPanel(p,token)
     else await roadMenuRemote(p,token)
    }
    catch(err){p.sendMessage(String(err.message??err))}
   })
  }
  return
 }
 // Consume a stale selection before dispatching to any manual control.
 // RAILREMOVE-01. A deliberate empty-hand crouch on a gate is management only.
 if(!held&&p.isSneaking&&b.typeId==='lds:rail_gate'){
  railGate.interact(e,false)
  return
 }
 const selection=selectingSource.get(p.id)
 // RAILINSTALL-01. Only a held rail tool can take this branch.
 if(held==='lds:place_rail_gate'&&selection){
  e.cancel=true
  if(e.isFirstEvent===false)return
  const expired=selection.until<system.currentTick,denied=!p.hasTag('ldsignal.edit')
  const cancel=p.isSneaking
  if(expired||denied||cancel)selectingSource.delete(p.id)
  const reason=denied?'需要 ldsignal.edit 权限。':expired?'上次选源已超时，已退出。请再点地面放置。':
   cancel?'已取消选源。请再点地面放置。':'铁路设备正在选源。持栏门工具潜行点地取消选源，再点地面放置。'
  system.run(()=>{if(p.isValid)p.sendMessage('北辰交通 · 道口栏门 · '+reason)})
  return
 }
 if(selection&&(!held||b.typeId===postType||b.typeId==='lds:rail_signal'||(b.typeId==='bct:gate'||b.typeId==='bct:steel_gate'))&&
    (selection.until<system.currentTick||!p.hasTag('ldsignal.edit'))){
  const device=b.typeId===postType||b.typeId==='lds:rail_signal'||b.typeId==='lds:rail_base'||
    (b.typeId==='bct:gate'||b.typeId==='bct:steel_gate')||b.typeId==='lds:rail_gate'||b.typeId===leverId||b.typeId==='minecraft:redstone_wire'||kinds.includes(b.typeId)||cabinetTypes.includes(b.typeId)
  if(!device&&selection.warned)return
  e.cancel=true
  if(e.isFirstEvent!==false){
   if(device||!p.hasTag('ldsignal.edit'))endSourceSelection(p,selection)
   else if(!selection.warned){
    selection.warned=true
    system.run(()=>{if(p.isValid)p.sendMessage('选源已超时。下次点设备只退出选源，不会切灯或开闸。')})
   }
  }
  return
 }
 // DOOR-01. Resolve an existing selection before dispatching any manual gate action.
 if(!held&&selection&&(b.typeId==='bct:gate'||b.typeId==='bct:steel_gate')){
  e.cancel=true
  if(e.isFirstEvent!==false){
   if(p.isSneaking)endSourceSelection(p,selection)
   else pairCrossing(p,b,true)
  }
  return
 }
 if(!held&&gateManager?.selecting(p.id)&&gateManager.interact(e))return
 if((held==="lds:place_rail_gate"||b.typeId==="lds:rail_gate")&&railGate.interact(e,selectingSource.has(p.id)))return
 if((gateManager||held?.startsWith('bct:'))&&gateService().interact(e))return
 const tool=crossingTools.indexOf(held)
 if(tool>=0){
  e.cancel=true
  if(e.isFirstEvent!==false){
   if(tool===2&&b.typeId===postType){
    const post=posts.get(postKey(b.dimension,b.location)),change=p.isSneaking?-1:1
    system.run(()=>{
     if(post&&canEditCrossing(p,post)&&crossOf(post)===2)resizeFence(p,post,fenceCount(post)+change)
    })
   }else if(e.blockFace==='Up'||e.face==='Up')system.run(()=>placeCrossing(p,b,tool))
   else system.run(()=>p.sendMessage('北辰交通 · 手持设备工具，点击地面顶面放置。'))
  }
  return
 }
 if(railInteraction(e,b,p,held))return
 if(!held&&b.typeId===postType){
  e.cancel=true
  if(e.isFirstEvent===false)return
  const post=posts.get(postKey(b.dimension,b.location))
  if(post)usePost(p,post)
  return
 }
 if(!held&&!p.isSneaking&&selection){
  e.cancel=true
  if(e.isFirstEvent!==false)pairCrossing(p,b,true)
  return
 }
 if(held===vmType)return
 if(['lds:led_arm','lds:led_pole','lds:pole','lds:arm_x','lds:box'].includes(held)&&(b.typeId==='lds:led_arm'||b.typeId==='lds:led_pole'))return
 // Let native face placement handle static roadside equipment on LED supports.
 if((b.typeId==='lds:led_pole'||b.typeId==='lds:led_arm')&&e.itemStack?.typeId?.startsWith('lds:its_'))return
 if(e.isFirstEvent!==false)rememberPlace(e)
 const sneak=p.isSneaking
 const k=kinds.indexOf(b.typeId),support=rods.includes(b.typeId)
 if(!held&&p.hasTag('ldsignal.edit')&&((support&&(sneak||k<0))||(sneak&&modelHeads.includes(k)))){
  e.cancel=true
  if(e.isFirstEvent===false)return
  const d=b.dimension,pos=b.location,type=b.typeId
  system.run(()=>{
   const block=d.getBlock(pos)
   if(!p.isValid||p.dimension.id!==d.id||!p.hasTag('ldsignal.edit')||block?.typeId!==type||dist(p.location,pos)>100)return
   if(support)turnSupport(block)
   else setHeadAngle(block,k,(modelAngle(block.permutation,k)+1)%8)
  })
  return
 }
 if(sneak&&b.typeId!==kinds[10])return
 const type=b.typeId,kind=kinds.indexOf(type)
 if(type!==vmType&&type!==fillId&&!cabinetTypes.includes(type)&&kind<0)return
 if(kind<0&&!p.hasTag('ldsignal.edit'))return
 e.cancel=true
 if(e.isFirstEvent===false||openForms.has(p.id))return
 const d=b.dimension,pos=b.location,uid=p.id
 openForms.add(uid)
 system.run(async()=>{
  try{
   const block=d.getBlock(pos)
   if(!p.isValid||block?.typeId!==type||p.dimension.id!==d.id)return
   if(type===vmType){
    const pick=binding.get(uid)
    if(pick?.notice){
     binding.delete(uid)
     if(system.currentTick<=pick.until)return await linkNotice(p,block,pick)
    }
    return await vmPanel(p,block)
   }
   if(type===fillId)return await fillPanel(p,block)
   let sel=binding.get(uid)
   if(sel&&(sel.notice||system.currentTick>sel.until)){binding.delete(uid);sel=null}
   if(kind<0){
    if(!p.hasTag('ldsignal.edit'))return
    const controller=controllerAt(block)
    if(controller.solar){
     if(sel)return p.sendMessage('太阳能信号灯独立运行，不能绑定其他设备。')
     return await panel(p,controller)
    }
    if(sel?.pick){
     if(sel.d.id!==d.id||!fits(controller,sel.pos))return p.sendMessage('所选箱的绑定范围为 '+radius(controller)+' 格，请改选其他箱子')
     binding.delete(uid)
     const lamp=d.getBlock(sel.pos)
     if(lamp?.typeId!==kinds[sel.kind])return p.sendMessage('原灯具已经变更或未加载')
     return await devicePanel(p,lamp,controller,sel.data)
    }
    binding.delete(uid)
    return await panel(p,controller)
   }
   if(kind===10&&(!p.hasTag('ldsignal.edit')||!sel&&!sneak)){
    nearby(d,pos,72)
    const owner=ownerAt(d,pos)
    if(owner||!p.hasTag('ldsignal.edit'))return requestWalk(owner,pos,p)
   }
   if(!sel||sel.pick||!p.hasTag('ldsignal.edit')){
    binding.delete(uid)
    return await devicePanel(p,block)
   }
   const c=boxes.get(sel.id)
   if(!c||c.d.id!==d.id||!fits(c,pos)||!validBox(c))return p.sendMessage('请检查目标控制箱和绑定距离')
   nearby(d,pos,72)
   const owner=ownerAt(d,pos)
   if(owner&&owner!==c)return p.sendMessage('此设备已绑定其他箱子，请在单灯菜单中改绑')
   if(sel.auto){
    const face=Math.max(0,directions.indexOf(block.permutation.getState('minecraft:cardinal_direction')))
    const item=deviceAt(owner,pos)
    const group=bestGroup(c,block,kind,face)
    link(d,pos,kind,c,{pole:item?.pole??face+1,group,show:item?.show??(world.getDynamicProperty(preference(d,pos))!==false)})
    return p.sendMessage('已连接 · '+labels[group])
   }
   if(sel.group<0){if(owner)detach(c,pos);return}
   if(sel.trio&&![0,1,2,3].includes(kind))return p.sendMessage('三联编组请点击左转、圆盘或直行、右转灯')
   const group=sel.trio?groupFor(kind,sel.group):sel.group
   const data={pole:sel.pole,group,kind,show:hasDigits(kind)?sel.show:true}
   link(d,pos,kind,c,data)

   p.sendMessage(sel.pole+' 号杆 · '+labels[group]+' 已绑定')
  }catch(err){console.warn('LD Signal '+String(err));if(p.isValid)p.sendMessage(String(err))}
  finally{openForms.delete(uid)}
 })
})

// Only active boards subscribe. Manual road records are shared by road name.
const wakeBoards=new Set(),guideQueue=new Set(),clockBoards=new Set(),weatherBoards=new Set(),roadBoards=new Map()
const roadKey=id=>'ldroad1:'+id
const getRoad=id=>readTool(roadKey(id),{id,level:0,minutes:0,meters:0})
function saveRoad(data){
 const r=roadData(data),key=roadKey(r.id),raw=JSON.stringify(r)
 if(world.getDynamicProperty(key)===raw)return
 writeName(world,key,raw)
 for(const e of roadBoards.get(r.id)??[])guideQueue.add(e)
}
system.afterEvents?.scriptEventReceive?.subscribe(({id,message,sourceEntity:p})=>{
 if(id!=='ldsignal:road'||p?.typeId!=='minecraft:player'||!p.hasTag('ldsignal.edit'))return
 try{saveRoad(JSON.parse(message));p.sendMessage('已更新路况。')}catch(err){p.sendMessage(String(err))}
})
const weatherKey=id=>'ldweather1:'+id.replace(/^minecraft:/,'')
world.afterEvents.weatherChange?.subscribe(ev=>{
 const key=weatherKey(ev.dimension)
 writeName(world,key,ev.newWeather)
 for(const e of weatherBoards)if(weatherKey(e.d.id)===key)guideQueue.add(e)
})
function unwatchGuide(e){
 clockBoards.delete(e);guideQueue.delete(e)
 detachSources(e)
}
function detachSources(e){
 weatherBoards.delete(e)
 for(const id of e.roadIds??[]){
  const set=roadBoards.get(id)
  set?.delete(e)
  if(!set?.size)roadBoards.delete(id)
 }
}
function unsubscribeGuide(e){
 unwatchGuide(e)
 e.roadIds=e.guide=e.guideKey=e.guideSlot=e.pausedAt=undefined
}
function subscribeGuide(e,g){
 e.guide=g
 e.slot=g.auto?g.items.findIndex(s=>s.on):g.current
 e.until=boardTick()+20*g.items[e.slot].seconds
 watchGuide(e,g)
}
function needsClock(s){return s.type===7||s.controls?.some(c=>c?.mode===1)}
function watchGuide(e,g){
 if(g.auto)nextRotation=Math.min(nextRotation,e.until)
 attachSources(e,g)
 if(g.auto||g.event||needsClock(g.items[e.slot])||g.items[e.slot].type===15)clockBoards.add(e)
}
function attachSources(e,g){
 const item=g.items[e.slot]
 e.roadIds=item.type===2?undefined:item.roads
 for(const id of e.roadIds??[]){
  if(!roadBoards.has(id))roadBoards.set(id,new Set())
  roadBoards.get(id).add(e)
 }
 if(item.type===8||g.weather)weatherBoards.add(e)
}
function resumeGuide(e){
 if(e.pausedAt===undefined){updateGuide(e);return}
 const view=e.panelView
 const list=view&&audience(e.d,e,view.face,view.depth,view.range,view.audience)
 if(!list?.length)return
 const delta=boardTick()-e.pausedAt
 e.until+=delta
 for(const a of e.animations??[])a.next+=delta
 e.pausedAt=undefined
 watchGuide(e,e.guide)
 updateGuide(e)
 if(e.panelView===view)setAudience(e.d,e,view,list)
}
let boardSecond=-1,nextRotation=Infinity
function boardTasks(){
 const now=boardTick(),second=Math.floor(now/20)
 const poll=second!==boardSecond
 boardSecond=second
 if(poll||now>=nextRotation){
 nextRotation=Infinity
 for(const e of clockBoards){
  const g=e.guide
  if(g.auto&&now>=e.until){
   const old=e.slot
   const cycle=g.items.reduce((sum,item)=>sum+(item.on?item.seconds*20:0),0)
   if(cycle>0)e.until+=Math.floor((now-e.until)/cycle)*cycle
   for(let i=0;i<g.items.length&&now>=e.until;i++){
    e.slot=(e.slot+1)%g.items.length
    if(g.items[e.slot].on)e.until+=g.items[e.slot].seconds*20
   }
   if(old!==e.slot){detachSources(e);attachSources(e,g);guideQueue.add(e)}
  }
  if(g.auto)nextRotation=Math.min(nextRotation,e.until)
  if(!poll)continue
  if(g.event&&g.end&&g.end<=Date.now()){
   g.event=0
   guideQueue.add(e)
   if(!g.auto&&!needsClock(g.items[e.slot])&&g.items[e.slot].type!==15)clockBoards.delete(e)
  }else if(g.event||needsClock(g.items[e.slot]))guideQueue.add(e)
  else if(g.items[e.slot].type===15&&e.plateMinute!==Math.floor(Date.now()/60000))guideQueue.add(e)
 }
 }
 let budget=16
 for(const e of guideQueue){
  guideQueue.delete(e)
  try{if(e.guide)resumeGuide(e)}catch(err){vmSleep(e);console.warn('LD guide '+err)}
  if(!--budget)return
  if(budget===4&&wakeBoards.size)break
 }
 let level
 for(const e of wakeBoards){
  wakeBoards.delete(e)
  if(!e.text&&!e.disabled&&vmCells.get(e.cell)?.has(e)&&viewers.some(v=>v.d===e.d.id&&dist(e,v.p)<=16384))vmWake(e,undefined,level??=fillLevel())
  if(!--budget)return
 }
 if(!screens.size&&!live.size&&!wakeBoards.size&&!vmJobs.size&&timer!==undefined){system.clearRun(timer);timer=undefined}
}
function guideClock(g){
 if(!g.real)return {minute:Math.floor(((world.getTimeOfDay()+6000)%24000)*.06),day:1}
 const now=new Date(Date.now()+480*60000)
 return {minute:now.getUTCHours()*60+now.getUTCMinutes(),day:now.getUTCDay()}
}
function guideState(e){
 const g=e.guide,s=g.items[e.slot],c=boxes.get(e.noticeId),linked=c&&live.has(c)?c:null
 if(g.event){
  const {minute,day}=guideClock(g)
  if(timeOn(g.ranges,minute,day,g.weekdays)&&(!g.end||Date.now()<g.end)&&Date.now()>=g.start)
   return {type:13,msg:incidents[g.event]+' '+g.action,limit:g.limit}
 }
 if(g.weather||s.type===8){
  const w=world.getDynamicProperty(weatherKey(e.d.id))
  if(w==='Rain'||w==='Thunder'||w===1||w===2)return {type:13,limit:g.rain,msg:w==='Thunder'||w===2?'雷暴预警　谨慎驾驶':'雨天路滑　保持车距'}
 }
 if(s.type===15){
  e.plateMinute=Math.floor(Date.now()/60000)
  const {minute,day}=guideClock({real:true})
  if(!timeOn(s.ranges,minute,day,s.weekdays))return s
  return {type:14,plateColor:s.plateColor,plateLanes:s.plateLanes.map((a,j)=>s.overrides[j]>=0?s.overrides[j]:a)}
 }
 if(s.type===0&&s.controls){
  const {minute,day}=guideClock(g)
  return {...s,lanes:s.lanes.map((mark,i)=>{
   const c=s.controls[i]
   if(!c)return mark
   const active=c.mode===1?timeOn(c.ranges,minute,day,g.weekdays):signAspect(linked,c.group)===3
   return active?mark:c.other
  })}
 }
 if(s.type===2)return {type:2,roads:s.roads,aspects:routeAspects(e,linked)}
 if(s.type===9)return {...s,parts:s.parts.map(p=>signalPart(p,linked,s.group))}
 if(s.type===5)return {type:5,msg:signalLabel(linked,s.group)}
 if(s.type===6){
  const wave=e.wave
  return {type:6,msg:linked&&wave&&wave.pattern===c.pattern&&wave.offset===c.offset&&!c.mode?'绿波建议 '+wave.speed+' km/h':'暂无绿波建议'}
 }
 if(s.type===7){
  const {minute,day}=guideClock(g)
  return {type:7,msg:timeOn(s.ranges,minute,day,g.weekdays)?'正在启用':'允许社会车辆通行'}
 }
 if(s.type===8)return {type:13,limit:s.limit,msg:s.msg||'请保持车距'}
 if(s.type>=1&&s.type<=4)return {...s,data:s.roads.map(getRoad)}
 return s
}
const ink=['§7','§a','§e','§c','§4','§c']
function mapStroke(e,horizontal,center,length,hue){
 const unit=Math.min(e.h*.64,e.w*.24)
 const n=Math.max(1,Math.ceil(length/unit)),step=length/n
 const size=step*ledScale*32/26*1.06
 const color=hue?vmColors[hue-1]:'§7'
 for(let i=0;i<n;i++){
  const u=center+(i-(n-1)/2)*step
  boardGlyph(e,color+(horizontal?'\uead2':'\uead4'),horizontal?u:0,horizontal?-.045*e.h:u,size)
 }
}
function routeAspects(e,c){
 const base=e.face%2?4:0
 return [1,0,2].map(i=>signAspect(c,base+i))
}
function signalPart(p,linked,group){
 if(p.source===1){
  const g=p.group??group,n=signAspect(linked,g)
  return {...p,display:(p.msg?p.msg+' ':'')+signalLabel(linked,g),color:n?n-1:3}
 }
 if(p.source===2){
  const level=getRoad(p.msg).level
  return {...p,display:roadLevels[level],color:[3,2,1,0,0,0][level]}
 }
 return {...p,display:p.msg}
}
function renderGuide(e,s){
 const [x,z]=normals[e.face],w=e.w,h=e.h
 e.text=[];e.panelView={face:e.face,depth:.334,range:Infinity,parts:e.text}
 e.tint=undefined;e.hue=2;screens.set(e,e.d)
 function label(str,cx=0,cy=0,width=1,height=1,color='§e',zoom=1,align=0,pad=.05){
  const chars=Math.max(1,Array.from(str).length),space=width*w*(1-2*pad)
  const scale=Math.min(3.1*h*height*zoom,3.5*space/chars)
  const dx=align*(space-chars*scale/3.5)/2
  addSignRow(e.d,e,e.face,x,z,.334,e.y+.5+cy*h+.096*scale,scale,color+(str||' '),false,cx*w+dx)
 }
 if(s.type===0){
  const n=s.lanes.length,edges=laneEdges(w,n)
  tintBands(e,false,u=>laneTint[s.lanes[edges.findIndex(edge=>edge>u*w)-1]])
  s.lanes.forEach((a,i)=>{
   const shift=(s.offsets?.[i]??0)/100
   const span=edges[i+1]-edges[i]
   laneIcon(e,a,edges[i]+(.5+shift)*span-w/2,Math.min(span*(1-2*Math.abs(shift)),h))
  })
  if(!e.text.length)label('')
 }else if(s.type===7){
  e.hue=s.msg==='正在启用'?2:3
  label('公交专用道',0,.25,1,.44)
  label(s.msg,0,-.25,1,.44,vmColors[e.hue-1])
 }else if(s.type===1||s.type===3){
  const n=s.data.length
  tintBands(e,true,u=>[4,3,2,1,1,1][s.data[Math.floor(u*n)].level])
  s.data.forEach((r,i)=>{
   const distance=r.meters?' '+(r.meters/1000).toFixed(1)+'km':''
   const eta=r.minutes&&r.level&&r.level!==5?' 约'+r.minutes+'分钟':''
   label(r.id+(s.type===3?distance:'')+' '+roadLevels[r.level]+eta,0,.5-(i+.5)/n,1,1/n,ink[r.level])
  })
 }else if(s.type===2){
  tintBands(e,false,u=>s.aspects[Math.floor(u*3)]||0)
  mapStroke(e,false,-.216*h,.342*h,4)
  s.aspects.forEach((hue,i)=>{
   const side=i-1
   if(side)mapStroke(e,true,.16*side*w,.32*w,hue)
   else mapStroke(e,false,.047*h,.184*h,hue)
   const status=['无信号','红灯','黄灯','绿灯'][hue]
   const road=s.roads?.[i]||['左转','直行','右转'][i]
   const ink=hue?vmColors[hue-1]:'§7'
   // Keep each pair on one axis. The trunk separates the two lower labels.
   const width=(side ? .405 : .84)*w,offset=.273*side*w
   const nameSize=Math.min(.55*h,3.5*width/(1.08*Array.from(road).length))
   const stateSize=Math.min(.33*h,3.5*width/status.length)
   const row=(line,cy,size)=>addSignRow(e.d,e,e.face,x,z,.334,e.y+.5+cy*h+.096*size,size,ink+line,false,offset-.012*size)
   row('§l'+road,side?-.21:.385,nameSize)
   row(status,side?-.382:.224,stateSize)
  })
 }else if(s.type===4)label(routeAdvice(s.data))
 else if(s.type===9){
  let start=-.5
  const total=s.parts.reduce((a,p)=>a+p.weight,0)
  tintBands(e,s.vertical,u=>{
   let edge=0
   for(const p of s.parts)if(u<(edge+=p.weight/total))return p.color+1
   return 0
  })
  for(const p of s.parts){
   const fraction=p.weight/total,center=start+fraction/2
   const width=s.vertical?1:fraction,height=s.vertical?fraction:1
   let msg=p.display
   const color=vmColors[p.color],pad=p.pad/100
   if(p.source===4){
    const clocks=e.clocks??=[]
    const ms=Date.now(),day=beijingDay(ms)
    clocks.push({seconds:p.seconds,date:p.date,weekday:p.weekday,day,color,row:e.text.length})
    msg=clockText(ms,p.seconds)
    if(p.date){
     const x=s.vertical?0:center,y=s.vertical?-center:0
     label(msg,x,y+.21*height,width,.54*height,color+'§l',p.zoom/100,p.align-1,pad)
     label(dateText(day,p.weekday),x,y-.285*height,width,.37*height,color,p.zoom/100,p.align-1,pad)
     start+=fraction
     continue
    }
   }
   const lines=p.source===0?msg.split(/\\n|\r?\n/):[msg]
   const lineHeight=height/lines.length
   lines.forEach((msg,i)=>{
    if(p.play&&p.source===0){
     const cols=Math.max(1,Math.floor(width*w*(1-2*pad)/(lineHeight*h*p.zoom/100)))
     const plan=boardPlan(msg,[p.play===3?5:p.play,1,0,true],cols)
     if(plan.count>1){
      const a=e.animations??=[]
      a.push({plan,color,row:e.text.length,index:0,next:boardTick()+plan.period})
      msg=captionFrame(plan,0)[0].padEnd(cols)
     }
    }
    label(msg,s.vertical?0:center,(s.vertical?-center:0)+height*(.5-(i+.5)/lines.length),width,lineHeight,color,p.zoom/100,p.align-1,pad)
   })
   start+=fraction
  }
 }else if(s.type===13){
  if(s.limit&&w>=3*h){tintBands(e,false,u=>u*w<1.14*h?1:2);addLimit(e,String(s.limit),(1.14*h-w)/2);label(s.msg,.57*h/w,0,1-1.14*h/w)}
  else label((s.limit?'限速'+s.limit+' ':'')+s.msg)
 }else{
  e.hue=messageHue(s.msg)
  label(s.msg,0,0,1,1,vmColors[e.hue-1])
 }
 setAudience(e.d,e,e.panelView)
 if(e.animations&&e.panelView.audience?.length)zoneBoards.add(e)
}
// One wall-clock sample per active tick. Only visible signs subscribe.
const minuteSigns=new Set(),secondSigns=new Set(),dueClocks=new Set()
let lastMinute=-1,lastSecond=-1
const beijingDay=ms=>Math.floor((ms+28800000)/86400000)
function dateText(day,weekday){
 const d=new Date(day*86400000)
 const two=n=>String(n).padStart(2,'0')
 return d.getUTCFullYear()+'年'+two(d.getUTCMonth()+1)+'月'+two(d.getUTCDate())+'日'+(weekday?' 星期'+'日一二三四五六'[d.getUTCDay()]:'')
}
function clockText(ms,seconds){
 const t=Math.floor(ms/1000)+8*3600
 const two=n=>String(n%60).padStart(2,'0')
 return String(Math.floor(t/3600)%24).padStart(2,'0')+':'+two(Math.floor(t/60))+(seconds?':'+two(t):'')
}
function stopClock(e){
 minuteSigns.delete(e);secondSigns.delete(e);dueClocks.delete(e)
}
function refreshClock(e,ms){
 for(const c of e.clocks){
  const text=e.text[c.row],line=c.color+(c.date?'§l':'')+clockText(ms,c.seconds)
  if(c.date&&c.day!==beijingDay(ms)){
   const day=beijingDay(ms)
   writeRow(e.text[c.row+1],c.color+dateText(day,c.weekday))
   c.day=day
  }
  if(rowsByShape.get(text).line!==line)writeRow(text,line)
 }
}
function tickClocks(){
 const ms=Date.now(),second=Math.floor(ms/1000),minute=Math.floor(second/60)
 if(second!==lastSecond){
  lastSecond=second
  for(const e of secondSigns)dueClocks.add(e)
 }
 if(minute!==lastMinute){
  lastMinute=minute
  for(const e of minuteSigns)dueClocks.add(e)
 }
 let budget=16
 for(const e of dueClocks){
  dueClocks.delete(e)
  try{refreshClock(e,ms)}catch{vmSleep(e)}
  if(!--budget)break
 }
}
const zoneBoards=new Set()
function advanceZones(){
 const now=boardTick()
 for(const e of zoneBoards){
  if(!e.panelView?.audience?.length)continue
  for(const a of e.animations){
   if(a.next>now)continue
   const steps=1+Math.floor((now-a.next)/a.plan.period)
   a.index=(a.index+steps)%a.plan.count
   const line=a.color+captionFrame(a.plan,a.index)[0].padEnd(a.plan.columns)
   try{if(rowsByShape.get(e.text[a.row]).line!==line)writeRow(e.text[a.row],line)}
   catch{vmSleep(e);break}
   a.next+=steps*a.plan.period
  }
 }
}
function messageHue(msg){
 return msg.includes('红灯')?1:msg.includes('绿灯')?3:msg.includes('不可用')?4:2
}
function updateGuide(e){
 const s=guideState(e)
 const key=s===e.guide.items[e.slot]?s:JSON.stringify(s)
 if(e.guideKey===key)return
 if(e.text&&e.guideSlot===e.slot&&s.type===5&&e.guideType===5&&s.msg.length===e.guideMsg?.length){
  e.hue=messageHue(s.msg)
  writeRow(e.text[0],vmColors[e.hue-1]+s.msg)
 }else{
  clearText(e)
  if(s.type===14||s.type===15)drawLanes(e,s)
  else if(s.type>=10&&s.type<=12)vmRender(e,{styles:s.styles,rows:[s.msg,s.bottom],mode:s.type===11?5:s.motion,fixed:s.fixed,style:s.type===12?6:0,limit:String(s.limit),color:s.color,full:s.type===11,speed:s.speed})
  else renderGuide(e,s)
 }
 e.guideType=s.type;e.guideMsg=s.msg;e.guideSlot=e.slot;e.guideKey=key
 if(e.text&&e.night!==undefined)vmLight(e,true)
}


// DDUI edits are drafts until Save. Recheck the board and its stored revision on every action.
const guideOrigins=new WeakMap()
function boardForm(p,b,title,draft){
 const {r,old}=vmScan(b,true),raw=world.getDynamicProperty(r.id),cfg=JSON.parse(raw||'{}')
 if(draft){
  checkBoardDraft(guideOrigins.get(draft),r,old,raw)
 }
 const f=new CustomForm(p,title)
 function button(name,fn){
  f.button(name,()=>{
   try{
    if(!p.isValid||!p.hasTag('ldsignal.edit')||p.dimension.id!==r.d.id||dist(b.location,p.location)>100||!vmMatch(r.d.getBlock(b.location),r.face)||vmScan(b,true).r.id!==r.id||vmAt(r.d,b.location)!==old||world.getDynamicProperty(r.id)!==raw)throw Error('屏幕或权限已变更，请重新打开。')
    fn();f.close()
   }catch(err){p.sendMessage(String(err))}
  })
 }
 function input(name,value='',visible){
  const v=new ObservableString(String(value),{clientWritable:true})
  f.textField(name,v,visible?{visible}:{})
  const get=()=>v.getData().trim()
  get.source=v
  return get
 }
 function flag(name,value,visible){
  const v=new ObservableBoolean(!!value,{clientWritable:true})
  f.toggle(name,v,visible?{visible}:{})
  return v
 }
 function number(name,value,min,max,visible){
  const read=input(name,value,visible)
  const get=()=>{
   const v=read()
   if(!/^\d+$/.test(v)||+v<min||+v>max)throw Error(name+' 请填 '+min+'–'+max+' 的整数。')
   return +v
  }
  get.source=read.source
  return get
 }
 return {r,old,cfg,f,button,input,number,flag,raw}
}
function roadMenu(p,b,id='',resume){
 const {f,input,button,number}=boardForm(p,b,'手动路况')
 const r=getRoad(id),key=input('道路名（同名共享，最多 16 字）',id)
 button('读取道路',()=>{const name=cleanLabel(key(),16);if(!name)throw Error('请输入道路名。');nextForm(p,()=>roadMenu(p,b,name,resume))})
 f.label(id?'正在编辑 '+id:'新建道路。已有道路请先读取。')
 const level=dropdown(f,'通行状态',roadLevels,r.level)
 const minutes=number('预计分钟（0 表示未知）',r.minutes,0,999)
 const meters=number('距离米数（0 表示未知）',r.meters,0,99999)
 button('保存路况',()=>{
  const name=cleanLabel(key(),16)
  if(name!==id&&world.getDynamicProperty(roadKey(name))||name===id&&JSON.stringify(r)!==JSON.stringify(getRoad(name)))throw Error('道路已存在或已变化，请重新读取。')
  saveRoad({id:name,level:level(),minutes:minutes(),meters:meters()})
  p.sendMessage('已更新 '+name+' · '+roadLevels[level()])
 })
 button('返回',()=>nextForm(p,()=>vmPanel(p,b,resume)))
 return f.show()
}
function guideOrder(p,b,g){
 const {f,button}=boardForm(p,b,'调整模板顺序',g)
 const selected=g.items[g.current]
 let items=g.items.slice()
 f.label('固定显示会跟随原模板。返回列表后点「保存并应用」生效。')
 orderEditor(f,'模板',{open:true,read:()=>items.slice(),write:rows=>{items=rows},
  describe:s=>(s===selected?'★ ':'')+boardTypes[s.type]+' · '+(s.msg||s.times||(s.on?s.seconds+' 秒':'不轮播'))})
 const back=()=>nextForm(p,()=>guideMenu(p,b,g))
 button('确定顺序并返回',()=>{
  g.items=items;g.current=items.indexOf(selected)
  back()
 })
 button('取消',back)
 return f.show()
}
function guideMenu(p,b,draft,resume){
 const {f,cfg,button,r,old,flag,raw}=boardForm(p,b,'智能模板与轮播',draft)
 const g=draft??cfg.guide??{enabled:true,current:0,auto:false,items:[],rain:40}
 if(!draft)guideOrigins.set(g,{id:r.id,old,raw,resume})
 const enabled=flag('启用智能模板',g.enabled),auto=flag('轮播模板',g.auto)
 f.label('关闭轮播时固定显示选中的模板。开启后按列表顺序播放，跳过已停用项。')
 const fixed=new ObservableBoolean(!g.auto)
 auto.subscribe(()=>fixed.setData(!auto.getData()))
 const current=dropdown(f,'固定显示',g.items.length?g.items.map((s,i)=>(i+1)+' · '+boardTypes[s.type]):['请先添加模板'],g.current,fixed)
 if(cfg.enabled===false)f.label('当前已关屏。保存模板不改变电源，请在情报板首页打开亮屏。')
 function read(){g.enabled=enabled.getData();g.auto=auto.getData();g.current=current();return g}
 if(g.items.length>1)button('调整模板顺序',()=>{read();nextForm(p,()=>guideOrder(p,b,g))})
 for(const [i,s] of g.items.entries())button((i+1)+'　'+boardTypes[s.type]+' · '+(s.on?s.seconds+' 秒':'不轮播'),()=>{read();nextForm(p,()=>slotMenu(p,b,g,i))})
 if(g.items.length<10)button('添加模板（'+g.items.length+'/10）',()=>{read();nextForm(p,()=>slotMenu(p,b,g,g.items.length))})
 button('天气、时段与临时事件',()=>{read();nextForm(p,()=>eventMenu(p,b,g))})
 button('保存并应用',()=>{
  read()
  if(g.enabled&&!g.items.length)throw Error('请先添加模板。')
  if(g.enabled&&g.auto&&!g.items.some(s=>s.on))throw Error('请为至少一个模板打开「参加轮播」，或关闭轮播。')
  if(g.enabled&&g.items.some(s=>s.type===12)&&r.w<3*r.h)throw Error('限速组合需要宽高比至少 3∶1。')
  const next={rows:['',''],...cfg,guide:g}
  if(g.event&&g.pendingEvent){
   const {delay,duration}=g.pendingEvent,start=Date.now()+delay*60000
   next.guide={...g,pendingEvent:undefined,start,end:duration?start+duration*60000:0}
  }
  if(JSON.stringify(next).length>10000)throw Error('内容过长，请精简模板。')
  vmSave(r,old,next);p.sendMessage('已保存 '+g.items.length+' 个模板。')
 })
 button('放弃修改并返回',()=>nextForm(p,()=>vmPanel(p,b,guideOrigins.get(g)?.resume)))
 return f.show()
}
function eventMenu(p,b,g){
 const {f,button,flag,number,input}=boardForm(p,b,'时段与临时事件',g)
 const real=flag('现实时间（北京时间），关闭使用游戏时间',g.real)
 const weekdays=flag('仅周一至周五',g.weekdays,real)
 const weather=flag('雨天、雷暴优先显示限速',g.weather)
 const weatherLimit=new ObservableBoolean(!!g.weather||g.items.some(s=>s.type===8))
 weather.subscribe(()=>weatherLimit.setData(weather.getData()||g.items.some(s=>s.type===8)))
 const rain=number('雨天限速',g.rain??40,1,199,weatherLimit)
 const event=dropdown(f,'临时事件',incidents,g.event??0)
 const active=new ObservableBoolean(false),timed=new ObservableBoolean(false)
 const action=input('行动提示',g.action??'请减速慢行',active)
 const limit=number('事件限速（0 为不显示）',g.limit??0,0,199,active)
 const times=input('每日时段（如 22:00-06:00，空白全天）',g.times,active)
 const restart=flag('重新计算开始和结束时间',!!g.pendingEvent||!g.event,active)
 function refresh(){
  const id=event.source.getData()
  active.setData(!!id)
  timed.setData(!!id&&(restart.getData()||id!==g.event))
 }
 event.source.subscribe(refresh);restart.subscribe(refresh);refresh()
 const delay=number('从应用设置起，延迟多少分钟开始',g.pendingEvent?.delay??0,0,10080,timed)
 const duration=number('持续分钟（0 为不限）',g.pendingEvent?.duration??0,0,10080,timed)
 f.label('控制箱通知优先，其次为临时事件、天气和模板。更换事件将重新计时，点「保存并应用」后开始计算。')
 button('确定',()=>{
  const pendingEvent=timed.getData()?{delay:delay(),duration:duration()}:undefined
  const detail=event()?{action:cleanLabel(action()),limit:limit(),times:times(),ranges:timeRanges(times())}:{}
  Object.assign(g,{real:real.getData(),weekdays:real.getData()&&weekdays.getData(),weather:weather.getData(),
   rain:weatherLimit.getData()?rain():g.rain??40,event:event(),pendingEvent,...detail})
  nextForm(p,()=>guideMenu(p,b,g))
 })
 button('返回',()=>nextForm(p,()=>guideMenu(p,b,g)))
 return f.show()
}
function slotMenu(p,b,g,i){
 const {f,button,flag,number,input,r,cfg}=boardForm(p,b,'模板 '+(i+1),g)
 const s=g.items[i]??{type:0,on:true,seconds:6}
 const on=flag('参加轮播',s.on),seconds=number('停留秒数',s.seconds,2,120,on)
 const type=new ObservableNumber(s.type,{clientWritable:true})
 f.dropdown('显示模板',type,boardTypes.map((label,value)=>({label,value})))
 const show=(...ids)=>{
  const v=new ObservableBoolean(ids.includes(type.getData()))
  type.subscribe(()=>v.setData(ids.includes(type.getData())))
  return v
 }
 const variable=show(15)
 f.label('按北京时间切换。时段外显示常规车道，跨午夜按开始日计算。',{visible:variable})
 const periods=input('生效时段（最多 4 段，逗号分隔）',s.type===15?s.times:'07:00-09:00,17:00-19:00',variable)
 const weekdaysOnly=flag('仅周一至周五',s.type===15&&s.weekdays,variable)
 const readPlate=plateFields(f,s.type===14||s.type===15?s:cfg,show(14,15),variable)
 const lanes=show(0),roads=show(1,3,4),custom=show(9)
 const count=dropdown(f,'车道数',Array.from({length:8},(_,j)=>String(j+1)),(s.lanes?.length??4)-1,lanes)
 function visible(parent,src,test){
  const v=new ObservableBoolean(false)
  const refresh=()=>v.setData(parent.getData()&&test(src.getData()))
  parent.subscribe(refresh);src.subscribe(refresh);refresh()
  return v
 }
 f.label('时段内或绿灯时显示所选标志，其余时间（含失联）显示备用标志。时段沿用情报板时钟。',{visible:lanes})
 const marks=Array.from({length:8},(_,j)=>{
  const showLane=visible(lanes,count.source,n=>j<=n),name='车道 '+(j+1),c=s.controls?.[j]
  const mark=dropdown(f,name,laneMarks,s.lanes?.[j]??0,showLane)
  const mode=dropdown(f,name+' · 控制',['固定','按时段','联动控制箱'],c?.mode??0,showLane)
  const times=input(name+' · 时段（逗号分隔，最多 4 段）',c?.times??'07:00-09:00,17:00-19:00',visible(showLane,mode.source,n=>n===1))
  const group=dropdown(f,name+' · 信号方向',labels,c?.group??(r.face%2)*4,visible(showLane,mode.source,n=>n===2))
  const other=dropdown(f,name+' · 备用标志',laneMarks,c?.other??1,visible(showLane,mode.source,Boolean))
  function control(){
   if(!mode())return null
   if(mode()===2)return {mode:2,group:group(),other:other()}
   if(!times().trim())throw Error(name+'请填写时段。')
   return {mode:1,times:times(),ranges:timeRanges(times()),other:other()}
  }
  return {mark,control,fields:[mark.source,mode.source,times.source,group.source,other.source]}
 })
 const offsets=input('各车道偏移百分比（逗号分隔，-40 至 40）',s.offsets?.join(',')??'',lanes)
 orderEditor(f,'控制车道',{
  visible:lanes,vertical:false,watch:[count.source,offsets.source,...marks.flatMap(m=>m.fields)],
  read:()=>{
   const a=offsets().split(/[,，]/)
   return marks.slice(0,count.source.getData()+1).map((m,j)=>[m.fields.map(x=>x.getData()),a[j]??'0'])
  },
  write:rows=>{
   rows.forEach(([values],i)=>marks[i].fields.forEach((field,j)=>field.setData(values[j])))
   const tail=offsets().split(/[,，]/).slice(rows.length)
   offsets.source.setData([...rows.map(row=>row[1]),...tail].join(','))
  },
  describe:([[mark],offset])=>laneMarks[mark]+(Number(offset)?' '+offset+'%':'')
 })
 const registered=world.getDynamicPropertyIds().filter(k=>k.startsWith('ldroad1:')).map(k=>k.slice(8)).sort()
 for(const road of [...(s.type===2?[]:s.roads??[]),...(s.parts??[]).filter(p=>p.source===2).map(p=>p.msg)])
  if(road&&!registered.includes(road))registered.push(road)
 function pickRoad(label,old,vis){
  const choices=['',...registered]
  const read=dropdown(f,label,['未选择',...choices.slice(1)],choices.indexOf(old),vis)
  const get=()=>choices[read()]
  get.source=read.source
  return get
 }
 const names=Array.from({length:3},(_,j)=>pickRoad('道路 '+(j+1),s.type===2?'':s.roads?.[j],roads))
 orderFields(f,'道路',names.map(m=>[m.source]),{visible:roads,describe:([id],i)=>names[i]()})
 f.label('绕行请填写同一目的地的备选道路。',{visible:roads})
 const mapVisible=show(2)
 f.label('路名可留空，默认显示方向。灯色跟随控制箱，与手动路况无关。',{visible:mapVisible})
 const mapNames=['左转','直行','右转'].map((dir,j)=>input(dir+'路名（选填，最多 16 字）',s.type===2?s.roads?.[j]??'':'',mapVisible))
 const group=dropdown(f,'控制箱方向',labels,s.group??0,show(5))
 f.label('跟随已应用绿波偏移的控制箱。感应信号不预测秒数。',{visible:show(5,6)})
 const times=input('公交时段（空白全天）',s.times??'07:00-09:00,17:00-19:00',show(7))
 const limit=number('常规限速',s.limit??60,1,199,show(8,12,13))
 const msg=input('文字或行动提示',s.msg??'',show(8,10,11,12,13)),bottom=input('第二行',s.bottom??'',show(11))
 const color=dropdown(f,'文字颜色',['红','黄','绿','白','青','橙'],s.color??1,show(10,11,12))
 const fixed=flag('固定显示右侧提示（不滚动）',s.fixed,show(12))
 const motion=dropdown(f,'播放方式',['固定','向左','向右','向上','向下','翻页','闪烁'],s.motion??0,show(10))
 const moving=new ObservableBoolean(false)
 const speedVisible=()=>moving.setData(type.getData()===11||type.getData()===12&&!fixed.getData()||type.getData()===10&&motion.source.getData()!==0)
 for(const field of [type,fixed,motion.source])field.subscribe(speedVisible)
 speedVisible()
 const speed=dropdown(f,'速度',['慢','正常','快'],s.speed??1,moving)
 const vertical=flag('上下分区，关闭时左右分区',s.vertical,custom)
 const zoneFields=[]
 const zones=Array.from({length:3},(_,j)=>{
  const part=s.parts?.[j]??{},name='区域 '+(j+1)+' · '
  const source=dropdown(f,name+'来源',['文字','信号','路况','关闭','现实时间（北京时间）'],part.source??(j?3:0),custom)
  const when=k=>visible(custom,source.source,n=>k===n)
  const plain=when(0),sig=when(1)
  const text=input(name+'文字（用 \\n 换行）',part.source? '':part.msg??'',plain)
  const prefix=input(name+'信号前缀（可留空）',part.source===1?part.msg??'':'',sig)
  source.source.subscribe(()=>{
   if(source.source.getData()===1&&!prefix()&&text())prefix.source.setData(text())
  })
  const direction=dropdown(f,name+'信号方向',labels,part.group??s.group??(r.face%2)*4,sig)
  const preview=new ObservableString('')
  const draw=()=>{
   const id=cfg.follow?.id,c=id&&readTool(toolboxKey(id)).uid===cfg.follow.uid?boxes.get(id):undefined
   preview.setData('预览　'+prefix()+' '+(c&&live.has(c)?signalLabel(c,direction()):'控制箱未连接或未加载'))
  }
  prefix.source.subscribe(draw);direction.source.subscribe(draw);draw()
  f.label(preview,{visible:sig})
  const road=pickRoad(name+'已登记道路',part.source===2?part.msg:'',when(2))
  const dateOn=flag(name+'显示日期（第二行）',part.date,when(4))
  const weekdayOn=flag(name+'日期后显示星期',part.weekday,visible(when(4),dateOn,Boolean))
  const secondsOn=flag(name+'显示秒（时:分:秒）',part.seconds,when(4))
  const tint=dropdown(f,name+'颜色',['红','黄','绿','白','青','橙'],part.color??1,visible(custom,source.source,n=>n===0||n===4))
  const play=dropdown(f,name+'播放',['固定','左滚','右滚','翻页'],part.play??0,plain)
  const active=visible(custom,source.source,n=>n!==3)
  const expand=flag(name+'调整排版',false,active),layout=visible(active,expand,Boolean)
  const weight=number(name+'比例权重',part.weight??1,1,100,layout)
  const align=dropdown(f,name+'对齐',['左','中','右'],part.align??1,layout)
  const zoom=number(name+'字号百分比',part.zoom??100,30,100,layout)
  const pad=number(name+'边距百分比',part.pad??5,0,30,layout)
  zoneFields.push([source.source,text.source,prefix.source,direction.source,road.source,dateOn,weekdayOn,secondsOn,tint.source,play.source,expand,weight.source,align.source,zoom.source,pad.source])
  return ()=>{
   const k=source()
   if(k===3)return null
   const content=k===0?text().replace(/\r\n?|\n/g,'\\n'):''
   if(k===0&&content.split('\\n').length>4)throw Error(name+'最多 4 行。')
   const msg=k===4?'':cleanLabel(k===1?prefix():k===2?road():content,k===2?16:64)
   if(k===2&&!msg)throw Error(name+'请选择已登记道路。')
   return {source:k,msg,date:k===4&&dateOn.getData()||undefined,weekday:k===4&&dateOn.getData()&&weekdayOn.getData()||undefined,seconds:k===4?secondsOn.getData():undefined,group:k===1?direction():undefined,weight:weight(),color:tint(),align:align(),zoom:zoom(),pad:pad(),play:k?0:play()}
  }
 })
 orderFields(f,'分区',zoneFields,{
  visible:custom,vertical,watch:[vertical],
  describe:([k,msg,prefix,group,road])=>[msg,'信号 '+prefix+' '+labels[group],'路况 '+(registered[road-1]??'未选'),'关闭','北京时间'][k]
 })
 const readStyles=textStyles(f,show(10,11,12),s.styles,()=>type.getData()===11?[msg(),bottom()]:[msg()],color,[type,msg.source,bottom.source,color.source])
 const back=()=>nextForm(p,()=>guideMenu(p,b,g))
 function save(move){
  const t=type.getData(),v={type:t,on:on.getData(),seconds:on.getData()?seconds():s.seconds}
  if(!Number.isInteger(t)||!boardTypes[t])throw Error('请选择模板。')
  if(t===0){
   const selected=marks.slice(0,count()+1)
   v.lanes=selected.map(m=>m.mark())
   const controls=selected.map(m=>m.control())
   if(controls.some(Boolean))v.controls=controls
   const arr=offsets().split(/[,，]/).map(Number)
   if(arr.some(n=>!Number.isInteger(n)||Math.abs(n)>40))throw Error('偏移请填 -40 至 40。')
   v.offsets=v.lanes.map((_,k)=>arr[k]??0)
  }
  if(t>=1&&t<=4&&t!==2){
   v.roads=names.map(get=>cleanLabel(get(),16)).filter(Boolean)
   if(!v.roads.length)throw Error('请至少选择一条道路。')
  }
  // Keep empty positions so a right-turn label never shifts to the left.
  if(t===2)v.roads=mapNames.map(read=>cleanLabel(read(),16))
  if(t===5)v.group=group()
  if(t===7){v.times=times();v.ranges=timeRanges(v.times)}
  if(t===9){
   v.vertical=vertical.getData()
   v.parts=zones.map(get=>get()).filter(z=>z&&(z.msg||z.source===1||z.source===4))
   if(!v.parts.length)throw Error('请填写分区。')
   v.roads=v.parts.filter(z=>z.source===2).map(z=>z.msg)
  }
  if(t===12&&r.w<3*r.h)throw Error('限速组合需要宽高比至少 3∶1。')
  if(t===14||t===15)Object.assign(v,readPlate())
  if(t===15){
   v.times=periods();v.ranges=timeRanges(v.times);v.weekdays=weekdaysOnly.getData()
   if(!v.ranges.length)throw Error('请填写生效时段，例如 07:00-09:00。')
   if(!v.overrides.some((a,j)=>a>=0&&a!==v.plateLanes[j]))throw Error('请至少为一条车道选择不同的时段内方向。')
  }
  if(t===8||t>=10&&t<=13){
   v.msg=cleanLabel(msg(),128)
   if(!v.msg&&t!==8)throw Error('请输入提示文字。')
   v.bottom=t===11?cleanLabel(bottom(),128):''
   if([8,12,13].includes(t))v.limit=limit()
   if(t>=10&&t<=12){
    v.fixed=t===12&&fixed.getData();v.motion=t===10?motion():0
    v.color=color();v.speed=speed();v.styles=readStyles()
   }
  }
  g.items[i]=v
  if(move){
   const j=i+move
   ;[g.items[i],g.items[j]]=[g.items[j],g.items[i]]
   if(g.current===i)g.current=j
   else if(g.current===j)g.current=i
  }
  back()
 }
 button('确定并回到列表',()=>save(0))
 if(i<g.items.length){
  if(i)button('保存并上移',()=>save(-1))
  if(i+1<g.items.length)button('保存并下移',()=>save(1))
  button('从列表移除',()=>{g.items.splice(i,1);g.current=Math.max(0,Math.min(g.current-(i<g.current?1:0),g.items.length-1));back()})
 }
 button('取消',back)
 return f.show()
}

// Native DDUI. Plain text stays editable by older versions. The preview is private.
function textStyles(f,visible,initial,inputs,base,watch=[]){
 const enabled=new ObservableBoolean(!!initial?.length,{clientWritable:true})
 const count=new ObservableNumber(Math.max(0,(initial?.length??0)-1),{clientWritable:true})
 const expanded=new ObservableBoolean(false)
 const menu=(name,v,items,show)=>f.dropdown(name,v,items.map((label,value)=>({label,value})),{visible:show})
 f.toggle('局部样式',enabled,{visible})
 f.label('输入原文中的词组。每行单独计次，后面的设置优先。留空跳过。',{visible:expanded})
 menu('样式数量',count,['1 组','2 组','3 组','4 组'],expanded)
 const rules=Array.from({length:4},(_,i)=>{
  const r=initial?.[i],name=(i+1)+' · ',show=new ObservableBoolean(false)
  const word=new ObservableString(r?.word??'',{clientWritable:true})
  const which=new ObservableNumber(r?.which??0,{clientWritable:true})
  const color=new ObservableNumber(r?.color??0,{clientWritable:true})
  const bold=new ObservableBoolean(!!r?.bold,{clientWritable:true})
  f.textField(name+'文字',word,{visible:show})
  menu(name+'应用位置',which,['全部匹配','第 1 次','第 2 次','第 3 次','第 4 次'],show)
  menu(name+'颜色',color,['跟随原色','红','黄','绿','白','青','橙'],show)
  f.toggle(name+'粗体',bold,{visible:show})
  return {show,word,which,color,bold}
 })
 orderFields(f,'样式',rules.map(r=>[r.word,r.which,r.color,r.bold]),{
  visible:expanded,watch:[count],count:()=>count.getData()+1,
  describe:([word,which,color,bold])=>word&&word+' · '+(['原色','红','黄','绿','白','青','橙'][color])+(bold?' 粗体':'')+(which?' 第'+which+'次':'')
 })
 function read(){
  if(!enabled.getData()||!visible.getData())return
  const n=count.getData()
  if(!Number.isInteger(n)||n<0||n>3)throw Error('请重新选择样式数量。')
  const result=[]
  for(const a of rules.slice(0,n+1)){
   const word=a.word.getData().replace(/\u3000/g,' ').trim()
   if(!word)continue
   const which=a.which.getData(),color=a.color.getData(),bold=a.bold.getData()
   if(Array.from(word).length>128||/[§\x00-\x1f]/.test(word))throw Error('词组最多 128 字，不能带格式码。')
   if(!Number.isInteger(which)||which<0||which>4||!Number.isInteger(color)||color<0||color>6||typeof bold!=='boolean')throw Error('请重新选择样式。')
   result.push({word,which,color,bold})
  }
  return result.length?result:undefined
 }
 const preview=new ObservableString('')
 f.label(preview,{visible:expanded})
 function update(){
  const on=visible.getData()&&enabled.getData()
  expanded.setData(on)
  rules.forEach((r,i)=>r.show.setData(on&&i<=count.getData()))
  if(!on)return
  try{
   const rows=inputs().filter(Boolean)
   if(!rows.length){preview.setData('请先输入正文。');return}
   if(rows.some(s=>/[§\x00-\x1f]/.test(s)||Array.from(s).length>128))throw Error('请检查正文长度和格式。')
   const fmt=styledRows([rows],read()),tint=vmColors[base()]
   const lines=fmt?fmt.pages[0].map(s=>tint+fmt.paint(s,tint)+'§r'):rows.map(s=>tint+s+'§r')
   preview.setData((fmt?'样式预览':'未匹配到文字，检查词组和应用位置')+'\n'+lines.join('\n'))
  }catch(err){preview.setData(String(err))}
 }
 for(const v of [visible,enabled,count,...watch,...rules.flatMap(r=>[r.word,r.which,r.color,r.bold])])v.subscribe(update)
 update()
 read.sources=[enabled,count,...rules.flatMap(r=>[r.word,r.which,r.color,r.bold])]
 return read
}

const plateNames=["左转", "直行", "右转", "直行＋左转", "直行＋右转", "掉头", "掉头＋左转", "公交车道", "公交 · 斜向", "公交 · 无字", "公交 · 无字斜向", "非机动车道", "非机动车 · 斜向", "有轨电车道", "多乘员 3+", "快速公交", "快速公交 · 斜向", "四车道组合", "五车道组合"]

const eightWayApproaches=['北','东北','东','东南','南','西南','西','西北']
const eightWayTurns=['直行','左转','右转','行人']
const eightWayKinds=[0,1,2,3,4,5,6,7,8,11,12,13,16]
const eightWayPos=e=>[e.x,e.y,e.z,e.kind].join(',')
function eightWayFrame(t,out,longRed){
 // One approach per 30 seconds. Vehicle amber and clearance occupy the final five.
 const sec=Math.floor(t/2)%240,active=Math.floor(sec/30),local=sec%30
 for(let i=0;i<32;i++){
  const g=i%4,start=g===1||g===2?17:0,end=g===3?15:25
  const wait=(Math.floor(i/4)*30+start-sec+240)%240
  let n=wait>0&&wait<=159?wait:319
  if((i>>2)===active&&local>=start){
   const left=end-local
   if(left>0)n=left<=3&&t%2?321+left:159+left
   else if(g!==3&&left>-3)n=327+left
  }
  if(longRed)longRed[i]=n===319&&wait>159?wait:0
  out[i]=n
 }
}
function eightWayAspect(n){
 return !n||n>=322&&n<=324?0:n===320||n>=325?2:n<=159||n===319?1:3
}
// Rebuild routing only when the cabinet or its bindings change.
function indexApproaches(c){
 c.approaches=Array.from({length:8},()=>[])
 for(const e of c.list){
  const id=c.eightWay.routes[eightWayPos(e)]
  e.eightWayId=eightWayKinds.includes(e.kind)&&Number.isInteger(id)&&id>=0&&id<32?id:-1

  if(e.eightWayId>=0)c.approaches[id>>2].push(e)
 }
}
function eightWayRender(c,t,partial){
 const out=c.eightWayFrames??=new Uint16Array(32)
 if(c.mode)out.fill(c.mode===2?319:c.mode===1&&!(t%2)?320:0)
 else eightWayFrame(t,out,c.longEight??=new Uint16Array(32))
 c.frames??=new Uint16Array(8)
 c.frames.fill(319)
 const sec=Math.floor(t/2)%30,active=c.approaches[Math.floor(t/60)%8]
 // Only animated pedestrians or blinking lenses need a half-second update.
 c.flash=!c.mode&&((sec<15&&active.some(e=>e.kind===5||e.kind===16))||sec>=22&&sec<25)
 watchBoundary(c,t,out)
 for(const e of partial?active:c.list){
  if(e.kind===10||e.retry)continue
  if(e.kind===12||e.kind===13){
   const n=e.eightWayId>=0?out[e.eightWayId]:0
   paintRun(c.d,e,!e.show?0:eightWayAspect(n))
   if(e.retry)c.retry=true
   continue
  }
  if(!eightWayKinds.includes(e.kind)){paint(c.d,e,0);continue}
  renderRoute(c,e,t)
 }
}
function eightWayMenu(p,b){
 if(!p.hasTag('ldsignal.edit')||!b)return
 const cabinet=cabinetTypes.includes(b.typeId)
 const c=cabinet?controllerAt(b):ownerAt(b.dimension,b.location)
 if(!c||c.solar)return p.sendMessage('请先把灯头绑定到普通或大型控制箱。')
 const item=cabinet?null:c.list.find(e=>contains(e,b.location))
 if(!cabinet&&!item)return
 const {f,m,button}=editor(p,c,'八向试验 · '+(cabinet?'控制箱':'灯头'),b.location)
 const eightWay=m.eightWay??{on:false,routes:{}}
 function apply(){
  if(item&&(!c.list.includes(item)||b.dimension.getBlock(b.location)?.typeId!==kinds[item.kind]))throw Error('灯头已变化')
  writeName(world,toolboxKey(c.id),JSON.stringify({...m,eightWay}))
  c.eightWay=eightWay
  c.approaches=undefined
  for(const e of c.list)forgetAspect(e)
  c.dirty=true;render(c,half())
  p.sendMessage('八向试验 · '+(eightWay.on?'已启用 · '+modes[c.mode]:'已保存，试验未启用'))
 }
 if(cabinet){
  f.label('固定 240 秒，每个进口 30 秒。试验接管全箱，未分配的普通灯保持红灯。请单独使用测试箱。')
  f.label('已分配 '+c.list.filter(e=>eightWay.routes[eightWayPos(e)]!=null).length+' 台。打开已绑定灯头的「八向路口」设置进口。')
  button(eightWay.on?'退出试验并恢复原配时':'启用八向试验',()=>{
   if(!eightWay.on&&(c.plan.smart||c.list.some(e=>!eightWayKinds.includes(e.kind))))throw Error('请使用仅绑定机动车灯、非机动车灯、行人灯、读秒器、电车灯或 LED 杆件的固定配时控制箱。')
   eightWay.on=!eightWay.on;apply()
  })
 }else{
  const id=eightWay.routes[eightWayPos(item)]??item.group%4
  const dir=dropdown(f,'进口',eightWayApproaches,id>>2)
  const allTurns=item.kind===6||item.kind>=12
  const turn=item.kind===5||item.kind===16?()=>3:dropdown(f,'放行组',allTurns?eightWayTurns:eightWayTurns.slice(0,3),allTurns?id%4:Math.min(id%4,2))
  f.label('进口只控制放行顺序。')
  button('保存进口',()=>{eightWay.routes[eightWayPos(item)]=dir()*4+turn();apply()})
  button('移除试验分配',()=>{delete eightWay.routes[eightWayPos(item)];apply()})
 }
 button('取消',()=>{})
 return f.show()
}

// Shared crossing equipment. Commands and physical completion are independent.
const crossMode='lds:mode',crossLink='lds:source'
const selectingSource=new Map()
const crossOf=e=>Math.floor(e.getProperty(crossMode)/2)
const railSource=b=>'rail/'+[b.location.x,b.location.y,b.location.z].join('/')
function driveCrossing(e,open,limits){
 // Invalidate before the first mutation, including a partial failed write.
 limits?.get(e.dimension.id)?.delete(e.data?.group)
 for(const item of crossingGroup(e)){
  const mode=item.getProperty(crossMode),next=mode-mode%2+Number(open)
  if(mode!==next)item.setProperty(crossMode,next)
 }
}
function relayCrossing(d,pos,key,open,limits){
 if(d&&key?.startsWith("rail/"))railGate.relay(d,key,open)
 if(!d)return
 for(const e of nearPosts(d,pos)){
  if(e.getDynamicProperty(crossLink)===key)driveCrossing(e,open,limits)
 }
}
function canEditCrossing(p,e){
 return p.isValid&&e?.isValid&&p.hasTag('ldsignal.edit')&&p.dimension.id===e.dimension.id&&dist(p.location,e.location)<100
}
const crossOutput='lds:output',wiredCrossings=new Map()
let wireTimer
const wirePos=({x,y,z})=>[x,y,z].join('/')
const leverId='minecraft:lever'
function wireBlock(d,coords){
 const [x,y,z]=coords.split('/').map(Number)
 try{return d.getBlock({x,y,z})}catch{}
}
function setOutput(d,coords,on){
 const b=wireBlock(d,coords)
 if(!b)return false
 if(b.typeId!==leverId)return
 const perm=b.permutation
 if(perm.getState('open_bit')!==on)b.setPermutation(perm.withState('open_bit',on))
}
function lampInput(b,wire){
 const k=kinds.indexOf(b.typeId)
 if(!modelHeads.includes(k))return false
 const perm=b.permutation,s=perm.getState('lds:s')
 let green=false,dark=false
 if(k===5||k===11){
  green=k===5?s===2||s===3:s>=3
  dark=s===0
 }else{
  const t=perm.getState('lds:t'),u=perm.getState('lds:u')
  if(u===10){
   // Diagonal uses s=1; regular heads use t=3 for green without digits.
   green=t===3||s===0&&t>=4&&t<=6
   dark=s===1&&t===0
  }else{
   green=s===1
   dark=s===0&&t===0&&u===0
  }
 }
 // Hold only a brief blank during flashing green. Red and amber clear immediately.
 if(green)wire.until=system.currentTick+12
 else if(!dark)wire.until=0
 return green||dark&&system.currentTick<wire.until
}
function trackWires(e){
 const link=e.getDynamicProperty(crossLink),output=e.getDynamicProperty(crossOutput)
 const input=/^(lamp|power)\//.test(link??'')?link:undefined
 if(!input&&!output){wiredCrossings.delete(e.id);return}
 wiredCrossings.set(e.id,{e,input,output,until:0})
 if(wireTimer===undefined)wireTimer=system.runInterval(updateWires,2)
}
// Only the predicate is shared. Never reuse input reads or output writes.
function groupLimit(e,limits){
 const name=e.data?.group
 if(!name)return atOpenLimit(e)
 const key=e.dimension.id
 let byName=limits.get(key)
 if(!byName)limits.set(key,byName=new Map())
 if(!byName.has(name))byName.set(name,crossingGroup(e).every(atOpenLimit))
 return byName.get(name)
}
function updateWires(){
 const limits=new Map()
 for(const [id,w] of wiredCrossings){
  const {e,input,output}=w
  if(e.data?posts.get(id)!==e||e.data.removing:!e.isValid){wiredCrossings.delete(id);continue}
  try{
   let open=e.getProperty(crossMode)%2===1
   if(input&&!w.missing){
    const b=wireBlock(e.dimension,input.slice(input.indexOf('/')+1))
    const next=!!b&&(input.startsWith('lamp/')?lampInput(b,w):
     b.typeId===leverId?!!b.permutation.getState('open_bit'):b.typeId==='minecraft:redstone_wire'&&b.getRedstonePower()>0)
    if(e.spatial&&!b){w.missing=true;e.wireMissing=true}
    if(next!==open){
     driveCrossing(e,next,limits)
     if(crossOf(e)===1)relayCrossing(e.dimension,e.location,'scan/'+id,next,limits)
     open=next
    }
   }
   if(output&&!w.outMissing&&setOutput(e.dimension,output,open&&groupLimit(e,limits))===false&&e.spatial){
    w.outMissing=true;e.wireMissing=true
   }
   if((!input||w.missing)&&(!output||w.outMissing))wiredCrossings.delete(id)
  }catch(err){
   if(!w.warned)console.warn('LD Signal crossing I/O '+String(err))
   w.warned=true
  }
 }
 if(!wiredCrossings.size){system.clearRun(wireTimer);wireTimer=undefined}
}
function releaseOutput(e){
 const pos=e.getDynamicProperty(crossOutput)
 if(pos)setOutput(e.dimension,pos,false)
 e.setDynamicProperty(crossOutput,undefined)
 trackWires(e)
}
function endSourceSelection(p,job){
 if(selectingSource.get(p.id)!==job)return
 selectingSource.delete(p.id)
 const reason=job.until<system.currentTick?'选源已超时，请重新选择。':'选源已取消，请检查设备和编辑权限。'
 system.run(()=>{if(p.isValid)p.sendMessage(reason)})
}
function pairCrossing(p,source,block){
 const job=selectingSource.get(p.id)
 if(!job)return false
 if(job.until<system.currentTick||!p.hasTag('ldsignal.edit')){
  endSourceSelection(p,job)
  return true
 }
 const type=block?source.typeId:undefined
 system.run(()=>{
  // The input tick owns the deadline. Recheck identity, permissions and both endpoints now.
  if(selectingSource.get(p.id)!==job)return
  const e=job.e
  if(!p.isValid||!p.hasTag('ldsignal.edit')||
     posts.get(e.id)!==e||!e.isValid||e.data?.removing)return endSourceSelection(p,job)
  if(!source.isValid||e===source||block&&source.typeId!==type||p.dimension.id!==source.dimension.id||
     dist(p.location,source.location)>=100||e.dimension.id!==source.dimension.id||dist(source.location,e.location)>256**2)
   return p.sendMessage('目标无效，请靠近设备并重选 256 格内的其他控制源。')
  const pos=wirePos(source.location)
  if(job.output){
   if(!block||source.typeId!==leverId)return p.sendMessage('请选择原版拉杆作为输出。')
   if(crossingGroup(e).some(m=>m.getDynamicProperty(crossLink)==='power/'+pos))return p.sendMessage('输入和输出不能使用同一个拉杆。')
   for(const w of wiredCrossings.values())if(w.e.id!==e.id&&w.e.dimension.id===e.dimension.id&&w.output===pos)return p.sendMessage('此拉杆已有设备控制。')
   selectingSource.delete(p.id)
   const old=e.getDynamicProperty(crossOutput)
   if(old&&old!==pos)setOutput(e.dimension,old,false)
   e.setDynamicProperty(crossOutput,pos)
   trackWires(e)
   return p.sendMessage('已连接输出拉杆，整组完全开启后通电。')
  }
  if(crossingGroup(e).some(m=>m!==e&&m.getDynamicProperty(crossLink)))return p.sendMessage('本组已有控制源，请先解除。')
  let link
  if(!block&&crossOf(e)!==1&&crossOf(source)===1)link='scan/'+source.id
  else if(block&&source.typeId==='lds:rail_signal')link=railSource(source)
  else if(block&&modelHeads.includes(kinds.indexOf(source.typeId)))link='lamp/'+pos
  else if(block&&[leverId,'minecraft:redstone_wire'].includes(source.typeId)){
   if(crossingGroup(e).some(m=>m.getDynamicProperty(crossOutput)===pos))return p.sendMessage('输入和输出不能使用同一个拉杆。')
   link='power/'+pos
  }
  if(!link)return p.sendMessage('目标无效，请重选红绿灯灯头、拉杆、红石粉、铁路道口信号机或可用的扫描机。')
  selectingSource.delete(p.id)
  e.setDynamicProperty(crossLink,link)
  trackWires(e)
  if(link.startsWith('scan/')||link.startsWith('rail/')){
   const open=block?!source.permutation.getState('lds:aspect'):source.getProperty(crossMode)===3
   driveCrossing(e,open)
   if(crossOf(e)===1)relayCrossing(e.dimension,e.location,'scan/'+e.id,open)
  }
  p.sendMessage('已连接控制源。')
 })
 return true
}
// Preset and custom captions share the same text renderer.
const customScans=new Map(),scanWork=new Set()
let scanTimer
function scannerRows(value){
 const rows=[]
 for(const line of value.replace(/\\n/g,'\n').replace(/\r/g,'').trim().split('\n')){
  const chars=Array.from(line)
  if(!chars.length)rows.push('')
  for(let i=0;i<chars.length;i+=2)rows.push(chars.slice(i,i+2).join(''))
 }
 if(rows.length>4||value.includes('§'))throw Error('屏幕最多四行，每行两字，请勿输入颜色代码。')
 return rows
}
function dropScan(id){
 const entry=customScans.get(id)
 if(!entry)return
 clearCaption(entry)
 customScans.delete(id);scanWork.delete(id)
 if(!scanWork.size&&scanTimer!==undefined){system.clearRun(scanTimer);scanTimer=undefined}
}
function syncScan(e){
 dropScan(e.id)
 if(crossOf(e)!==1)return
 const captions=JSON.parse(e.getDynamicProperty('lds:captions')??'["",""]')
 for(const [i,key] of ['lds:wait_page','lds:pass_page'].entries())captions[i] ||= scannerPages[e.getProperty(key)]??scannerPages[i]
 customScans.set(e.id,{e,captions})
 startScan(e)
}
function startScan(e){
 if(!customScans.has(e.id))return
 scanWork.add(e.id)
 if(scanTimer===undefined)scanTimer=system.runInterval(updateScanText,4)
}
function updateScanText(){
 let animated=false
 const tick=system.currentTick
 let players
 for(const id of scanWork){
  const entry=customScans.get(id)
  try{
   const {e,captions}=entry
   if((e.spatial?posts.get(id)!==e||!e.active:!e.isValid)||crossOf(e)!==1){dropScan(id);continue}
   const open=e.getProperty(crossMode)===3
   const message=captions[open?1:0]
   if(!message){clearCaption(entry);scanWork.delete(id);continue}
   if(entry.open===open&&tick<entry.check){
    if(entry.text&&entry.fx){animated=true;paintScan(entry,tick)}else if(e.spatial)scanWork.delete(id)
    continue
   }
   const d=e.dimension,pos=e.location,yaw=e.getRotation().y
   const angle=yaw*Math.PI/180,x=-Math.sin(angle),z=Math.cos(angle)
   players??=world.getAllPlayers()
   const list=players.filter(p=>{
    if(p.dimension.id!==d.id)return false
    const loc=p.location
    return dist(loc,pos)<1024&&(loc.x-pos.x)*x+(loc.z-pos.z)*z>.1
   })
   entry.check=tick+12
   if(!list.length){clearCaption(entry);entry.open=open;if(e.spatial)scanWork.delete(id);continue}
   if(!entry.text||entry.open!==open||entry.yaw!==yaw||dist(entry.pos,pos)>.00001||entry.d!==d.id){
    clearCaption(entry)
    Object.assign(entry,{open,yaw,pos,d:d.id,text:[],rows:scannerRows(message),start:tick,fx:e.getProperty('lds:screen_fx'),list:[]})
    // Entity yaw zero points south. DebugText zero faces north.
    const anchor={x:pos.x-.5,z:pos.z-.5,text:entry.text}
    for(let i=0;i<entry.rows.length;i++){
     addSignRow(d,anchor,{yaw:180-yaw},x,z,-.094,pos.y+(19.08-i*1.75)/16+.032,.33,'')
    }
   }
   if(entry.fx)animated=true;else if(e.spatial)scanWork.delete(id)
   paintScan(entry,tick)
   if(entry.list.length!==list.length||list.some((p,i)=>p!==entry.list[i])){
    for(const text of entry.text)showRow(text,list)
    entry.list=list
   }
  }catch(err){dropScan(id);console.warn('LD Signal scanner text '+String(err))}
 }
 if(!animated&&scanTimer!==undefined){system.clearRun(scanTimer);scanTimer=undefined}
}
function paintScan(entry,tick){
 const elapsed=tick-entry.start
 for(const [i,text] of entry.text.entries()){
  const hidden=entry.fx===3?elapsed%48<i*5:(entry.fx===1||entry.fx===2&&i>=2)&&elapsed%20>=13
  const line=hidden?'':(i<2?'§f':entry.open?'§a':'§e')+entry.rows[i]
  if(rowsByShape.get(text).line!==line)writeRow(text,line)
 }
}
async function crossingPanel(p,e){
 const f=new CustomForm(p,'北辰交通 · '+('道口设备')),kind=crossOf(e)
 const titles=['铁路道口栏木','车辆扫描机','道口护栏车','停车场道闸']
 if(kind!==1){
  const group=crossingGroup(e),input=group.find(m=>m.getDynamicProperty(crossLink))
  f.label((e.data.group?e.data.group+" · "+group.length+" 台":"单机")+" · 开度 "+Math.round(e.travel*100)+"% · "+(group.every(atOpenLimit)?"已完全开启":input?"跟随控制源":"手动"))
  for(const m of group)if(m.stopped||m.deferred||m.partial)f.label(m.stopped?"受阻 "+m.obstacle:"有区块未加载，暂不输出放行")
 }
 const linked=e.getDynamicProperty(crossLink),output=e.getDynamicProperty(crossOutput)
 const sourceName={rail:'道口信号机',scan:'扫描机',lamp:'红绿灯',power:'红石'}
 const control=crossingGroup(e).find(m=>m.getDynamicProperty(crossLink))?.getDynamicProperty(crossLink)
 f.label(titles[kind]+' · '+(control?'跟随'+sourceName[control.split('/')[0]]:'空手点按操作'))
 const button=(label,fn)=>f.button(label,()=>{
  f.close()
  if(canEditCrossing(p,e)&&crossOf(e)===kind)fn()
 })
 if(kind!==1){
  const name=new ObservableString(e.data.group??'',{clientWritable:true})
  const seconds=new ObservableString(String(e.data.seconds??''),{clientWritable:true})
  f.label('对开时两端朝向相反，填相同组名。每组只需连接一个控制源。')
  f.textField('道口组名（同维度，留空单机）',name)
  f.textField('全程秒数（2–180，留空自动 '+travelSeconds(e,true)+' 秒）',seconds)
  button('保存分组与时间',()=>{
   const value=seconds.getData().trim(),n=Number(value),key=name.getData().trim()
   if(key.length>16||value&&(!Number.isInteger(n)||n<2||n>180))return p.sendMessage('组名最多 16 字，时间请填 2–180 的整数。')
   const members=crossingGroup(e,key),inputs=members.filter(m=>m.getDynamicProperty(crossLink))
   if(inputs.length>1)return p.sendMessage('本组已有控制源，请先解除多余的联动。')
   const link=inputs[0]?.getDynamicProperty(crossLink)
   if(members.some(m=>m.data[crossOutput]&&link==='power/'+m.data[crossOutput]))return p.sendMessage('输入和输出不可共用拉杆。')
   const master=inputs[0]??members[1]??e
   postGroups=undefined;e.data.group=key||undefined
   const duration=n||(!e.data.seconds?members[1]?.data.seconds:undefined)
   for(const m of members){m.data.seconds=duration;m.save()}
   driveCrossing(e,!!master.target)
   p.sendMessage('已保存 '+members.length+' 台 · 全程 '+travelSeconds(e)+' 秒')
  })
  button('检查整组路径',()=>{
   for(const m of crossingGroup(e)){
    const path=inspectPath(m)
    p.sendMessage([m.pos.x,m.pos.y,m.pos.z].join(' ')+' · '+(path.blocked?'障碍物 '+path.blocked:path.partial?'部分区块未加载':'路径畅通'))
   }
  })
  for(const open of [true,false])button(open?'一键全开':'一键全关',()=>{
   if(crossingGroup(e).some(m=>m.getDynamicProperty(crossLink)))return p.sendMessage('请从已连接的控制源操作。')
   driveCrossing(e,open)
  })
 }
 if(kind===2){
  const field=new ObservableString(String(fenceCount(e)),{clientWritable:true})
  f.label('用护栏车物品点柱加一节，潜行点柱减一节。收纳侧需留出同样长度。')
  f.textField('总节数（1–128）',field)
  button('应用护栏长度',()=>resizeFence(p,e,Number(field.getData().trim())))
 }
 if(kind===1){
  const labels=scannerPages.map(t=>t.slice(0,4)+' · '+t.slice(4))
  const saved=JSON.parse(e.getDynamicProperty('lds:captions')??'["",""]')
  f.label('自定义文字优先，留空使用预设。每行两字，共四行，输入 \\n 换行。')
  const fields=['待机','放行'].map((title,i)=>{
   const key=i?'pass':'wait'
   const preset=dropdown(f,title+'预设',labels,e.getDynamicProperty('lds:'+key+'_preset')??(e.getProperty('lds:'+key+'_page')===10?i:e.getProperty('lds:'+key+'_page')))
   const input=new ObservableString(saved[i],{clientWritable:true})
   f.textField(title+'自定义文字',input)
   return {key,preset,input}
  })
  const effect=dropdown(f,'屏幕动画',['常亮','整屏闪烁','下两行闪烁','逐行点亮'],e.getProperty('lds:screen_fx'))
  button('保存屏幕设置',()=>{
   const captions=fields.map(({input})=>input.getData().trim())
   try{captions.forEach(scannerRows)}catch(err){p.sendMessage(err.message);return}
   fields.forEach(({key,preset},i)=>{
    const page=preset()
    e.setDynamicProperty('lds:'+key+'_preset',page)
    e.setProperty('lds:'+key+'_page',captions[i]?10:page)
   })
   e.setProperty('lds:screen_fx',effect())
   e.setDynamicProperty('lds:captions',captions.some(Boolean)?JSON.stringify(captions):undefined)
   syncScan(e)
   p.sendMessage('扫描机屏幕已更新。')
  })
 }
 for(let i=0;i<titles.length;i++)if(i!==kind)button('换成'+titles[i],()=>{
  if((kind===0&&i===3)||(kind===3&&i===0))return e.setProperty(crossMode,i*2+e.getProperty(crossMode)%2)
  if(kind===1)relayCrossing(e.dimension,e.location,'scan/'+e.id,false)
  e.setDynamicProperty(crossLink,undefined)
  trackWires(e)
  e.setProperty(crossMode,i*2)
  dropScan(e.id)
  if(i===1)system.run(()=>{if(e.isValid)syncScan(e)})
 })
 for(const angle of kind===2?[45,180]:[45])button('旋转 '+angle+'°',()=>{
  const y=e.getRotation().y+angle
  const face=((180-y)/45+8)%8,path=inspectPath(e,face,e.data.sections??4-face%2)
  if(path.blocked)return p.sendMessage('障碍物 '+path.blocked+'，保留原朝向。')
  if(path.partial)p.sendMessage('部分区块未加载，加载后继续检查。')
  e.setRotation({x:0,y})
 })
 button('连接控制源 · 红绿灯 / 红石 / 设备',()=>{
  selectingSource.set(p.id,{e,until:system.currentTick+2400})
  p.sendMessage('潜行空手点铁路灯头或告知牌可取消。120 秒内空手点击 256 格内的红绿灯灯头、拉杆、红石粉、道口信号机'+(kind===1?'。':'或扫描机。'))
 })
 if(linked)button('解除联动',()=>{e.setDynamicProperty(crossLink,undefined);trackWires(e)})
 button(output?'更换输出拉杆 · '+output:'连接红石输出',()=>{
  selectingSource.set(p.id,{e,output:true,until:system.currentTick+2400})
  p.sendMessage('潜行空手点铁路灯头或告知牌可取消。120 秒内空手点击 256 格内的专用输出拉杆。整组完全开启后通电，禁止时断电。')
 })
 if(output)button('断开红石输出',()=>releaseOutput(e))
 const confirm=new ObservableBoolean(false)
 f.button('移除设备',()=>confirm.setData(true))
 f.button('确认移除',()=>{
  f.close()
  if(!canEditCrossing(p,e))return
  e.remove()
 },{visible:confirm})
 f.button('返回',()=>f.close())
 await f.show()
}
function usePost(p,e){
 if(!p.isSneaking&&pairCrossing(p,e,false))return
 const edit=p.isSneaking
 system.run(()=>{
  if(!canEditCrossing(p,e)||e.data?.removing)return
  if(e.spatial&&!e.active)schedulePost(e)
  if(edit)return crossingPanel(p,e).catch(err=>p.sendMessage(String(err)))
  if(crossingGroup(e).some(m=>m.getDynamicProperty(crossLink)))return p.sendMessage('设备已联动，潜行点按可解除。')
  const open=e.getProperty(crossMode)%2===0
  driveCrossing(e,open)
  if(crossOf(e)===1)relayCrossing(e.dimension,e.location,'scan/'+e.id,open)
 })
}

// One persistent record per machine. Animation progress never enters block states.
const postType='lds:crossing_post',posts=new Map()
const postKey=(d,p)=>'xc2:'+d.id+':'+[p.x,p.y,p.z].join(',')
let postTimer
const postWork=new Set(),blockedPosts=new Set()
function schedulePost(e){
 if(posts.get(e.id)!==e)return
 blockedPosts.delete(e);e.check=0;postWork.add(e)
 if(postTimer===undefined)postTimer=system.runInterval(tickPosts,2)
}
function forgetPost(e){
 postWork.delete(e);e.unwatch?.()
 if(posts.get(e.id)!==e)return
 postGroups=undefined;posts.delete(e.id);writeName(world,e.id,undefined)
}
function visitPost(e,players,changed){
 if(!players){
  if(e.travel!==e.target&&e.data.progress!==e.travel)e.save()
  sleepPost(e);postWork.delete(e)
  return
 }
 if(changed&&e.wireMissing){e.wireMissing=false;trackWires(e)}
 if(changed&&(!e.active||e.partial||e.deferred||e.data.removing||e.stopped))schedulePost(e)
 if(!e.active)return
 if(crossOf(e)===1){
  e.list=players.filter(p=>p.dimension.id===e.dimension.id&&dist(p.location,e.location)<4096)
  drawPost(e,e.list)
  const entry=customScans.get(e.id)
  if(entry){entry.check=0;startScan(e)}
 }else if(crossOf(e)===2&&e.renderFrame!==undefined)drawFence(e,players)
}
function* nearPosts(d,pos){
 for(const e of posts.values())if(e.dimension.id===d.id&&dist(e.location,pos)<=257**2&&!e.data?.removing)yield e
}
function createPost(d,pos,data,restore=false){
 const id=postKey(d,pos)
 const e={
  id,dimension:d,location:{x:pos.x+.5,y:pos.y,z:pos.z+.5},data,
  travel:data.progress??data[crossMode]%2,active:false,display:{},
  get isValid(){return posts.get(id)===this&&wireBlock(d,wirePos(pos))?.typeId===postType},
  getProperty(k){return data[k]??(k==='lds:pass_page'?1:0)},
  getDynamicProperty(k){return data[k]},
  setDynamicProperty(k,v){data[k]=v;this.save()},
  setProperty(k,v){
   const before=crossOf(this)
   data[k]=v
   if(before!==crossOf(this)){this.travel=v%2;postGroups=undefined;delete data.group;delete data.seconds;this.apply()}
   if(k===crossMode){this.target=v%2;schedulePost(this)}
   this.save()
  },
  getRotation(){return {x:0,y:180-data.face*45}},
  setRotation(r){
   data.face=((Math.round((180-r.y)/45)%8)+8)%8
   this.apply();this.save();syncScan(this)
  },
  apply(){
   const b=d.getBlock(pos)
   if(b?.typeId!==postType)return
   b.setPermutation(b.permutation.withState('lds:device',crossOf(this)).withState('lds:yaw',data.face))
   this.stamp=undefined;this.checkedTarget=undefined;clearCaption(this.display)
   if(this.spatial)this.spatial.radius=crossOf(this)===2?240:128
   schedulePost(this)
  },
  save(){data.progress=this.travel;writeName(world,id,JSON.stringify(data))},
  remove(clear=true){
   if(crossOf(this)===1)relayCrossing(d,this.location,'scan/'+id,false)
   if(data[crossOutput])releaseOutput(this)
   wiredCrossings.delete(id)
   sleepPost(this)
   if(data.parts&&(!placeMotion(this,[],true)||data.parts?.length)){
    data.removing=true;this.save();schedulePost(this)
   }else forgetPost(this)
   if(clear&&d.getBlock(pos)?.typeId===postType)d.getBlock(pos).setType('minecraft:air')
  }
 }
 e.pos=pos;e.target=data[crossMode]%2
 postGroups=undefined;posts.set(id,e)
 if(typeof watchMachine==='function')watchMachine(e,d,pos,crossOf(e)===2?240:128,visitPost)
 if(!restore||!e.spatial){schedulePost(e);if(e.spatial)e.spatial.zone="placed"}
 return e
}
function restorePost(id){
 try{
  const pivot=id.lastIndexOf(':'),d=world.getDimension(id.slice(4,pivot))
  const [x,y,z]=id.slice(pivot+1).split(',').map(Number)
  createPost(d,{x,y,z},JSON.parse(world.getDynamicProperty(id)),true)
 }catch(err){console.warn('LD Signal post load '+String(err))}
}
function sleepPost(e){
 blockedPosts.delete(e);e.active=false;e.audit=0;e.checkedTarget=undefined
 clearCaption(e.display)
 dropScan(e.id);wiredCrossings.delete(e.id);e.list=undefined
}
function wakePost(e){
 e.active=true
 trackWires(e);syncScan(e)
 const link=e.getDynamicProperty(crossLink)
 if(link?.startsWith('scan/')){
  const source=posts.get(link.slice(5))
  driveCrossing(e,!!source?.isValid&&source.getProperty(crossMode)===3)
 }else if(link?.startsWith('rail/')){
  const b=wireBlock(e.dimension,link.slice(5))
  driveCrossing(e,b?.typeId==='lds:rail_signal'&&!b.permutation.getState('lds:aspect'))
 }
 if(crossOf(e)===1)relayCrossing(e.dimension,e.location,'scan/'+e.id,e.getProperty(crossMode)===3)
}
// Mechanical frames share the same dimension-local post record across reloads.
const movingType='lds:motion'
let postGroups
function membersFor(name){
 if(!postGroups){
  const next=new Map()
  for(const m of posts.values()){
   const k=m.data?.group
   if(!k)continue
   if(!next.has(k))next.set(k,[])
   next.get(k).push(m)
  }
  postGroups=next
 }
 return postGroups.get(name)??[]
}
function crossingGroup(e,name=e.data?.group){
 if(!name)return [e]
 const members=[e]
 for(const m of membersFor(name))if(m!==e&&m.dimension.id===e.dimension.id&&m.data?.group===name&&!m.data.removing)members.push(m)
 return members
}
function atOpenLimit(e){
 return e.getProperty(crossMode)%2===1&&(crossOf(e)===1||
  (e.active||crossOf(e)===2)&&e.travel===1&&!e.stopped&&!e.deferred&&!e.partial&&e.stamp!==undefined&&e.checkedTarget===1)
}
function travelSeconds(e,automatic=false){
 if(!automatic&&e.data.seconds)return e.data.seconds
 if(e.data.group)return 12
 return crossOf(e)===2?Math.min(12,Math.max(4,fenceCount(e)*(e.data.face%2?Math.SQRT2:1))):[6.7,.1,12,2][crossOf(e)]
}
function inspectPath(e,face=e.data.face,count=fenceCount(e)){
 const kind=crossOf(e)
 const frames=kind===2?[0,count*2]:[0,1,2,3,4,5,6]
 const keys=new Set(),owned=new Map((e.data.parts??[]).map(([x,y,z,s,f])=>[[x,y,z].join(),s*8+f]))
 let partial=false
 const path=frames.flatMap(frame=>movingParts(kind,face,frame,count))
 if(kind===2){
  let dx=-1,dz=face%2
  for(let i=0;i<(face>>1);i++)[dx,dz]=[dz,-dx]
  for(let j=-count;j<=count;j++){
   if(j)path.push([dx*j,0,dz*j])
   path.push([dx*j,1,dz*j])
  }
 }
 for(const [x,y,z] of path){
  const key=[x,y,z].join()
  if(keys.has(key))continue
  keys.add(key)
  const pos=[e.pos.x+x,e.pos.y+y,e.pos.z+z],b=wireBlock(e.dimension,pos.join('/'))
  if(!b){partial=true;continue}
  if(!b.isAir&&motionCode(b)!==owned.get(key))return {blocked:pos.join(' ')}
 }
 return {partial}
}
function motionCode(b){
 const p=b.permutation
 if(b.typeId!==movingType)return -1
 const s=p.getState('lds:shape'),bank=p.getState('lds:bank')
 return (s===15?30+bank:s+15*bank)*8+p.getState('lds:yaw')
}
function fenceCount(e){return e.data.sections??(4-e.data.face%2)}
function resizeFence(p,e,count){
 if(!Number.isInteger(count)||count<1||count>128)return p.sendMessage('请输入 1 至 128 的整数。')
 const path=inspectPath(e,e.data.face,count)
 if(path.blocked)return p.sendMessage('障碍物 '+path.blocked+'，保留原长度。')
 if(path.partial)p.sendMessage('部分区块未加载，加载后继续检查。')
 const span=count*(e.data.face%2?Math.SQRT2:1)
 const frame=Math.round(e.travel*count)*2
 if(!placeMotion(e,movingParts(2,e.data.face,frame,count),true))return p.sendMessage('护栏路径有障碍，已保留原长度。')
 e.data.sections=count
 e.travel=frame/(2*count)
 e.stamp=undefined;e.checkedTarget=undefined;e.stopped=false;schedulePost(e);e.save()
 p.sendMessage('护栏车已拼接 '+count+' 节，跨度约 '+span.toFixed(1)+' 格。')
}
function movingParts(kind,face,frame,count=4-face%2){
 const parts=[]
 function add(shape,x,y,z){
  for(let i=0;i<(face>>1);i++)[x,z]=[-z,x]
  parts.push([-x,y,z,shape,face])
 }
 if(kind===2){
  const diag=face%2
  for(let j=0;j<count;j++){
   const x=j-Math.floor(frame/2)
   add(30+frame%2,x+diag,0,diag?x:-1)
  }
 }else if(kind!==1){
  const first=(kind===3?14:0)+frame*2
  for(const shape of [first,first+1])add(shape,...motionLayout[shape][face%2])
 }
 return parts
}
function placeMotion(e,desired,stream=false,edges=false,persist=true){
 const prior=e.data.parts??[],plans=new Map(),deferred=new Set(),keep=[]
 for(const [parts,key] of [[prior,'old'],[desired,'next']]){
  for(const part of parts){
   const [x,y,z,shape,face]=part,id=[x,y,z].join()
   let plan=plans.get(id)
   if(!plan){plan={part};plans.set(id,plan)}
   plan[key]=shape*8+face
  }
 }
 // Only during migration: don't remove one half of a pair across a chunk boundary.
 if(stream&&desired.length&&desired[0][3]>=30){
  for(const [x,y,z,s,f] of prior){
   if(s!==28&&s!==29)continue
   let dx=-(f%2),dz=f%2?0:-1
   for(let i=0;i<(f>>1);i++)[dx,dz]=[dz,-dx]
   const a=[x,y,z].join(),b=[x+dx,0,z+dz].join()
   if(!plans.has(b))continue
   const loaded=(i,j,k)=>wireBlock(e.dimension,[e.pos.x+i,e.pos.y+j,e.pos.z+k].join('/'))
   if(!loaded(x,y,z)||!loaded(x+dx,0,z+dz)){
    deferred.add(a);deferred.add(b);keep.push(plans.get(a).part)
   }
  }
 }
 const writes=[]
 for(const [id,{part,old,next}] of plans){
  if(deferred.has(id))continue
  if(edges&&old===next)continue
  const [x,y,z]=part,pos=[e.pos.x+x,e.pos.y+y,e.pos.z+z]
  const b=wireBlock(e.dimension,pos.join('/'))
  if(!b){
   if(!stream){e.obstacle='未加载 '+pos.join(' ');return false}
   deferred.add(id)
   if(old!==undefined)keep.push(part)
   continue
  }
  const before=b.permutation,code=motionCode(b)
  if(next===undefined){
   if(code===old)writes.push([b,before,BlockPermutation.resolve('minecraft:air')])
  }else{
   if(!b.isAir&&code!==old){e.obstacle=pos.join(' ');return false}
   if(code!==next)writes.push([b,before,BlockPermutation.resolve(movingType,{'lds:shape':next>=240?15:(next>>3)%15,'lds:bank':next>=240?(next>>3)-30:Math.floor(next/120),'lds:yaw':next%8})])
  }
 }
 if(deferred.size)desired=desired.filter(([x,y,z])=>!deferred.has([x,y,z].join())).concat(keep)
 e.deferred=!!deferred.size
 let done=0
 try{
  for(const [block,,after] of writes){block.setPermutation(after);done++}
  if(JSON.stringify(prior)!==JSON.stringify(desired)){
   e.data.parts=desired.length?desired:undefined
   if(persist)e.save()
  }
 }catch(err){
  e.data.parts=prior
  while(done){const [b,before]=writes[--done];b.setPermutation(before)}
  throw err
 }
 return true
}
function movePost(e,check){
 const kind=crossOf(e),face=e.data.face,count=kind===2?fenceCount(e):0
 if(e.stopped&&!check&&e.lastAttempt===e.target)return
 e.lastAttempt=e.target
 const audit=e.stopped||check&&(e.deferred||e.partial||system.currentTick>=(e.audit??0))
 if(kind!==1&&(e.checkedTarget!==e.target||e.stopped||audit&&e.partial)){
  const path=inspectPath(e)
  e.partial=path.partial
  if(path.blocked){e.stopped=true;e.obstacle=path.blocked;return}
  e.checkedTarget=e.target
 }
 const delta=.1/travelSeconds(e),before=e.travel
 const next=Math.abs(e.target-before)<=delta+1e-9?e.target:before+Math.sign(e.target-before)*delta
 const stride=count>12?2:1
 const frame=kind===2?stride*Math.round(next*2*count/stride):Math.round(next*6)
 const stamp=[kind,face,count,frame].join('/')
 const changed=stamp!==e.stamp
 const refresh=(kind!==1||e.data.parts)&&(audit||changed||next===e.target&&before!==next)
 if(refresh){
  const previousParts=e.data.parts
  const edges=kind===2&&!audit&&!e.deferred&&e.stamp!==undefined&&next!==e.target
  if(!placeMotion(e,movingParts(kind,face,frame,count),kind===2,edges,false)){e.stopped=true;return}
  if(previousParts!==e.data.parts&&before===next)e.save()
  e.stamp=stamp;e.renderFrame=frame;e.stopped=false;e.obstacle=undefined
  if(audit)e.audit=system.currentTick+600
 }
 e.travel=next
 if(next!==before&&(refresh||next===e.target||system.currentTick>=(e.persist??0))){
  e.save();e.persist=system.currentTick+10
 }
}
// Offset along the leaf, glyph slot and physical glyph width.
function fenceMarks(span){
 if(span<3)return [[span/2,139,.62]]
 const edge=span<8?span*.23:.85
 const marks=[[edge,139,.62],[span-edge,139,.62]]
 if(span>=8){
  const panels=Math.ceil(span/32)
  for(let i=0;i<panels;i++){
   const middle=(i+.5)*span/panels
   for(let j=0;j<3;j++)marks.push([middle+(j-1)*1.63,140+j,1.64])
  }
 }
 return marks
}
function drawFence(e,players){
 const view=e.display,face=e.data.face,unit=face%2?Math.SQRT2:1
 const count=fenceCount(e),frame=e.renderFrame
 if(frame===undefined||!players.length){clearCaption(view);return}
 if(e.stopped)return
 const yaw=face*45,t=yaw*Math.PI/180,x=-Math.sin(t),z=-Math.cos(t)
 const offset=(frame/2-(face%2 ? .25 : 0))*unit
 const marks=fenceMarks(count*unit)
 const key=face+'/'+count
 if(view.key!==key){clearCaption(view);view.key=key}
 const d=e.dimension,base=e.location
 const visible=[]
 for(const p of players){
  if(p.dimension.id!==d.id)continue
  const pos=p.location
  const side=(pos.x-base.x)*x+(pos.z-base.z)*z>2.2/16?1:-1
  visible.push({p,pos,side})
 }
 if(!visible.length){clearCaption(view);return}
 const next=[]
 for(const side of [1,-1]){
  const depth=(2.2+side*1.08)/16
  for(const [point,slot,width] of marks){
   const scale=width*ledScale/4
   const off=point-offset-side*.025*scale
   const loc={dimension:d,x:base.x+x*depth+z*off,y:base.y+11/16+.107*scale,z:base.z+z*depth-x*off}
   const list=visible.filter(v=>v.side===side&&dist(loc,v.pos)<=64*64).map(v=>v.p)
   if(!list.length)continue
   const code=side<0&&slot>=140?282-slot:slot
   next.push({key:side+'/'+point,loc,scale,list,code,face:{yaw:yaw+(side<0?180:0)}})
  }
 }
 if(!next.length){clearCaption(view);return}
 const signature=next.map(v=>v.key).join('|')
 if(!view.text||view.signature!==signature){
  clearCaption(view);view.text=[];view.signature=signature
  for(const {loc,code,face,scale} of next){
   const line=String.fromCharCode(0xed00+code),text=new DebugText(loc,line)
   view.text.push(text);rowsByShape.set(text,{line,loc,face,copies:[],list:[]})
   orientText(text,face);text.scale=scale;text.defaultVisibleToAll=false
   debugDrawer.addShape(text,d)
  }
 }
 for(const [i,{loc,list}] of next.entries()){
  const text=view.text[i],row=rowsByShape.get(text)
  if(row.loc.x!==loc.x||row.loc.z!==loc.z){
   row.loc=loc;text.setLocation(loc)
   for(const copy of row.copies)copy.setLocation(loc)
  }
  if(row.list.length!==list.length||list.some((p,k)=>p!==row.list[k])){
   showRow(text,list);row.list=list
  }
 }
 view.frame=frame
}
function drawPost(e,list){
 const view=e.display
 if(!list.length||!e.target){clearCaption(view);return}
 const yaw=e.data.face*45,angle=yaw*Math.PI/180,x=-Math.sin(angle),z=-Math.cos(angle)
 const width=.16,off=0,y=5.35/16,depth=.098,frame=138
 const scale=width*ledScale/4
 const line=String.fromCharCode(0xed00+frame)
 const loc={dimension:e.dimension,x:e.location.x+depth*x+z*(off-.025*scale),y:e.location.y+y+.107*scale,z:e.location.z+depth*z-x*(off-.025*scale)}
 if(!view.text){
  const text=new DebugText(loc,line),face={yaw}
  view.text=[text];view.list=[]
  rowsByShape.set(text,{loc,line,face,copies:[]})
  orientText(text,face);text.scale=scale;text.defaultVisibleToAll=false
  debugDrawer.addShape(text,e.dimension)
 }
 if(list.length!==view.list.length||list.some((p,i)=>p!==view.list[i])){
  showRow(view.text[0],list);view.list=list
 }
}
function tickPosts(){
 const now=system.currentTick
 let players
 for(const e of postWork){
  if(posts.get(e.id)!==e){postWork.delete(e);continue}
  try{
   const check=now>=(e.check??0)
   if(check){
    e.check=now+20
    if(e.data.removing){
     postWork.delete(e)
     if(placeMotion(e,[],true)&&!e.data.parts?.length)forgetPost(e)
     continue
    }
    const b=wireBlock(e.dimension,wirePos(e.pos))
    if(!b){
     if(e.active)sleepPost(e)
     if(crossOf(e)!==2){postWork.delete(e);continue}
    }else{
     const kind=b.permutation?.getState?.('lds:device'),face=b.permutation?.getState?.('lds:yaw')
     if(b.typeId!==postType||kind!=null&&kind!==crossOf(e)||face!=null&&face!==e.data.face){
      e.remove(false);continue
     }
     if(!e.active)wakePost(e)
    }
    if(e.active&&crossOf(e)===1){
     players??=world.getAllPlayers()
     e.list=players.filter(p=>p.dimension.id===e.dimension.id&&dist(p.location,e.location)<64*64)
    }
   }
   if(e.data.removing||!e.active&&crossOf(e)!==2)continue
   const moving=e.travel!==e.target
   if(check||moving||e.checkedTarget!==e.target&&crossOf(e)!==1&&!e.stopped){
    movePost(e,check)
    if(crossOf(e)===1){drawPost(e,e.list??[]);startScan(e)}
    if(crossOf(e)===2&&(check||e.display.frame!==e.renderFrame))drawFence(e,players??=world.getAllPlayers())
   }
   if(e.stopped&&e.spatial){
    if(e.obstacle&&!e.obstacle.startsWith('未加载'))blockedPosts.add(e)
    postWork.delete(e)
   }else if(e.travel===e.target&&!e.stopped)postWork.delete(e)
  }catch(err){
   postWork.delete(e)
   if(!e.warned)console.warn('LD Signal crossing '+String(err))
   e.warned=true
  }
 }
 if(!postWork.size){system.clearRun(postTimer);postTimer=undefined}
}

const railGate=createRailGate({world,system,BlockPermutation,CustomForm,ObservableString,dropdown})
world.beforeEvents.playerBreakBlock.subscribe(e=>{
 if(e.block.typeId!=='lds:rail_gate')return
 const denied=e.cancel===true
 e.cancel=true
 if(!denied)railGate.breakGate(e.player,e.block)
})
