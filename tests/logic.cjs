const path=require('path'),fs=require('fs'),assert=require('assert/strict'),{DatabaseSync}=require('node:sqlite')
const src=path.resolve(process.argv[2]),root=fs.mkdtempSync(path.join(require('os').tmpdir(),'lulu-cases-')),f=n=>path.join(root,n)
const id='00000000-1111-2222-3333-444444444444',now=Date.now()
process.once('exit',()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:3}))
const db=new DatabaseSync(f('state_5.sqlite'))
db.exec("create table threads(id text,title text,source text,archived int,updated_at int,creator_account_id text,creator_user_id text)")
db.prepare("insert into threads values(?,?,'vscode',0,?,'A','a')").run(id,'idle',now/1000);db.close()
const auth=a=>fs.writeFileSync(f('auth.json'),JSON.stringify({tokens:{account_id:a}}))
auth('A')
const r=require(path.join(src,'activity.cjs')).reader(root),read=(dt,force)=>r.read(now+dt,force)
for(const n of [0,5000,10000,15000])assert.equal(read(n).rows[0].title,'idle')
const orig=fs.readdirSync
const fail=()=>{throw Error('EIO')}
fs.readdirSync=fail
try{
 const first=read(30000)
 console.log('after idle read failure',first.rows.length,first.notice)
 if(process.argv[3]==='baseline')process.exit(0)
 assert.equal(first.rows.length,1)
 assert.equal(read(44999).rows.length,1);assert.equal(read(45000).rows.length,0);assert.equal(read(46700).rows.length,0)
 fs.readdirSync=orig;assert.equal(read(50000,true).rows.length,1)
 fs.readdirSync=fail;assert.equal(read(70000,true).rows.length,1)
 auth('B');assert.equal(read(71000,true).rows.length,0);assert(!r.detail(id).messages&&!r.detail(id).text)
}finally{fs.readdirSync=orig;r.close()}
console.log('PASS idle failure grace, 15s limit, recovery, account change')
const dir=f('2026/12/26');fs.mkdirSync(dir,{recursive:true})
const file=k=>path.join(dir,'rollout-2026-12-26T00-00-0'+k+'-'+id+'.jsonl')
const meta=JSON.stringify({type:'session_meta',payload:{source:'vscode',originator:'Codex Desktop'}})+'\n'
for(const k of [0,1,2,3,4])fs.writeFileSync(file(k),[meta,meta,'no-json\n','a'.repeat(4200000),meta.slice(0,-5)][k])
const open=fs.openSync
let offline=true,bad=0,large=0,broke=0,events=[],tries=0
const watch=require(path.join(src,'events.cjs')).watchTasks
fs.openSync=function(name,...args){
 if(args[0]==='r'){
 if(name===file(1)&&offline){tries++;throw Object.assign(Error('EIO'),{code:'EIO'})}
 if(name===file(2))bad++
 if(name===file(3))large++
 }
 return open.call(this,name,...args)
}
const stop=watch(root,(type,t)=>events.push(t),()=>broke++)
const append=(k,t)=>fs.appendFileSync(file(k),JSON.stringify({timestamp:new Date().toISOString(),type:'event_msg',payload:{type:'task_complete',turn_id:t}})+'\n')
const wait=t=>new Promise(r=>setTimeout(r,t))
;(async()=>{try{
 for(let k=0;k<4;k++)append(k,'T'+k)
 fs.appendFileSync(file(4),'a')
 await wait(520);assert.deepEqual(events,['T0']);assert.equal(broke,0)
 for(let k=0;k<4;k++)append(k,'L'+k)
 await wait(440);assert.deepEqual(events,['T0','L0']);assert.equal(large,1);assert.equal(bad,1)
 offline=false;await wait(880);assert.deepEqual(events,['T0','L0','T1','L1']);assert.equal(broke,0)
 console.log('PASS isolated EIO and retry, bad and oversized metadata skipped',tries)
}finally{stop();fs.openSync=open}
const proc=require('child_process'),old=proc.spawn
let hung=true,terminated=0
proc.spawn=()=>{const c=new(require('events').EventEmitter)();c.kill=()=>{terminated++};if(!hung)setTimeout(()=>c.emit('exit',0),50);return c}
const ex=process.execPath;process.execPath=f('Lulu.exe');fs.writeFileSync(f('LuluFollow.exe'),'')
const follow=require(path.join(src,'follow.cjs'))({getLoginItemSettings:()=>({openAtLogin:false,executableWillLaunchAtLogin:false}),setLoginItemSettings:()=>{}})
process.execPath=ex;proc.spawn=old
const t=Date.now(),job=follow.set(false);await wait(100);hung=false
const next=follow.set(false)
await assert.rejects(job,/超时/);assert.equal(await next,false);assert.equal(terminated,1)
console.log('PASS stop timeout then queue recovered',Date.now()-t)
})().catch(e=>{console.error(e);process.exitCode=1})

