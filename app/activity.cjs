'use strict'
// Read only. A single in-memory detail result is keyed by identity, turn and DB versions.
const fs=require('node:fs'),path=require('node:path')
const ID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i
const clean=(s,n=70)=>String(s||'').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]+/g,' ').replace(/\s+/g,' ').trim().slice(0,n)
const names={reasoning:'思考中',userMessage:'已收到消息',agentMessage:'正在回复',commandExecution:'运行命令',mcpToolCall:'调用工具',fileChange:'编辑文件',webSearch:'搜索网页',imageGeneration:'生成图片',imageView:'查看图片',contextCompaction:'整理上下文',plan:'更新计划',sleep:'等待中',requestUserInput:'等待输入',approvalRequest:'等待审批',userInputRequest:'等待输入',permissionsRequest:'等待授权',toolRequestUserInput:'等待输入'}
function phase(status,item,age){
 if(['completed','complete','success'].includes(status))return 'done'
 if(['interrupted','cancelled','aborted'].includes(status))return 'paused'
 if(['error','failed'].includes(status))return 'error'
 if(['waitingForInput','requiresAction','waitingForApproval','needsInput'].includes(status))return 'ask'
 if(!['inProgress','running','active'].includes(status))return 'recent'
 if(age>45*60000)return 'stale'
 if(/approvalRequest|requestUserInput|userInputRequest|permissionsRequest|toolRequestUserInput/i.test(item))return 'ask'
 return 'busy'
}
function file(root,key){
 const names=fs.readdirSync(root).filter(v=>new RegExp('^'+key+'_[0-9]+\\.sqlite$').test(v))
 return names.sort((a,b)=>parseInt(b.slice(key.length+1))-parseInt(a.slice(key.length+1)))[0]
}
function connect(root,key){
 const name=file(root,key)
 if(!name)return
 const {DatabaseSync}=require('node:sqlite')
 const c=new DatabaseSync(path.join(root,name),{readOnly:true,allowExtension:false,timeout:45})
 c.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF')
 return c
}
const ms=t=>t>1e11?t:(t||0)*1000
// Use only the local account identifier. Never infer the signed-in identity from recency.
function accountReader(root){
 let signature='',value=null
 const auth=path.join(root,'auth.json')
 return function currentAccount(check=false){
 try{
  const f=fs.statSync(auth,{bigint:true}),key=[f.ino,f.ctimeNs,f.mtimeNs,f.size].join(':')
  if(!check&&signature===key)return value
  const account=JSON.parse(fs.readFileSync(auth,'utf8')).tokens?.account_id
  signature=key
  return value=typeof account==='string'&&account.trim()?account:null
 }catch{signature='';return value=null}
 }
}
function identity(root){
 return ['state','thread_history'].map(k=>{
  const n=file(root,k)
  if(!n)return ''
  const s=fs.statSync(path.join(root,n),{bigint:true})
  return [n,s.dev,s.ino,s.birthtimeNs].join(':')
 }).join('/')
}
function reader(root){
 const scopes=new Map(),currentAccount=accountReader(root),versions=new WeakMap()
 let checkAt=0,signature='',retryAt=0,cached,grace,missingUntil=0
 let actors,ownerKey,db,history,threads,turn,last,more,info,recentTurns,files,version,snapshot,at=0
 function ver(c){
  if(!c)return
  if(!versions.has(c))versions.set(c,c.prepare('pragma data_version'))
  return versions.get(c).get().data_version
 }
 function close(){
  cached=grace=undefined;signature='';checkAt=retryAt=missingUntil=0;at=0
  try{db?.close()}catch{}try{history?.close()}catch{}
  actors=ownerKey=db=history=threads=turn=last=more=info=recentTurns=files=version=snapshot=undefined
 }
 function init(now){
  db=connect(root,'state')
  if(!db)throw Error('index')
  const columns=new Set(db.prepare('pragma table_info(threads)').all().map(i=>i.name))
  const col=(x,d='NULL')=>columns.has(x)?'t.'+x:d
  const receipts=db.prepare("select 1 from sqlite_master where type='table' and name='thread_read_receipts'").get()
  actors=columns.has('creator_account_id')&&columns.has('creator_user_id')?db.prepare('select distinct creator_user_id as actor from threads where creator_account_id=? and creator_user_id is not null limit 2'):null
  threads=db.prepare("SELECT t.id, "+col('name')+" as name, substr(t.title,1,150) AS title,"+col('creator_account_id')+" AS owner,"+col('creator_user_id')+" AS actor,"+col('recency_at_ms','t.updated_at*1000')+" AS recent,"+col('updated_at_ms','t.updated_at*1000')+" AS updated,"+(receipts?'r.first_unread_turn IS NOT NULL':'0')+" AS unread FROM threads t "+(receipts?'LEFT JOIN thread_read_receipts r ON r.thread_id=t.id ':'')+"WHERE "+col('creator_account_id')+"=? AND t.archived=0 AND t.source='vscode' AND coalesce("+col('thread_source')+",'user') IN ('user','agent_created_thread','voice_chat') AND "+col('attached_thread_parent_id')+" IS NULL AND (updated > ? OR recent > ?) ORDER BY recent DESC")
  try{
   history=connect(root,'thread_history')
  if(history){
   turn=history.prepare('SELECT turn_id,status,started_at,completed_at FROM thread_turns WHERE thread_id=? ORDER BY rollout_ordinal DESC LIMIT 1')
   last=history.prepare('SELECT item_type,created_at_ms FROM thread_items WHERE thread_id=? AND turn_id=? ORDER BY rollout_ordinal DESC LIMIT 1')
   more=history.prepare("SELECT item_type,count(*) AS n FROM thread_items WHERE thread_id=? AND turn_id=? AND item_type IN ('commandExecution','webSearch','fileChange','mcpToolCall','imageGeneration','imageView') GROUP BY item_type")
   files=history.prepare("SELECT item_json FROM thread_items WHERE thread_id=? AND turn_id=? AND item_type='fileChange' AND length(item_json)<500000 AND json_valid(item_json) ORDER BY rollout_ordinal DESC LIMIT 60")
   recentTurns=history.prepare("SELECT turn_id FROM thread_turns WHERE thread_id=? ORDER BY rollout_ordinal DESC LIMIT 3")
   info=history.prepare("SELECT item_json FROM thread_items WHERE thread_id=? AND turn_id=? AND item_type=? AND length(item_json)<500000 AND json_valid(item_json) AND (item_type!='userMessage' OR coalesce(json_extract(item_json,'$.content[0].text'),'') NOT LIKE '<send_user_message_question_reply>%') ORDER BY rollout_ordinal DESC LIMIT 1")
  }
  }catch(e){
   try{history?.close()}catch{}
   turn=last=more=files=info=recentTurns=history=undefined
   if(/busy|locked/i.test(e.message))throw e
  }
  if(!history)missingUntil=now+30000
 }
 function read(now=Date.now(),force=false){
  try{
   const account=currentAccount(force)
   if(account!==ownerKey)close()
   if(!account)return {rows:[],notice:'无法确认当前账号，已隐藏对话'}
   ownerKey=account
   if(force||now>=checkAt){
    const sig=identity(root)
    if(sig!==signature||db&&!history&&now>=missingUntil)close()
    signature=sig;checkAt=now+20000;ownerKey=account
   }
   if(now<retryAt)return {rows:[],notice:'暂时读不到本机活动，将自动重试'}
   if(!db)init(now)
   const v=[ver(db),ver(history)].join('.')
   if(!force&&snapshot&&version===v&&now-at<20000&&snapshot.rows.every(r=>r.updated>now-48*3600000))return snapshot
   const identities=actors?.all(account)
   if(!identities||identities.length!==1){
    snapshot=cached=grace=undefined
    return {rows:[],notice:identities?.length?'此账号存在多个用户，已隐藏对话':'此账号暂无可确认归属的对话'}
   }
   const since=now-48*3600000
   const candidates=threads.all(account,since,since).filter(t=>ID.test(t.id)&&t.actor===identities[0].actor)
   const scopeKey=JSON.stringify([account,identities[0].actor])
   if(!scopes.has(scopeKey))scopes.set(scopeKey,require('node:crypto').randomUUID())
   const rows=[]
   for(const t of candidates){
    const u=turn?.get(t.id)
    const recent=last&&u?last.get(t.id,u.turn_id):null
    const start=ms(u?.started_at)||t.recent||t.updated
    const updated=Math.max(start,ms(u?.completed_at),recent?.created_at_ms||0)
    if(updated<=since)continue
    const kind=recent?.item_type||''
    const state=phase(u?.status,kind,now-updated)
    const title=clean(t.name||t.title,85)
    if(!u&&!title)continue
    rows.push({id:t.id,title:/^## Referenced chats/.test(title)||!title?'本地对话':title,state,
      step:names[kind]||'处理中',start,updated,turn:u?.turn_id||String(start),unread:!!t.unread})
   }
   rows.sort((a,b)=>rank(a)-rank(b)||b.updated-a.updated)
   version=v;at=now;grace=undefined
   return snapshot={scope:scopes.get(scopeKey),rows:rows.slice(0,20),notice:history?'':'此版本仅提供最近对话'}
  }catch(e){
   const owner=ownerKey,prev=snapshot?{snapshot,since:now}:grace
   const sig=signature
   close()
   if(owner&&currentAccount(true)===owner){
    ownerKey=owner;signature=sig
    if(/no such (column|table)|malformed|not a database/i.test(e.message))retryAt=now+30000
    if(prev&&now>=prev.since&&now-prev.since<15000&&!retryAt){
     grace=prev
     return {...prev.snapshot,notice:'正在重试，暂时显示上次状态'}
    }
   }
   return {rows:[],notice:fs.existsSync(root)?'暂时读不到本机活动，将自动重试':'请先在本机启动 Codex'}
  }
 }
 function detail(id){
  if(!ownerKey||currentAccount(true)!==ownerKey)return {}
  const row=snapshot?.rows.find(x=>x.id===id)
  if(!row||!info)return {notice:'本机暂无这条对话的消息记录，点下方按钮查看原对话。'}
  try{
   const key=[snapshot.scope,id,row.turn,row.updated,row.state,ver(db),ver(history)].join(':')
   if(cached?.key===key)return cached.value
   const messages=[]
   let text=''
   for(const {turn_id} of recentTurns.all(id)){
    const load=type=>JSON.parse(info.get(id,turn_id,type)?.item_json||'{}')
    const question=load('userMessage'),answer=load('agentMessage')
    const content=Array.isArray(question.content)?question.content:[]
    const user=content.filter(i=>i?.type==='text'&&typeof i.text==='string').map(i=>i.text).join('\n')||question.text||''
    const q=String(user).split('## My request:').at(-1).replace(/^\s*<send_user_message_question_reply>[\s\S]*$/,'').trim()
    const reply=typeof answer.text==='string'?answer.text.trim():''
    const trim=v=>{
     const t=v.replace(/\[([^\]]+)\]\([^)]+\)/g,'$1').replace(/\*\*/g,'').replace(/[\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').trim()
     return t.length>1000?t.slice(0,1000)+'…':t
    }
    if(turn_id===row.turn)text=trim(reply)
    if(q&&!/^<(?:environment_context|permissions instructions|app-context)>/i.test(q))messages.push({role:'user',text:trim(q)})
    if(reply)messages.push({role:'assistant',text:trim(reply)})
    else if(turn_id===row.turn&&q)messages.push({role:'status',text:row.state==='busy'?'正在处理，等待回复…':'本轮暂无文字回复'})
   }
   const counts=[]
   let diff=null
   // Optional statistics must never suppress an otherwise readable conversation.
   try{
    counts.push(...more.all(id,row.turn).map(i=>names[i.item_type]+' × '+i.n))
    const paths=new Set();let plus=0,minus=0
    for(const change of files.iterate(id,row.turn)){
     const entry=JSON.parse(change.item_json)
     if(entry.status!=='completed')continue
     for(const f of entry.changes||[]){
      if(typeof f.path!=='string'||typeof f.diff!=='string')continue
      paths.add(f.path)
      const lines=f.diff.trimEnd().split('\n')
      if(f.kind?.type==='add'){plus+=f.diff?lines.length:0;continue}
      if(f.kind?.type==='delete'){minus+=f.diff?lines.length:0;continue}
      for(const line of lines){
       if(line.startsWith('+')&&!line.startsWith('+++ '))plus++
       if(line.startsWith('-')&&!line.startsWith('--- '))minus++
      }
     }
    }
    diff=paths.size?{files:paths.size,plus,minus}:null
   }catch{}
   const value={counts,text,diff,messages}
   cached={key,value};return value
  }catch{return {notice:'暂时读不到消息，请稍后重试或打开原对话。'}}
 }
 return {read,detail,close,forget(){cached=undefined},current:()=>!!ownerKey&&!!snapshot&&currentAccount(true)===ownerKey}
}
const rank=r=>({ask:0,busy:1}[r.state]??(r.unread?2:3))
function layout(p,a,width,height){
 const clamp=(v,l,r)=>Math.round(Math.max(l,Math.min(v,r)))
 width=Math.min(a.width,width);height=Math.min(a.height,height)
 const top=p.y-a.y, bottom=a.y+a.height-p.y-p.height
 let x=p.x+(p.width-width)/2,y
 if(top>=height+5||bottom>=height+5)y=top>=height+5?p.y-height-5:p.y+p.height+5
 else{
  x=p.x-a.x>a.width/2?p.x-width-5:p.x+p.width+5
  y=p.y+(p.height-height)/2
 }
 return {x:clamp(x,a.x,a.x+a.width-width),y:clamp(y,a.y,a.y+a.height-height),width,height}
}
// Keep settings beside the companion. A narrow work area can use the space above/below.
function beside(p,a,width,height){
 const gap=12,X=a.x+a.width,Y=a.y+a.height
 width=Math.min(a.width,width);height=Math.min(a.height,height)
 const clamp=(v,l,h)=>Math.round(Math.max(l,Math.min(h,v)))
 const y=clamp(p.y+p.height/2-height/2,a.y,Y-height)
 const right=p.x+p.width+gap,left=p.x-gap-width
 for(const x of p.x+p.width/2<a.x+a.width/2?[right,left]:[left,right]){
  if(x>=a.x&&x+width<=X)return {x,y,width,height}
 }
 const up=p.y-a.y-gap,down=Y-p.y-p.height-gap
 const h=Math.min(height,Math.max(up,down))
 if(h>=170)return {x:clamp(p.x+(p.width-width)/2,a.x,X-width),y:up>down?p.y-gap-h:p.y+p.height+gap,width,height:h}
 return {x:clamp(p.x,a.x,X-width),y,width,height}
}
module.exports={reader,phase,layout,beside,ID}

