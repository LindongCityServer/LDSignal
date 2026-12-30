// One column per independently switched channel. Each row ends in 3 s amber + 2 s clearance.
export const legacy='35 GR-GRR-R / 12 RG-RRR-R / 35 RR-RGR-G / 12 RR-RRG-R'
export const standard=(straight,left)=>straight+' GRGGRRRR / '+left+' RGRRRRRR / '+straight+' RRRRGRGG / '+left+' RRRRRGRR'
export const DEFAULT=standard(20,8)
export const channels='ABCDEFGH'
export const kinds=['round','left','through','right','uturn','ped','timer','bike','bike_left','screen','ped_button','tram','led_pole','led_arm','led_tile','road_stud','ped_column'].map(k=>'lds:'+k)
export const titles=['圆盘','左转','直行','右转','掉头','行人','读秒','非机动车','左转非机动车','联动提示屏','行人控制钮','有轨电车专用信号灯','LED 信号灯竖杆','LED 信号灯横臂','发光地砖','发光道钉','立柱式行人信号灯']
export function compile(text){
 if(text.startsWith('W1:'))return compileWindows(text)
 if(text.startsWith('S1:'))return simplePlan(JSON.parse(text.slice(3)))
 const rows=text.toUpperCase().split(/[/;；]/).map(token=>{
   const m=/^\s*(\d{1,3})\s+([GR-]{8})\s*$/.exec(token)
   if(!m||+m[1]<4||+m[1]>159)throw Error('每段填 4–159 秒和 8 个灯态，例如 35 GR-GRR-R')
   return {green:+m[1],bits:m[2]}
 })
 if(rows.length>12)throw Error('最多 12 段')
 const total=rows.reduce((n,row)=>n+row.green+5,0)
 for(let i=0;i<rows.length;i++){
   const row=rows[i]
   row.until=[]
   for(let g=0;g<8;g++){
     let wait=row.green+5
     for(let j=1;j<rows.length;j++){
       const next=rows[(i+j)%rows.length]
       if(next.bits[g]!=='R')break
       wait+=next.green+5
     }
     row.until.push(wait===total&&row.bits[g]==='R'?0:wait)
   }
 }
 return {rows,total}
}
// Frames: 0 black, 1..159 red, 160..318 green, 319 red blank,
// 320 amber, 321 green blank, 322..324 green blink gap with digits.
export function frame(plan,t,mode,offset,out,longRed){
 if(mode!==0){out.fill(mode===1?(t%2?0:320):mode===2?319:0);return}
 if(plan.slots)return windowFrame(plan,t,offset,out,{},undefined,longRed)
 if(plan.simple)return simpleFrame(plan,t,offset,out,longRed)
 let second=(Math.floor(t/2)+offset)%plan.total
 for(const row of plan.rows){
   if(second>=row.green+5){second-=row.green+5;continue}
   const left=row.green-second
   for(let g=0;g<8;g++){
     const mark=row.bits[g],red=row.until[g]-second
     if(mark==='G'&&left>0)out[g]=left<=3&&t%2?321+left:159+left
     else if(mark==='G'&&left>-3)out[g]=327+left
     else if(mark==='-')out[g]=left<=-3?319:0
     else out[g]=redCode(red,longRed,g)
   }
   return
 }
}
// 325..327 carry the independent amber countdown. Integrated lenses show amber only.
export function visual(code,kind,show,t=0,single=false,group=0){
 if(kind===11){
   if(!show||!code)return 0
   if(code===320||code>=325)return 2
   if(code<=159||code===319)return 1
   return group%4===1?4:group%4===2?5:3
 }
 if(kind===9)return !show||!code?0:code===320||code>=325?2:code<=159||code===319?1:3
 if(code>=325)return kind===6?(show?code:0):kind===5?1:320
 if(single&&(code>=10&&code<=159||code>=169&&code<=318))show=false
 if(kind===5){
   if(code===0||code>321)return 0
   if(!show&&(code>=160&&code<=318||code===321))return 2
   if(code>=160&&code<=318)return 2+(code<=162?(162-code)%2:t%2)
   return code===321?2+t%2:1
 }
 if(kind===6)return !show?0:code>321?159+code-321:code>=319?0:code
 if(show||code===0)return code
 if(code<=159)return 319
 if(code<=318)return 321
 return code>321?0:code
}
export function states(code){
 if(code>=319)return [0,code-318,10]
 const n=code>159?code-159:code
 return [code>159?1:0,Math.floor(n/10),n%10]
}


