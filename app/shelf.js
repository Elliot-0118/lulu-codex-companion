'use strict'
const $=s=>document.querySelector(s),api=window.lulu,send=api.shelf
const paths={
 plus:'M12 5v14M5 12h14',stack:'M3 6h18M3 12h18M3 18h18',up:'m6 14 6-6 6 6',down:'m6 9 6 6 6-6',x:'M6 6l12 12M18 6 6 18',
 open:'M13 4h7v7M20 4 10 14M10 5H5v14h14v-5',
 hide:'M4 12h16',eye:'M2 12q10-16 20 0-10 16-20 0M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 private:'M3 3l18 18M5 6Q2 9 2 12q6 9 14 6M10 5q6-2 12 7l-2 3',
 bell:'M5 17h14l-2-4V9a5 5 0 0 0-10 0v4zM10 20q2 2 4 0',mute:'M3 3l18 18M7 7v6l-2 4h11M10 20q2 2 4 0M11 4q6-1 6 5v4',
 back:'M4 5v6h6M4 11a8 8 0 1 1 1 6',copy:'M8 8h12v12H8zM4 15V4h11',menu:'M4 8h16M4 16h16M8 6v4M16 14v4'
}
function el(tag,cls='',txt=''){const e=document.createElement(tag);e.className=cls;e.textContent=txt;return e}
function btn(label,glyph,fn,cls='round',caption=''){
 const b=el('button',cls);b.title=label;b.setAttribute('aria-label',label);b.onclick=fn
 if(glyph){const NS='http://www.w3.org/2000/svg',s=document.createElementNS(NS,'svg'),p=document.createElementNS(NS,'path')
 s.setAttribute('viewBox','0 0 24 24');p.setAttribute('d',paths[glyph]);s.append(p);b.append(s)}
 if(caption)b.append(document.createTextNode(caption))
 return b
}
const symbols={done:'✓',ask:'?',error:'!',paused:'Ⅱ',stale:'·',recent:'·'},labels={done:'已完成',ask:'需要处理',error:'出错',paused:'已中断',stale:'状态待确认',recent:'最近'}
const dot=r=>el('i','dot',symbols[r.state]||'')
let state={rows:[]},focusId='',previous='',drafts=new Map(),displayWidth=500,displayHeight=560,msg='',warnTimer
const describe=r=>r.state==='busy'?r.step:labels[r.state]||'最近'
const ongoing=r=>['busy','ask'].includes(r.state)
function age(r){
 const sec=Math.max(0,Math.floor((Date.now()-(ongoing(r)?r.start:r.updated))/1000))
 if(ongoing(r))return (sec>=3600?Math.floor(sec/3600)+':':'')+String(Math.floor(sec/60)%60).padStart(2,'0')+':'+String(sec%60).padStart(2,'0')
 const date=new Date(r.updated),today=new Date()
 const day=t=>Date.UTC(t.getFullYear(),t.getMonth(),t.getDate())
 const gap=Math.round((day(today)-day(date))/86400000)
 if(gap===1)return '昨天'
 if(gap>1)return (date.getMonth()+1)+'月'+date.getDate()+'日'
 return sec<60?'刚刚':sec<3600?Math.floor(sec/60)+' 分钟前':Math.floor(sec/3600)+' 小时前'
}
function resize(){
 if(state.off)return
 const board=$('#board')
 board.style.width=Math.min(398,displayWidth-16)+'px'
 const limit=Math.min(354,displayHeight-148)
 const list=$('#list');list.style.maxHeight=Math.max(60,limit)+'px'
 const w=state.expanded?board.offsetWidth+16:$('#strip').scrollWidth+16
 send('resize',{w:Math.min(displayWidth,w),h:Math.min(displayHeight,$('#box').offsetHeight)})
}
function toggler(){send('toggle')}
// A live status update must not remove the button holding pointer capture.
let redraw=false,controlHeld=false,composing=false,followDetail=false
function releaseControl(){
 controlHeld=false
 if(redraw)setTimeout(()=>{if(redraw)render()},0)
}
document.addEventListener('pointerdown',e=>{if(e.button===0)controlHeld=true},true)
for(const type of ['pointerup','pointercancel','lostpointercapture'])document.addEventListener(type,releaseControl,true)
window.addEventListener('blur',()=>{composing=false;releaseControl()})
document.addEventListener('pointermove',e=>{if(controlHeld&&!(e.buttons&1))releaseControl()},true)
document.addEventListener('compositionstart',()=>{composing=true})
document.addEventListener('compositionend',()=>{composing=false;releaseControl()})
function alignDetail(){
 const box=$('#list'),article=$('article.open')
 if(!article||!followDetail)return
 const y=article.getBoundingClientRect().top-box.getBoundingClientRect().top
 box.scrollTop+=y
}

