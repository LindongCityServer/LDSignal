// Session-only names. Never retain device values, dimensions or block handles.
const deviceNames=new Set()
let namesReady=false,nameChars=0
function forgetNames(){
 deviceNames.clear();nameChars=0;namesReady=false
}
function rememberName(id,present){
 if(!namesReady||! /^(rg1|bct1|xc2|vb1|lf1|ls1):/.test(id))return
 if(!present){
  if(deviceNames.delete(id))nameChars-=id.length
 }else if(!deviceNames.has(id)){
  if(deviceNames.size>=32768||nameChars+id.length>2097152){forgetNames();return}
  deviceNames.add(id);nameChars+=id.length
 }
}
export function restoreNames(world){
 if(!namesReady){
  const ids=world.getDynamicPropertyIds()
  namesReady=true
  for(const id of ids){
   rememberName(id,true)
   if(!namesReady)return ids
  }
 }
 // Restore may save or delete a record while iterating.
 return Array.from(deviceNames)
}
export function writeName(world,id,value){
 try{world.setDynamicProperty(id,value)}
 catch(err){forgetNames();throw err}
 rememberName(id,value!==undefined)
}
