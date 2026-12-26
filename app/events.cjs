'use strict'
const fs=require('node:fs'),path=require('node:path')
// Preserve a bounded header across writes. A turn only fires after its terminating newline.
function watchTasks(root,emit,failed){
 const start=Date.now(), offsets=new Map(),pending=new Map(),errors=new Map(),seen=new Set()
 const prefix=/^\{"timestamp":"([^"]+)",(?:"ordinal":\d+,)?"type":"event_msg","payload":\{"type":"(task_started|task_complete|turn_aborted)"/
 const buf=Buffer.allocUnsafe(256*1024)
 let stopped=false
 function accept(header,state,name){
  const m=prefix.exec(header)
  if(!m||!(Date.parse(m[1])>=start))return
  const id=state.turn
  const rootId=state.rootTurn
  if(!id||rootId&&rootId!==id&&!state.standalone)return
  const key=id+':'+m[2]
  if(seen.has(key))return
  seen.add(key);if(seen.size>1024)seen.delete(seen.values().next().value)
  emit(m[2],id,name.slice(-42,-6))
 }
 function consume(data,state,name){
  let i=0
  while(i<data.length){
   const nl=data.indexOf(10,i),end=nl<0?data.length:nl
   if(state.header.length<4096)state.header+=data.toString('latin1',i,Math.min(end,i+4096-state.header.length))
   if(prefix.test(state.header)){
    // Scan bounded chunks with overlap so field order and large reply bodies do not matter.
    const part=(state.tail||'')+data.toString('latin1',i,end)
    state.turn||=/"turn_id":"([a-zA-Z0-9-]+)"/.exec(part)?.[1]
    state.rootTurn||=/"root_turn_id":"([a-zA-Z0-9-]+)"/.exec(part)?.[1]
    state.tail=part.slice(-192)
   }
   if(nl<0)return
   accept(state.header,state,name)
   state.header=state.turn=state.rootTurn=state.tail='';i=nl+1
  }
 }
 function queue(name,delay=120){
  if(stopped||pending.has(name))return
  pending.set(name,setTimeout(()=>inspect(name),delay))
 }
 function inspect(name){
  pending.delete(name)
  if(stopped)return
  const file=path.join(root,name)
  let fd
  try{
   const stat=fs.lstatSync(file)
   if(!stat.isFile()||stat.isSymbolicLink())return
   if(offsets.size>1024)offsets.delete(offsets.keys().next().value)
   let state=offsets.get(file)
   if(state?.ino!==stat.ino||state.offset>stat.size)state=null
   if(state?.ignore||state?.offset===stat.size)return
   fd=fs.openSync(file,'r')
   if(!state){
    const ignore=()=>offsets.set(file,{ino:stat.ino,offset:stat.size,ignore:true})
    let meta='',offset=0,complete=false
    while(offset<Math.min(stat.size,4194304)){
     const n=fs.readSync(fd,buf,0,Math.min(offset?buf.length:4096,stat.size-offset,4194304-offset),offset)
     if(!n)return
     const nl=buf.subarray(0,n).indexOf(10)
     meta+=buf.toString('latin1',0,nl<0?n:nl)
     if(nl>=0){complete=true;break}
     offset+=n
     if(offset>=4194304){ignore();return}
     if(offset>=stat.size)return
    }
    let m
    if(!complete)return
    try{m=JSON.parse(meta)}catch{ignore();return}
    const entry=m?.payload
    if(m?.type!=='session_meta'||entry?.originator!=='Codex Desktop'||entry.source?.subagent||entry.subagent){
     offsets.set(file,{ino:stat.ino,offset:stat.size,ignore:true})
     return
    }
    const standalone=entry.source==='vscode'&&entry.thread_source==='agent_created_thread'
    // A file first noticed after an append can have an arbitrarily large batch of new events.
    // Walk back to a known pre-launch record in small slices, yielding between reads.
    state={ino:stat.ino,standalone,header:'',back:stat.size,offset:0}
    offsets.set(file,state)
   }
   if(state.back){
    const pos=Math.max(0,state.back-buf.length)
    const n=fs.readSync(fd,buf,0,state.back-pos,pos)
    if(!n)return
    const data=buf.toString('latin1',0,n)
    const stamp=/(?:^|\n)\{"timestamp":"([^"]+)"/g
    let m
    while((m=stamp.exec(data))){
     if(Date.parse(m[1])<start){state.back=0;state.offset=pos+m.index;break}
    }
    if(state.back)state.back=pos
    if(state.back){queue(name,0);return}
   }
   const count=fs.readSync(fd,buf,0,Math.min(buf.length,stat.size-state.offset),state.offset)
   if(!count)return
   errors.delete(name)
   consume(buf.subarray(0,count),state,name)
   state.offset+=count
   if(state.offset<stat.size)queue(name,0)
  }catch(e){
   // One unreadable session must not drop unrelated tasks or the directory watcher.
   if(e.code==='ENOENT'){offsets.delete(file);errors.delete(name)}
   else if(!stopped){
    const tries=errors.get(name)||0
    if(errors.size>=1024)errors.delete(errors.keys().next().value)
    errors.set(name,Math.min(tries+1,3))
    if(tries<3)queue(name,[1200,5000,30000][tries])
   }
  }finally{if(fd!==undefined)try{fs.closeSync(fd)}catch{}}
 }
 const watcher=fs.watch(root,{recursive:true},(_,name)=>{
  if(name&&/^\d{4}[\\/]\d\d[\\/]\d\d[\\/]rollout-[\da-fT-]+\.jsonl$/i.test(name))queue(name)
 })
 watcher.on('error',e=>{if(!stopped)failed(e)})
 return ()=>{stopped=true;watcher.close();for(const p of pending.values())clearTimeout(p);pending.clear();offsets.clear()}
}
module.exports={watchTasks}

