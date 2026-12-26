const range=document.getElementById('alpha'),buttons=document.querySelectorAll('nav button')
range.value=params.get('transparency')??78
const starControl=document.getElementById('star')
starControl.value=params.get('star')??100
effectVideo.currentTime=3.75
function paint(save=true){
 const transparency=Number(range.value)
 document.querySelector('output').textContent=transparency+'%'
 for(const button of buttons)button.setAttribute('aria-pressed',Number(button.value)===seconds)
 applyAlpha(transparency)
 const star=Number(starControl.value)
 document.getElementById('level').textContent=star+'%'
 setStar(star)
 if(save)window.lulu.change({transparency,seconds,star})
}
range.oninput=starControl.oninput=()=>paint()
for(const btn of buttons)btn.onclick=()=>{seconds=Number(btn.value);paint()}
document.getElementById('reset').onclick=()=>{range.value=78;starControl.value=100;seconds=6;paint()}
document.getElementById('preview').onclick=()=>window.lulu.preview()
document.addEventListener('keydown',e=>{if(e.key==='Escape')window.close()})
paint(false)