// Four movements, each with green, blink gap and amber. 0/1/2 = red/off/amber.
export function solarPhase(arr){
 for(let i=0;i<4;i++){
  const code=arr[(i>>1)*4+(i&1)]
  const base=3+3*i
  if(code>=160&&code<=318)return base
  if(code>=322&&code<=324)return base+1
  if(code>=325)return base+2
 }
 return 0
}

// Screen playback uses fixed anchors. Index Unicode code points, never UTF-16 halves.
export function captionPlan(message,[mode,speed,hold,loop],columns=6){
 const step=[15,10,5][speed]
 const rows=message.split('\n',2).map(s=>Array.from(s))
 const horizontal=mode<=2,reverse=mode===2||mode===4
 let count,height,period=step,lines=[]
 if(horizontal){
  const width=Math.max(...rows.map(r=>r.length))
  height=rows.length
  count=width>columns?width-columns+1:columns
  for(const row of rows){
   if(width<=columns){
    const pad=Array(columns-1).fill(' ')
    lines.push(reverse?[...row,...Array(columns-row.length).fill(' '),...pad]:[...pad,...row])
   }
   else lines.push(row)
  }
 }else{
  for(const row of rows)for(let i=0;i<row.length;i+=columns)lines.push(row.slice(i,i+columns).join(''))
  height=Math.min(lines.length,2)
  if(mode<=4){
   if(lines.length<=2){
    if(lines.length===1)lines=['',lines[0],'']
    else if(reverse)lines.push('')
    else lines.unshift('')
    height=2
   }
   count=lines.length-1
   period*=2
  }else{
   count=Math.ceil(lines.length/2)
   if(mode===5){height=1;count=lines.length;period*=4}
   else count=2*count
  }
 }
 return {mode,columns,lines,height,reverse,count,period,hold:hold*20,loop,short:horizontal&&rows.every(r=>r.length<=columns)}
}
export function captionFrame(p,index){
 if(p.parts){
  for(const part of p.parts){
   if(index>=part.count){index-=part.count;continue}
   p.atEdge=index===0||index===(part.pauseAt??part.count-1)
   const rows=p.mode?captionFrame(part,index):part.lines
   return rows.length===p.height?rows:[rows[0],'']
  }
 }
 if(p.windows){
  const [start,end]=p.windows[p.reverse?p.count-1-index:index]
  return [p.tapeChars.slice(start,end).join('')]
 }
 if(p.tape){
  const start=p.reverse?(p.pauseAt-index+p.count)%p.count:index
  if(p.mode<=2)return p.tape.map(row=>row.slice(start,start+p.columns).join(''))
  return [p.tape[start],p.tape[(start+1)%p.count]]
 }
 const n=p.reverse?p.count-1-index:index
 if(p.mode<=2)return p.lines.map(row=>{
  const start=p.short?n:Math.max(0,Math.min(n,row.length-p.columns))
  return row.slice(start,start+p.columns).join('')
 })
 if(p.mode===6&&n%2)return Array(p.height).fill('')
 const first=n
 return p.height===1?[p.lines[first]??'']:[p.lines[first]??'',p.lines[first+1]??'']
}


// 0 = legacy, 1 = red + green, 2/3/4 = red/green/amber only.
export function timerValue(code,show,single,filter=0){
 const value=visual(code,6,show,0,single)
 if(!filter||!value)return value
 const color=value>=325?4:value>159?3:2
 return filter===color||filter===1&&color!==4?value:0
}
// Encode a pedestrian aspect and its numerical window in one cached value.
export function columnValue(code,t,show,single=false){
 if(!code||code===320)return 0
 const green=code>=160&&code<=318||code>=321&&code<=324
 const aspect=!green?1:code>=322?4:2+t%2
 const seconds=!show?0:code<=159?code:code<=318?code-159:code>=322&&code<=324?code-321:0
 return aspect*160+(single&&seconds>9?0:seconds)
}

