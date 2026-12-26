const path=require('node:path'),fs=require('node:fs')
const {spawn}=require('node:child_process')
module.exports=function makeFollow(app,launch){
 const exe=path.join(path.dirname(process.execPath),'LuluFollow.exe')
 const options={name:'LuluFollow',path:exe,args:['--watch']}
 function status(){
  const state=app.getLoginItemSettings(options)
  // Some Windows builds omit --watch from launchItems.args even when the
  // Run entry contains it. Match the enabled helper for this user and folder.
  if(Array.isArray(state.launchItems)){
   return state.executableWillLaunchAtLogin&&state.launchItems.some(item=>
    item.name===options.name&&item.scope==='user'&&item.enabled&&
    path.normalize(item.path).toLowerCase()===exe.toLowerCase())
  }
  return state.openAtLogin&&state.executableWillLaunchAtLogin
 }
 function run(cmd){
  if(!fs.existsSync(exe))throw Error('没有找到 LuluFollow.exe，请完整解压分享包。')
  return new Promise((resolve,reject)=>{
   const watch=cmd==='--watch'
   const child=spawn(exe,[cmd],{detached:watch,stdio:'ignore',windowsHide:true})
   // Only bound the short-lived probe/stop child, never the resident watcher.
   let timer
   child.once('error',e=>{clearTimeout(timer);reject(e)})
   if(watch){child.once('spawn',()=>{child.unref();resolve()});return}
   timer=setTimeout(()=>{
    try{child.kill()}catch{}
    reject(Error('跟随助手响应超时，请重试。'))
   },cmd==='--stop'?5000:3500)
   child.once('exit',code=>{
    clearTimeout(timer)
    if(code===0)return resolve(true)
    if(cmd==='--alive'&&code===2)return resolve(false)
    reject(Error('未能确认跟随助手状态，请稍后重试。'))
   })
  })
 }
 async function start(){
  if(launch)return launch('--watch')
  if(await run('--alive'))return
  // Same-session handoff, including older releases using the shared stop event.
  await run('--stop')
  await run('--watch')
  for(let i=0;i<12;i++){
   await new Promise(r=>setTimeout(r,120))
   if(await run('--alive'))return
  }
  throw Error('跟随助手没有在当前目录启动。')
 }
 async function update(enabled){
  app.setLoginItemSettings({...options,openAtLogin:enabled})
  try{
   if(!!status()!==enabled)throw Error('请检查 Windows 启动应用中的 LuluFollow 是否被禁用。')
   if(enabled)await start()
   else await (launch||run)('--stop')
   if(enabled&&!launch){
    await new Promise(resolve=>setTimeout(resolve,800))
    if(!status()||!await run('--alive')){
     await run('--stop')
     throw Error('请检查 Windows 启动应用或重新开启跟随。')
    }
   }
   return enabled
  }catch(e){
   if(enabled)app.setLoginItemSettings({...options,openAtLogin:false})
   throw e
  }
 }
 let pending=Promise.resolve()
 function serial(fn){const p=pending.then(fn);pending=p.catch(()=>{});return p}
 function set(enabled){return serial(()=>update(enabled))}
 function ensure(){return serial(async()=>{if(!status())return false;await start();return true})}
 async function active(){
  try{return !!status()&&!!(launch||await run('--alive'))}catch{return false}
 }
 return {status,set,ensure,active}
}
