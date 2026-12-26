import {DebugText,debugDrawer} from '@minecraft/debug-utilities'
import {world,system} from '@minecraft/server'
import {CustomForm,ObservableString,ObservableBoolean,ObservableNumber} from '@minecraft/server-ui'
import {solarPhase,frame,visual,states,compile,standard,legacy,DEFAULT,channels,kinds,titles} from './phase.js'

// One item, two axes. Set orientation before placement, with no later updates.
system.beforeEvents.startup.subscribe(({blockComponentRegistry})=>{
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
const lanes=Array.from({length:10},()=>new Set())
const lane=c=>lanes[Math.abs(c.p.x*7+c.p.y+c.p.z*3)%10]
// Advance every lane once per ten callbacks even if the world clock is fixed or skips.
let cursor=0
const half=()=>Math.floor(system.currentTick/10)
function activate(c){
  if(live.has(c))return
  live.add(c);lane(c).add(c)
  if(timer===undefined)timer=system.runInterval(()=>{
    if(cursor%5===0&&(ledHosts.size||screens.size))refreshFaces(world.getAllPlayers())
    const q=lanes[cursor],t=half()
    cursor=(cursor+1)%10
    for(const box of q)render(box,t)
  },1)
}
function sleep(c){
  clearLED(c.p)
  live.delete(c);lane(c).delete(c)
  if(!live.size&&timer!==undefined){system.clearRun(timer);timer=undefined}
}
// Binding checks run only on user interaction, never in the animation loop.
function ownerAt(d,p){
  for(const c of live)if(c.d.id===d.id&&fits(c,p)&&c.list.some(e=>dist(e,p)===0))return c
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
 let out=extra?'?':wide?'!':''
 for(const e of items){
   const xyz=((e.x-p.x+r)*base+e.y-p.y+r)*base+e.z-p.z+r
   const n=(((xyz*(extra?12:wide?10:7)+e.kind)*100+e.pole)*8+e.group)*2+Number(e.show)
   out+=(wide?n*2+Number(!!e.single):n).toString(36).padStart(wide?8:7,'0')
 }
 return out
}
function unpack(p,str,r=48){
 const base=2*r+1
 const list=[]
 const extra=str.startsWith('?'),wide=extra||str.startsWith('!'),width=wide?8:7
 for(let i=wide?1:0;i<str.length;i+=width){
   let n=parseInt(str.slice(i,i+width),36)
   const single=wide&&n%2===1
   if(wide)n=Math.floor(n/2)
   const show=!!(n%2),group=(n>>1)&7
   n=Math.floor(n/16)
   const pole=n%100
   n=Math.floor(n/100)
   const kind=n%(extra?12:wide?10:7)
   n=Math.floor(n/(extra?12:wide?10:7))
   const z=p.z+n%base-r
   n=Math.floor(n/base)
   const device={x:p.x+Math.floor(n/base)-r,y:p.y+n%base-r,z,kind,pole,group,show}
   if(single)device.single=true
   list.push(device)
 }
 return list
}
function readPage(id){
 return JSON.parse(world.getDynamicProperty(id)||'[[],{}]')
}
function persist(c,remove=false){
 const id=section(c.d,c.p),k=slot(c.p)
 const [templates,rows]=readPage(id)
 if(remove)delete rows[k]
 else{
   const code=layout(c.p,c.list,radius(c))
   let i=templates.indexOf(code)
   if(i<0)i=templates.push(code)-1
   rows[k]=[c.mode,c.pattern,c.offset,i,c.extended,Number(!!c.large)]
   if(c.solar)rows[k].push(1)
 }
 const compact=[],indices=new Map()
 for(const row of Object.values(rows)){
   const t=row[3]
   if(!indices.has(t))indices.set(t,compact.push(templates[t])-1)
   row[3]=indices.get(t)
 }
 const raw=JSON.stringify([compact,rows])
 if(raw.length>32000)throw Error('该区段配置已满，请换区段安装控制箱')
 world.setDynamicProperty(id,compact.length?raw:undefined)
 c.paged=true
 if(!remove)cells.get(c.cell)?.add(id)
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
function wake(c,page){
 if(!c.list){
   const [templates,rows]=page||readPage(section(c.d,c.p))
   let [mode,pattern,offset,i,extended]=rows[slot(c.p)]
   if(pattern===legacy)pattern=DEFAULT
   if(c.solar)c.lastPhase=-1
   Object.assign(c,{mode,pattern,offset,extended,plan:sharedPlan(pattern),dirty:true,list:unpack(c.p,templates[i],radius(c))})
 }
 activate(c)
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
    if(dist(p,pos)<=r*r){wake(c,page);c.seen=epoch}
  }
}
function nearby(d,p,r){
  const x=Math.floor(p.x/128),z=Math.floor(p.z/128)
  for(let i=x-1;i<=x+1;i++)for(let j=z-1;j<=z+1;j++){
    const set=cells.get(cell(d,i,j))
    if(set&&p.y+r>=set.lo&&p.y-r<=set.hi)for(const c of set){
      if(typeof c==='string'){expand(c,d,p,r);continue}
      if(dist(p,c.p)>r*r)continue
      wake(c)
      c.seen=epoch
    }
  }
} 
function save(c){
 persist(c)
 activate(c)
 c.dirty=true
 render(c,half())
}
// Only active signs are checked. Never remove another pack's shapes.
const screens=new Map()
function clearText(e){
 if(e)clearLED(e)
 if(!e?.text)return
 for(const text of e.text){
  try{text.remove()}catch{
  try{debugDrawer.removeShape(text)}catch(err){
   try{text.setText('')}catch{}
   console.warn('LD Signal text cleanup '+String(err))
  }
 }
 }
 screens.delete(e)
 e.panelView=undefined
 e.text=undefined
}
function checkScreens(){
 for(const [e,d] of screens){
  let b
  try{b=d.getBlock(e)}catch{}
  if(b?.typeId===kinds[9])continue
  clearText(e)
  e.last=-1
  const c=ownerAt(d,e)
  if(!c)continue
  if(b)detach(c,e)
  else{e.retry=true;c.retry=true}
 }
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
function drawText(d,b,e,n){
 if(!n){clearText(e);return}
 const msg=(e.captions??=settingsAt(d,e).captions??captions)[n-1]
 const rows=captionRows(msg)
 if(!rows.length){clearText(e);return}
 const color=['','§c','§e','§a'][n]
 const longest=Math.max(...rows.map(t=>Array.from(t).length))
 const scale=Math.min(rows.length===2?1.31:1.65,6.42/longest)
 if(e.text?.length!==rows.length)clearText(e)
 if(!e.text){
  const face=Math.max(0,directions.indexOf(b.permutation.getState('minecraft:cardinal_direction')))
  const [x,z]=normals[face]
  e.text=[]
  screens.set(e,d)
  e.panelView={face,depth:.557,range:Infinity,parts:e.text}
  // DebugText anchors above the visual centre of its glyphs. Calibrated from
  // the 1-block panel: 82 px of vertical drift at 735 px/block and scale 7/6.
  for(const [i,row] of rows.entries()){
   // Each row shares the same optical centre, including asymmetric 4+3 captions.
   const y=e.y+.5+.096*scale+(rows.length-1-2*i)*.188
   const text=new DebugText({dimension:d,x:e.x+.5-x*.557+z*.012*scale,y,z:e.z+.5-z*.557-x*.012*scale},color+row)
   text.useRotation=true
   text.rotation={x:0,y:[180,90,0,-90][face],z:0}
   text.depthTest=true
   if("textBackfaceVisible" in text)text.textBackfaceVisible=false
   if("backfaceVisible" in text)text.backfaceVisible=false
   text.backgroundColorOverride={red:0,green:0,blue:0,alpha:0}
   text.scale=scale
   e.text.push(text)
   text.defaultVisibleToAll=false
   debugDrawer.addShape(text,d)
  }
  setAudience(d,e,e.panelView)
 }else{
  for(const [i,text] of e.text.entries()){
   text.setText(color+rows[i])
   text.scale=scale
  }
 }
}
function paint(d,e,n){
 if(e.kind===10)return
 if(!n)clearLED(e)
 // The after-break event already sees air. Removing a label must never depend on the block.
 if(e.kind===9&&!n){clearText(e);e.last=0;e.retry=false;return}
 if(e.last===n)return
 try{
  const b=d.getBlock(e)
  if(!b||b.typeId!==kinds[e.kind]){clearText(e);e.retry=true;return}
  if(e.kind===9){drawText(d,b,e,n);e.last=n;e.retry=false;return}
  const original=b.permutation
  e.face=directions.indexOf(original.getState('minecraft:cardinal_direction'))
  let a=original
  const [s,t,u]=e.kind===5||e.kind===11?[n]:encoding[n]
  if(a.getState('lds:s')!==s)a=a.withState('lds:s',s)
  if(e.kind!==5&&e.kind!==11){
   if(a.getState('lds:t')!==t)a=a.withState('lds:t',t)
   if(a.getState('lds:u')!==u)a=a.withState('lds:u',u)
  }
  if(a!==original)b.setPermutation(a)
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
const ledHosts=new Map()
function nearLED(d,p,r=48){
 for(const v of viewers)if(v.d===d.id&&dist(p,v.p)<=r*r)return true
 return false
}
function dropLED(host,k){
 const part=host[k]
 if(!part)return
 try{part.text.remove()}catch{try{debugDrawer.removeShape(part.text)}catch{}}
 host[k]=undefined
}
function clearLED(e){
 const host=ledHosts.get(e)
 if(!host)return
 for(let i=0;i<host.length;i++)dropLED(host,i)
 ledHosts.delete(e)
}
const nobody=[]
// An array replaces the per-device Map. One audience per emitting face.
function syncFace(d,e,host,face,solar){
 const slot=solar?face:0
 const prev=solar?host.faces[slot]:host.audience
 const small=!solar&&e.kind!==5&&e.kind!==6&&e.kind!==11
 const oldDigits=host.digits
 const list=audience(d,e,face,solar?-.167:.54,solar?1024:2304,prev,small?host:null)
 if(list===prev&&oldDigits===host.digits)return false
 if(solar)host.faces[slot]=list
 else host.audience=list
 const start=slot*3,end=start+(solar?3:2)
 for(let k=start;k<end;k++){
  if(!host[k])continue
  const digit=small&&k===1
  const target=digit?host.digits:list
  if(target===(digit?oldDigits:prev))continue
  if(!target.length)dropLED(host,k)
  else host[k].text.visibleTo=target
 }
 return (!prev?.length&&list.length>0)||(small&&!oldDigits?.length&&host.digits.length>0)
}
function makeHost(d,e,solar){
 const host=[]
 host.d=d;host.type=solar?solarId:kinds[e.kind]
 if(solar)host.faces=[]
 ledHosts.set(e,host)
 return host
}
// Test against the actual emitting plane, not the block centre. The pole
// mount is behind the anchor, while each solar lens projects outwards.
function setAudience(d,e,view){
 const list=audience(d,e,view.face,view.depth,view.range,view.audience)
 if(list===view.audience)return
 for(const text of view.parts)text.visibleTo=list
 view.audience=list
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
  return (b.x!==e.x||b.y!==e.y||b.z!==e.z)&&(b.typeId.startsWith('lds:')||b.isSolid===true)
 }catch{return false}
}
function audience(d,e,face,depth,range,prev,small){
 const [x,z]=normals[face]
 const old=small?.digits
 let i=0,next,j=0,digits
 for(const v of viewers){
  if(v.d!==d.id)continue
  const r2=dist(e,v.p)
  if(r2>range)continue
  const dx=v.p.x-e.x-.5,dz=v.p.z-e.z-.5
  const front=dx*x+dz*z+depth
  if(front<=.025)continue
  // Keep the physical model at oblique angles where RTX draws overlays over the visor.
  const panel=range===Infinity,side=Math.abs(dx*z-dz*x)
  if(v.rtx){
   const rise=v.eye.y-e.y-(depth<0?1.36:.5)
   if(front<.55*side||rise>.56*front||rise < -1.1*front)continue
   if(panel&&blockedPanel(d,e,v,x,z,depth))continue
  }else if(!panel&&front<.18*side)continue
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
function refreshFaces(players,force=false){
 let changed=force||players.length!==viewers.length
 for(let i=0;i<players.length;i++){
  const player=players[i],p=player.location,d=player.dimension.id,v=viewers[i]
  let eye=p,rtx=false
  try{rtx=player.graphicsMode==='RayTraced';if(rtx)eye=player.getHeadLocation?.()??p}catch{}
  if(v&&v.player===player&&v.d===d&&v.p.x===p.x&&v.p.z===p.z&&v.p.y===p.y&&v.eye.y===eye.y&&v.rtx===rtx)continue
  if(v){v.player=player;v.p=p;v.d=d;v.eye=eye;v.rtx=rtx}
  else viewers[i]={player,p,d,eye,rtx}
  changed=true
 }
 if(!changed)return
 viewers.length=players.length
 for(const [e,host] of ledHosts){
  try{
   if(host.faces){
    for(let i=0;i<4;i++)if(syncFace(host.d,e,host,i,true))solarFace(host,e,i)
   }else if(syncFace(host.d,e,host,host.face,false))drawLED(host,e,host.value)
  }catch(err){ledError(e,err)}
 }
 for(const [e,d] of screens){
  try{setAudience(d,e,e.panelView)}catch{clearText(e);e.last=-1}
 }
}
function updateViewers(players){
 refreshFaces(players)
 for(const [e,host] of ledHosts){
  let keep=false
  try{keep=nearLED(host.d,e,host.faces?32:48)&&host.d.getBlock(e)?.typeId===host.type}catch{}
  if(!keep)clearLED(e)
 }
}
// EA/EB glyphs occupy 246 px at scale 2.1 with a 135 px/block projection.
// Keep the measured glyph advance separate from ordinary CJK screen text.
const ledScale=135*2.1/246
function glyph(host,e,slot,face,h,code,width,solar=false){
 const d=host.d,scale=width*ledScale
 if(!code){dropLED(host,slot);return}
 const prev=host[slot]
 if(prev&&prev.face===face&&prev.h===h&&prev.scale===scale){
  if(prev.code!==code){prev.text.setText(String.fromCharCode(code));prev.code=code}
  return
 }
 if(prev)dropLED(host,slot)
 const [x,z]=normals[face],depth=solar?-.167:.54
 const loc={dimension:d,x:e.x+.5-depth*x-z*.025*scale,
  y:e.y+.5+h+.107*scale,z:e.z+.5-depth*z+x*.025*scale}
 const text=new DebugText(loc,String.fromCharCode(code))
 text.useRotation=true
 text.rotation={x:0,y:[180,90,0,-90][face],z:0}
 text.depthTest=true
 if("textBackfaceVisible" in text)text.textBackfaceVisible=false
 if("backfaceVisible" in text)text.backfaceVisible=false
 text.backgroundColorOverride={red:0,green:0,blue:0,alpha:0}
 text.scale=scale
 const part={text,face,h,scale,code}
 text.defaultVisibleToAll=false
 text.visibleTo=solar?host.faces[face]:slot===1?(host.digits??host.audience):host.audience
 debugDrawer.addShape(text,d)
 host[slot]=part
}
function ledError(e,err){
 clearLED(e)
 if(!ledWarning){console.warn('LD Signal LED '+String(err));ledWarning=true}
}
function illuminate(d,e,n){
 if(e.kind===9)return
 if(!n||!normals[e.face]||!nearLED(d,e)){clearLED(e);return}
 try{
  let host=ledHosts.get(e)
  if(!host||host.face!==e.face){
   if(host)clearLED(e)
   host=makeHost(d,e,false)
   host.face=e.face
   syncFace(d,e,host,e.face,false)
  }else if(host.value===n)return
  host.value=n
  if(host.audience.length)drawLED(host,e,n)
 }catch(err){ledError(e,err)}
}
function drawLED(host,e,n){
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
  if(e.kind===6||host.digits.length)glyph(host,e,1,e.face,0,num?base+num:0,e.kind===6?1.2458:.5355)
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
  let host=ledHosts.get(p)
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
function crossing(c){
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
 if(!c.list.some(l=>l.kind===5&&l.group===e.group)||!c.plan.rows.some(r=>r.bits[e.group]==='G'))
  return p.sendMessage('该方向缺少行人灯或绿灯配时。')
 const bit=1<<e.group,t=half()
 if(c.t!==t||c.dirty)render(c,t)
 const a=c.call
 if(a.walk&bit)return p.sendMessage('正在放行，请看行人灯。')
 if(a.pending&bit)return p.sendMessage('已申请，请等行人绿灯。')
 a.pending|=bit
 p.sendMessage('已申请 '+labels[e.group]+'，下一轮绿灯放行。')
}
function render(c,t){
 if(!c.dirty&&(c.mode===3||(c.mode===2&&(!viewers.length||t%2))||(c.mode===0&&t%2&&c.t===t-1&&!c.flash)))return
 if(c.dirty&&!c.solar)crossing(c)
 c.t=t;c.dirty=false
 const arr=c.frames??=new Uint16Array(8)
 frame(c.plan,t,c.mode,c.offset,arr)
 if(c.solar)return renderSolar(c,t,arr)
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
 c.flash=false
 for(const e of c.list){
   if(e.retry||e.kind===10)continue
   let code=arr[e.group]
   if(a&&(a.mask&(1<<e.group))&&(e.kind===5||e.kind===6||e.kind===9)&&!(a.walk&(1<<e.group))){
    if(!(a.pending&(1<<e.group))||code>159)code=319
   }
   if(e.kind!==11&&code>=160&&(code<=162||(e.kind===5&&code<=318)))c.flash=true
   if(!c.extended&&e.kind!==5){
    if(code>=100&&code<=159)code=319
    if(code>=259&&code<=318)code=321
   }
   const value=c.mode===1&&e.kind===5?0:visual(code,e.kind,e.show,t,e.single,e.group)
   paint(c.d,e,value)
   if(e.retry)c.retry=true
   else if(viewers.length)illuminate(c.d,e,value)
 }
}

let epoch=0
function refresh(){
  if(screens.size){
   checkScreens()
   // A neighbouring obstruction may change while the viewer stands still.
   if(viewers.some(v=>v.rtx))for(const [e,d] of screens){
    try{setAudience(d,e,e.panelView)}catch{clearText(e);e.last=-1}
   }
  }
  if(!cells.size&&!live.size)return
  epoch++
  const players=world.getAllPlayers()
  updateViewers(players)
  for(const v of viewers)nearby(v.player.dimension,v.p,128)
  for(const [id,{d,x,y,z}] of loaded){
    const center={x:x+7.5,y:y+7.5,z:z+7.5}
    if(nearLED(d,center,160))continue
    const set=cells.get(cell(d,x>>7,z>>7))
    if(set)for(const c of set)if(typeof c!=='string'&&c.paged&&section(d,c.p)===id){
      set.delete(c);boxes.delete(c.id)
    }
    loaded.delete(id)
  }
  for(const c of live){
    if(c.seen!==epoch){
      if(screens.size||ledHosts.size)for(const e of c.list)clearText(e)
      c.list=null;c.plan=null;c.frames=null;if(c.call)c.call=null
      sleep(c)
    }else if(c.retry){
      for(const e of c.list)e.retry=false
      c.retry=false;c.dirty=true
    }
  }
}
let timer,scan,indexed=false
function index(){
  if(indexed)return
  for(const id of world.getDynamicPropertyIds()){
    if(!id.startsWith('ls1:'))continue
    try{
      const split=id.lastIndexOf(':')
      const [x,y,z]=id.slice(split+1).split(',').map(Number)
      const d=world.getDimension(id.slice(4,split))
      {
        const bucket=cell(d,x>>3,z>>3)
        if(!cells.has(bucket))cells.set(bucket,new Set())
        cells.get(bucket).add(id)
        includeY(cells.get(bucket),y*16)
      }
    }catch(err){console.warn('LD Signal '+String(err))}
  }
  indexed=true
}
function halt(){
  viewers=[]
  for(const e of ledHosts.keys())clearLED(e)
  for(const e of screens.keys())clearText(e)
  if(timer!==undefined)system.clearRun(timer)
  if(scan!==undefined)system.clearRun(scan)
  timer=scan=undefined
  indexed=false
  plans.clear();loaded.clear();boxes.clear();cells.clear();live.clear();for(const q of lanes)q.clear();binding.clear()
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
function detach(c,p){
  const i=c.list.findIndex(e=>dist(e,p)===0)
  if(i<0)return
  const [e]=c.list.splice(i,1)
  e.last=-1;paint(c.d,e,0)
  save(c)
}
world.afterEvents.playerBreakBlock.subscribe(({block:b,brokenBlockPermutation:old})=>{
  if(cabinetTypes.includes(old.type.id))expand(section(b.dimension,b.location),b.dimension,b.location,0)
  const id=key(b.dimension,b.location),c=boxes.get(id)
  if(c && cabinetTypes.includes(old.type.id)){
    wake(c)
    for(const e of c.list){paint(c.d,e,0)}
    boxes.delete(id);sleep(c)
    const bucket=cells.get(c.cell)
    bucket.delete(c)
    if(!bucket.size)cells.delete(c.cell)
    persist(c,true)
  }else if(kinds.includes(old.type.id)){
    world.setDynamicProperty(displayKey(b.dimension,b.location),undefined)
    world.setDynamicProperty(pending(b.dimension,b.location),undefined)
    world.setDynamicProperty(preference(b.dimension,b.location),undefined)
    nearby(b.dimension,b.location,72)
    const owner=ownerAt(b.dimension,b.location)
    if(owner)detach(owner,b.location)
  }
})
world.afterEvents.playerLeave.subscribe(e=>{
  binding.delete(e.playerId);openForms.delete(e.playerId);clicks.delete(e.playerId)
  system.run(()=>{if(!world.getAllPlayers().length)halt()})
})
const solarId='lds:solar'
const cabinetTypes=['lds:box','lds:large_box',solarId]
const radius=c=>c.large?72:48
const cabinetName=c=>c.large?'大型控制箱':'小型控制箱'
const fits=(c,p)=>!c.solar&&dist(c.p,p)<=radius(c)**2
const coords=p=>[p.x,p.y,p.z].join(', ')
const hasDigits=k=>k!==5&&k<9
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
const labels=['南北 · 主灯','南北 · 左转','南北 · 右转','南北 · 行人','东西 · 主灯','东西 · 左转','东西 · 右转','东西 · 行人'].map(s=>s.replace('主灯','直行'))
function dropdown(f,label,options,selected,visible){
 const v=new ObservableNumber(Math.max(0,selected),{clientWritable:true})
 f.dropdown(label,v,options.map((label,value)=>({label,value})),visible?{visible}:{})
 return ()=>{
  const i=v.getData()
  if(!Number.isInteger(i)||i<0||i>=options.length)throw Error('请重新选择'+label)
  return i
 }
}
function validBox(c){
 return boxes.get(c.id)===c&&c.d.getBlock(c.p)?.typeId===(c.solar?solarId:cabinetTypes[Number(!!c.large)])
}
function controllerAt(b){
 const d=b.dimension,p=b.location,id=key(d,p)
 expand(section(d,p),d,p,0)
 if(!boxes.has(id)){
  const solar=b.typeId===solarId,plan=sharedPlan(DEFAULT)
  const offset=solar?(plan.total-Math.floor(half()/2)%plan.total)%plan.total:0
  register({d,p,solar,large:b.typeId===cabinetTypes[1],mode:0,pattern:DEFAULT,plan,extended:true,offset,list:[]})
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
function orient(b,face){
 const state='minecraft:cardinal_direction'
 if(b.permutation.getState(state)!==directions[face])b.setPermutation(b.permutation.withState(state,directions[face]))
}
const pending=(d,pos)=>'waiting:'+key(d,pos)
function bestGroup(c,b,kind,face){
 const base=face%2?4:0
 if(kind===10&&c){
  let nearest=26,chosen=base+3
  for(const e of c.list)if(e.kind===5&&(e.group===3||e.group===7)){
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
function autoLink(b,p,face){
 const d=b.dimension,pos=b.location,kind=kinds.indexOf(b.typeId)
 const options=candidates(d,pos)
 if(ownerAt(d,pos))return
 if(!options.length){
  world.setDynamicProperty(pending(d,pos),kind)
  p.sendMessage('在附近放一个控制箱，这盏灯就会自动连接。')
  return
 }
 if(options.length>1){p.sendMessage('附近有多个控制箱，请右键这盏灯选择。');return}
 const c=options[0],group=bestGroup(c,b,kind,face)
 link(d,pos,kind,c,{group,pole:face+1,show:world.getDynamicProperty(preference(d,pos))!==false})
 p.sendMessage('已连接 · '+labels[group]+' · '+modes[c.mode]+(kind===10?' · 右键申请，潜行右键设置':''))
}
function collect(c,p){
 const prefix='waiting:'+c.d.id+':'
 for(const id of world.getDynamicPropertyIds()){
  if(!id.startsWith(prefix))continue
  const [x,y,z]=id.slice(prefix.length).split(',').map(Number),pos={x,y,z}
  if(!fits(c,pos)||c.list.length>=64)continue
  let b
  try{b=c.d.getBlock(pos)}catch{continue}
  if(!b)continue
  if(b.typeId!==kinds[world.getDynamicProperty(id)]){world.setDynamicProperty(id,undefined);continue}
  autoLink(b,p,Math.max(0,directions.indexOf(b.permutation.getState('minecraft:cardinal_direction'))))
 }
}
world.afterEvents.playerPlaceBlock.subscribe(({block:b,player:p})=>{
 if(cabinetTypes.includes(b.typeId)){
  const c=controllerAt(b)
  if(c.solar){p.sendMessage('太阳能信号灯已启动，右键底座调整配时。');return}
  try{collect(c,p)}catch(err){p.sendMessage(String(err))}
  if(!c.list.length)p.sendMessage('控制箱已启动。在 '+radius(c)+' 格内装灯即可。')
  return
 }
 if(!kinds.includes(b.typeId))return
 const d=b.dimension,pos=b.location,hit=clicks.get(p.id)
 const facing=directions.indexOf(b.permutation.getState('minecraft:cardinal_direction'))
 let first=hit?.target===key(d,pos)&&hit.id===b.typeId?hit.face:Math.max(0,facing)
 for(const i of [first,(first+1)%4,(first+3)%4,(first+2)%4]){
  const [x,z]=normals[i]
  const back=d.getBlock({x:pos.x-x,y:pos.y,z:pos.z-z})
  if(back&&isPole(back.typeId)){first=i;break}
 }
 orient(b,first)
 try{autoLink(b,p,first)}catch(err){p.sendMessage(String(err))}
})
function deviceAt(c,pos){return c?.list?.find(e=>dist(e,pos)===0)}
function groupFor(kind,base){
 return base+[0,1,0,2,1,3,0,0,1,0,3,0][kind]
}
function link(d,pos,kind,target,settings){
 if(target&&kind===11&&settings.group%4===3)throw Error('电车灯请选择直行、左转或右转通道')
 if(target&&kind===10&&![3,7].includes(settings.group))throw Error('控制钮只能绑定南北行人或东西行人')
 const current=ownerAt(d,pos),prev=deviceAt(current,pos)
 if(target&&(!validBox(target)||!fits(target,pos)))throw Error('目标箱已失效或超出绑定半径')
 if(target&&current!==target&&target.list.length>=64)throw Error('目标箱已满，最多 64 个方块')
 const touched=[...new Set([current,target].filter(Boolean))]
 const snapshots=touched.map(c=>[c,c.list])
 try{
  for(const c of touched)c.list=c.list.filter(e=>dist(e,pos)!==0)
  if(target)target.list.push({...pos,kind,pole:settings.pole,group:settings.group,show:settings.show,single:settings.single??prev?.single??(hasDigits(kind)&&settingsAt(d,pos).single),last:-1})
  // Commit the destination before clearing the source. Revert both on storage failure.
  for(const c of touched.slice().reverse())persist(c)
 }catch(err){
  for(const [c,list] of snapshots){c.list=list;persist(c)}
  throw err
 }
 clearText(prev)
 for(const c of touched){c.dirty=true;render(c,half())}
 world.setDynamicProperty(pending(d,pos),undefined)
 if(!target)paint(d,{...pos,kind,last:-1},0)
 world.setDynamicProperty(preference(d,pos),!target&&!settings.show?false:undefined)
}
async function devicePanel(p,b,chosen=null,draft=null){
 const pos=b.location,d=b.dimension,kind=kinds.indexOf(b.typeId)
 if(kind<0)return
 nearby(d,pos,72)
 const source=ownerAt(d,pos),item=deviceAt(source,pos)
 const desired=chosen||source
 const options=candidates(d,pos).sort((a,b)=>Number(b===desired)-Number(a===desired)).slice(0,12)
 const face=Math.max(0,directions.indexOf(b.permutation.getState('minecraft:cardinal_direction')))
 const target=desired||options[0]
 const initialShow=draft?.show??item?.show??(world.getDynamicProperty(preference(d,pos))!==false)
 const f=new CustomForm(p,titles[kind]+(kind===6?'器':kind>=9?'':'灯'))
 f.label(source?'已连接 · '+labels[item.group]+' · '+modes[source.mode]+(source.mode===3?'，请右键控制箱启动':''):target?'选择控制箱后点「连接并保存」。':'未连接。请在附近放置控制箱。')
 if(!p.hasTag('ldsignal.edit')){
  f.label('仅供查看，请联系路口管理员。')
  return await f.show()
 }
 const show=new ObservableBoolean(initialShow,{clientWritable:true})
 if(kind===10)f.label('普通右键申请过街，潜行右键设置。停用同组全部按钮后恢复自动放行。')
 if(kind===11)f.label('横线停车，圆点过渡。选择直行、左转或右转通道，放行时显示对应的白线。')
 f.toggle(kind===11?'启用电车信号':kind===10?'启用按键过街':kind===5?'绿灯时交替迈步':kind===9?'开启提示屏':kind===6?'显示剩余秒数':'显示倒计时',show)
 const local=settingsAt(d,pos)
 const single=new ObservableBoolean(!!(draft?.single??item?.single??local.single),{clientWritable:true})
 if(hasDigits(kind))f.toggle('仅最后 9 秒显示',single)
 const lines=[]
 if(kind===9){
  f.label('每行最多 6 字。只填一行时自动居中，两行留空则熄屏。')
  for(const [i,label] of ['红灯','黄灯','绿灯'].entries()){
   const rows=captionRows((draft?.captions??local.captions??captions)[i])
   lines.push(['上行','下行'].map((name,j)=>{
    const v=new ObservableString(rows[j]??'',{clientWritable:true})
    f.textField(label+' · '+name,v)
    return v
   }))
  }
 }
 const boxChoice=options.length>1?dropdown(f,'连接到',options.map(c=>cabinetName(c)+' · '+Math.round(Math.sqrt(dist(c.p,pos)))+' 格 · '+coords(c.p)),0):()=>0
 const more=new ObservableBoolean(false,{clientWritable:true})
 f.toggle('调整方向和灯杆分组',more)
 const direction=dropdown(f,'灯面朝向',['北','西','南','东'],draft?.direction??face,more)
 const choice=draft?.group??item?.group??-1
 const walk=kind===10?dropdown(f,'过街方向',['自动匹配',labels[3],labels[7]],[-1,3,7].indexOf(choice),more):null
 const channel=walk?()=>[0,4,8][walk()]:dropdown(f,kind===6||kind===9?'跟随哪组灯':'和哪组灯同步',['按朝向和灯型自动选择',...labels],(draft?.group??item?.group??-1)+1,more)
 const pole=new ObservableString(String(draft?.pole??item?.pole??face+1),{clientWritable:true})
 f.textField('灯杆编号（1–99）',pole,{visible:more})
 const values=()=>{
  const n=Number(pole.getData()),dir=direction()
  if(!Number.isInteger(n)||n<1||n>99)throw Error('灯杆编号请填 1–99')
  const group=channel()===0||(dir!==face&&item&&channel()===item.group+1)?bestGroup(options[boxChoice()],b,kind,dir):channel()-1
  const messages=lines.map(pair=>{
   const rows=pair.map(v=>v.getData().trim()).filter(Boolean)
   if(rows.some(t=>/[§\x00-\x1f]/.test(t)||Array.from(t).length>(rows.length===1?12:6)))throw Error('每行最多 6 个字，请删减文字或分两行填写')
   return captionRows(rows.join('\n')).join('\n')
  })
  return {pole:n,group,show:show.getData(),kind,direction:dir,single:single.getData(),captions:messages}
 }
 function button(label,fn){
  f.button(label,()=>{
   try{
    if(!p.isValid||!p.hasTag('ldsignal.edit')||p.dimension.id!==d.id||dist(pos,p.location)>(chosen?82:10)**2)throw Error('请靠近设备后重新打开')
    const block=d.getBlock(pos)
    if(block?.typeId!==kinds[kind]||deviceAt(ownerAt(d,pos),pos)!==item)throw Error('设备已变更，请重新打开')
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
   world.setDynamicProperty(displayKey(d,pos),kind===9?JSON.stringify({captions:data.captions}):data.single?'{"single":true}':undefined)
   orient(block,data.direction)
   link(d,pos,kind,next,data)
  }catch(err){
   world.setDynamicProperty(displayKey(d,pos),previous)
   if(face>=0)orient(block,face)
   throw err
  }
  p.sendMessage(next?'已保存 · '+labels[data.group]+' · '+modes[next.mode]:'已保存，等待连接控制箱')
 })
 if(options.length>1)button('去现场选择其他控制箱',(block,data)=>{
  binding.set(p.id,{pick:true,pos,d,kind,data,until:system.currentTick+1200})
  p.sendMessage('60 秒内右键目标控制箱，返回设备菜单确认。右键其他灯具取消点选。')
 })
 if(source)button('断开连接并熄灯',(block,data)=>{
  link(d,pos,kind,null,data);p.sendMessage('设备已解绑并熄灭')
 })
 f.button('取消',()=>f.close())
 await f.show()
}


async function panel(p,c,advanced=false){
 if(!validBox(c)||!p.hasTag('ldsignal.edit'))return
 const f=new CustomForm(p,c.solar?'太阳能四向信号灯':cabinetName(c)+' · '+radius(c)+' 格')
 const field=(label,value)=>{
   const v=new ObservableString(String(value),{clientWritable:true})
   f.textField(label,v)
   return ()=>v.getData().trim()
 }
 const toggle=(label,value)=>{
   const v=new ObservableBoolean(value,{clientWritable:true})
   f.toggle(label,v)
   return ()=>v.getData()
 }
 f.label(c.solar?'独立运行 · '+modes[c.mode]+'\n上排左转，中排直行，下排右转。':'已连接 '+c.list.length+' 台 · '+modes[c.mode]+(c.list.length?'':'。在附近放灯就能自动连接。'))
 function button(name,fn){
   f.button(name,()=>{
     try{
       if(!p.hasTag('ldsignal.edit')||boxes.get(c.id)!==c||p.dimension.id!==c.d.id||dist(p.location,c.p)>100||!validBox(c))return
       fn();f.close()
     }catch(err){p.sendMessage(String(err))}
   })
 }
 if(!advanced){
  const mode=dropdown(f,'运行方式',['自动切换红绿灯','只闪黄灯','全部红灯','关闭所有灯'],c.mode)
  const [a,b]=c.plan.rows
  const simple=b&&c.pattern===standard(a.green,b.green)
  let straight,left
  if(simple){
   straight=field('直行绿灯（秒）',a.green)
   left=field('左转绿灯（秒）',b.green)
   f.label(c.solar?'南北、东西轮流放行。右转跟随直行。':'南北、东西轮流放行。右转和行人跟随同向直行。')
  }else f.label('正在使用自定义配时。保存会保留原方案。')
  button('保存并运行所选模式',()=>{
   const pattern=simple?standard(Number(straight()),Number(left())):c.pattern
   if(simple&&![straight(),left()].every(v=>Number.isInteger(+v)&&+v>=4&&+v<=159))throw Error('绿灯时长请填 4–159 秒的整数')
   const plan=sharedPlan(pattern)
   if(c.solar&&pattern!==c.pattern)c.offset=(plan.total-Math.floor(half()/2)%plan.total)%plan.total
   Object.assign(c,{mode:mode(),pattern,plan})
   save(c)
   p.sendMessage('已保存 · '+modes[c.mode]+(c.solar?' · 独立运行':' · '+c.list.length+' 台'))
  })
  if(c.solar)return await f.show()
  button('连接已有的灯',()=>{
   binding.set(p.id,{id:c.id,auto:true,until:system.currentTick+2400})
   p.sendMessage('依次右键灯具，自动识别方向。右键控制箱结束。')
  })
  button('高级设置 · 编组和自定义配时',()=>system.run(()=>panel(p,c,true).catch(err=>p.sendMessage(String(err)))))
  return await f.show()
 }
 const poles=new Map()
 for(const e of c.list)poles.set(e.pole,(poles.get(e.pole)||'')+'  '+titles[e.kind]+'['+channels[e.group]+']')
 for(const [n,line] of poles)f.label(n+' 号杆'+line)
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
   if(s.group%4===3&&items.some(e=>e.kind===11))throw Error('电车灯不能绑定行人通道')
   for(const e of items)e.group=s.group
   save(c)
 })
 button('整杆应用读秒开关',()=>{
   const items=c.list.filter(e=>e.pole===Number(pole())&&hasDigits(e.kind))
   if(!items.length)throw Error('未找到该杆的机动车灯具')
   for(const e of items)e.show=show()
   save(c)
 })
 button('解绑设备',()=>begin({id:c.id,group:-1}))
 f.label('配时  ·  A 到 H 顺序。G 绿，R 红，- 熄灭。每段另加 3 秒黄灯和 2 秒全红。')
 f.label('默认 A/B/C/D 为南北中灯、左转、右转、行人，E/F/G/H 为东西同序。')
 const pattern=field('每段填秒数和 8 个灯态，用 / 分隔',c.pattern)
 const offset=field('周期偏移秒数 0–999',c.offset)
 const extended=toggle('100–159 秒显示 A0–F9，关闭后等到 99 秒再显示',c.extended)
 for(const [mode,name] of modes.entries())button('保存并切换到'+name,()=>{
   const seconds=Number(offset())
   if(!Number.isInteger(seconds)||seconds<0||seconds>999)throw Error('偏移范围 0–999 秒')
   const text=pattern().toUpperCase(),plan=sharedPlan(text)
   Object.assign(c,{mode,pattern:text,plan,offset:seconds,extended:extended()})
   save(c)
 })
 button('恢复默认配时并全红',()=>{
   Object.assign(c,{mode:2,pattern:DEFAULT,plan:sharedPlan(DEFAULT),offset:0,extended:true})
   save(c)
 })
 await f.show()
}

world.beforeEvents.playerInteractWithBlock.subscribe(e=>{
 const p=e.player,b=e.block
 if(e.isFirstEvent!==false)rememberPlace(e)
 const sneak=p.isSneaking
 if(sneak&&b.typeId!==kinds[10])return
 const type=b.typeId,kind=kinds.indexOf(type)
 if(!cabinetTypes.includes(type)&&kind<0)return
 if(kind<0&&!p.hasTag('ldsignal.edit'))return
 e.cancel=true
 if(e.isFirstEvent===false||openForms.has(p.id))return
 const d=b.dimension,pos=b.location,uid=p.id
 openForms.add(uid)
 system.run(async()=>{
  try{
   const block=d.getBlock(pos)
   if(!p.isValid||block?.typeId!==type||p.dimension.id!==d.id)return
   let sel=binding.get(uid)
   if(sel&&system.currentTick>sel.until){binding.delete(uid);sel=null}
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

