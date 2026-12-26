const $=id=>document.getElementById(id)
const choose=window.lulu.choose
document.onkeydown=e=>{if(e.key==='Escape')choose('close')}
document.oncontextmenu=e=>{e.preventDefault();choose('close')}
for(const key of ['stack','newchat','next','home','settings','show','quit','close'])$(key).onclick=()=>choose(key)
window.lulu.menuState().then(s=>{
 if(!s)return
 $('name').textContent=s.names[s.pose]
 $('info').textContent=s.seconds+' 秒  ·  透明 '+s.transparency+'%'
 $('show').textContent=s.showing?'收起圣诞树':'展示圣诞树'
 const follow=$('follow')
 follow.checked=!!s.follow
 if(s.follow){
  follow.disabled=true
  window.lulu.followStatus().then(alive=>{
   if(!alive)follow.title='已登记，助手暂未响应，可关闭后重新开启'
  }).catch(()=>{follow.title='暂时无法确认助手状态'}).finally(()=>{follow.disabled=false})
 }
 follow.onchange=async()=>{
  follow.disabled=true;follow.title=''
  try{follow.checked=await window.lulu.follow(follow.checked)}
  catch{follow.checked=!follow.checked}
  finally{follow.disabled=false}
 }
 s.names.forEach((name,i)=>{
  const b=document.createElement('button'),img=new Image(),n=document.createElement('small')
  n.textContent=String(i+1).padStart(2,'0')
  img.src='poses/'+i+'.png';img.alt=''
  b.title=n.textContent+' '+name;b.setAttribute('aria-label',b.title)
  b.setAttribute('aria-pressed',i===s.pose);b.append(n,img)
  b.onclick=()=>choose('pose',i);$('grid').append(b)
 })
 const nav=document.querySelector('nav')
 ;[108,156,208,264].forEach((size,i)=>{
  const b=document.createElement('button');b.textContent=['小','标准','大','特大'][i]
  b.setAttribute('aria-pressed',s.size===size)
  b.onclick=()=>{
   choose('size',size)
   for(const item of nav.children)item.setAttribute('aria-pressed',item===b)
  }
  nav.append(b)
 })
 if(s.hotkey&&!s.registered)$('hotkeyName').textContent='快捷键已被占用'
 for(const k of ['activity','privacy','alerts','hotkey','rotate','react','celebrate']){
  $(k).checked=s[k];$(k).onchange=()=>choose(k,$(k).checked)
 }
})