// A cyclic tape keeps the whole VMS viewport centred as the tail wraps.
export function boardPlan(message,options,cols){
 const p=captionPlan(message,options,cols)
 if(!p.loop||p.mode>4)return p
 const lines=message.split('\n',2).map(s=>Array.from(s))
 if(p.mode<=2){
  const width=Math.max(cols,...lines.map(row=>row.length))
  p.count=width+2
  p.pauseAt=width-cols
  p.tape=lines.map(row=>{
   const line=row.concat(Array(p.count-row.length).fill(' '))
   return line.concat(line.slice(0,cols))
  })
 }else{
  const rows=[]
  for(const line of lines)for(let i=0;i<line.length;i+=cols)rows.push(line.slice(i,i+cols).join(''))
  p.pauseAt=Math.max(0,rows.length-2)
  p.tape=rows.concat('');p.count=p.tape.length
 }
 return p
}

// Editor-only helpers. The live phase loop still uses compile() and frame().
export const junctions=['十字路口','丁字 · 北侧无路','丁字 · 东侧无路','丁字 · 南侧无路','丁字 · 西侧无路','自定义']
export const teeTiming='20 RRRRGRGG / 8 RRRRRGRR / 18 RGGRRRRR / 12 RRRGRRRR'
export function rotateTiming(pattern,shape,turns){
 const plan=compile(pattern),rows=plan.rows
 if(plan.slots)return {pattern:turns%2?pattern.replace(/[A-H]/g,x=>channels[(channels.indexOf(x)+4)%8]):pattern,shape:shape>=1&&shape<=4?1+(shape-1+turns)%4:shape}
 if(plan.simple){
  const v=plan.simple.slice()
  if(turns%2){
   v[1]=1-v[1];v.splice(2,8,...v.slice(6,10),...v.slice(2,6))
   for(let i=17;i<v.length;i++)v[i]^=4
  }
  return {pattern:'S1:'+JSON.stringify(v),shape:shape>=1&&shape<=4?1+(shape-1+turns)%4:shape}
 }
 const text=rows.map(({green,bits})=>green+' '+(turns%2?bits.slice(4)+bits.slice(0,4):bits)).join(' / ')
 return {pattern:text,shape:shape>=1&&shape<=4?1+(shape-1+turns)%4:shape}
}
function firstGreen(plan,g){
 let start=0
 for(const row of plan.rows){
  if(row.bits[g]==='G')return start+(row.windows?.[g]?.start??0)
  start+=row.span??(row.green+5)
 }
 throw Error('所选方向没有直行绿灯，请检查配时。')
}
export function waveOffset(source,local,g,meters,speed){
 if(!Number.isFinite(speed)||speed<1||speed>160||!Number.isFinite(meters)||meters<0||meters>1000000)
  throw Error('速度请填 1–160 km/h，累计距离请填 0–1000000 米。')
 const ref=compile(source.pattern),plan=compile(local)
 if(ref.slots?.length>1||plan.slots?.length>1)throw Error('分时方案没有统一周期，请先使用单时段。')
 if(ref.smart||plan.smart)throw Error('感应过街没有固定周期，请先关闭按键申请。')
 if(ref.total!==plan.total)throw Error('周期不同，请先统一周期。')
 const travel=Math.round(meters*3.6/speed)
 const mod=n=>((n%plan.total)+plan.total)%plan.total
 // frame() adds the offset. A later arrival therefore subtracts travel time.
 const start=mod(firstGreen(ref,g)-source.offset+travel)
 return {travel,start,offset:mod(firstGreen(plan,g)-start)}
}
export function timingReport(plan,shape,heads){
 if(plan.slots){
  const result={lines:[],risks:[],notes:[]}
  for(const slot of plan.slots){
   const report=timingReport(slot,shape,heads),time=String(Math.floor(slot.minute/60)).padStart(2,'0')+':'+String(slot.minute%60).padStart(2,'0')
   result.lines.push(time+' 起 · 周期 '+slot.total+' 秒',...report.lines)
   for(const k of ['risks','notes'])result[k].push(...report[k].map(x=>time+' '+x))
  }
  return result
 }
 const names=['南北直行','南北左转','南北右转','南北行人','东西直行','东西左转','东西右转','东西行人']
 const risks=[],notes=[],lines=[],used=new Set(),bound=new Set(),faces=new Set(),calls=new Set()
 const missing=[null,0,3,2,1,null][shape]
 let unread=0,t=0
 for(const e of heads){
  if(e.unloaded){unread++;continue}
  const id=e.pole+' 号杆 '+titles[e.kind]+' '+channels[e.group]
  if(e.gone){notes.push(id+' 已缺失');continue}
  const g=e.group,axis=g>>2
  if(e.kind===10){if(e.show&&(!plan.simple||plan.smart&&plan.walk===g))calls.add(g);continue}
  if(![0,1,2,3,4,5,7,8,11,16].includes(e.kind))continue
  bound.add(g)
  if(e.face>=0){
   if(e.face%2!==axis)notes.push(id+' 朝向与通道轴线不符')
   if(e.kind<=4){
    if(e.face===missing)notes.push(id+' 朝向无路一侧')
    faces.add(e.face)
   }
  }
  const position=[0,1,0,2,1,3,null,0,1,null,null,null,null,null,null,null,3][e.kind]
  if(position!=null&&position!==g%4)notes.push(id+' 灯型与通道不符')
 }
 for(const [i,row] of plan.rows.entries()){
  const open=[],off=[]
  for(let j=0;j<8;j++){
   if(row.bits[j]==='G'){
    used.add(j)
    open.push(names[j]+(calls.has(j)?'（按需）':''))
   }else if(row.bits[j]==='-')off.push(channels[j])
  }
  const both=(a,b)=>row.bits[a]==='G'&&row.bits[b]==='G'
  const stage='第 '+(i+1)+' 段'
  for(const [a,b] of conflicts){
   if(!both(a,b))continue
   if(row.windows){
    const x=row.windows[a],y=row.windows[b]
    if(x.end+x.amber+2<=y.start||y.end+y.amber+2<=x.start)continue
   }
   const msg=stage+' '+names[a]+'与'+names[b]
   if(!row.windows&&(a===2&&b===3||a===6&&b===7)){
    if(bound.has(a)&&bound.has(b))risks.push(msg+'存在交叉冲突')
    else notes.push(msg+'请核对实际灯组')
   }else risks.push(msg+(row.windows?'放行重叠或清空不足':'同时放行'))
  }
  if(row.windows)lines.push(stage+' · '+row.windows.map((w,g)=>w?names[g]+' '+(t+w.start)+'–'+(t+w.end)+' 秒':'').filter(Boolean).join('、'))
  else {
  if(!open.length)notes.push(stage+' 没有绿灯')
  lines.push((i+1)+' · '+t+'–'+(t+row.green)+' 秒  '+(open.join('、')||'无放行')+(off.length?'  熄灭 '+off.join(''):''))
  }
  t+=row.span??(row.green+5)
 }
 if(shape!==5){
  const gaps=['北','西','南','东'].filter((_,i)=>i!==missing&&!faces.has(i))
  if(gaps.length)notes.push(gaps.join('、')+'侧未识别到机动车灯头')
 }
 const absent=[...used].filter(g=>!bound.has(g))
 if(absent.length)notes.push('放行但未见灯头：'+absent.map(g=>names[g]).join('、'))
 for(const g of bound)if(!used.has(g))notes.push(names[g]+'已绑灯，但没有绿灯')
 for(const g of calls)if(!heads.some(e=>!e.gone&&!e.unloaded&&[5,16].includes(e.kind)&&e.group===g))notes.push(names[g]+'按钮缺少对应行人灯')
 if(unread)notes.push(unread+' 台未加载，结果可能不完整')
 return {lines,risks,notes:[...new Set(notes)]}
}

