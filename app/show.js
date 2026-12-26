const clip=document.querySelector('video')
const stage=document.querySelector('main'),ambient=document.querySelector('aside'),pad=document.querySelector('canvas')
const c=pad.getContext('2d',{alpha:true})
let wide=false,gap=0
const snow=document.getElementById('flakes'),s=snow.getContext('2d')
const particles=Array.from({length:184},(_,k)=>[Math.random(),Math.random(),.5+Math.random()*1.65,k%4])
function fitScreen(){
 const w=innerWidth,h=innerHeight
 const r=stage.getBoundingClientRect()
 wide=w/h>16/9
 gap=wide?r.left:r.top
 snow.width=w;snow.height=h
 snow.hidden=gap<.7
 ambient.hidden=gap<.7
 if(ambient.hidden){stage.style.maskImage='none';return}
 const axis=wide?'right':'bottom',side=wide?r.width:r.height
 const feather=Math.min(105,side*(wide?.086:.059))
 const fade='linear-gradient(to '+axis+',transparent,black '+feather+'px,black calc(100% - '+feather+'px),transparent)'
 stage.style.maskImage=fade
 const stop=gap+feather
 ambient.style.maskImage='linear-gradient(to '+axis+',black '+gap+'px,transparent '+stop+'px,transparent calc(100% - '+stop+'px),black calc(100% - '+gap+'px))'
 snow.style.maskImage=ambient.style.maskImage
 pad.width=Math.max(1,Math.round(w/5));pad.height=Math.max(1,Math.round(h/5))
 pad.style.filter=(clip.style.filter==='none'?'':clip.style.filter+' ')+'blur(29px) saturate(.75)'
 pad.style.transform='scale('+(1+130/w)+','+(1+130/h)+')'
 fillEdges()
}
function fillEdges(){
 if(ambient.hidden||clip.readyState<2)return
 const w=pad.width,h=pad.height,vw=clip.videoWidth,vh=clip.videoHeight
 const t=clip.currentTime,a=Math.min(1,t/.47,Math.max(0,(5.98-t)/.43))
 const W=snow.width,H=snow.height
 s.clearRect(0,0,W,H)
 s.fillStyle='#fffbdf'
 for(const [x,y,r,k] of particles){
  s.globalAlpha=a*(.58+.32*Math.sin(k+t*2+26*x))
  s.beginPath();s.arc(W*x+Math.sin(t+x*18)*12,(H*y+27*r*t)%H,r,0,Math.PI*2);s.fill()
 }
 c.clearRect(0,0,w,h)
 // Stretch only the outside scenery. Keep the original video centered and proportional.
 if(wide){
  c.drawImage(clip,0,0,vw*.085,vh,0,0,w/2,h)
  c.drawImage(clip,vw*.915,0,vw*.085,vh,w/2,0,w/2,h)
 }else{
  c.drawImage(clip,0,0,vw,vh*.042,0,0,w,h/2)
  c.drawImage(clip,0,vh*.958,vw,vh*.042,0,h/2,w,h/2)
 }
 const g=c.createLinearGradient(0,0,0,h)
 g.addColorStop(0,'#091b34');g.addColorStop(.65,'#203657');g.addColorStop(1,'#9eb0ce')
 c.globalAlpha=.18*a;c.fillStyle=g;c.fillRect(0,0,w,h);c.globalAlpha=1
}
window.onresize=fitScreen
fitScreen()
function updateEdges(){fillEdges();clip.requestVideoFrameCallback(updateEdges)}
clip.requestVideoFrameCallback(updateEdges)
window.lulu.onAdjust(v=>{applyAlpha(v.transparency);setStar(v.star);seconds=v.seconds;fitScreen()})
function tick(){
 if(clip.currentTime>=seconds){window.lulu.finished();return}
 document.body.style.opacity=seconds<6?Math.min(1,(seconds-clip.currentTime)/.41):1
 requestAnimationFrame(tick)
}
requestAnimationFrame(tick)
clip.onended=()=>window.lulu.finished()
clip.onerror=()=>window.lulu.problem()
clip.play().catch(()=>window.lulu.problem())
