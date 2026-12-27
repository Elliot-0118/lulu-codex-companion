const {app,BrowserWindow,ipcMain,screen,Menu,nativeImage,Tray,dialog,session,powerMonitor}=require('electron')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const poses=require('./poses.json'),{watchTasks}=require('./events.cjs')
const {beside}=require('./activity.cjs')
const follow=require('./follow.cjs')(app)
app.setName('Lulu Starlight')
app.setAppUserModelId('Lulu.Starlight.Companion')
const home=path.resolve(process.env.CODEX_HOME||path.join(os.homedir(),'.codex'),'sessions')
const config=path.join(app.getPath('userData'),'companion.json')
// Only the distribution manifest opts in. Never override a returning user's choice.
const decision=path.join(path.dirname(config),'follow-decided')
function decided(){try{fs.writeFileSync(decision,'1')}catch{}}
const firstShareLaunch=!fs.existsSync(decision)&&require('./package.json').followOnFirstRun===true&&!fs.existsSync(config)
let shelf,outline
let prefs={activity:true,alerts:false,privacy:false,hotkey:false,muted:[],pose:0,rotate:true,size:156,react:false,celebrate:false,transparency:78,seconds:6,star:100}
try{
 const val=JSON.parse(fs.readFileSync(config,'utf8'))
 if(Number.isInteger(val.pose)&&poses[val.pose])prefs.pose=val.pose
 if([108,156,208,264].includes(val.size))prefs.size=val.size
 if(Number.isInteger(val.transparency)&&val.transparency>=0&&val.transparency<=100)prefs.transparency=val.transparency
 if([4,5,6].includes(val.seconds))prefs.seconds=val.seconds
 if(Number.isInteger(val.star)&&val.star>=55&&val.star<=155)prefs.star=val.star
 for(const k of ['rotate','react','celebrate','activity','privacy','alerts','hotkey'])if(typeof val[k]==='boolean')prefs[k]=val[k]
 if(Array.isArray(val.muted))prefs.muted=val.muted.filter(id=>typeof id==='string'&&require('./activity.cjs').ID.test(id)).slice(-120)
 if([val.x,val.y].every(Number.isInteger))Object.assign(prefs,{x:val.x,y:val.y})
}catch{}
let saveWarned=false,kind=false,closing=false,dragTimeout,watchRetry,watchFailures=0,taskTimer
function notify(options,activity=false){
 kind=activity
 try{tray?.displayBalloon(options)}catch{kind=false}
}
function save(){
 const tmp=config+'.'+process.pid+'.tmp'
 try{
  fs.writeFileSync(tmp,JSON.stringify(prefs))
  fs.renameSync(tmp,config)
 }catch{
  try{fs.unlinkSync(tmp)}catch{}
  if(!saveWarned){saveWarned=true;notify({title:'噜噜小伙伴',content:'无法保存偏好，请检查磁盘空间或文件权限。',noSound:true})}
 }
}
let pet,tray,overlay,drag,auto,fallback,stopWatcher,busyUntil=0,activePose=prefs.pose,menuWin
const tasks=new Map(),icons=[]
let resume,panel,pendingSave
const effect=()=>({transparency:prefs.transparency,seconds:prefs.seconds,star:prefs.star})
const icon=i=>nativeImage.createFromPath(path.join(__dirname,'poses',i+'.png')).resize({width:22,height:22,quality:'best'})
// Keep menus, settings, pet and shelf as independent top-level windows.
// On Windows, hiding an owned popup can remove WS_EX_TOPMOST from its owner
// and every other owned window. Never refocus the pet to fix z-order.
const watched=new WeakSet()
function keepAbove(w){
 if(!w||closing||w.isDestroyed())return
 if(!watched.has(w)){
  watched.add(w)
  let pending=false
  const check=()=>{
   if(pending||closing)return
   pending=true
   // Defer until Windows has committed the position change. Never call
   // SetWindowPos recursively inside its own message handler.
   setImmediate(()=>{
    pending=false
    if(closing||w.isDestroyed()||!w.isVisible()||w.isMinimized())return
    if(!w.isAlwaysOnTop())w.setAlwaysOnTop(true,'pop-up-menu')
   })
  }
  w.on('show',check)
  w.on('blur',check)
  w.on('always-on-top-changed',check)
  if(process.platform==='win32')w.hookWindowMessage(0x0047,check) // WM_WINDOWPOSCHANGED
 }
 w.setAlwaysOnTop(true,'pop-up-menu')
}
let raiseTimer,watchHealthy,reloadTimer,reloading=false,blocked=false,reloadEpoch=0,crashes=[]
function raisePet(){
 if(!pet||pet.isDestroyed()||overlay||closing||reloading||blocked)return
 if(pet.isMinimized())pet.restore()
 if(!pet.isVisible())pet.showInactive()
 keepAbove(pet)
}
function afterJump(){
 clearTimeout(raiseTimer)
 if(closing||pet.isDestroyed())return
 raisePet()
 shelf?.raise()
 // Protocol activation can complete after the shell promise resolves.
 raiseTimer=setTimeout(()=>{
  if(closing||pet.isDestroyed()||overlay)return
  if(pet.isVisible()&&!pet.isAlwaysOnTop())keepAbove(pet)
  shelf?.raise()
 },550)
}
function windowFor(bounds,fx){
 const w=new BrowserWindow({type:'toolbar',...bounds,frame:false,transparent:true,backgroundColor:'#00000000',
  show:false,hasShadow:false,skipTaskbar:true,focusable:false,resizable:false,fullscreenable:fx,enableLargerThanScreen:fx,
  maximizable:false,minimizable:false,alwaysOnTop:true,thickFrame:false,autoHideMenuBar:true,
  webPreferences:{preload:path.join(__dirname,'preload.cjs'),nodeIntegration:false,
    sandbox:true,contextIsolation:true,backgroundThrottling:false,devTools:false}})
 if(fx)w.setAlwaysOnTop(true,'screen-saver');else keepAbove(w)
 w.webContents.setWindowOpenHandler(()=>({action:'deny'}))
 w.webContents.on('will-navigate',e=>e.preventDefault())
 if(fx)w.setIgnoreMouseEvents(true)
 return w
}
function fit(x,y,anchor){
 const s=prefs.size,a=(anchor||screen.getDisplayNearestPoint({x:x+s/2,y:y+s/2})).workArea
 const clamp=(v,l,h)=>Math.round(Math.max(l,Math.min(h,v)))
 return {x:clamp(x,a.x,a.x+a.width-s),y:clamp(y,a.y,a.y+a.height-s),width:s,height:s}
}
function park(reset=false){
 const a=screen.getPrimaryDisplay().workArea,s=prefs.size
 const rect=reset||prefs.x===undefined?fit(a.x+a.width-s-26,a.y+a.height-s-10):fit(prefs.x,prefs.y)
 pet.setBounds(rect);prefs.x=rect.x;prefs.y=rect.y;save()
}
const idlePose=()=>prefs.react&&tasks.size?6:prefs.pose
function play(i=idlePose()){
 clearTimeout(resume)
 if(closing||pet.isDestroyed()||pet.webContents.isCrashed())return
 activePose=i
 pet.webContents.send('pose',{i})
 busyUntil=Date.now()+poses[i].duration
}
function restartTimer(){
 clearTimeout(auto)
 if(closing||!prefs.rotate)return
 function advance(){
  if(closing||!prefs.rotate)return
  if(prefs.react&&tasks.size){auto=setTimeout(advance,15000);return}
  if(drag||menuWin||overlay||Date.now()<busyUntil){auto=setTimeout(advance,500);return}
  select((prefs.pose+1)%poses.length)
 }
 auto=setTimeout(advance,300000)
}
function select(i){
 prefs.pose=i;save();play(i);restartTimer()
}
function dismiss(){
 if(!overlay)return
 const old=overlay;overlay=null;shelf?.hold(false);clearTimeout(fallback)
 if(!old.isDestroyed())old.destroy()
 raisePet()
 if(panel&&!panel.isDestroyed()&&!panel.isVisible()){panel.showInactive();keepAbove(panel)}
}
function showTree(){
 if(overlay)return
 const a=screen.getDisplayMatching(pet.getBounds()).bounds
 shelf?.hold(true)
 const w=overlay=windowFor(a,true)
 w.on('closed',()=>{if(overlay===w){overlay=null;shelf?.hold(false);clearTimeout(fallback);raisePet()}})
 w.webContents.on('render-process-gone',()=>{if(w===overlay)dismiss()})
 w.once('ready-to-show',()=>{
  if(w!==overlay)return
  w.setBounds(a);w.showInactive()
  const b=w.getBounds()
  if(b.height<a.height-1||b.width<a.width-1)w.setBounds({...a,width:a.width+1,height:a.height+1})
 })
 fallback=setTimeout(dismiss,9200)
 w.loadFile(path.join(__dirname,'show.html'),{query:effect()}).catch(()=>{if(w===overlay)dismiss()})
}
function placePanel(w,width,height){
 if(!w||w.isDestroyed()||pet.isDestroyed())return
 const p=pet.getBounds(),a=screen.getDisplayMatching(p).workArea
 const next=beside(p,a,width,height)
 w.setBounds(next)
 keepAbove(w)
}
function settings(){
 if(panel){placePanel(panel,400,535);panel.show();return}
 shelf?.outside();shelf?.hold(true,'settings')
 const w=panel=new BrowserWindow({type:'toolbar',
  width:400,height:535,skipTaskbar:true,minimizable:false,
  title:'圣诞树设置',icon:icons[0],show:false,resizable:false,maximizable:false,autoHideMenuBar:true,
  backgroundColor:'#fcfaf6',alwaysOnTop:true,webPreferences:{preload:path.join(__dirname,'preload.cjs'),
   nodeIntegration:false,contextIsolation:true,sandbox:true,devTools:false}})
 w.webContents.setWindowOpenHandler(()=>({action:'deny'}))
 w.webContents.on('will-navigate',e=>e.preventDefault())
 w.once('ready-to-show',()=>{if(panel===w){placePanel(w,400,535);w.showInactive();keepAbove(w);w.focus()}})
 keepAbove(w)
 w.on('closed',()=>{panel=null;shelf?.hold(false,'settings');clearTimeout(pendingSave);save()})
 w.loadFile(path.join(__dirname,'settings.html'),{query:effect()}).catch(()=>{if(!w.isDestroyed())w.destroy()})
}
function signal(type,id,thread){
 if(shelf?.isMuted(thread)){tasks.delete(id);if(!tasks.size&&prefs.react&&activePose===6)play();return}
 if(type==='task_started'){
  clearTimeout(resume);tasks.set(id,Date.now())
  if(prefs.react)play(6)
 }else{
  tasks.delete(id)
  if(type==='task_complete'){
   if(prefs.react){
    play(7)
    resume=setTimeout(()=>play(prefs.react&&tasks.size?6:prefs.pose),poses[7].duration)
   }
   if(prefs.celebrate)showTree()
  }else if(prefs.react)play(tasks.size?6:prefs.pose)
 }
}
function expireTasks(){
 const before=tasks.size
 for(const [id,when] of tasks)if(Date.now()-when>=7200000)tasks.delete(id)
 if(before&&!tasks.size&&prefs.react&&activePose===6)play()
}
function syncWatcher(){
 if(closing)return
 if(!prefs.celebrate&&!prefs.react){
  clearTimeout(watchHealthy);clearTimeout(watchRetry);watchRetry=null;watchFailures=0
  stopWatcher?.();stopWatcher=null;tasks.clear();return
 }
 if(stopWatcher||watchRetry)return
 function failed(){
  if(closing||watchRetry)return
  clearTimeout(watchHealthy);stopWatcher?.();stopWatcher=null;tasks.clear()
  if(prefs.react&&activePose===6)play()
  if(!watchFailures)notify({title:'任务联动暂时不可用',content:'正在等待本机 Codex 记录恢复，设置已保留。',noSound:true})
  watchRetry=setTimeout(()=>{watchRetry=null;syncWatcher()},[5000,30000,120000][Math.min(watchFailures++,2)])
 }
 try{
  stopWatcher=watchTasks(home,signal,failed)
  if(watchFailures)watchHealthy=setTimeout(()=>{watchFailures=0},60000)
 }catch{failed()}
}
function closeMenu(){
 const w=menuWin
 if(!w)return
 menuWin=null
 shelf?.hold(false,'menu')
 if(!w.isDestroyed())w.destroy()
}
function startDrag(sender,x,y,fromShelf,native=false){
 cancelDrag();keepDrag();closeMenu()
 drag={sender,x,y,rect:pet.getBounds(),moved:false,fromShelf,native}
 outline?.grab(!fromShelf)
 shelf?.beginMove()
}
// Some non-activating transparent windows still pass the OS hit test after
// Chromium stops forwarding presses. Match a second, window-scoped observation
// with normal input before allowing a fallback gesture.
let petInput
function windowsInput(w){
 const wc=w.webContents,exe=path.join(path.dirname(process.execPath),'LuluFollow.exe')
 const now=()=>performance.now()
 let child,retry,timer,current,disposed=false,lastPage=-Infinity,lastBadge=-Infinity,ignoreUntil=-Infinity
 let failures=0
 const available=()=>!disposed&&!closing&&!blocked&&!reloading&&!w.isDestroyed()&&!wc.isDestroyed()&&w.isVisible()
 const owns=()=>!!current?.backup||now()<ignoreUntil
 let writing=false,pending
 function record(d){
  pending=JSON.stringify({version:app.getVersion(),badge:d.badge,forwarded:d.page,backup:d.backup,moved:d.moved})
  if(writing)return
  function flush(){
   if(!pending){writing=false;return}
   const data=pending;pending=null;writing=true
   fs.writeFile(path.join(path.dirname(config),'last-input-recovery.json'),data,flush)
  }
  flush()
 }
 function reset(){
  clearTimeout(timer)
  const d=current;current=null
  if(d?.drag&&drag===d.drag)cancelDrag(wc)
 }
 function apply(d){
  if(current!==d)return
  if(!available()){reset();return}
  if(!d.backup){
   if(d.badge?d.clicked:d.page)return
   if(drag)return
   d.backup=true
   if(!d.badge){
    startDrag(wc,d.a.x,d.a.y,false,true)
    d.drag=drag
   }
  }
  if(!d.badge&&d.drag===drag){
   keepDrag()
   if(d.moved)moveDrag(d.b.x,d.b.y)
  }
 }
 function finish(d){
  if(current!==d)return
  apply(d)
  if(current!==d)return
  const action=d.backup&&!d.moved&&(d.badge||d.drag===drag)
  if(d.backup)ignoreUntil=now()+100
  reset();record(d)
  if(action){
   if(d.badge)shelf?.badgeClick()
   else{shelf?.outside();play()}
  }
 }
 function line(s){
  if(s==='ready')return
  if(!available()||s==='cancel'){reset();return}
  if(s==='up'){
   const d=current
   if(!d)return
   d.ended=true
   if(d.badge){clearTimeout(timer);timer=setTimeout(()=>finish(d),55)}
   else if(d.backup||d.decided)finish(d)
   return
  }
  const m=/^(down|move) (-?\d+) (-?\d+)$/.exec(s)
  if(!m)return
  const pt=screen.screenToDipPoint({x:Number(m[2]),y:Number(m[3])})
  if(m[1]==='down'){
   if(current?.ended)finish(current)
   reset();ignoreUntil=-Infinity
   const r=w.getBounds(),x=pt.x-r.x,y=pt.y-r.y
   const badge=x>=r.width-38&&x<=r.width-4&&y>=3&&y<=36
   const d=current={a:pt,b:pt,badge,backup:false,moved:false,page:now()-lastPage<70||!!drag,clicked:now()-lastBadge<65}
   timer=setTimeout(()=>{
    if(current!==d)return
    d.decided=true
    if(d.ended)finish(d)
    else if(!d.badge)apply(d)
   },55)
  }else if(current&&!current.ended){
   const d=current
   d.b=pt
   if(Math.hypot(pt.x-d.a.x,pt.y-d.a.y)>=4)d.moved=true
   if(d.backup)apply(d)
  }
 }
 function launch(){
  if(disposed||closing||w.isDestroyed()||!fs.existsSync(exe))return
  const hwnd=w.getNativeWindowHandle().readUInt32LE()
  const started=now()
  function lost(){
   child=null;reset()
   failures=now()-started>30000?1:failures+1
   if(!disposed&&!closing&&failures<=3)retry=setTimeout(launch,failures*1500)
  }
  try{
   child=require('node:child_process').spawn(exe,['--grip',String(process.pid),String(hwnd)],{stdio:['ignore','pipe','ignore'],windowsHide:true})
  }catch{lost();return}
  child.once('error',()=>{})
  child.once('close',lost)
  child.stdout.on('error',reset)
  let buf=''
  child.stdout.on('data',chunk=>{
   buf+=chunk
   const rows=buf.split('\n');buf=rows.pop()
   for(const row of rows)line(row.trim())
  })
 }
 function dispose(){
  disposed=true;clearTimeout(retry);reset()
  if(child&&!child.killed&&child.exitCode===null)try{child.kill()}catch{}
 }
 w.on('hide',reset);wc.on('render-process-gone',reset)
 w.once('closed',dispose)
 launch()
 return {owns,dispose,reset,forwarded(){
  if(current?.backup)return
  ignoreUntil=-Infinity;lastPage=now()
  if(current)current.page=true
 },clicked(){
  lastBadge=now()
  if(current)current.clicked=true
 }}
}


