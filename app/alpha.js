const params=new URLSearchParams(location.search)
const effectVideo=document.querySelector('video')
const fx=document.createElementNS('http://www.w3.org/2000/svg','svg')
fx.style.cssText='position:absolute;left:0;top:0;width:0;height:0;overflow:hidden'
fx.innerHTML='<defs><filter id="transfer" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feComponentTransfer><feFuncA type="table"/></feComponentTransfer></filter></defs>'
document.body.appendChild(fx)
const table=fx.querySelector('feFuncA')
let seconds=Number(params.get('seconds'))||6
function applyAlpha(transparency){
 const level=1-transparency/100
 if(transparency===78){effectVideo.style.filter='none';return}
 // Remap only the base alpha; bright lights and solid actors stay opaque.
 const map=Array.from({length:101},(_,i)=>{
  const a=i/100
  return a<.22?level*a/.22:level+(1-level)*(a-.22)/.78
 })
 table.setAttribute('tableValues',map.join(' '))
 effectVideo.style.filter='url(#transfer)'
}
applyAlpha(Number(params.get('transparency')??78))
const lens=document.createElement('div')
lens.style.cssText='position:absolute;pointer-events:none;left:44.8%;width:10.9%;top:0;height:12%;mask-image:radial-gradient(ellipse 49% 50% at 50% 41%, black 47%,transparent 100%)'
effectVideo.after(lens)
function setStar(level){
 lens.style.backdropFilter=level===100?'none':'brightness('+level+'%)'
}
setStar(Number(params.get('star')??100))
