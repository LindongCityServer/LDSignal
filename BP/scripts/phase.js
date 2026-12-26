// One column per independently switched channel. Each row ends in 3 s amber + 2 s clearance.
export const legacy='35 GR-GRR-R / 12 RG-RRR-R / 35 RR-RGR-G / 12 RR-RRG-R'
export const standard=(straight,left)=>straight+' GRGGRRRR / '+left+' RGRRRRRR / '+straight+' RRRRGRGG / '+left+' RRRRRGRR'
export const DEFAULT=standard(35,12)
export const channels='ABCDEFGH'
export const kinds=['round','left','through','right','uturn','ped','timer','bike','bike_left','screen','ped_button','tram'].map(k=>'lds:'+k)
export const titles=['圆盘','左转','直行','右转','掉头','行人','读秒','非机动车','左转非机动车','联动提示屏','行人控制钮','有轨电车专用信号灯']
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