// Own the mouse sequence before animation, DOM hit routing or lostpointercapture.
// Only handle events delivered by this pet window. No desktop-wide mouse listener.
function watchPetMouse(){
 const wc=pet.webContents
 let queued=null
 function clear(){
  if(queued){clearImmediate(queued);queued=null}
 }
 function stop(){
  clear()
  if(drag?.native)cancelDrag(wc)
 }
 function step(d){
  if(d!==drag||closing||pet.isDestroyed()||wc.isDestroyed())return
  if(!d.moved&&Math.hypot(d.px-d.x,d.py-d.y)<4)return
  moveDrag(d.px,d.py)
 }
 wc.on('before-mouse-event',(_event,m)=>{
  if(closing||pet.isDestroyed()||wc.isDestroyed())return
  if(m.type==='mouseDown'&&m.button==='left')petInput?.forwarded()
  if(petInput?.owns())return
  const x=Math.round(m.globalX),y=Math.round(m.globalY)
  if(!Number.isSafeInteger(x)||!Number.isSafeInteger(y))return
  if(m.type==='mouseDown'&&m.button==='left'){
   stop()
   // sendInputEvent without a desktop position uses the page fallback.
   if(!x&&!y)return
   const [width]=pet.getContentSize()
   const badge=m.x>=width-38&&m.x<=width-4&&m.y>=3&&m.y<=36
   if(badge)return
   startDrag(wc,x,y,false,true)
   return
  }
  const d=drag
  if(!d?.native||d.sender!==wc)return
  if(m.type==='mouseMove'){
   if(m.button!=='left'){if(d.px!==undefined)step(d);stop();return}
   d.px=x;d.py=y;keepDrag()
   if(!queued)queued=setImmediate(()=>{queued=null;step(d)})
  }else if(m.type==='mouseUp'&&m.button==='left'){
   clear()
   if(d.px!==undefined)step(d)
   d.px=x;d.py=y;step(d)
   const tapped=!d.moved
   stop()
   if(tapped){shelf?.outside();play()}
  }
 })
 pet.on('hide',stop)
 pet.on('blur',stop)
 wc.on('render-process-gone',clear)
 pet.once('closed',clear)
}
function cancelDrag(sender){
 if(!drag||sender&&sender!==drag.sender)return
 clearTimeout(dragTimeout)
 const moved=drag.moved
 drag=null;outline?.grab(false)
 if(closing||pet.isDestroyed())return
 if(moved){const r=pet.getBounds();prefs.x=r.x;prefs.y=r.y;save();placePanel(panel,400,535)}
 shelf?.endMove(moved)
}
function moveDrag(x,y){
 if(!drag||closing||pet.isDestroyed()||drag.lastX===x&&drag.lastY===y)return
 drag.lastX=x;drag.lastY=y
 const left=drag.rect.x+x-drag.x,top=drag.rect.y+y-drag.y
 const monitor=screen.getDisplayNearestPoint({x:Math.round(left+prefs.size/2),y:Math.round(top+prefs.size/2)})
 const place=fit(left,top,monitor)
 if(drag.fromShelf)shelf.constrain(place,monitor.workArea)
 const previous=pet.getBounds()
 if(place.x!==previous.x||place.y!==previous.y)pet.setBounds(place)
 drag.moved=true
}
function keepDrag(){
 clearTimeout(dragTimeout)
 dragTimeout=setTimeout(()=>{petInput?.reset();cancelDrag()},7500)
}
function popup(){
 if(menuWin){closeMenu();return}
 shelf?.outside();shelf?.hold(true,'menu')
 const p=pet.getBounds(),a=screen.getDisplayMatching(p).workArea
 const w=menuWin=new BrowserWindow({type:'toolbar',...beside(p,a,340,710),frame:false,show:false,skipTaskbar:true,
  alwaysOnTop:true,resizable:false,minimizable:false,maximizable:false,fullscreenable:false,
  backgroundColor:'#fffdf7',autoHideMenuBar:true,thickFrame:false,
  webPreferences:{preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false,devTools:false}})
 w.webContents.setWindowOpenHandler(()=>({action:'deny'}))
 w.webContents.on('will-navigate',e=>e.preventDefault())
 w.once('closed',()=>{if(menuWin===w){menuWin=null;shelf?.hold(false,'menu')}})
 w.once('blur',()=>{if(menuWin===w)closeMenu()})
 w.once('ready-to-show',()=>{if(menuWin===w){placePanel(w,340,710);w.show();keepAbove(w);w.focus()}})
 w.loadFile(path.join(__dirname,'menu.html')).catch(()=>{if(menuWin===w)closeMenu()})
}
function choose(key,v){
 if(['activity','alerts','privacy','hotkey'].includes(key)){shelf?.set(key,v);return}
 if(key==='stack'){shelf?.toggle();return}
 if(key==='newchat'){shelf?.newChat();return}
 if(key==='pose'&&Number.isInteger(v)&&poses[v])select(v)
 if(key==='next')select((prefs.pose+1)%poses.length)
 if(key==='size'&&[108,156,208,264].includes(v)){
  const r=pet.getBounds()
  prefs.x=r.x+(prefs.size-v)/2;prefs.y=r.y+prefs.size-v;prefs.size=v;park();placePanel(menuWin,340,710);placePanel(panel,400,535)
 }
 if(['rotate','react','celebrate'].includes(key)&&typeof v==='boolean'){
  prefs[key]=v;save()
  if(key==='rotate')restartTimer()
  else{syncWatcher();if(key==='react')play(prefs.react&&tasks.size?6:prefs.pose)}
 }
 if(key==='home'){park(true);raisePet()}
 if(key==='settings')settings()
 if(key==='show'){if(overlay)dismiss();else showTree()}
 if(key==='quit')app.quit()
}
function register(){
 ipcMain.handle('menuState',e=>{
  if(e.sender!==menuWin?.webContents)return null
  let enabled=false
  try{enabled=!!follow.status()}catch{}
  return {...prefs,follow:enabled,names:poses.map(p=>p.name),showing:!!overlay,registered:shelf?.registered()}
 })
 ipcMain.handle('followStatus',e=>e.sender===menuWin?.webContents&&follow.active())
 ipcMain.handle('follow',async(e,enabled)=>{
  if(e.sender!==menuWin?.webContents||typeof enabled!=='boolean')return false
  try{const result=await follow.set(enabled);decided();return result}
  catch(err){dialog.showErrorBox('跟随 Codex',err.message);return follow.active()}
 })
 ipcMain.on('choose',(e,key,value)=>{
  if(e.sender!==menuWin?.webContents)return
  if(key==='activity'){choose(key,value);closeMenu();return}
  if(!['rotate','react','celebrate','size','alerts','privacy','hotkey'].includes(key))closeMenu()
  choose(key,value)
 })
 ipcMain.on('change', (e,v)=>{
  if(e.sender!==panel?.webContents||!Number.isInteger(v?.transparency)||v.transparency<0||v.transparency>100||![4,5,6].includes(v.seconds))return
  if(!Number.isInteger(v.star)||v.star<55||v.star>155)return
  prefs.transparency=v.transparency;prefs.seconds=v.seconds;prefs.star=v.star
  clearTimeout(pendingSave);pendingSave=setTimeout(save,180)
  overlay?.webContents.send('adjust',effect())
 })
 ipcMain.on('preview',e=>{if(e.sender===panel?.webContents){dismiss();panel.hide();showTree()}})
 ipcMain.on('menu',e=>{if(e.sender===pet.webContents)popup()})
 ipcMain.on('tap',e=>{if(e.sender===pet.webContents&&!petInput?.owns()){shelf?.outside();play()}})
 ipcMain.on('drag',(e,v)=>{
  const fromShelf=shelf?.owns(e.sender)
  if(e.sender!==pet.webContents&&!fromShelf)return
  if(!Number.isSafeInteger(v?.x)||!Number.isSafeInteger(v?.y))return
  if(e.sender===pet.webContents&&petInput?.owns()){if(v.type==='held'&&drag?.native)keepDrag();return}
  if(drag?.native&&e.sender===pet.webContents){if(v.type==='held')keepDrag();return}
  if(!fromShelf&&v.type==='start')petInput?.forwarded()
  if(v.type==='start'){
   startDrag(e.sender,v.x,v.y,fromShelf)
   return
  }
  if(!drag||drag.sender!==e.sender)return
  keepDrag()
  if(v.type==='move'||v.type==='end')moveDrag(v.x,v.y)
  if(['end','release','cancel'].includes(v.type))cancelDrag(e.sender)
 })
 ipcMain.on('finished',e=>{if(e.sender===overlay?.webContents)dismiss()})
 ipcMain.on('problem',e=>{if(e.sender===overlay?.webContents){dismiss();dialog.showErrorBox('圣诞树','无法播放透明动画。请先完整解压压缩包。')}})
}
async function boot(){
 session.defaultSession.setPermissionRequestHandler((_wc,_p,done)=>done(false))
 session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*','ws://*/*','wss://*/*']},(_,done)=>done({cancel:true}))
 Menu.setApplicationMenu(null)
 for(let i=0;i<poses.length;i++)icons.push(icon(i))
 pet=windowFor({width:prefs.size,height:prefs.size},false)
 register()
 tray=new Tray(icons[0]);tray.setToolTip('噜噜小伙伴')
 tray.on('right-click',popup);tray.on('click',()=>{
  shelf?.recover()
  if(blocked){crashes=[];blocked=false;recoverPet(0);return}
  raisePet();play()
 })
 tray.on('balloon-click',()=>{if(kind){kind=false;shelf?.alertClick()}})
 function shutdown(){closing=true;petInput?.dispose();clearTimeout(watchHealthy);clearTimeout(reloadTimer);clearTimeout(dragTimeout);clearTimeout(watchRetry);clearInterval(taskTimer);clearTimeout(resume);clearTimeout(auto);outline?.stop();shelf?.close();closeMenu();if(panel&&!panel.isDestroyed())panel.destroy()}
 pet.once('close',shutdown);pet.once('session-end',shutdown)
 function recoverPet(delay=350){
  if(closing||pet.isDestroyed()||blocked)return
  const id=++reloadEpoch
  clearTimeout(reloadTimer)
  reloading=true
  outline?.stop();cancelDrag()
  const valid=()=>!closing&&!pet.isDestroyed()&&id===reloadEpoch
  setImmediate(()=>{
   if(!valid()||!reloading)return
   pet.hide();shelf?.hold(true,'reload')
  })
  const now=Date.now()
  crashes=crashes.filter(t=>now-t<60000)
  if(crashes.length>=3){
   blocked=true
   notify({title:'噜噜已暂停自动恢复',content:'角色连续加载失败。单击系统托盘里的噜噜图标重试。',noSound:true})
   return
  }
  crashes.push(now)
  reloadTimer=setTimeout(async()=>{
   if(!valid())return
   try{
    await pet.loadFile(path.join(__dirname,'pet.html'))
    if(!valid())return
    outline=require('./outline.cjs').attach(pet)
    reloading=false
    raisePet();play();shelf?.restore();shelf?.hold(false,'reload')
   }catch{if(valid())recoverPet(1200)}
  },delay)
 }
 pet.webContents.on('render-process-gone',()=>recoverPet())
 pet.on('closed',()=>app.quit())
 function refit(){
  if(drag)return
  park();keepAbove(pet)
  placePanel(menuWin,340,710);placePanel(panel,400,535);shelf?.position();if(overlay)overlay.setBounds(screen.getDisplayMatching(pet.getBounds()).bounds)
 }
 screen.on('display-removed',refit)
 screen.on('display-metrics-changed',refit)
 await pet.loadFile(path.join(__dirname,'pet.html'))
 park()
 outline=require('./outline.cjs').attach(pet)
 if(process.platform==='win32')petInput=windowsInput(pet)
 watchPetMouse();raisePet();play();restartTimer()
 shelf=require('./shelf.cjs')({pet,root:path.dirname(home),prefs,save,popup,tray,play,keepAbove,afterJump,cancelDrag,notify,power:powerMonitor,ownsMouse:()=>petInput?.owns(),badgeHandled:()=>petInput?.clicked()})
 taskTimer=setInterval(expireTasks,60000)
 syncWatcher()
 if(!firstShareLaunch&&fs.existsSync(config)&&!fs.existsSync(decision))decided()
 if(firstShareLaunch&&fs.existsSync(config)){
  decided()
  let title='已开启「跟随 Codex 启动和退出」'
  let content='登录 Windows 时会启动 LuluFollow 助手。右键点噜噜可随时关闭跟随。'
  try{
   if(!await follow.ensure())await follow.set(true)
  }catch{
   title='未能自动开启跟随'
   content='噜噜仍可单独使用。请确认已完整解压，再右键点噜噜开启跟随。'
  }
  notify({title,content,noSound:true})
 }else{
  try{await follow.ensure()}catch{
   notify({title:'未能启动跟随助手',content:'请检查 LuluFollow.exe 是否完整，再在设置中重新开启跟随。',noSound:true})
  }
 }
}
if(!app.requestSingleInstanceLock())app.quit()
else{
 app.on('second-instance',()=>{if(pet){raisePet();play()}})
 app.on('before-quit',()=>{closing=true;petInput?.dispose();clearTimeout(watchHealthy);clearTimeout(reloadTimer);clearTimeout(dragTimeout);clearTimeout(watchRetry);clearInterval(taskTimer);outline?.stop();clearTimeout(raiseTimer);shelf?.close();closeMenu();stopWatcher?.();dismiss();tray?.destroy()})
 app.whenReady().then(boot).catch(err=>{dialog.showErrorBox('启动失败',err.message);app.quit()})
}
