import {writeName} from './rejoin.js'
import {parts} from './railGateParts.js'
export const blockId='lds:rail_gate',toolId='lds:place_rail_gate'
const prefix='rg1:',air='minecraft:air',signal='lds:rail_signal'
const axes=[[-1,0],[0,1],[1,0],[0,-1]]
const key=p=>[p.x,p.y,p.z].join('/')
const pos=(p,x,z)=>({x:p.x+x,y:p.y,z:p.z+z})
const error=msg=>{throw Error(msg)}
const need=(ok,msg)=>{if(!ok)error(msg)}
const mod=(x,n)=>((x%n)+n)%n
const right=(yaw,left)=>mod(Math.round(yaw/90)+(left?0:2),4)
function leaves(g){
 const [x,z]=axes[g.yaw],turn=g.turn
 const a=[{p:g.p,yaw:g.yaw,turn}]
 if(g.pair)a.push({p:pos(g.p,2*g.w*x,2*g.w*z),yaw:(g.yaw+2)%4,turn:-turn})
 return a
}
// One canonical quadrant of frames plus quarter turns. Bedrock model +X is west.
export function layout(g,k=g.k){
 const row=new Map()
 for(const {p,yaw,turn} of leaves(g)){
  const f=mod(yaw*6+turn*k,24),q=Math.floor(f/6)
  for(const [x,z,i] of parts[g.w+'/'+f%6]){
   const [a,b]=axes[q],point=pos(p,a*x+b*z,b*x-a*z),id=key(point)
   if(row.has(id)){
    need(g.pair&&k===0&&x===g.w,'门扇重叠')
    continue
   }
   row.set(id,{point,code:((g.lit&&parts.lights[i])||i)*4+q})
  }
 }
 return row
}
// Exact point-to-sector distance. Expand by a cell circumradius plus tube thickness.
// Include the upper block for the sign & lamp, and check the collision cells as well.
function sweep(g,a,b){
 const cells=new Map(),radius=g.w+1
 const t=Math.min(a,b)*Math.PI/12,u=Math.max(a,b)*Math.PI/12
 for(const {p,yaw,turn} of leaves(g)){
  const [dx,dz]=axes[yaw]
  for(let x=-1;x<=radius;x++)for(let z=-1;z<=radius;z++){
   const v=Math.max(t,Math.min(u,Math.atan2(z,x))),c=Math.cos(v),s=Math.sin(v)
   const r=Math.max(0,Math.min(g.w,x*c+z*s))
   if(Math.hypot(x-r*c,z-r*s)>.84)continue
   const point=pos(p,x*dx+z*dz*turn,x*dz-z*dx*turn)
   cells.set(key(point),point)
  }
 }
 return cells
}
function matches(b,code){
 return b.typeId===blockId&&b.permutation.getState('lds:piece')===((code>>2)%16)&&
  b.permutation.getState('lds:row')===(code>>6)&&b.permutation.getState('lds:yaw')===(code%4)
}
function read(d,p){
 let b
 try{b=d.getBlock(p)}catch{}
 need(b,'区块未加载或超出高度 '+key(p))
 return b
}
function schema(g){
 const ok=v=>Number.isInteger(v)&&Math.abs(v)<=30000000
 return g?.v===1&&[g.p?.x,g.p?.y,g.p?.z].every(ok)&&ok(g.w)&&g.w>=4&&g.w<=8&&
  ok(g.k)&&g.k>=0&&g.k<=6&&ok(g.yaw)&&g.yaw>=0&&g.yaw<4&&[1,-1].includes(g.turn)&&
  typeof g.pair==='boolean'&&typeof g.public==='boolean'&&ok(g.seconds)&&g.seconds>=2&&g.seconds<=30&&
  (!g.head||[g.head.x,g.head.y,g.head.z].every(ok))
}
export function createRailGate({world,system,BlockPermutation,CustomForm,ObservableString,dropdown}){
 const gates=new Map(),owners=new Map(),active=new Map(),locks=new Map(),sources=new Map()
 let timer
 const addr=(d,k)=>d.id+'@'+k
 const message=(p,msg)=>{if(p?.isValid)p.sendMessage('北辰交通 · 道口栏门 · '+msg)}
 // RAILINSTALL-01. Deliver the reason even if the DDUI has just closed.
 function report(p,err){
  if(!p?.isValid)return
  const text=err?.message||String(err||'操作未完成，请重试')
  message(p,text)
  try{p.onScreenDisplay?.setActionBar('道口栏门 · '+text)}catch{}
 }
 function lookup(d,p){return owners.get(addr(d,key(p)))}
 function source(e,add){
  if(!e.g.head)return
  const id=addr(e.d,key(e.g.head))
  if(add){
   if(!sources.has(id))sources.set(id,new Set())
   sources.get(id).add(e)
  }else{
   sources.get(id)?.delete(e)
   if(!sources.get(id)?.size)sources.delete(id)
  }
 }
 function index(e,row,g){
  if(e.g)source(e,false)
  for(const k of e.row.keys())owners.delete(addr(e.d,k))
  e.g=g;e.row=row;e.rev++
  if(!g){gates.delete(e.id);return}
  gates.set(e.id,e)
  for(const k of row.keys())owners.set(addr(e.d,k),e)
  source(e,true)
 }
 function restore(id){
  if(gates.has(id))return
  try{
   const g=JSON.parse(world.getDynamicProperty(id))
   const d=world.getDimension(id.slice(prefix.length,id.indexOf('@')))
   need(schema(g)&&id===prefix+addr(d,key(g.p)),'记录不兼容')
   const row=layout(g)
   for(const k of row.keys())need(!owners.has(addr(d,k)),'记录重叠')
   const e={id,d,row:new Map(),rev:0}
   index(e,row,g)
   // Recover only a recorded interrupted flash, never iterate static blocks.
   if(!!g.lit!==!!g.warn)steady(e)
  }catch(err){console.warn('GATE-01 '+id+' '+err)}
 }
 function shape(code){
  return code===undefined?BlockPermutation.resolve(air):BlockPermutation.resolve(blockId,
   {'lds:piece':(code>>2)%16,'lds:row':code>>6,'lds:yaw':code%4})
 }
 function verify(e,cells,entities,closed){
  const {d,g}=e
  for(const {p} of leaves(g)){
   const base=read(d,{...p,y:p.y-1})
   need(!base.isAir&&!base.isLiquid&&base.typeId!==blockId&&
     (!closed||!['bct:gate','bct:steel_gate','lds:crossing_post','lds:motion'].includes(base.typeId)),
     '转轴下需有实地 '+key({...p,y:p.y-1})+'（'+base.typeId+'）')
  }
  for(const [k,p] of cells){
   const id=addr(d,k)
   need(!locks.has(id)||locks.get(id)===e,'与另一扇运动中的门重叠 '+k)
   need(!owners.has(id)||owners.get(id)===e,'与相邻门重叠 '+k)
   const cell=read(d,p)
   if(e.row.has(k))need(matches(cell,e.row.get(k).code),'断件，请先修复 '+k)
   else if(!cell.isAir)error((closed?(closed.has(k)?'关门位置':'开门路径'):'')+'有障碍物 '+cell.typeId+' '+k)
   const above={...p,y:p.y+1},upper=read(d,above)
   if(!upper.isAir)error((closed?(closed.has(k)?'关门位置':'开门路径'):'')+'上方有障碍 '+upper.typeId+' '+key(above))
  }
  if(!entities)return
  const near=d.getEntities({location:g.p,maxDistance:3*g.w+6})
  for(const q of near){
   if(q.typeId==='minecraft:item'||q.typeId==='minecraft:xp_orb')continue
   const bb=q.getAABB?.(),point=bb?.center??q.location
   const half=bb?.halfExtent,rx=half?.x??.65,rz=half?.z??.65
   if(point.y+(half?.y??2.2)<=g.p.y||point.y-(half?.y??0)>=g.p.y+1.4)continue
   for(const p of cells.values())if(Math.abs(point.x-p.x-.5)<.51+rx&&Math.abs(point.z-p.z-.5)<.51+rz)
    error('有人或实体在扫掠区 '+key(p)+'，请离开门线后重试')
  }
 }
 // All loaded cells and expected permutations are checked before the first write.
 // Save the committed frame, never a pending intention. A restart leaves the gate stopped.
 function commit(e,next,mode='move'){
  const row=next?layout(next):new Map(),old=e.row,changes=[]
  const all=new Map([...old,...row])
  for(const [k,{point}] of all){
   if(mode==='light'&&old.get(k)?.code===row.get(k)?.code)continue
   const owner=lookup(e.d,point),lock=locks.get(addr(e.d,k))
   need((!owner||owner===e)&&(!lock||lock===e),'门位冲突 '+k)
   const b=read(e.d,point),was=old.get(k),to=row.get(k)
   if(was&&!matches(b,was.code)){
    if(mode==='remove')continue // never erase a replacement
    need(mode==='repair'&&b.isAir,'门体缺损或被替换 '+k)
   }else if(!was)need(b.isAir,'路径被挡 '+k)
   else if(to?.code===was.code)continue
   changes.push([b,b.permutation,shape(to?.code)])
  }
  let done=0
  try{
   for(const [b,,perm] of changes){
    b.setPermutation(perm);done++
    if(mode==='remove')need(b.isAir,'门件未能清除，已中止 '+key(b.location))
   }
   writeName(world,e.id,next?JSON.stringify(next):undefined)
   if(mode==='remove')need(world.getDynamicProperty(e.id)===undefined,'门记录未能清除，已中止。')
  }catch(err){
   while(done){
    const [b,before]=changes[--done]
    if(mode!=='remove'||b.isAir)b.setPermutation(before)
   }
   throw err
  }
  index(e,row,next)
 }
 function checkSite(d,g){
  need(schema(g)&&g.k===0,'参数无效')
  const id=prefix+addr(d,key(g.p)),e={id,d,g,row:new Map(),rev:0}
  need(!gates.has(id)&&world.getDynamicProperty(id)===undefined,'此处已有记录')
  const closed=sweep(g,0,0)
  verify(e,sweep(g,0,6),false,closed)
  verify(e,closed,true,closed)
  return e
 }
 function install(d,g,tip){
  let e
  try{e=checkSite(d,g)}
  catch(err){
   const reason=err?.message||String(err)
   if(tip&&/障碍|重叠|转轴下/.test(reason))error(reason+tip())
   throw err
  }
  commit(e,g)
  return e
 }
 function light(e,lit,warn=!!e.g.warn){
  if(!!e.g.lit===lit&&!!e.g.warn===warn)return
  const next={...e.g}
  if(lit)next.lit=true
  else delete next.lit
  if(warn)next.warn=true
  else delete next.warn
  commit(e,next,'light')
 }
 function steady(e){
  try{light(e,!!e.g.warn)}catch(err){console.warn('GATE-01 lamp '+e.id+' '+err.message)}
 }
 function stop(e,settle=true){
  const job=active.get(e)
  if(!job)return
  for(const id of job.keys)locks.delete(id)
  active.delete(e);e.rev++;if(settle)steady(e)
  if(!active.size&&timer!==undefined){system.clearRun(timer);timer=undefined}
 }
 function tick(){
  for(const [e,job] of active){
   if(system.currentTick<job.at)continue
   try{
    const {g}=e,k=g.k+Math.sign(job.target-g.k)
    const cells=sweep(g,g.k,k)
    verify(e,cells,true)
    const next={...g,k}
    if(k===job.target?g.warn:!g.lit)next.lit=true
    else delete next.lit
    commit(e,next)
    if(k===job.target)stop(e)
    else job.at=job.start+Math.ceil(++job.step*g.seconds*20/6)
   }catch(err){stop(e);message(job.player,'已暂停 · '+err.message)}
  }
 }
 function move(e,target,player){
  need(gates.get(e.id)===e&&[0,6].includes(target),'门已失效')
  if(active.has(e)){
   if(active.get(e).target===target)return
   stop(e)
  }
  const {g}=e
  if(g.head)light(e,target===0,target===0)
  else if(g.lit)steady(e)
  if(target===g.k)return
  const zone=sweep(g,g.k,target)
  verify(e,zone,true)
  light(e,true)
  const keys=Array.from(zone.keys(),k=>addr(e.d,k))
  for(const id of keys)locks.set(id,e)
  const start=system.currentTick
  active.set(e,{keys,target,player,start,at:start+Math.ceil(g.seconds*20/6),step:1})
  e.rev++
  if(timer===undefined)timer=system.runInterval(tick,1)
 }
 function repair(e){
  const cells=sweep(e.g,e.g.k,e.g.k)
  for(const p of cells.values())need(read(e.d,{...p,y:p.y+1}).isAir,'上方有障碍')
  // Exclude missing cells only from the expected-state check, still check occupants.
  const row=new Map([...e.row].filter(([,v])=>!read(e.d,v.point).isAir))
  const saved=e.row
  try{e.row=row;verify(e,cells,true)}finally{e.row=saved}
  commit(e,e.g,'repair')
  steady(e)
 }
 function relay(d,k,open){
  if(!k.startsWith('rail/'))return
  const set=sources.get(addr(d,k.slice(5)))
  if(!set)return
  for(const e of [...set])try{move(e,open?6:0)}catch(err){console.warn('GATE-01 '+e.id+' '+err.message)}
 }
 function sync(e,p){
  const head=read(e.d,e.g.head)
  need(head.typeId===signal,'灯头不存在，请检查绑定')
  move(e,head.permutation.getState('lds:aspect')?0:6,p)
 }
 function valid(p,d,q){
  if(!p.isValid||p.dimension.id!==d.id)return false
  const a=p.location
  return Math.hypot(a.x-q.x-.5,a.z-q.z-.5,a.y-q.y)<9
 }
 const edit=p=>need(p.hasTag('ldsignal.edit'),'需要 ldsignal.edit 权限')
 function form(p,d,q,title,e){
  const f=new CustomForm(p,'北辰交通 · 道口栏门 · '+title),rev=e?.rev
  let used=false
  const button=(label,fn)=>f.button(label,()=>{
   if(used)return
   used=true
   try{
    f.close()
    need(valid(p,d,q),'请回到门旁重试');edit(p)
    need(!e||gates.get(e.id)===e&&rev===e.rev,'门已变化，请重新打开菜单')
    fn()
   }catch(err){report(p,err)}
  })
  return {f,button,show(){
   f.button('取消',()=>{used=true;f.close()})
   Promise.resolve(f.show()).catch(err=>report(p,err))
  }}
 }
 function place(p,d,q,yaw,expert){
  const toward=['南','西','北','东'][mod(Math.round(yaw/90),4)]
  const anchor={...q,y:q.y+1}
  const buildTip=(g,left,back)=>{
   const choices=[[{...g,turn:-g.turn},back?'改为向前':'改为向后'],
    [{...g,yaw:mod(g.yaw+2,4),turn:-g.turn},left?'改为右轴':'改为左轴']]
   if(g.w>4)choices.push([{...g,w:4},'改为每扇 4 米'])
   for(const [option,hint] of choices){
    try{checkSite(d,option);return '。此处可在专家设置中'+hint+'，潜行点地设置。'}catch{}
   }
   return '。请换轴位或清出门身与旋转路径的两层空间。'
  }
  const build=(pair,w=6,left=false,back=false,seconds=4,allow=false)=>{
   const g={v:1,p:{...q,y:q.y+1},yaw:right(yaw,left),turn:(left?1:-1)*(back?-1:1),pair,w,k:0,seconds,public:allow}
   install(d,g,()=>buildTip(g,left,back))
   message(p,'安装完成。空手点门开关，潜行空手点门设置。')
  }
  function configure(){
   const {f,button,show}=form(p,d,q,'专家放置')
   f.label('当前面向'+toward+'，门轴 '+key(anchor)+'。右轴向左延伸，左轴向右延伸。请站在门线外。')
   const pair=dropdown(f,'门型',['单扇','双扇对开'],0)
   const w=dropdown(f,'每扇宽度',['4 米','5 米','6 米','7 米','8 米'],2)
   const left=dropdown(f,'点击处',['右轴','左轴'],0)
   const back=dropdown(f,'开向',['向前','向后'],0)
   const speed=dropdown(f,'全程用时',['2 秒','4 秒','6 秒','10 秒'],1)
   const allow=dropdown(f,'操作权限',['仅编辑者','允许所有人开关'],0)
   button('安装',()=>build(!!pair(),w()+4,!!left(),!!back(),[2,4,6,10][speed()],!!allow()))
   show()
  }
  if(expert)return configure()
  const {f,button,show}=form(p,d,q,'放置')
  const [x,z]=axes[right(yaw,false)]
  f.label('面向'+toward+'，此处为右轴 '+key(anchor)+'。关门向左延伸，开启时向'+toward+'旋转。')
  f.label('单扇到 '+key(pos(anchor,6*x,6*z))+'，双扇另一轴在 '+key(pos(anchor,12*x,12*z))+'。转轴下需实地，门身和旋转路径需两格高净空。')
  button('单扇 · 6 米',()=>build(false))
  button('双扇对开 · 6 + 6 米',()=>build(true))
  button('专家设置',configure)
  show()
 }
 // RAILREMOVE-01. Only explicit, local actions access a registered gate's own cells.
 const breaking=new WeakSet()
 function breakGate(p,b){
  if(!p?.isValid||!p.hasTag('ldsignal.edit'))return
  const d=b.dimension,q=b.location,k=key(q),e=lookup(d,q)
  const original=e?.row.get(k)
  if(!original||!matches(b,original.code)||breaking.has(e))return
  const revision=e.rev,motion=active.get(e)
  breaking.add(e)
  system.run(()=>{
   try{
    if(!valid(p,d,q)||!p.hasTag('ldsignal.edit'))return
    if(gates.get(e.id)!==e||lookup(d,q)!==e)return
    if(e.rev!==revision&&(!motion||active.get(e)!==motion))return
    const current=e.row.get(k)
    if(!current||!matches(read(d,q),current.code))return
    const info=inspectRemoval(p,e,q,e.rev,true)
    if(!info.exact.has(k))return
    if(active.has(e))stop(e,false)
    commit(e,null,'remove')
   }catch(err){
    if(motion&&gates.get(e.id)===e&&!active.has(e))steady(e)
    console.warn('RAILREMOVE-01 protected '+e.id+' '+String(err))
   }finally{breaking.delete(e)}
  })
 }
 function inspectRemoval(p,e,q,revision,breakingNow=false){
  need(valid(p,e.d,q),'请回到门旁重试')
  need(gates.get(e.id)===e&&e.rev===revision&&(breakingNow||!active.has(e)),'门已变化，请重新打开菜单')
  edit(p)
  const raw=world.getDynamicProperty(e.id)
  need(typeof raw==='string'&&JSON.stringify(JSON.parse(raw))===JSON.stringify(e.g),'门组记录已变化，已取消拆除。')
  const exact=new Set(),missing=[],keep=[]
  for(const [k,{point,code}] of e.row){
   const id=addr(e.d,k)
   need(owners.get(id)===e&&(!locks.has(id)||locks.get(id)===e),'门位归属冲突 '+k)
   const b=read(e.d,point)
   if(matches(b,code))exact.add(k)
   else (b.isAir?missing:keep).push(k)
  }
  return {exact,missing,keep}
 }
 function confirmRemoval(p,e,q){
  const revision=e.rev
  edit(p)
  // Close the previous form and release its UI before opening confirmation.
  system.run(()=>{
   try{
    const info=inspectRemoval(p,e,q,revision),g=e.g
    const {f,button,show}=form(p,e.d,q,'确认拆除整门？',e)
    f.label((g.pair?'双扇整组':'单扇')+' · 门轴 '+key(g.p)+' · 每扇 '+g.w+' 米')
    f.label('将拆除 '+info.exact.size+' 件，缺失 '+info.missing.length+' 件，保留替换方块 '+info.keep.length+' 件。')
    if(info.keep.length)f.label('保留位置 '+info.keep.slice(0,3).join('、'))
    if(!info.exact.size)f.label('没有匹配的门件，只清除本门记录。不会清除其他方块。')
    button('确认拆除',()=>{
     const final=inspectRemoval(p,e,q,revision)
     for(const k of final.exact)need(info.exact.has(k),'有门件在确认期间恢复，请重新检查。')
     commit(e,null,'remove')
     message(p,(final.exact.size?'整门已拆除 '+final.exact.size+' 件':'已清除空门记录')+
      '，缺失 '+final.missing.length+' 件，保留替换方块 '+final.keep.length+' 件。')
    })
    show()
   }catch(err){report(p,err)}
  })
 }
 function panel(p,e,q){
  const {d,g}=e,{f,button,show}=form(p,d,q,'控制',e)
  f.label((g.pair?'双扇':'单扇')+' · 每扇 '+g.w+' 米 · '+g.k*15+'°'+(g.head?' · 灯头 '+key(g.head):''))
  if(active.has(e))button('立即暂停',()=>stop(e))
  else{
   if(g.head)button('按灯相重试',()=>sync(e,p))
   else{
    if(g.k<6)button('开门',()=>move(e,6,p))
    if(g.k>0)button('关门',()=>move(e,0,p))
   }
   button('修复缺失门件',()=>{repair(e);message(p,'检查完成')})
   button('专家设置',()=>{
    const {f,button,show}=form(p,d,q,'专家设置',e)
    const speeds=[2,4,6,10]
    const secs=dropdown(f,'全程用时',speeds.map(v=>v+' 秒'),speeds.indexOf(g.seconds))
    const allow=dropdown(f,'开关权限',['仅编辑者','允许所有人开关'],Number(g.public))
    f.label('连接灯头后，月白放行，双红关闭。灯头移位需更新坐标。')
    const link=dropdown(f,'铁路道口信号机',['手动','按坐标连接'],Number(!!g.head))
    const fields=['x','y','z'].map(axis=>{
     const value=new ObservableString(String((g.head??g.p)[axis]),{clientWritable:true})
     f.textField('灯头 '+axis.toUpperCase(),value)
     return value
    })
    button('保存',()=>{
     const next={...g,seconds:speeds[secs()],public:!!allow()}
     if(link()){
      const [x,y,z]=fields.map(v=>{const s=v.getData().trim();need(/^-?\d+$/.test(s),'请输入整数坐标');return Number(s)})
      const head={x,y,z}
      need(Math.hypot(x-g.p.x,y-g.p.y,z-g.p.z)<=256&&read(d,head).typeId===signal,'请选择 256 格内的道口灯头')
      next.head=head
     }else{delete next.head;delete next.warn;delete next.lit}
     commit(e,next)
     message(p,'设置已保存')
     if(next.head)sync(e,p)
    })
    show()
   })
   button('拆除整门…',()=>confirmRemoval(p,e,q))
  }
  show()
 }
 function interact(ev,selecting){
  const p=ev.player,b=ev.block,d=b.dimension,q=b.location,held=ev.itemStack?.typeId
  const placing=held===toolId
  if(!placing&&b.typeId!==blockId)return false
  const blocked=ev.cancel===true
  ev.cancel=true
  if(ev.isFirstEvent===false||held&&!placing)return true
  const sneak=p.isSneaking,top=ev.blockFace==='Up'||ev.face==='Up',picked=lookup(d,q),rev=picked?.rev
  const direct=b.typeId===blockId,view=placing?p.getRotation().y:0
  system.run(()=>{
   try{
    need(valid(p,d,q),'请回到门旁重试')
    if(placing){
     edit(p)
     need(!blocked,'该次交互已取消，请检查此处建造权限。')
     need(!selecting,'正在选源，请先取消选源。')
     need(top||direct,'请点地面上表面，普通点选门型，潜行点进专家设置。')
     const prior=direct?lookup(d,q):lookup(d,{...q,y:q.y+1})
     if(direct)need(prior&&prior===picked&&prior.rev===rev,'此门没有可用记录或已变化，请检查后重试。')
     if(prior){
      need(!active.has(prior),'请等待动作完成')
      return panel(p,prior,q)
     }
     return place(p,d,q,view,sneak)
    }
    need(!selecting,'铁路设备正在选源，请先取消选源。')
    const e=lookup(d,q)
    if(sneak)edit(p)
    need(e&&e===picked,'未找到原门记录。可持安装工具点门轴下的地面检查缺件，请勿破坏其他门。')
    need(e.rev===rev||sneak&&active.has(e),'门已变化，请重新点击')
    if(sneak){
     need(!blocked,'此处交互已被取消，请检查建造权限。')
     if(active.has(e)){stop(e);message(p,'动作已暂停。可继续管理或拆除。')}
     return panel(p,e,q)
    }
    if(!e.g.public)edit(p)
    need(!active.has(e),'正在动作，编辑者可潜行点门暂停')
    if(e.g.head)return sync(e,p)
    move(e,e.g.k===6?0:6,p)
   }catch(err){report(p,err)}
  })
  return true
 }
 function halt(){
  for(const e of active.keys())stop(e)
  gates.clear();owners.clear();locks.clear();sources.clear()
 }
 return {restore,interact,breakGate,relay,halt,install,move,stop,repair,lookup,active,gates,
  remove(e){stop(e);commit(e,null,'remove')}}
}