// S1 is opt-in. Durations are seconds, state deadlines use the existing half-second clock.
// [layout, vehicle axis, 8 green durations (0=off), amber, clearance, blink,
// minimum drive, preparation, cooldown, flags: demand/early/marker/sound/ETA/periodic fallback/paired straight and left]
export function simplePlan(v){
 if(!Array.isArray(v)||![17,25].includes(v.length)||!v.every(Number.isInteger))throw Error('请填写整数秒数。')
 const [kind,axis]=v,[yellow,red,blink,min,prep,cool,flags]=v.slice(10)
 const times=v.slice(2,10),car=axis*4,walk=7-car,smart=!!(flags&1)
 const paired=flags===64
 if(kind<0||kind>5||axis<0||axis>1||flags<0||flags>64||paired&&(kind===0||kind===5))throw Error('请重新选择路口类型。')
 if(yellow<1||yellow>3||red<1||red>10||blink<0||blink>3)throw Error('黄灯填 1–3 秒，全红填 1–10 秒，绿闪填 0–3 秒。')
 if(times.some(n=>n!==0&&(n<4||n>159))||!times.some(Boolean))throw Error('请至少启用一组灯，绿灯填 4–159 秒。')
 if(kind===0&&(!times[car]||!times[walk]||times.filter(Boolean).length!==2))throw Error('人行横道需要一组机动车灯和一组横穿道路的行人灯。')
 if(smart&&(kind!==0||min<4||min>times[car]||prep<1||prep>60||cool<0||cool>159))throw Error('最短绿灯须在 4 秒与机动车绿灯之间，准备时间填 1–60 秒，再次申请间隔填 0–159 秒。')
 const rows=[]
 // Keep independent durations in the serialized plan for switching back.
 if(paired){
  if(times[1]&&!times[0]||times[5]&&!times[4])throw Error('直左同时放行需要开启同方向的直行灯。')
  if(!times[1]&&!times[5])throw Error('请开启至少一组左转灯，或关闭直左同时放行。')
 }
 // The optional tail is a full permutation. Validate before constructing countdowns.
 const custom=v.length===25?v.slice(17):null
 if(custom&&(kind===0||new Set(custom).size!==8||custom.some(g=>g<0||g>7)))throw Error('放行阶段顺序无效，请重新设置。')
 for(const g of custom??(kind===0?[car,walk]:[0,1,2,3,4,5,6,7])){
  if(!times[g]||paired&&g%4===1)continue
  const pair=paired&&g%4===0&&!!times[g+1]
  const amber=g%4===3?0:yellow
  rows.push({g,pair,green:times[g],amber,span:times[g]+amber+red,bits:'R'.repeat(g)+(pair?'GG':'G')+'R'.repeat(7-g-Number(pair))})
 }
 const total=rows.reduce((a,b)=>a+b.span,0)
 for(let i=0;i<rows.length;i++){
  const row=rows[i]
  row.until=times.map((n,g)=>{
   if(!n||row.bits[g]==='G')return 0
   let wait=row.span
   for(let j=1;rows[(i+j)%rows.length].bits[g]!=='G';j++)wait+=rows[(i+j)%rows.length].span
   return wait
  })
 }
 return {rows,total,simple:v,smart,fallback:smart&&!!(flags&32),car,walk,flags,min,prep,cool,red,yellow,blink}
}
function lamp(left,t,blink){
 return left<=blink&&t%2?321+left:left+159
}
// Preserve the legacy aspect code. The caller clears its optional scratch buffer per frame.
function redCode(n,longRed,g){
 if(n>159&&Number.isFinite(n)&&longRed)longRed[g]=n
 return n>0&&n<=159?n:319
}
export function simpleFrame(plan,t,offset,out,longRed){
 let sec=(Math.floor(t/2)+offset)%plan.total
 for(const row of plan.rows){
  if(sec>=row.span){sec-=row.span;continue}
  const left=row.green-sec
  for(let g=0;g<8;g++)out[g]=redCode(row.until[g]-sec,longRed,g)
  out[row.g]=left>0?lamp(left,t,plan.blink):left>-row.amber?324+row.amber+left:redCode(plan.total-sec,longRed,row.g)
  if(row.pair){
   out[row.g+1]=out[row.g]
   if(longRed)longRed[row.g+1]=longRed[row.g]
  }
  return left<=plan.blink||left<=1||sec===row.green+row.amber-1||sec===row.span-1
 }
}
export function driveDelay(plan,elapsed){
 return Math.max(plan.prep,((plan.flags&2)?plan.min:plan.rows[0].green)-elapsed)
}
export function demandFrame(plan,a,t,out,longRed){
 // Stage 0 drive, 1 amber, 2 clearance, 3 walk, 4 clearance.
 const now=Math.floor(t/2)
 while(now>=a.end){
  a.start=a.end
  a.step=(a.step+1)%5
  if(a.step===0){
   a.ready=a.start+(a.initial?0:plan.cool);a.initial=false
   a.requested=a.queued!==undefined
   a.end=a.queued??(plan.fallback?a.start+plan.rows[0].green:Infinity)
   a.queued=undefined
  }else a.end=a.start+(a.step===1?plan.yellow:a.step===3?plan.rows[1].green:plan.red)
 }
 const left=a.end-now
 out.fill(319)
 if(a.step===0){
  out[plan.car]=left===Infinity?321:lamp(left,t,plan.blink)
  if(left!==Infinity)out[plan.walk]=redCode(left+plan.yellow+plan.red,longRed,plan.walk)
 }else if(a.step===1){
  out[plan.car]=324+left
  out[plan.walk]=redCode(left+plan.red,longRed,plan.walk)
 }else if(a.step===2){
  out[plan.walk]=redCode(left)
  out[plan.car]=redCode(left+plan.rows[1].green+plan.red,longRed,plan.car)
 }else if(a.step===3){
  out[plan.walk]=lamp(left,t,plan.blink)
  out[plan.car]=redCode(left+plan.red,longRed,plan.car)
 }else{
  out[plan.car]=redCode(left)
  const end=a.queued??(plan.fallback?a.end+plan.rows[0].green:Infinity)
  out[plan.walk]=redCode(end-now+plan.yellow+plan.red,longRed,plan.walk)
 }
 return left<=Math.max(1,plan.blink)
}

