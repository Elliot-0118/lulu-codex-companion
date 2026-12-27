'use strict'
const {BrowserWindow,ipcMain,screen,shell,clipboard,globalShortcut}=require('electron')
const path=require('node:path')
const {reader,layout,ID}=require('./activity.cjs')
const hotkey='CommandOrControl+Alt+L'
module.exports=({pet,root,prefs,save,popup,tray,play,keepAbove,afterJump,cancelDrag,notify,power,ownsMouse,badgeHandled})=>{
 const source=reader(root),dismissed=new Map(),muted=new Set(prefs.muted||[])
 let window,ready=false,expanded=false,stopped=false,last='',live={rows:[]},registered=false,held=false
 let bounds={width:360,height:60},lastError='',timer
 const blockers=new Set(),pauses=new Set()
 let lastBadge='',alertScope='',waitTime=0
 function schedule(){
  const fast=expanded||!!live.notice||live.rows.some(r=>['busy','ask'].includes(r.state))
  const ms=fast?1600:5000
  if(!prefs.activity||stopped||pauses.size){clearInterval(timer);timer=null;return}
  if(timer&&waitTime===ms)return
  clearInterval(timer);waitTime=ms
  timer=setInterval(refresh,ms)
 }
 let wakeTimer
 function resumeList(){
  clearInterval(wakeTimer);wakeTimer=null
  expanded=focusPending=false;offset=null
  refresh(true);schedule()
 }
 function recover(){
  if(stopped||!pauses.size)return
  // Do not interpret 'unknown' or 'locked' as permission to show conversations.
  try{if(power?.getSystemIdleState(60)!=='active')return}catch{return}
  pauses.clear();resumeList()
 }
 for(const [start,end] of [['lock-screen','unlock-screen'],['suspend','resume']]){
  power?.on(start,()=>{
   if(stopped)return
   pauses.add(start);schedule();window?.hide()
   if(!wakeTimer)wakeTimer=setInterval(recover,60000)
  })
  power?.on(end,()=>{
   if(stopped||!pauses.delete(start))return
   if(!pauses.size)resumeList()
  })
 }
 let focusPending=false,pressed=false,offset=null,blurTimer,pendingSize
 const petReady=()=>!stopped&&!pet.isDestroyed()&&pet.webContents&&!pet.webContents.isDestroyed()
 const clamp=(v,l,h)=>Math.max(l,Math.min(h,v))
 function outside(){
  if(stopped||!window||window.isDestroyed()||!prefs.activity)return
  clearTimeout(blurTimer)
  focusPending=false
  if(!expanded)return
  expanded=false;offset=null
  refresh(true)
 }
 function checkBlur(){
  clearTimeout(blurTimer)
  blurTimer=setTimeout(()=>{
   if(!pressed&&!held&&window&&!window.isDestroyed()&&window.isVisible()&&!window.isFocused())outside()
  },75)
 }
 function beginMove(){
  pressed=true;clearTimeout(blurTimer)
  offset=null
  if(!window||window.isDestroyed()||!window.isVisible())return
  const p=pet.getBounds(),r=window.getBounds()
  offset={x:r.x-p.x,y:r.y-p.y,size:prefs.size}
 }
 // Dragging the panel stops both windows at the work area edge.
 function constrain(p,a){
  if(!offset||offset.size!==prefs.size)return
  for(const [k,dim] of [['x','width'],['y','height']]){
   const lo=a[k]-Math.min(0,offset[k]),hi=a[k]+a[dim]-Math.max(p[dim],offset[k]+bounds[dim])
   if(lo<=hi)p[k]=clamp(p[k],lo,hi)
  }
 }
 function endMove(moved){
  pressed=false
  if(pendingSize)resize(pendingSize)
  if(moved){position();refresh()}
  if(window&&!window.isDestroyed()&&window.isVisible()&&!window.isFocused())checkBlur()
 }
 const visible=()=>live.rows.filter(x=>dismissed.get(x.id)!==x.turn)
 const post=(channel,value)=>{if(ready&&window&&!window.isDestroyed()&&!window.webContents.isDestroyed())window.webContents.send(channel,value)}
 function position(){
  if(stopped||!window||window.isDestroyed()||pet.isDestroyed())return
  const r=pet.getBounds(),a=screen.getDisplayMatching(r).workArea
  const next=layout(r,a,bounds.width,bounds.height)
  if(offset&&offset.size===prefs.size){
   const x=clamp(r.x+offset.x,a.x,a.x+a.width-next.width)
   const y=clamp(r.y+offset.y,a.y,a.y+a.height-next.height)
   // Pin the relative position through mouse-up and subsequent activity polls.
   // If the pet itself reaches an edge, slide the panel to the nearest free side.
   const dx=Math.min(x+next.width-r.x,r.x+r.width-x)
   const dy=Math.min(y+next.height-r.y,r.y+r.height-y)
   if(dx<=5||dy<=5){next.x=x;next.y=y}
   else{
    const free=[{x:r.x-next.width,y},{x:r.x+r.width,y},{x,y:r.y-next.height},{x,y:r.y+r.height}]
     .filter(v=>v.x>=a.x&&v.y>=a.y&&v.x+next.width<=a.x+a.width&&v.y+next.height<=a.y+a.height)
     .sort((i,j)=>Math.hypot(i.x-x,i.y-y)-Math.hypot(j.x-x,j.y-y))
    if(free.length)Object.assign(next,free[0])
    offset={x:next.x-r.x,y:next.y-r.y,size:prefs.size}
   }
  }
  const prev=window.getBounds()
  if(Object.keys(next).some(k=>next[k]!==prev[k]))window.setBounds(next)
 }
 function create(){
  if(window||stopped)return
  const w=window=new BrowserWindow({type:'toolbar',show:false,frame:false,width:360,height:60,transparent:true,backgroundColor:'#00000000',
   skipTaskbar:true,alwaysOnTop:true,hasShadow:false,resizable:false,minimizable:false,maximizable:false,fullscreenable:false,
   thickFrame:false,autoHideMenuBar:true,webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,preload:path.join(__dirname,'preload.cjs'),devTools:false}})
  w.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  w.webContents.on('will-navigate',e=>e.preventDefault())
  keepAbove(pet);keepAbove(w)
  w.on('blur',checkBlur)
  w.on('focus',()=>clearTimeout(blurTimer))
  w.on('close',e=>{if(!stopped){e.preventDefault();outside()}})
  w.on('closed',()=>{
   if(window!==w)return
   ready=pressed=false;window=null;pendingSize=offset=null;last=''
   expanded=focusPending=false;clearTimeout(blurTimer)
   cancelDrag?.(wc)
   if(!stopped&&prefs.activity)setTimeout(()=>refresh(true),400)
  })
  const wc=w.webContents
  wc.on('did-finish-load',()=>{if(window!==w||stopped)return;ready=true;refresh(true)})
  w.webContents.on('render-process-gone',()=>{ready=false;setImmediate(()=>{if(!stopped&&!w.isDestroyed())w.destroy()})})
  w.loadFile(path.join(__dirname,'shelf.html')).catch(()=>{if(!w.isDestroyed())w.destroy()})
 }
 function refresh(force=false){
  if(!petReady()||!prefs.activity||pauses.size||pressed&&!force)return
  create()
  const next=source.read(Date.now(),force)
  if(!next.notice&&prefs.alerts&&next.scope===live.scope){
   const changed=[]
   for(const row of next.rows){
    if(muted.has(row.id))continue
    const old=live.rows.find(x=>x.id===row.id&&x.turn===row.turn)
    if(old&&['busy','ask'].includes(old.state)&&old.state!==row.state&&['done','error','ask'].includes(row.state)){
     changed.push(row)
    }
   }
   if(changed.length){
    const first=changed[0]
    const title=changed.length===1?{ask:'有一条对话需要你处理',error:'任务遇到问题',done:'任务已完成'}[first.state]:changed.length+' 条对话有新进展'
    const summary=['ask','error','done'].map((k,i)=>{
     const n=changed.filter(x=>x.state===k).length
     return n?n+[' 条待处理',' 条出错',' 条已完成'][i]:''
    }).filter(Boolean).join('，')
    alertScope=next.scope
    notify?.({title,content:changed.length>1?summary:prefs.privacy?'点击查看 Codex 活动':first.title,noSound:true},true)
   }
  }
  if(!expanded||next.scope!==live.scope)source.forget()
  live=next;schedule()
  const rows=visible().map((x,i)=>({...x,muted:muted.has(x.id),title:prefs.privacy?'对话 '+(i+1):x.title}))
  const area=screen.getDisplayMatching(pet.getBounds()).workArea
  const data={scope:live.scope||'',maxW:area.width,maxH:area.height,rows,expanded,privacy:prefs.privacy,alerts:prefs.alerts,notice:live.notice||lastError,hidden:live.rows.length-rows.length}
  const key=JSON.stringify(data)
  if(force||last!==key){last=key;post('list',data)
   const n=rows.filter(x=>['busy','ask'].includes(x.state)).length
   if(lastBadge!==n){
    lastBadge=n
    tray.setToolTip('噜噜小伙伴'+(n?' · '+n+' 项进行中':''))
    pet.webContents.send('badge',{enabled:true,count:n})
   }
  }
 }
 function sync(){
  if(prefs.activity){
   refresh(true)
   schedule()
  }else{
   clearInterval(timer);timer=null;source.close();live={rows:[]};last='';expanded=false
   clearTimeout(blurTimer);focusPending=pressed=false;offset=pendingSize=null;lastBadge=alertScope=''
   if(window&&!window.isDestroyed()){window.destroy();keepAbove(pet)}
   tray.setToolTip('噜噜小伙伴')
   if(petReady())pet.webContents.send('badge',{enabled:false,count:0})
  }
 }
 function toggle(){
  recover()
  if(stopped||held||pauses.size)return
  clearTimeout(blurTimer)
  expanded=!prefs.activity||!expanded
  focusPending=expanded&&!held;offset=null
  if(!prefs.activity){prefs.activity=true;save()}
  sync()

 }
 function shortcut(){
  if(registered)globalShortcut.unregister(hotkey)
  registered=false
  if(prefs.hotkey)try{registered=globalShortcut.register(hotkey,toggle)}catch{}
  lastError=prefs.hotkey&&!registered?'快捷键已被其他应用占用':''
 }
 function set(k,v){
  if(!['activity','privacy','alerts','hotkey'].includes(k)||typeof v!=='boolean')return
  if(k==='activity'){if(v)recover();focusPending=false;offset=null}
  prefs[k]=v
  if(k==='privacy'||!prefs.activity)source.forget()
  if(k==='hotkey')shortcut()
  save();sync()
 }
 async function jump(id){
  const uri=id==='new'?'codex://threads/new':'codex://threads/'+id
  try{
   await shell.openExternal(uri)
   return true
  }catch{
   if(stopped)return
   if(!prefs.activity){require('electron').dialog.showErrorBox('打开对话','请先启动 Codex 桌面版。');return}
   expanded=focusPending=!held;refresh(true)
   post('warn','未能打开对话，请先启动 Codex 桌面版，再试一次。')
  }finally{if(!stopped)afterJump()}
 }
 function resize(size){
  pendingSize=null
  if(!window||window.isDestroyed()||!prefs.activity)return
  if(pressed){pendingSize=size;return}
  if(bounds.width!==size.width||bounds.height!==size.height)offset=null
  bounds=size
  position()
  if(!held&&!pauses.size){
   if(focusPending){
    focusPending=false
    window.show();keepAbove(pet);keepAbove(window);window.focus()
   }else if(!window.isVisible())window.showInactive()
  }
 }
 function badgeClick(){
  if(stopped||pet.isDestroyed())return
  recover()
  if(pauses.size)return
  if(!prefs.activity)set('activity',true)
  else if(expanded)outside();else toggle()
 }
 async function action(e,key,arg){
  if(stopped||pet.isDestroyed())return
  if(e.sender===pet.webContents&&key==='toggle'){
   if(!ownsMouse?.()){badgeHandled?.();badgeClick()}
   return
  }
  if(!window||e.sender!==window.webContents||!prefs.activity)return
  if(key==='resize'){
   if(!Number.isInteger(arg?.w)||!Number.isInteger(arg?.h))return
   const size={width:Math.min(680,Math.max(100,arg.w)),height:Math.min(680,Math.max(38,arg.h))}
   resize(size)
   return
  }
  if(key==='toggle'){toggle();return}
  if(key==='outside'){outside();return}
  if(key==='hide'){set('activity',false);return}
  if(key==='menu'){outside();popup();return}
  if(key==='restore'){dismissed.clear();refresh(true);return}
  if(key==='privacy'||key==='alerts'){set(key,!prefs[key]);return}
  if(key==='new'){outside();await jump('new');return}
  const id=arg?.id
  if(typeof id!=='string'||!ID.test(id))return
  const row=visible().find(x=>x.id===id)
  if(!row)return
  if(!source.current()||arg.scope!==live.scope){refresh(true);return}
  if(key==='dismiss')dismissed.set(id,row.turn)
  if(key==='mute'){
   if(muted.has(id))muted.delete(id);else muted.add(id)
   prefs.muted=[...muted].slice(-120);save()
  }
  if(key==='open'||key==='draft'){
   if(key==='draft'){
    if(typeof arg.text!=='string'||arg.text.length>4000||!arg.text.trim())return
    try{
     clipboard.writeText(arg.text)
     const normalize=v=>v.replace(/\r\n/g,'\n')
     if(normalize(clipboard.readText())!==normalize(arg.text))throw Error('copy failed')
    }catch{post('warn','剪贴板暂不可用，请重试。');return}
   }
   outside()
   const ok=await jump(id)
   if(ok&&key==='draft'&&!stopped){
    try{
     if(clipboard.readText().replace(/\r\n/g,'\n')===arg.text.replace(/\r\n/g,'\n'))post('copied',{id,scope:arg.scope,text:arg.text})
     else post('warn','剪贴板已变化，草稿已保留。')
    }catch{post('warn','无法确认剪贴板内容，草稿已保留。')}
   }
   return
  }
  refresh(true)
 }
 ipcMain.on('shelf',action)
 ipcMain.handle('detail',(e,id)=>window&&e.sender===window.webContents&&prefs.activity&&!prefs.privacy&&visible().some(x=>x.id===id)?source.detail(id):{})
 pet.on('move',position);pet.on('resize',position)
 
 shortcut();sync()
 return {set,toggle,position,recover,badgeClick,
  raise(){
   if(!stopped&&!held&&!pauses.size&&prefs.activity&&window&&!window.isDestroyed()&&window.isVisible()&&!window.isAlwaysOnTop())keepAbove(window)
  },
  restore(){lastBadge='';sync()},
  alertClick(){
   if(!stopped&&!held&&prefs.activity&&prefs.alerts&&alertScope&&alertScope===live.scope&&source.current()){
    expanded=focusPending=true;refresh(true)
   }
   alertScope=''
  },outside,beginMove,endMove,constrain,owns:w=>w===window?.webContents,isMuted:id=>muted.has(id),registered:()=>registered,
  newChat(){outside();jump('new')},
  hold(v,reason='effect'){
   if(stopped)return
   if(v)blockers.add(reason);else if(!blockers.delete(reason))return
   held=blockers.size>0
   focusPending=false;clearTimeout(blurTimer)
   if(held){
    if(expanded){expanded=false;offset=null;refresh(true)}
    window?.hide()
   }
   else if(prefs.activity){expanded=false;refresh(true)}
  },
  close(){if(stopped)return;stopped=true;clearInterval(wakeTimer);clearTimeout(blurTimer);clearInterval(timer);source.close();if(registered)globalShortcut.unregister(hotkey);if(window&&!window.isDestroyed())window.destroy()}}
}
