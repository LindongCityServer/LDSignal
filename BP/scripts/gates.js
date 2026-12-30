import {writeName} from './rejoin.js'
// One record owns the complete span, including the clear opening.
// Part 0 is the upper collision cell. Parts 1/2 are heads, 3..5 scissor
// packs and 6..12 the seven possible combinations of three sliding tracks.
const block='bct:gate',tools=['bct:place_retractable','bct:place_sliding','bct:place_steel']
const gateBlock=id=>id===block||id==='bct:steel_gate'
const titles=['电动伸缩门','单屏平移门','不锈钢伸缩门']
const lever='minecraft:lever'
const xyz=p=>[p.x,p.y,p.z].join('/')
const point=(g,i,h=0)=>({x:g.p.x+(g.axis?0:i),y:g.p.y+h,z:g.p.z+(g.axis?i:0)})
const width=n=>1+Math.ceil((n-1)/3)
const halves=g=>g.double?[Math.floor(g.n/2),Math.ceil(g.n/2)]:[g.n]
// A leaf advances at most one occupied cell per two-tick update by default.
const quickSeconds=g=>{
 const cells=Math.max(...halves(g).map(n=>n-width(n)))
 return Math.max(2,Math.min(4,Math.ceil(cells/4)),Math.ceil(cells/10))
}
export const clearance=g=>g.n-halves(g).reduce((v,n)=>v+width(n),0)
export function layout(g,progress){
 const row=Array(g.n).fill(-1)
 for(const [index,n] of halves(g).entries()){
  const back=!!index!==!!g.reverse
  const at=i=>back?g.n-1-i:i
  const length=n-1,k=Math.round(progress*(n-width(n)))
  const packed=g.steel&&k>0&&k===n-width(n)
  row[at(length-k)]=(g.steel&&(back!==!!g.axis)?2:1+g.type)+(packed?5:0)
  if(!g.type){
   for(let i=0;i<length-k;i++)row[at(i)]=packed?5:3+Math.max(0,Math.min(2,k-i*2))
  }else{
   const sizes=[0,1,2].map(i=>Math.floor((length+2-i)/3))
   const start=[0,Math.min(sizes[0],length-k-sizes[1]),length-k-sizes[2]]
   start[1]=Math.min(start[1],Math.round(start[2]*sizes[0]/(sizes[0]+sizes[1])))
   for(let j=0;j<3;j++)for(let i=0;i<sizes[j];i++){
    const slot=at(start[j]+i)
    row[slot]=5+((row[slot]<0?0:row[slot]-5)|(1<<j))
   }
  }
 }
 return row
}
// Preserve custom installations, including an intentionally empty display.
const useClock=g=>g.clock??(
 g.text[1]==='欢迎通行'&&g.text[0].replace(/\\n|\r\n/g,'\n')==='临东\n欢迎您'
)
const defaultSeconds=n=>Math.max(3,Math.min(12,Math.ceil(n/2)))
function steelDefaults(g){
 if(g.steel&&useClock(g)){g.clock=false;g.text=['出入平安','出入平安']}
}
function restoreDefaults(g){
 steelDefaults(g)
 if(g.clock!==undefined||!useClock(g))return
 // Upgrade in memory. The next normal save persists the choice without an idle write.
 g.clock=true
 if(g.type===0&&g.channel===0&&!g.source&&!g.output&&g.seconds===defaultSeconds(g.n)){
  g.seconds=quickSeconds(g)
 }
}
export function messages(raw){
 const lines=[]
 for(const s of raw.trim().replace(/\\n/g,'\n').replace(/\r/g,'').split('\n')){
  const chars=Array.from(s)
  if(!chars.length)lines.push('')
  for(let i=0;i<chars.length;i+=4)lines.push(chars.slice(i,i+4).join(''))
 }
 if(lines.length>2||/[§\u0000-\u0009]/.test(raw))throw Error('每屏最多两行，每行四字，不能使用颜色代码。')
 return raw.trim()?lines:[]
}
export function gateSystem({world,system,BlockPermutation,CustomForm,ObservableString,dropdown,dist,controllerAt,boxes,signAspect,labels,caption,clearCaption,setOutput,watchMachine,managed=()=>false,permit=()=>true}){
 const gates=new Map(),owners=new Map(),jobs=new Map(),perms=new Map()
 const key=(d,p)=>d.id+'@'+xyz(p)
 let timer
 const read=(d,p)=>{try{return d.getBlock(p)}catch{}}
 const save=e=>writeName(world,e.id,JSON.stringify(e.g))
 const error=(p,err)=>p.sendMessage('北辰交通 · '+(err.message??err))
 const work=new Set()
 function schedule(e){
  if(gates.get(e.id)!==e)return
  work.add(e)
  if(timer===undefined)timer=system.runInterval(update,2)
 }
 function visit(e,players,changed){
  if(!players){
   if(managed(e)&&e.g.progress!==e.g.target)return
   work.delete(e);e.check=undefined
   while(e.views.length)clearCaption(e.views.pop())
  }else if(changed&&(e.check===undefined||e.stop||e.g.removing||e.sourceMissing||e.outputMissing)){
   e.sourceMissing=e.outputMissing=false;e.next=e.viewAt=0;schedule(e)
  }else if(e.check)draw(e,players)
 }
 function register(d,g,id='bct1:'+key(d,g.p),restore=false){
  if(gates.has(id))return gates.get(id)
  const e={d,g,id,row:layout(g,g.progress),views:[],next:0}
  gates.set(id,e)
  for(let i=0;i<g.n;i++)owners.set(key(d,point(g,i)),e)
  watchMachine?.(e,d,g.p,128+g.n,visit)
  if(!restore||!watchMachine){schedule(e);if(e.spatial)e.spatial.zone="placed"}
  return e
 }
 function restore(id){
  if(gates.has(id))return
  try{
   const g=JSON.parse(world.getDynamicProperty(id))
   restoreDefaults(g)
   register(world.getDimension(id.slice(5,id.lastIndexOf('@'))),g,id,true)
  }catch(err){console.warn('BCT load '+err)}
 }
 function shape(axis,part,steel){
  const k=part<0?-1:part*2+axis+(steel?32:0)
  if(!perms.has(k))perms.set(k,k<0?BlockPermutation.resolve('minecraft:air'):BlockPermutation.resolve(steel?'bct:steel_gate':block,{'bct:part':part,'bct:axis':axis}))
  return perms.get(k)
 }
 function matches(b,axis,part,steel){
  return b.typeId===(steel?'bct:steel_gate':block)&&b.permutation.getState('bct:part')===part&&b.permutation.getState('bct:axis')===axis
 }
 function commit(e,row,players,audit=false,placing=false){
  const {d,g}=e,writes=[]
  for(let i=0;i<g.n;i++){
   const old=e.row[i],next=row[i]
   if(!audit&&old===next)continue
   const loc=point(g,i)
   if(next>=0&&old<0&&players.some(p=>{
    if(p.dimension.id!==d.id)return false
    const q=p.location
    return Math.abs(q.x-loc.x-.5)<.81&&Math.abs(q.z-loc.z-.5)<.81&&q.y<loc.y+2&&q.y+1.85>loc.y
   }))throw Error('有人在门下 '+xyz(loc))
   if(next>=0&&old<0&&d.getEntities){
    for(const entity of d.getEntities({location:loc,maxDistance:32})){
     if(entity.typeId==='minecraft:item'||entity.typeId==='minecraft:player')continue
     const box=entity.getAABB?.(),q=entity.location,a=box?.min??q,b=box?.max??q
     if(a.x<loc.x+1&&b.x>=loc.x&&a.z<loc.z+1&&b.z>=loc.z&&a.y<loc.y+2&&b.y>=loc.y)
      throw Error('门下有实体 '+entity.typeId)
    }
   }
   for(let h=0;h<2;h++){
    const a=h&&old>=0?0:old,b=h&&next>=0?0:next
    if(!audit&&a===b)continue
    const pos=point(g,i,h),cell=read(d,pos)
    if(!cell)throw Error('区块未加载 '+xyz(pos))
    if(a>=0&&matches(cell,g.axis,a,g.steel)){
     if(a===b)continue
    }else if(audit&&!placing&&g.steel&&!h&&a>=5&&
     (a===5?(matches(cell,g.axis,3,true)||matches(cell,g.axis,4,true)):matches(cell,g.axis,a-5,true))){
     // First audit of an already open pre-1.8.82 leaf rewrites its old mesh.
    }else if(!cell.isAir){
     if(!placing&&b<0&&a<0)continue
     throw Error('路径受阻 '+xyz(pos))
    }else if(b<0)continue
    writes.push([cell,cell.permutation,shape(g.axis,b,g.steel)])
   }
  }
  let done=0
  try{
   for(const [cell,,after] of writes){cell.setPermutation(after);done++}
  }catch(err){
   while(done){const [cell,before]=writes[--done];cell.setPermutation(before)}
   throw err
  }
  e.row=row
 }
 function release(e){
  const {g,d}=e
  if(g.output)setOutput(d,g.output,false)
  for(const v of e.views)clearCaption(v)
  e.views=[]
  let pending=false
  for(let i=0;i<g.n;i++){
   if(e.row[i]<0)continue
   for(let h=0;h<2;h++){
    const b=read(d,point(g,i,h))
    if(!b){pending=true;continue}
    if(matches(b,g.axis,h?0:e.row[i],g.steel))b.setPermutation(shape(0,-1))
   }
  }
  if(pending){if(e.spatial)work.delete(e);e.next=system.currentTick+40;return}
  for(let i=0;i<g.n;i++)owners.delete(key(d,point(g,i)))
  work.delete(e);e.unwatch?.();gates.delete(e.id);writeName(world,e.id,undefined)
 }
 function remove(e){
  schedule(e);e.g.removing=true;save(e);release(e)
 }
 function target(e,value){
  const {g}=e,n=Number(value)
  if(!Number.isFinite(n)||n<0||n>1)throw Error('开度超出范围。')
  if(g.target===n)return
  if(n!==g.progress)g.opening=n>g.progress
  schedule(e);g.target=n;e.next=0;e.stop=undefined
  if(n!==1&&g.output){setOutput(e.d,g.output,false);e.power=false}
  save(e)
 }
 function manual(e,n){
  if(e.g.source||managed(e))throw Error('请使用已绑定的控制源。')
  target(e,n)
 }
 function tap(e){
  const g=e.g
  if(g.progress!==g.target)return manual(e,g.progress)
  manual(e,g.progress===0?1:g.progress===1?0:g.opening?0:1)
 }
 function signal(e){
  const {d,g}=e
  if(!g.source)return
  if(g.source.box){
   const c=boxes.get(g.source.box)
   target(e,!!c&&signAspect(c,g.channel)===3)
  }else{
   const b=read(d,g.source.pos)
   if(!b){if(e.spatial)e.sourceMissing=true;return}
   const level=b.typeId===lever?(b.permutation.getState('open_bit')?15:0):
    b.typeId==='minecraft:redstone_wire'?(b.permutation.getState('redstone_signal')??b.getRedstonePower()??0):0
   target(e,g.analog?level/15:level>0)
  }
 }
 function draw(e,players){
  const {g,row,d}=e
  if(!players.length&&!e.views.length)return
  const clock=useClock(g)
  const lines=clock?['','']:messages(g.text[Number(g.progress===1&&!e.stop)])
  let n=0
  if(lines.length)for(let i=0;i<g.n;i++)if(row[i]===1||row[i]===2||g.steel&&row[i]>=6){
   const pos=point(g,i)
   for(const side of [-1,1]){
    const x=g.axis?side:0,z=g.axis?0:side
    const list=players.filter(p=>{
     if(p.dimension.id!==d.id)return false
     const q=p.location
     return dist(q,pos)<1600&&(q.x-pos.x-.5)*x+(q.z-pos.z-.5)*z>.32
    })
    if(!list.length)continue
    const v=e.views[n]??={}
    n++
    if(g.steel){
     const offset=(row[i]===1||row[i]===6?1:-1)*(row[i]>=6 ? .15:3.85)/16
     caption(v,d,{...pos,x:pos.x+(g.axis?0:offset),z:pos.z-(g.axis?offset:0)},x,z,list,lines,g.type,clock,true)
    }else caption(v,d,pos,x,z,list,lines,g.type,clock)
   }
  }
  while(e.views.length>n)clearCaption(e.views.pop())
 }
 function update(){
  const now=system.currentTick
  let players
  for(const e of work){
   const {g,d}=e
   try{
    if(g.removing){if(now>=e.next)release(e);continue}
    if(g.source&&!e.sourceMissing&&!managed(e))signal(e)
    if(now<e.next)continue
    const moving=g.progress!==g.target
    if(moving&&managed(e)&&!permit(e)){e.stop='等待区块或管制确认';e.next=now+2;continue}
    const audit=e.check===undefined
    const delta=.1/g.seconds
    const next=Math.abs(g.progress-g.target)<=delta+1e-9?g.target:g.progress+Math.sign(g.target-g.progress)*delta
    let changed=false
    const step=k=>Math.round((k-width(k))*next)
    const steps=halves(g).map(step)
    if(audit||moving&&steps.some((v,i)=>v!==e.steps?.[i])){
     const row=layout(g,next)
     changed=row.some((v,i)=>v!==e.row[i])
     if(audit||changed){
      commit(e,row,players??=world.getAllPlayers(),audit)
      if(audit)e.check=true
     }
     e.steps=steps
    }
    if(moving){
     g.progress=next
     if(changed||next===g.target||now>=(e.persist??0)){save(e);e.persist=now+20}
    }
    e.stop=undefined
    const on=next===1&&g.target===1
    if(g.output&&!e.outputMissing&&(e.power!==on||audit||now>=(e.io??0))){
     if(setOutput(d,g.output,on)===false&&e.spatial)e.outputMissing=true
     e.io=now+20;e.power=on
    }
    if(changed||!e.viewAt||moving&&next===g.target){
     try{draw(e,players??=world.getAllPlayers())}catch(err){if(!e.textError)console.warn("BCT screen "+err);e.textError=true}
     e.viewAt=now+20
    }
    e.next=now+(next===g.target?20:2)
    if(next===g.target&&(!g.source||e.sourceMissing)&&(!g.output||e.outputMissing))work.delete(e)
   }catch(err){
    e.stop=String(err.message??err);e.next=now+20;e.power=false
    if(g.output)setOutput(d,g.output,false)
    if(e.spatial&&(e.stop.startsWith('区块未加载')||e.stop.startsWith('路径受阻'))){
     work.delete(e);e.check=undefined
    }
    if(e.warn!==e.stop){e.warn=e.stop;console.warn('BCT '+e.stop)}
   }
  }
  if(!work.size){system.clearRun(timer);timer=undefined}
 }

 const valid=(p,d,pos)=>p.isValid&&p.hasTag('ldsignal.edit')&&p.dimension.id===d.id&&dist(p.location,pos)<100
 function install(p,d,pos,type){
  const job=jobs.get(p.id)
  jobs.delete(p.id)
  if(!job||job.type!==type||job.d.id!==d.id||job.until<system.currentTick){
   jobs.set(p.id,{type,d,pos,until:system.currentTick+2400})
   return p.sendMessage('北辰交通 · 起点已选。120 秒内用同一工具点另一端地面，潜行点按取消。')
  }
  const a=job.pos,axis=Number(a.x===pos.x)
  if(a.y!==pos.y||!axis&&a.z!==pos.z)throw Error('两端需同高，沿东西或南北方向对齐。')
  const n=1+Math.abs(pos.x-a.x)+Math.abs(pos.z-a.z)
  if(n<4||n>128)throw Error('门宽需为 4–128 格（含两端）。')
  const g={p:{x:Math.min(a.x,pos.x),y:a.y+1,z:Math.min(a.z,pos.z)},axis,n,type:type===2?0:type,steel:type===2,reverse:a.x>pos.x||a.z>pos.z,progress:0,target:0,seconds:defaultSeconds(n),channel:0,clock:true,text:['临东\\n欢迎您','欢迎通行']}
  steelDefaults(g)
  const f=new CustomForm(p,'北辰交通 · '+titles[type])
  f.label('门宽 '+n+' 格 · 高 2 格 · 单门收向第一点')
  const modes=['单门 · 收起占 '+width(n)+' 格 · 净宽 '+clearance(g)+' 格']
  if(n>=8){
   const [l,r]=halves({...g,double:true}).map(width)
   modes.push('双门对开 · 两侧占 '+l+' + '+r+' 格 · 净宽 '+(n-l-r)+' 格')
  }else f.label('双门对开至少需要 8 格。')
  for(const [i,name] of modes.entries())f.button(name,()=>{
   f.close()
   if(!valid(p,d,pos))return
   try{
    g.double=!!i
    if(g.type===0)g.seconds=quickSeconds(g)
    for(let k=0;k<n;k++)if(owners.has(key(d,point(g,k))))throw Error('与已有门的路径重叠。')
    const e={d,g,row:Array(n).fill(-1)}
    commit(e,layout(g,0),world.getAllPlayers(),true,true)
    const item=register(d,g)
    item.check=true
    try{save(item)}catch(err){remove(item);throw err}
    p.sendMessage('北辰交通 · 已安装。空手点门开关，潜行空手点门设置。')
   }catch(err){error(p,err)}
  })
  f.button('取消',()=>f.close())
  return f.show()
 }
 function connect(p,job,b){
  const {e,output}=job,{g,d}=e,pos=b.location
  if(gates.get(e.id)!==e||g.removing||d.id!==b.dimension.id||dist(pos,g.p)>256**2)throw Error('设备已失效或超出 256 格。')
  if(managed(e))throw Error('请先解除遥控绑定。')
  if(output){
   if(b.typeId!==lever)throw Error('请选择专用输出拉杆。')
   const k=xyz(pos)
   for(const other of gates.values())if(other.d.id===d.id&&((other!==e&&other.g.output===k)||other.g.source?.pos&&xyz(other.g.source.pos)===k))throw Error('拉杆已被占用。')
   if(g.output&&g.output!==k)setOutput(d,g.output,false)
   g.output=k;e.io=0
  }else if(['lds:box','lds:large_box'].includes(b.typeId)){
   g.source={box:controllerAt(b).id}
  }else if([lever,'minecraft:redstone_wire'].includes(b.typeId)){
   for(const other of gates.values())if(other.d.id===d.id&&other.g.output===xyz(pos))throw Error('不能用输出拉杆作为输入。')
   g.source={pos}
  }else throw Error('请选择普通或大型控制箱、拉杆或红石粉。')
  save(e);e.sourceMissing=e.outputMissing=false;schedule(e);e.next=0
  p.sendMessage(output?'已连接全开输出。':g.source.box?'已跟随控制箱 · '+labels[g.channel]:'已连接红石输入。')
 }
 function panel(p,e,pos){
  const {d,g}=e,f=new CustomForm(p,'北辰交通 · '+titles[g.steel?2:g.type])
  const button=(label,fn)=>f.button(label,()=>{
   f.close()
   if(!valid(p,d,pos)||gates.get(e.id)!==e||g.removing||managed(e))return
   try{fn()}catch(err){error(p,err)}
  })
  f.label((g.double?'双门对开':'单门')+' · '+g.n+' 格 · 净宽 '+clearance(g)+' 格 · 开度 '+Math.round(g.progress*100)+'%')
  if(e.stop)f.label('等待重试 · '+e.stop)
  if(!g.source){
   f.label(g.progress!==g.target?'运行中 · 目标 '+Math.round(g.target*100)+'%':g.progress>0&&g.progress<1?'已悬停':'已到位')
   button('全开',()=>manual(e,1))
   button('全关',()=>manual(e,0))
   button('停止',()=>manual(e,g.progress))
   button('半开',()=>manual(e,.5))
   const percent=new ObservableString(String(Math.round(g.target*100)),{clientWritable:true})
   f.textField('目标开度（0–100%）',percent)
   button('执行指定开度',()=>{
    const v=percent.getData().trim()
    if(!/^\d{1,3}$/.test(v)||Number(v)>100)throw Error('请输入 0–100 的整数。')
    manual(e,Number(v)/100)
   })
  }else{
   f.label(g.source.box?'控制箱 · '+labels[g.channel]:'红石输入 · '+xyz(g.source.pos))
   if(!g.source.box)button(g.analog?'红石模拟量 · 切换为开关':'红石开关 · 切换为模拟量',()=>{
    g.analog=!g.analog;save(e);e.sourceMissing=false;schedule(e);e.next=0
    p.sendMessage(g.analog?'红石强度 0–15 对应开度 0–100%。':'通电全开，断电全关。')
   })
  }
  const display=g.steel?()=>1:dropdown(f,'门屏显示',['北京时间与欢迎光临轮播','自定义字幕'],useClock(g)?0:1)
  if(!g.steel)f.label('北京时间含秒，日期含星期。修改下方文字并保存会切换到自定义字幕。')
  const fields=[...g.text,String(g.seconds)].map(v=>new ObservableString(v,{clientWritable:true}))
  g.steel?f.label('单行红色粗体滚动，自动附加北京时间。最多八字，留空熄屏。'):f.label('每行最多四字，输入 \\n 换行，最多两行。留空熄屏。')
  ;['待机与移动','完全开启','全程秒数（2–180）'].forEach((v,i)=>f.textField(v,fields[i]))
  const channel=dropdown(f,'控制箱放行方向',labels,g.channel)
  function settings(){
   const seconds=Number(fields[2].getData())
   if(!Number.isInteger(seconds)||seconds<2||seconds>180)throw Error('请输入 2–180 的整数。')
   const text=fields.slice(0,2).map(v=>v.getData().trim())
   text.forEach(messages)
   const clock=display()===0&&text.every((s,i)=>s===g.text[i])
   Object.assign(g,{text,seconds,clock,channel:channel()});save(e);schedule(e);e.next=e.viewAt=0
  }
  // Validate in the current form. Choosing an endpoint never commits form fields.
  const initial=fields.map(v=>v.getData()),initialChannel=channel(),initialDisplay=display()
  const dirty=()=>fields.some((v,i)=>v.getData()!==initial[i])||channel()!==initialChannel||display()!==initialDisplay
  const configure=(name,fn)=>f.button(name,()=>{
   if(!valid(p,d,pos)||gates.get(e.id)!==e||g.removing){f.close();return}
   try{fn()}catch(err){error(p,err)}
  })
  if(!g.steel&&!useClock(g))configure('一键恢复北京时间与欢迎光临',()=>{
   if(dirty())throw Error('请先保存修改，再恢复北京时间。')
   const previous=g.clock
   g.clock=true
   try{save(e)}catch(err){g.clock=previous;throw err}
   schedule(e);e.next=e.viewAt=0
   f.close()
   p.sendMessage('门屏已恢复北京时间与欢迎光临轮播。原字幕已保留。')
  })
  configure('保存设置',()=>{settings();f.close()})
  if(g.type===0&&g.seconds>quickSeconds(g)){
   const fast=quickSeconds(g)
   configure('一键提速 · 全程 '+fast+' 秒',()=>{
    if(dirty())
     throw Error('有未保存的设置。请先保存设置或恢复原值，再提速。')
    g.seconds=fast
    save(e);schedule(e);e.next=0
    f.close()
    p.sendMessage('北辰交通 · 伸缩门已提速，开关各 '+fast+' 秒。')
   })
  }
  f.label('连接不会保存上方修改。修改后请先保存设置。')
  for(const output of [false,true])configure(output?'连接全开输出拉杆':'连接控制箱或红石输入',()=>{
   if(dirty())
    throw Error('有未保存的设置。请先保存设置或恢复原值，再连接。')
   f.close()
   jobs.set(p.id,{e,output,previous:output?g.output:g.source,until:system.currentTick+2400})
   p.sendMessage('120 秒内空手点选'+(output?'专用输出拉杆。':'控制箱、拉杆或红石粉。')+'选错可重试，潜行空手点门取消并返回设置。')
  })
  if(g.source)button('解除控制源',()=>{delete g.source;delete g.analog;target(e,g.progress);save(e)})
  if(g.output)button('断开输出',()=>{setOutput(d,g.output,false);delete g.output;save(e)})
  button('拆除整门…',()=>{
   const confirm=new CustomForm(p,'北辰交通 · '+('确认拆除整座门？'))
   confirm.button('确认拆除',()=>{confirm.close();if(valid(p,d,pos)&&gates.get(e.id)===e&&!managed(e))remove(e)})
   confirm.button('取消',()=>confirm.close())
   confirm.show().catch(err=>error(p,err))
  })
  return f.show()
 }
 function owner(d,p){return owners.get(key(d,p))??owners.get(key(d,{...p,y:p.y-1}))}
 const heldLevers=new Map()
 // DOOR-01. Tag each click with the selection it saw. The callback may run after the deadline.
 function handleSelection(ev,job){
  const p=ev.player,b=ev.block,d=b.dimension,pos=b.location,id=b.typeId
  const uid=p.id,sneak=p.isSneaking,expired=system.currentTick>job.until
  const allowed=p.hasTag('ldsignal.edit')
  const device=gateBlock(id)||id===lever||id==='minecraft:redstone_wire'||id.startsWith('lds:')
  // After one notice normal terrain use is free. The next device tap still only exits.
  if(expired&&allowed&&job.warned&&!device&&!sneak)return false
  ev.cancel=true
  if(ev.isFirstEvent===false)return true
  system.run(async()=>{
   if(jobs.get(uid)!==job)return
   const e=job.e,g=e.g
   const quit=msg=>{
    jobs.delete(uid)
    if(p.isValid)p.sendMessage(msg)
   }
   if(!p.isValid||!allowed||!p.hasTag('ldsignal.edit'))return quit('选源已取消，请检查编辑权限。')
   if(expired){
    if(device||sneak)return quit('选源已超时，本次点击只退出选源。')
    if(!job.warned)p.sendMessage('选源已超时。下次空手点设备只退出选源，不会开关门。')
    job.warned=true
    return
   }
   if(gates.get(e.id)!==e||g.removing||e.d.id!==d.id||p.dimension.id!==d.id)
    return quit('门已失效或维度变化，选源已取消。')
   if(sneak){
    quit('已取消选源，原连接不变。')
    if(gateBlock(id)&&valid(p,d,pos)&&owner(d,pos)===e&&gateBlock(read(d,pos)?.typeId)){
     try{await panel(p,e,pos)}catch(err){error(p,err)}
    }
    return
   }
   if((job.output?g.output:g.source)!==job.previous)return quit('门的连接已更改，请重新选择。')
   const current=read(d,pos)
   if(!current||current.typeId!==id||!valid(p,d,pos))return p.sendMessage('目标已变化或距离过远，请靠近后重选。')
   try{
    connect(p,job,current)
    jobs.delete(uid)
   }catch(err){error(p,err)}
  })
  return true
 }
 function interact(ev){
  const p=ev.player,b=ev.block,d=b.dimension,pos=b.location,held=ev.itemStack?.typeId
  const type=tools.indexOf(held),sneak=p.isSneaking,job=jobs.get(p.id)
  if(ev.isFirstEvent!==false){
   if(heldLevers.size)heldLevers.delete(p.id)
   if(!held&&job?.e&&b.typeId===lever)heldLevers.set(p.id,key(d,pos))
  }else if(!held&&b.typeId===lever&&heldLevers.get(p.id)===key(d,pos)){
   ev.cancel=true
   return true
  }
  if(!held&&job?.e)return handleSelection(ev,job)
  if(type<0&&(held||!gateBlock(b.typeId)))return false
  ev.cancel=true
  if(ev.isFirstEvent===false)return true
  const top=ev.blockFace==='Up'||ev.face==='Up'
  system.run(async()=>{
   if(!valid(p,d,pos))return
   try{
    if(type>=0){
     if(sneak){jobs.delete(p.id);return p.sendMessage('已取消选点。')}
     if(!top)throw Error('请点击地面上表面。')
     return await install(p,d,pos,type)
    }
    if(jobs.get(p.id)!==job||!gateBlock(d.getBlock(pos)?.typeId))return
    const e=owner(d,pos)
    if(!e||e.g.removing)return
    if(managed(e))throw Error("已绑定交通管制遥控器。")
    if(sneak)return await panel(p,e,pos)
    if(e.g.source)throw Error('本门由控制源联动，潜行点按设置。')
    tap(e)
   }catch(err){error(p,err)}
  })
  return true
 }
 function halt(){
  if(timer!==undefined)system.clearRun(timer)
  timer=undefined
  for(const e of gates.values()){
   for(const v of e.views)clearCaption(v)
   if(e.g.progress!==e.g.target)save(e)
  }
  work.clear();gates.clear();jobs.clear();heldLevers.clear();owners.clear()
 }
 function obstacle(b){
  const e=owner(b.dimension,b.location)
  if(e?.stop&&!e.g.removing){e.next=0;schedule(e)}
 }
 function remote(e,on){
  if(!e||!managed(e)||e.g.source||e.g.removing)throw Error('遥控门不可用')
  target(e,on)
  e.check=undefined;e.next=0;schedule(e)
 }
 return {owner,remote,restore,interact,halt,obstacle,selecting:id=>!!jobs.get(id)?.e,leave:id=>{jobs.delete(id);heldLevers.delete(id)},broken(b){const e=owner(b.dimension,b.location);if(e)remove(e)},gates,update}
}