// One fixed scale per screen. Build the horizontal window limits only when the
// message changes. Values are approximate Minecraft advances in CJK cells.
export function marqueePlan(pages,mode,speed,hold,loop,w,h,full,glyphs){
 const width=Math.min(64,Math.max(full?1:2,3.91*w/(3.55*h)))
 const parts=[]
 for(const page of pages)for(const line of page){
  const chars=Array.from(line)
  if(!chars.length)continue
  const continuous=loop&&!full&&pages.length===1
  const tape=continuous?[...chars,' ',' ',...chars]:chars
  const widths=tape.map(token=>{
   const glyph=glyphs?.get(token),ch=glyph?.ch??token
   const advance=/[ ilI.,:;!|']/.test(ch)?.42:/[0-9A-Za-z+\-_/()]/.test(ch)?.66:1
   return advance+(glyph?.style[1]==='l'?.08:0)
  })
  const windows=[]
  let end=0,used=0
  for(let start=0;start<chars.length;start++){
   while(end<chars.length&&end-start<64&&(end===start||used+widths[end]<=width+1e-8))used+=widths[end++]
   windows.push([start,end])
   if(end===chars.length)break
   used-=widths[start]
  }
  if(continuous){
   const last=windows.length-1
   // Complete one lap, including the separator. Start reverse playback on
   // the last complete window so the end of the sentence is visible first.
   for(let start=last+1;start<chars.length+2;start++){
    used-=widths[start-1]
    while(end<tape.length&&end-start<Math.min(64,chars.length+2)&&(end===start||used+widths[end]<=width+1e-8))used+=widths[end++]
    windows.push([start,end])
   }
   if(mode===2)windows.push(...windows.splice(0,last+1))
   parts.push({tapeChars:tape,windows,count:windows.length,reverse:mode===2,pauseAt:last})
   continue
  }
  parts.push({tapeChars:tape,windows,count:windows.length,reverse:mode===2})
 }
 if(!parts.length)return null
 return {parts,height:1,width,period:[15,10,5][speed],hold:hold*20,loop,mode,count:parts.reduce((n,p)=>n+p.count,0)}
}

// VMS 1.8. No location or player data in the road feed.
export const roadLevels=['暂无数据','畅通','缓行','拥堵','严重拥堵','封闭']
export const boardTypes=['车道控制','路况列表','方向信号图','目的地时间','绕行推荐','信号倒计时','绿波建议','公交专用道','天气限速','自定义分区','固定或滚动文字','逐行翻页','限速＋提示','事件提示','国标车道指示牌','可变车道']
export const laneMarks=['↓ 通行','× 关闭','↙ 向左','↘ 向右','↓ 谨慎','BUS 公交','空白','禁止驶入（红底白横杠）','禁止驶入（黑底红圈红横杠）']
export const incidents=['正常','交通管制','道路封闭','前方事故','前方施工','大型活动','行人过街','夜间提示']
export function cleanLabel(s,max=24){
 if(typeof s!=='string'||s.length>max||/[§\x00-\x1f]/.test(s))throw Error('文字请控制在 '+max+' 字内，不含格式符。')
 return s.trim()
}
export function roadData(r){
 const id=cleanLabel(r.id,16)
 if(!id||!Number.isInteger(r.level)||!roadLevels[r.level]||!Number.isInteger(r.minutes)||r.minutes<0||r.minutes>999||!Number.isInteger(r.meters)||r.meters<0||r.meters>99999)throw Error('请检查道路名、路况、分钟和米数。')
 return {id,level:r.level,minutes:r.minutes,meters:r.meters}
}
export function clockMinute(s){
 if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(s))throw Error('时间请用 07:00 这样的格式。')
 return Number(s.slice(0,2))*60+Number(s.slice(3))
}
export function timeRanges(s){
 if(!s)return []
 const parts=s.split(/[,，]/)
 if(parts.length>4)throw Error('最多 4 个时间段。')
 return parts.map(pair=>{
  const times=pair.trim().split('-').map(clockMinute)
  if(times.length!==2||times[0]===times[1])throw Error('请填写不同的开始和结束时间。')
  return times
 })
}
export function timeOn(ranges,minute,day,weekdays=false){
 const ok=d=>!weekdays||d>=1&&d<=5
 return ranges.length?ranges.some(([a,b])=>a<b?ok(day)&&minute>=a&&minute<b:minute>=a?ok(day):minute<b&&ok((day+6)%7)):ok(day)
}
export function routeAdvice(roads){
 let best
 for(const r of roads)if(r.level>0&&r.level<5&&r.minutes&&(!best||r.minutes<best.minutes))best=r
 return best?'建议走'+best.id+'　约'+best.minutes+'分钟':'暂无可用路线'
}
export function signalLabel(c,g){
 if(!c?.frames)return '信号不可用'
 const n=c.frames[g],aspect=visual(n,9,true)
 if(!aspect)return '信号不可用'
 const sec=n<=159?n:n>=160&&n<=318?n-159:n>=322&&n<=324?n-321:n>=325?n-324:n===319?c.longRed?.[g]:0
 const waiting=c.call&&(c.call.mask&(1<<g))&&!(c.call.walk&(1<<g))
 return waiting?'行人等待':['','前方红灯','前方黄灯','前方绿灯'][aspect]+(sec&&!c.mode?' '+sec+'秒':'')
}

