import {handName,strokeName,isSlice} from './strokes.js?v=26'
import {drawSwing,rotationInset,lessonFor,stepAt,lessonSeconds} from './skeleton.js?v=26'

const $=id=>document.getElementById(id)
export function bindLesson(hand,kind){
 const root=$('lesson'),canvas=$('lesson-stage'),ctx=canvas.getContext('2d')
 const play=$('lesson-play'),bar=$('lesson-time'),speed=$('lesson-speed'),angle=$('lesson-angle')
 const buttons=Array.from($('lesson-steps').children)
 const side=handName(hand,kind)
 let lesson,n,t=0,rate=1,high=false,active=-1,frame=0,previous=0
 let disposed=false
 let playing=!matchMedia('(prefers-reduced-motion: reduce)').matches
 let visible=!window.IntersectionObserver
 bar.max=String(lessonSeconds)
 function paint(){
  drawSwing(ctx,n,hand,t,high,kind)
  if(n===22&&!lesson.noInset)rotationInset(ctx,t,hand,kind)
  const i=stepAt(lesson,t)
  if(active!==i){
   active=i
   buttons.forEach((button,k)=>button.setAttribute('aria-pressed',String(i===k)))
   $('lesson-hint').textContent=lesson.steps[i].hint
  }
  bar.value=String(t*lessonSeconds)
  bar.setAttribute('aria-valuetext',lesson.steps[i].name+'，'+(t*lessonSeconds).toFixed(1)+' 秒')
  $('lesson-clock').textContent='0:0'+Math.floor(t*lessonSeconds)
 }
 function tick(now){
  if(previous)t=(t+Math.min(100,now-previous)*rate/(1000*lessonSeconds))%1
  previous=now
  paint()
  frame=requestAnimationFrame(tick)
 }
 function sync(){
  cancelAnimationFrame(frame)
  previous=0
  play.textContent=playing?'暂停':'播放'
  if(!disposed&&playing&&lesson&&visible&&!document.hidden&&(!document.querySelector('dialog[open]')||root.closest('dialog[open]')))frame=requestAnimationFrame(tick)
 }
 const view=window.IntersectionObserver?new IntersectionObserver(([entry])=>{
  visible=entry.isIntersecting
  sync()
 }):null
 view?.observe(canvas)
 const dialogs=new MutationObserver(sync)
 for(const d of document.querySelectorAll('dialog'))dialogs.observe(d,{attributes:true,attributeFilter:['open']})
 document.addEventListener('visibilitychange',sync)
 function freeze(at){playing=false;t=at;sync();paint()}
 play.onclick=()=>{playing=!playing;sync()}
 bar.oninput=()=>freeze(Number(bar.value)/lessonSeconds)
 speed.onclick=()=>{rate=rate===1 ? .5 : 1;speed.textContent=rate+'×'}
 speed.textContent='1×'
 speed.setAttribute('aria-label','切换示范播放速度')
 angle.onclick=()=>{high=!high;angle.textContent=high?'切回斜后方':'切换俯视';paint()}
 angle.textContent='切换俯视'
 buttons.forEach((b,i)=>{b.onclick=()=>freeze(lesson.steps[i].at)})
 return {
  select(s){
   n=s.n
   lesson=ctx&&lessonFor(s)
   root.hidden=!lesson
   if(lesson){
    const title=(s.rank?'发力示范':'通用示范')+' · '+s.title
    $('lesson-title').textContent=title
    canvas.setAttribute('aria-label',side+'骨架慢放，'+title)
    $('lesson-side').textContent=side+' · 慢放'
    $('legend-a').textContent=lesson.legend[0]
    $('legend-b').textContent=lesson.legend[1]
    buttons.forEach((b,i)=>{b.textContent=lesson.steps[i].name})
    active=-1
    t=playing?0:lesson.steps[lesson.focus].at
    paint()
   }
   sync()
  },
  dispose(){
   disposed=true
   cancelAnimationFrame(frame)
   view?.disconnect()
   dialogs.disconnect()
   document.removeEventListener('visibilitychange',sync)
   play.onclick=bar.oninput=angle.onclick=speed.onclick=null
   buttons.forEach(b=>{b.onclick=null})
   root.hidden=true
  }
 }
}

// The library borrows the player while the home page is visible. Previewing a
// technique never selects the type of a subsequent upload.
export function setupStudio(){
 const dialog=$('studio'),root=$('lesson'),home=root.parentElement
 const hand=$('studio-hand'),side=$('slice-side'),choices=Array.from($('motions').children)
 let player,kind='forehand',left=false
 function display(next){
  player?.dispose()
  kind=next
  for(const b of choices)b.setAttribute('aria-pressed',String(b.dataset.motion===(isSlice(kind)?'slice':kind)))
  side.hidden=!isSlice(kind)
  side.textContent=kind==='slice'?'看正手切削':'看反手切削'
  hand.textContent=left?'换右手':'换左手'
  player=bindLesson(left?'left':'right',kind)
  player.select({kind,n:kind==='serve'?22:kind==='forehand'?22:kind==='single'?39:27,rank:1,title:strokeName(kind)})
 }
 for(const b of choices)b.onclick=()=>display(b.dataset.motion)
 hand.onclick=()=>{left=!left;display(kind)}
 side.onclick=()=>display(kind==='slice'?'foreSlice':'slice')
 $('examples').onclick=()=>{
  dialog.append(root)
  dialog.showModal()
  display(kind)
 }
 dialog.onclose=()=>{
  player?.dispose();player=null
  home.prepend(root)
 }
}
