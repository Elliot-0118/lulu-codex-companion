'use strict'
// Electron supplies the transparent pet surface in physical pixels. setShape uses
// logical window coordinates and clips both painting and mouse routing on Windows.
// One reusable, padded mask. Consecutive equal runs share a native rectangle.
let scratch,prior=[]
function spans(bitmap,w,h,width,height){
 if(!w||!h||bitmap.length!==w*h*4||!width||!height)return []
 const len=width*(height+2)
 if(scratch?.length!==len)scratch=new Uint8Array(len)
 else scratch.fill(0)
 prior.length=0
 const sx=width/w,sy=height/h
 for(let y=0;y<h;y++){
  const row=Math.min(height-1,Math.floor((y+.5)*sy))*width
  const start=y*w*4+3
  for(let x=0;x<w;){
   while(x<w&&bitmap[start+x*4]<4)x++
   if(x===w)break
   const left=row+Math.max(0,Math.floor(x*sx)-1)
   while(x<w&&bitmap[start+x*4]>=4)x++
   const right=row+Math.min(width,Math.ceil(x*sx)+1)
   scratch.fill(1,left,right)
   scratch.fill(1,left+width,right+width)
   scratch.fill(1,left+width*2,right+width*2)
  }
 }
 const rects=[]
 for(let y=0;y<height;y++){
  const row=(y+1)*width
  for(let x=0;x<width;){
   while(x<width&&!scratch[row+x])x++
   if(x===width)break
   const l=x
   while(x<width&&scratch[row+x])x++
   const r=prior[l]
   if(r&&r.width===x-l&&r.y+r.height===y)r.height++
   else rects.push(prior[l]={x:l,y,width:x-l,height:1})
  }
 }
 return rects
}
function attach(pet){
 const wc=pet.webContents
 let grabbing=false,latest=[],previous=[],subscribed=false,stopped=false
 function apply(rects){
  if(stopped||pet.isDestroyed()||!rects.length)return
  if(previous.length===rects.length&&rects.every((r,i)=>{
   const p=previous[i]
   return p.x===r.x&&p.y===r.y&&p.width===r.width&&p.height===r.height
  }))return
  pet.setShape(rects)
  previous=rects
 }
 function frame(image){
  if(stopped||grabbing||pet.isDestroyed()||image.isEmpty())return
  const {width:w,height:h}=image.getSize()
  const [width,height]=pet.getContentSize()
  if(!width||!height||Math.abs(w/h-width/height)>.05)return
  const mask=spans(image.toBitmap(),w,h,width,height)
  if(!mask.length)return
  latest=mask
  if(!grabbing)apply(mask)
 }
 function pause(){
  if(!subscribed)return
  subscribed=false
  if(!wc.isDestroyed()&&!wc.isCrashed())try{wc.endFrameSubscription()}catch{}
 }
 function resume(){
  if(subscribed||stopped||wc.isDestroyed()||wc.isCrashed())return
  wc.beginFrameSubscription(false,frame)
  subscribed=true
 }
 function stop(){
  if(stopped)return
  stopped=true
  pet.removeListener('closed',stop)
  pause()
 }
 pet.once('closed',stop)
 resume()
 return {
  grab(v){
   if(grabbing===v||stopped||pet.isDestroyed())return
   grabbing=v
   if(v){pause();previous=[];pet.setShape([])}
   else{apply(latest);resume()}
  },
  stop
 }
}
module.exports={attach,spans}