// Keep the playback engine in visible characters. Only the draw boundary emits § codes.
// A private token stands for one styled code point, never for a particular position.
export function styledRows(pairs,rules){
 if(!rules?.length)return
 const glyphs=new Map(),tokens=new Map(),source=pairs.flat().join('\n')
 let next=0xe000
 function encode(line){
  const marks=[]
  for(const {word,which,color,bold} of rules){
   if(!word||!Number.isInteger(color)||color<0||color>6)continue
   let at=0,n=0
   while((at=line.indexOf(word,at))!==-1){
    n++
    if(!which||n===which){
     const code=String(color)+(bold?'l':'')
     for(let j=at;j<at+word.length;j++)marks[j]=code
    }
    at+=word.length
   }
  }
  if(!marks.length)return line
  let out='',i=0
  for(const ch of line){
   const style=marks[i];i+=ch.length
   if(!style){out+=ch;continue}
   const key=style+':'+ch
   let token=tokens.get(key)
   if(!token){
    while(source.includes(String.fromCharCode(next)))next++
    token=String.fromCharCode(next++)
    tokens.set(key,token)
    glyphs.set(token,{ch,style})
   }
   out+=token
  }
  return out
 }
 const pages=pairs.map(pair=>pair.map(encode))
 if(!glyphs.size)return
 function paint(line,base){
  let previous='',out=''
  for(const ch of line){
   const glyph=glyphs.get(ch),style=glyph?.style??''
   if(style!==previous){
    out+='§r'+(Number(style[0])?'§'+'ceafb6'[Number(style[0])-1]:base)+(style[1]==='l'?'§l':'')
    previous=style
   }
   out+=glyph?.ch??ch
  }
  return out+(previous?'§r':'')
 }
 return {pages,paint,glyphs}
}