document.addEventListener('lulu-release',()=>{
 if(redraw)setTimeout(()=>{if(redraw)render()},0)
})
function render(){
 if(composing||controlHeld||document.body.classList.contains('pressed')){redraw=true;return}
 redraw=false
 const d=state,list=$('#list'),strip=$('#strip'),header=$('.controls'),foot=$('footer')
 $('#board').hidden=!d.expanded;strip.hidden=d.expanded
 const scroll=list.scrollTop,oldInfo=$('.conversation')
 const oldTop=oldInfo?.scrollTop||0,oldId=oldInfo?.dataset.thread
 const oldRow=$('article.open'),oldY=oldRow?.getBoundingClientRect().top
 const saved=$('textarea')===document.activeElement?[$('textarea').selectionStart,$('textarea').selectionEnd]:null
 for(const n of [strip,header,list,foot])n.replaceChildren()
 if(d.off)return
 const n=d.rows.filter(ongoing).length
 if(!d.expanded){
  const handle=el('span','grip')
  handle.title='按住拖动噜噜和对话条'
  strip.append(handle)
  const limit=Math.max(1,Math.min(3,Math.floor((displayWidth-148)/154)))
  for(const r of d.rows.slice(0,limit)){
   const b=btn(r.title+' · '+describe(r)+' · '+age(r),'',()=>send('open',{id:r.id,scope:d.scope}),'chip '+r.state)
   b.append(dot(r),el('span','',r.title));if(r.unread)b.append(el('i','unread'))
   if(r.muted)b.append(el('small','','静'))
   strip.append(b)
  }
  if(!d.rows.length)strip.append(btn(d.notice||'暂无活动','',toggler,'empty',d.hidden?'已收起 '+d.hidden+' 条':d.notice?'查看状态':'暂无活动'))
  const extra=Math.max(0,d.rows.length-limit)
  strip.append(btn('展开对话活动','stack',toggler,extra?'accent':'round accent',extra?'+'+extra:''),btn('新对话','plus',()=>send('new')),btn('隐藏活动 · 点噜噜右上角 ≡ 恢复','hide',()=>send('hide')))
 }else{
  $('#totals').textContent=n?n+' 项进行中':d.rows.length+' 条最近对话'
  header.append(btn('噜噜设置','menu',()=>send('menu')),btn('收成一排','down',toggler))
  $('#notice').textContent=msg||d.notice;$('#notice').hidden=!$('#notice').textContent
  if(!d.rows.length)list.append(el('div','empty',d.hidden?'本轮已收起，可从下方恢复':'还没有近期本机对话'))
  for(const r of d.rows){
   const id=r.id,draftKey=d.scope+':'+id,open=focusId===id,article=el('article',r.state+(open?' open':'')),row=el('div','row')
   const jump=()=>send('open',{id,scope:d.scope})
   const lead=btn('打开 '+r.title,'',jump,'lead')
   const txt=el('span'),meta=el('span','meta'),time=el('time','',age(r))
   time.dataset.id=id
   meta.append(el('span','state',describe(r)),time)
   if(r.unread)meta.append(el('i','unread'),el('span','','未读'))
   txt.append(el('span','title',r.title),meta);lead.append(dot(r),txt)
   const actions=el('div','actions')
   const expand=btn(open?'折叠详情':'查看进展和跟进',open?'up':'down',()=>{
    focusId=open?'':id;followDetail=!open;render()
   })
   expand.className='expand';expand.append(document.createTextNode(open?'收起':'详情'))
   expand.setAttribute('aria-expanded',String(open))
   actions.append(expand,btn(r.muted?'取消本条静音':'本条静音',r.muted?'mute':'bell',()=>send('mute',{id,scope:d.scope}),r.muted?'selected':''),btn('本轮不再显示','x',()=>send('dismiss',{id,scope:d.scope})))
   row.append(lead,actions);article.append(row);list.append(article)
   if(open){
    const info=el('div','detail'),summary=el('div','conversation',d.privacy?'隐私模式已隐藏详情':'正在读取最近对话…'),counts=el('small')
    summary.dataset.thread=id
    const input=el('textarea');input.placeholder='写下跟进内容，复制后到原对话粘贴发送';input.maxLength=4000;input.value=drafts.get(draftKey)||''
    const bar=el('div','actions'),copy=btn('将草稿复制到剪贴板并打开对应对话','copy',()=>{if(input.value.trim()){send('draft',{id,scope:d.scope,text:input.value})}},'accent','复制并跳转')
    input.onkeydown=e=>{if(e.ctrlKey&&e.key==='Enter'&&!e.isComposing&&!composing){e.preventDefault();copy.click()}}
    input.oninput=()=>{if(input.value)drafts.set(draftKey,input.value);else drafts.delete(draftKey);copy.disabled=!input.value.trim()};copy.disabled=!input.value.trim()
    const label='打开原对话'
    bar.append(btn(label,'open',jump,'',label),copy)
    info.append(summary,counts,input,bar);article.append(info)
    if(saved){input.focus({preventScroll:true});input.setSelectionRange(...saved)}
    if(d.privacy)requestAnimationFrame(()=>{alignDetail();followDetail=false})
    if(!d.privacy&&oldId===id&&oldInfo?.querySelector('.message')){
     summary.replaceChildren(...oldInfo.cloneNode(true).childNodes);summary.scrollTop=oldTop
    }
    if(!d.privacy)api.detail(id).catch(()=>({notice:'暂时读不到对话，请重试。'})).then(v=>{
     if(!summary.isConnected||state.scope!==d.scope||state.privacy||!state.rows.some(x=>x.id===id))return
     summary.replaceChildren()
     const messages=v.messages||[]
     if(!messages.length)summary.append(el('p','',v.notice||v.text||'暂无文字消息，可打开原对话查看。'))
     for(const m of messages){
      const line=el('p','message '+m.role)
      line.append(el('b','',m.role==='user'?'你　':'Codex　'),document.createTextNode(m.text))
      summary.append(line)
     }
     if(oldId===id)summary.scrollTop=oldTop
     if(messages.length)summary.title='最近三轮，最新一轮在上方，可滚动查看'
     counts.textContent=(v.counts||[]).join('   ·   ')
     if(v.diff){const line=el('small','diff','本轮补丁  ·  '+v.diff.files+' 个文件　')
      line.append(el('b','', '+'+v.diff.plus+'　'),el('b','minus','−'+v.diff.minus));counts.after(line)}
     resize()
     if(oldId===id&&oldY!==undefined&&!followDetail&&oldY>=list.getBoundingClientRect().top-article.offsetHeight&&oldY<list.getBoundingClientRect().bottom)list.scrollTop+=article.getBoundingClientRect().top-oldY
     alignDetail()
     requestAnimationFrame(()=>{if(summary.isConnected){alignDetail();followDetail=false}})
    })
   }
  }
  if(d.hidden)foot.append(btn('恢复本轮收起的活动','back',()=>send('restore'),'','恢复 '+d.hidden+' 条'))
  else foot.append(el('span','','最近 48 小时 · 本机'))
  const add=btn('在 Codex 新建对话','plus',()=>send('new'),'accent','新对话');add.id='new';foot.append(add)
  list.scrollTop=scroll
 }
 resize()
}
api.onList(d=>{
 displayWidth=d.maxW||600;displayHeight=d.maxH||620
 if(d.off||!d.expanded||d.privacy!==state.privacy||d.scope!==state.scope||focusId&&!d.rows.some(r=>r.id===focusId)){focusId='';followDetail=false;composing=false;controlHeld=false}
 if(d.off||d.privacy!==state.privacy)drafts.clear()
 // Temporary removal, account changes and short database outages do not discard drafts.
 // Account scopes are random in-memory keys, never account IDs.
 const key=JSON.stringify(d,(k,v)=>k==='updated'&&d.rows.some(r=>r.updated===v&&ongoing(r)&&r.id!==focusId)?0:v)
 if(previous===key){if(redraw)render();else resize();return}
 previous=key;state=d;render()
})
api.onCopied(({id,text,scope})=>{const draftKey=scope+':'+id;if(drafts.get(draftKey)===text)drafts.delete(draftKey)})
api.onWarn(m=>{msg=m;clearTimeout(warnTimer);render();warnTimer=setTimeout(()=>{msg='';render()},4500)})
// A click on the transparent window margin does not generate a native blur.
document.addEventListener('click',e=>{
 if(e.target===document.body||e.target===$('#box')||e.target===document.documentElement)send('outside')
})
document.oncontextmenu=e=>{if(e.target.tagName==='TEXTAREA')return;e.preventDefault();send('menu')}
document.onkeydown=e=>{if(e.key==='Escape'){if(focusId){focusId='';render()}else if(state.expanded)toggler()}}
setInterval(()=>{for(const t of document.querySelectorAll('time')){const r=state.rows.find(x=>x.id===t.dataset.id);if(r)t.textContent=age(r)}},1000)
