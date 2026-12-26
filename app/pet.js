const rest=document.getElementById('rest'),action=document.getElementById('action')
let serial=0
window.lulu.onPose(({i})=>{
 const seq=++serial
 rest.src='poses/'+i+'.png'
 action.onload=()=>{
  if(seq!==serial)return
  rest.hidden=true;action.hidden=false
 }
 action.onerror=()=>{if(seq===serial){rest.hidden=false;action.hidden=true}}
 action.src='poses/'+i+'.webp?play='+(seq%2)
})
document.oncontextmenu=e=>{e.preventDefault();window.lulu.menu()}
const badge=document.getElementById('badge')
badge.onclick=()=>window.lulu.shelf('toggle')
window.lulu.onBadge(data=>{
 badge.classList.toggle('restore',!data.enabled)
 badge.classList.toggle('active',!!data.count)
 badge.textContent=data.count?String(data.count):'≡'
 badge.title=badge.ariaLabel=data.enabled?'对话活动 · '+data.count+' 项进行中':'显示对话活动 · 点一下恢复对话横排'
})