// W1 uses half-open green windows in seconds, relative to each stage.
const conflicts=[[0,4],[0,1],[4,5],[0,7],[4,3],[1,4],[5,0],[1,5],[1,6],[5,2],[0,6],[4,2],
 [2,3],[6,7],[2,7],[6,3],[1,3],[5,7],[1,7],[5,3]]
export function windowPreset(shape=0,major=-1,daily=false){
 const axis=(base,n,l)=>{
  const [a,b,c,d]=channels.slice(base,base+4)
  return [a+'0-'+n+' '+d+'0-'+(n-10)+' '+c+(n-8)+'-'+n,b+'0-'+l]
 }
 function make(time,x,y,l){
  const ns=axis(0,x,l),ew=axis(4,y,l)
  const rows=shape===1||shape===3?[...ew,'B0-12 C0-12','D0-14']:
    shape===2||shape===4?[...ns,'F0-12 G0-12','H0-14']:[...ns,...ew]
  return time+'='+rows.join('/')
 }
 const peak=(time,n)=>make(time,major===1?24:n,major===0?24:n,12)
 return 'W1:'+(daily?[peak('07:00',40),peak('09:00',28),peak('17:00',36),make('19:00',22,22,6)].join(';'):peak('00:00',major<0?28:38))
}
function compileWindows(text){
 if(text.length>2200)throw Error('分时方案过长。')
 const slots=text.slice(3).split(';').map(token=>{
  const pair=token.split('=')
  if(pair.length!==2||!pair[1].trim())throw Error('请填写时刻和放行方案。')
  const minute=clockMinute(pair[0]),rows=pair[1].split('/').map((part,i)=>{
   const windows=Array(8).fill(null)
   let green=0,span=0
   for(const item of part.trim().split(/\s+/)){
    const m=/^([A-H])(\d{1,3})-(\d{1,3})$/.exec(item)
    if(!m)throw Error('第 '+(i+1)+' 段格式应为 A0-28 D0-18 C20-28。')
    const g=channels.indexOf(m[1]),start=+m[2],end=+m[3],amber=g%4===3?0:3
    if(windows[g]||end>159||end-start<4)throw Error(item+' 每段每组只填一次，至少 4 秒，结束不超过 159 秒。')
    windows[g]={start,end,amber}
    green=Math.max(green,end);span=Math.max(span,end+amber+2)
   }
   return {windows,green,span,bits:windows.map(w=>w?'G':'R').join('')}
  })
  if(rows.length>12)throw Error('每个时段最多 12 个相位。')
  let total=0
  const starts=Array.from({length:8},()=>[])
  for(const row of rows){
   row.at=total
   row.windows.forEach((w,g)=>{if(w)starts[g].push(total+w.start)})
   total+=row.span
  }
  return {minute,rows,total,starts}
 }).sort((a,b)=>a.minute-b.minute)
 if(slots.length>4||slots.some((s,i)=>i&&s.minute===slots[i-1].minute))throw Error('最多 4 个时段，起始时刻不能重复。')
 return {slots,rows:slots[0].rows,total:slots[0].total}
}
export function windowFrame(plan,t,offset,out,state={},minute=Math.floor(Date.now()/60000+480)%1440,longRed){
 const now=Math.floor(t/2)
 let target=plan.slots[plan.slots.length-1]
 for(const slot of plan.slots)if(slot.minute<=minute)target=slot
 if(state.owner!==plan||state.offset!==offset||now<state.start){
  state.owner=plan;state.offset=offset;state.slot=target
  state.start=now-(now+offset)%target.total
 }
 if(now>=state.start+state.slot.total){
  state.start+=state.slot.total;state.slot=target
  state.start+=Math.floor((now-state.start)/target.total)*target.total
 }
 const slot=state.slot,sec=now-state.start,row=slot.rows.find(r=>sec<r.at+r.span),local=sec-row.at
 let urgent=sec===slot.total-1
 for(let g=0;g<8;g++){
  const w=row.windows[g]
  if(w&&local>=w.start&&local<w.end+w.amber){
   const n=w.end-local
   out[g]=n>0?lamp(n,t,3):324+w.amber+n
   if(n<=3)urgent=true
  }else{
   const list=slot.starts[g],first=target.starts[g][0]
   const next=list.find(n=>n>sec)??(first===undefined?Infinity:first+slot.total)
   out[g]=redCode(next-sec,longRed,g)
   if(next-sec===1)urgent=true
  }
 }
 return urgent
}
