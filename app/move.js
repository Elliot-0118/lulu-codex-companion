// Keep the grab point in screen coordinates even when the window moves.
(() => {
 let heartbeat,hold=null,blockClick=false,moveTimer
 const pet=!!document.getElementById('badge')
 const report=(type,e)=>window.lulu.drag({type,x:Math.round(e.screenX),y:Math.round(e.screenY)})
 const grip=target=>pet?(target.closest('#badge')?null:document.body):
   target.closest('#strip .chip,.lead,.grip')||(!target.closest('button,textarea,select,input,.detail')&&target.closest('header,#strip,footer'))
 // Send the first move immediately. Coalesce only subsequent high-rate samples.
 function sendMove(){
  clearTimeout(moveTimer);moveTimer=null
  if(!hold?.moved||hold.sent===hold.last)return
  hold.sent=hold.last;hold.at=performance.now()
  report('move',hold.last)
 }
 const dragged=e=>Math.hypot(e.screenX-hold.x,e.screenY-hold.y)>=4
 function finish(e,cancel=false){
  if(!hold||e.pointerId!==hold.id)return
  const {node,id}=hold,moved=hold.moved||(!cancel&&dragged(e))
  blockClick=cancel||moved
  if(cancel)sendMove()
  hold=null;clearInterval(heartbeat);clearTimeout(moveTimer);moveTimer=null
  document.body.classList.remove('moving','pressed')
  report(cancel?'cancel':moved?'end':'release',e)
  if(!blockClick&&pet&&node===document.body)window.lulu.tap()
  if(node.hasPointerCapture(id))node.releasePointerCapture(id)
  document.dispatchEvent(new Event('lulu-release'))
 }
 const cancel=()=>{if(hold)finish(hold.last,true)}
 document.addEventListener('pointerdown',e=>{
  if(e.button!==0||!e.isPrimary)return
  cancel();clearInterval(heartbeat)
  blockClick=false
  const node=grip(e.target)
  if(!node)return
  // Real mouse movement on the pet is owned by the main process. Keep Chromium
  // capture, but never replay delayed page coordinates on top of a native drag.
  const nearBadge=pet&&e.clientX>=innerWidth-38&&e.clientX<=innerWidth-4&&e.clientY>=3&&e.clientY<=36
  if(pet&&!nearBadge&&e.isTrusted&&e.pointerType==='mouse'&&(e.screenX||e.screenY)){
   try{node.setPointerCapture(e.pointerId)}catch{}
   const id=e.pointerId
   clearInterval(heartbeat)
   heartbeat=setInterval(()=>{
    if(!node.hasPointerCapture(id)){clearInterval(heartbeat);return}
    report('held',e)
   },2000)
   return
  }
  hold={id:e.pointerId,x:e.screenX,y:e.screenY,moved:false,node,last:e,at:-Infinity,recaptured:false}
  document.body.classList.add('pressed')
  try{node.setPointerCapture(e.pointerId)}catch{}
  report('start',e)
  heartbeat=setInterval(()=>{
   if(!hold)return
   if(!node.hasPointerCapture(hold.id)){cancel();return}
   report('held',hold.last)
  },2000)
 },true)
 document.addEventListener('pointermove',e=>{
  if(!hold||e.pointerId!==hold.id)return
  if(!(e.buttons&1)){cancel();return}
  hold.last=e
  if(!hold.moved){
   if(!dragged(e))return
   hold.moved=true
   document.body.classList.add('moving')
  }
  const delay=8-(performance.now()-hold.at)
  if(delay<=0)sendMove()
  else if(!moveTimer)moveTimer=setTimeout(sendMove,delay)
 },true)
 document.addEventListener('pointerup',e=>{if(e.isPrimary)clearInterval(heartbeat);finish(e)},true)
 document.addEventListener('pointercancel',e=>finish(e,true),true)
 document.addEventListener('lostpointercapture',e=>{
  if(!hold||hold.id!==e.pointerId||hold.node.hasPointerCapture(hold.id))return
  if(!hold.recaptured&&(e.buttons&1)){
   hold.recaptured=true
   try{
    hold.node.setPointerCapture(hold.id)
    if(hold.node.hasPointerCapture(hold.id))return
   }catch{}
  }
  cancel()
 },true)
 window.addEventListener('blur',()=>{
  // A non-focusable pet may lose activation while still owning mouse capture.
  if(!pet||!hold?.node.hasPointerCapture(hold.id))cancel()
 })
 window.addEventListener('pagehide',cancel)
 document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel()})
 document.addEventListener('click',e=>{
  if(blockClick&&e.detail!==0){e.stopImmediatePropagation();e.preventDefault();blockClick=false}
 },true)
 document.addEventListener('dragstart',e=>e.preventDefault())
})()
