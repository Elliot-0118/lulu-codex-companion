const fs=require('fs'),path=require('path'),assert=require('assert/strict'),{spawnSync}=require('child_process')
const make=require(path.resolve(process.argv[2],'follow.cjs')),rt=fs.mkdtempSync(path.join(require('os').tmpdir(),'lulu-owners-'))
let registered=''
function folder(key){
 const dir=path.join(rt,key);fs.mkdirSync(dir)
 const exe=path.join(dir,'LuluFollow.exe')
 fs.copyFileSync(path.join(__dirname,'TestFollow.exe'),exe)
 let prev=process.execPath;process.execPath=path.join(dir,'Lulu.exe')
 fs.writeFileSync(process.execPath,'')
 const ops=make({getLoginItemSettings:o=>({executableWillLaunchAtLogin:registered===o.path,openAtLogin:registered===o.path}),setLoginItemSettings:o=>{registered=o.openAtLogin?o.path:''}})
 process.execPath=prev
 return {...ops,call:arg=>spawnSync(exe,[arg],{windowsHide:true}).status}
}
const a=folder('a'),b=folder('b')
;(async()=>{
 try{
 await a.set(true);assert.equal(a.call('--alive'),0);assert.equal(b.call('--alive'),2)
 await b.set(true);assert.equal(a.call('--alive'),2);assert.equal(b.call('--alive'),0)
 assert(!await a.active());assert(await b.active());console.log('PASS helper ownership A to B')
 for(let i=0;i<5;i++){await b.set(false);assert.equal(b.call('--alive'),2);await b.set(true);assert.equal(b.call('--alive'),0)}
 await b.set(false);console.log('PASS 10 transitions and final stop')
 }finally{b.call('--stop');fs.rmSync(rt,{recursive:true,force:true,maxRetries:5})}
})().catch(e=>{console.error(e);process.exitCode=1})

