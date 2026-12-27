// One column per independently switched channel. Each row ends in 3 s amber + 2 s clearance.
export const legacy='35 GR-GRR-R / 12 RG-RRR-R / 35 RR-RGR-G / 12 RR-RRG-R'
export const standard=(straight,left)=>straight+' GRGGRRRR / '+left+' RGRRRRRR / '+straight+' RRRRGRGG / '+left+' RRRRRGRR'
export const DEFAULT=standard(35,12)
export const channels='ABCDEFGH'
export const kinds=['round','left','through','right','uturn','ped','timer','bike','bike_left','screen','ped_button','tram','led_pole','led_arm','led_tile','road_stud','ped_column'].map(k=>'lds:'+k)
export const titles=['圆盘','左转','直行','右转','掉头','行人','读秒','非机动车','左转非机动车','联动提示屏','行人控制钮','有轨电车专用信号灯','LED 信号灯竖杆','LED 信号灯横臂','发光地砖','发光道钉','立柱式行人信号灯']
export function compile(text){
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
export function frame(plan,t,mode,offset,out){
 if(mode!==0){out.fill(mode===1?(t%2?0:320):mode===2?319:0);return}
 let second=(Math.floor(t/2)+offset)%plan.total
 for(const row of plan.rows){
   if(second>=row.green+5){second-=row.green+5;continue}
   const left=row.green-second
   for(let g=0;g<8;g++){
     const mark=row.bits[g],red=row.until[g]-second
     if(mark==='G'&&left>0)out[g]=left<=3&&t%2?321+left:159+left
     else if(mark==='G'&&left>-3)out[g]=327+left
     else if(mark==='-')out[g]=left<=-3?319:0
     else out[g]=red>0&&red<=159?red:319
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
   if(mode===5)period*=4
   else count=2*count
  }
 }
 return {mode,columns,lines,height,reverse,count,period,hold:hold*20,loop,short:horizontal&&rows.every(r=>r.length<=columns)}
}
export function captionFrame(p,index){
 if(p.parts){
  for(const part of p.parts){
   if(index>=part.count){index-=part.count;continue}
   p.atEdge=index===0||index===part.count-1
   const rows=p.mode?captionFrame(part,index):part.lines
   return rows.length===p.height?rows:[rows[0],'']
  }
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
 const first=p.mode===5?n*2:n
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
export const teeTiming='35 RRRRGRGG / 12 RRRRRGRR / 18 RGGRRRRR / 12 RRRGRRRR'
export function rotateTiming(pattern,shape,turns){
 const rows=compile(pattern).rows
 const text=rows.map(({green,bits})=>green+' '+(turns%2?bits.slice(4)+bits.slice(0,4):bits)).join(' / ')
 return {pattern:text,shape:shape>=1&&shape<=4?1+(shape-1+turns)%4:shape}
}
function firstGreen(plan,g){
 let start=0
 for(const row of plan.rows){
  if(row.bits[g]==='G')return start
  start+=row.green+5
 }
 throw Error('所选方向没有直行绿灯，请检查配时。')
}
export function waveOffset(source,local,g,meters,speed){
 if(!Number.isFinite(speed)||speed<1||speed>160||!Number.isFinite(meters)||meters<0||meters>1000000)
  throw Error('速度请填 1–160 km/h，累计距离请填 0–1000000 米。')
 const ref=compile(source.pattern),plan=compile(local)
 if(ref.total!==plan.total)throw Error('周期不同，请先统一周期。')
 const travel=Math.round(meters*3.6/speed)
 const mod=n=>((n%plan.total)+plan.total)%plan.total
 // frame() adds the offset. A later arrival therefore subtracts travel time.
 const start=mod(firstGreen(ref,g)-source.offset+travel)
 return {travel,start,offset:mod(firstGreen(plan,g)-start)}
}
export function timingReport(plan,shape,heads){
 const names=['南北直行','南北左转','南北右转','南北行人','东西直行','东西左转','东西右转','东西行人']
 const risks=[],notes=[],lines=[],used=new Set(),bound=new Set(),faces=new Set(),calls=new Set()
 const missing=[null,0,3,2,1,null][shape]
 let unread=0,t=0
 for(const e of heads){
  if(e.unloaded){unread++;continue}
  const id=e.pole+' 号杆 '+titles[e.kind]+' '+channels[e.group]
  if(e.gone){notes.push(id+' 已缺失');continue}
  const g=e.group,axis=g>>2
  if(e.kind===10){if(e.show)calls.add(g);continue}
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
  for(const [a,b] of [[0,4],[0,1],[4,5],[0,7],[4,3],[1,4],[5,0]]){
   if(both(a,b))risks.push(stage+' '+names[a]+'与'+names[b]+'同时放行')
  }
  for(const [a,b] of [[2,3],[6,7],[1,3],[5,7],[1,7],[5,3]]){
   if(both(a,b)&&bound.has(a)&&bound.has(b))notes.push(stage+' '+names[a]+'请核对'+names[b]+'过街冲突')
  }
  if(!open.length)notes.push(stage+' 没有绿灯')
  lines.push((i+1)+' · '+t+'–'+(t+row.green)+' 秒  '+(open.join('、')||'无放行')+(off.length?'  熄灭 '+off.join(''):''))
  t+=row.green+5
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
