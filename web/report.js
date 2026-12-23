import {bindLesson} from './lesson.js?v=25'
import {annotate} from './evidence.js?v=25'
const $=id=>document.getElementById(id)
let cleanup=()=>{}
export function clearReport(){cleanup();cleanup=()=>{}}

function photosPanel(demo){
 const box=$('stills'),modal=$('zoom'),large=$('large')
 let urls=[],items=[],index=0,show=true
 function reset(){
  if(modal.open)modal.close()
  box.replaceChildren();large.replaceChildren()
  for(const url of urls)URL.revokeObjectURL(url)
  urls=[];items=[]
 }
 function marks(){
  for(const el of [$('marks'),$('zoom-marks')]){
   el.setAttribute('aria-pressed',String(show))
   el.textContent=show?'隐藏标记':'显示标记'
  }
  for(const div of [large,box])div.classList.toggle('plain',!show)
 }
 function image(item){
  const wrap=document.createElement('span')
  wrap.className='capture'
  const img=new Image()
  img.alt=item.label+'，原片 '+item.time.toFixed(2)+' 秒，'+item.reading
  img.src=item.url
  wrap.append(img)
  if(item.lines.length){
   const canvas=document.createElement('canvas')
   canvas.width=canvas.height=500;canvas.setAttribute('aria-hidden','true')
   annotate(canvas.getContext('2d'),item.lines)
   wrap.append(canvas)
  }
  return wrap
 }
 function zoom(){
  $('output').pause()
  const pic=items[index]
  $('zoom-title').textContent=pic.label+' · '+pic.time.toFixed(2)+' 秒 · '+pic.reading
  large.replaceChildren(image(pic))
  $('swap-still').textContent=index===0?'看后一帧 →':'← 看前一帧'
  $('zoom-marks').hidden=!pic.lines.length
  if(!modal.open)modal.showModal()
 }
 $('swap-still').onclick=()=>{index=1-index;zoom()}
 $('zoom-close').onclick=()=>modal.close()
 $('marks').onclick=$('zoom-marks').onclick=()=>{show=!show;marks()}
 return {
  display(photos){
   reset()
   show=true;marks()
   $('mine').textContent=demo?'示例动作截图':'你的动作截图'
   const available=photos?.length===2&&photos.every(p=>p.image instanceof Blob)
   $('old-proof').hidden=!!available
   $('marks').hidden=!available||!photos.some(p=>p.lines.length)
   if(!available)return
   items=photos.map(p=>{
    const url=URL.createObjectURL(p.image)
    urls.push(url);return {...p,url}
   })
   for(const [i,pic] of items.entries()){
    const b=document.createElement('button'),title=document.createElement('span'),time=document.createElement('span')
    b.type='button'
    b.setAttribute('aria-label','放大'+pic.label+'截图，'+pic.time.toFixed(2)+' 秒')
    const wrap=image(pic)
    const magnify=document.createElement('span')
    magnify.className='magnify';magnify.setAttribute('aria-hidden','true');wrap.append(magnify)
    title.className='frame-caption';time.textContent=pic.time.toFixed(2)+' s'
    title.append(pic.label,time)
    const measure=document.createElement('span')
    measure.className='frame-reading';measure.textContent=pic.reading
    b.append(wrap,title,measure)
    b.onclick=()=>{index=i;zoom()}
    box.append(b)
   }
  },
  clear(){
   reset()
   $('marks').onclick=$('zoom-marks').onclick=$('swap-still').onclick=$('zoom-close').onclick=null
  }
 }
}

const guide={
 15:'看膝盖先弯曲，再随送拍打开的时机。',
 22:'橙线标肩，蓝线标髋。对照前挥前后的方向变化。',
 27:'橙线连接肩、肘和手腕。肘部可以自然弯曲。',
 39:'比较躯干与双脚中点的相对位置。'
}
export function showReport(report,hand,stamp,demo){
 const {top,strength,score,valid,sensitivity}=report
 const pics=photosPanel(demo),lesson=bindLesson(hand),current=report.version===2
 $('who').textContent=(demo?'示例':report.automatic?'自动识别':'个人分析')+'  /  '+(hand==='right'?'右手':'左手')+'正手  ·  '+(report.automatic?'约 ':'')+stamp.toFixed(2)+' 秒'+(report.model?'  ·  '+report.model:'')
 $('scorecard').hidden=$('summary-lines').hidden=!current
 $('phases-title').textContent=current?'分项得分 · 点选查看示范和原片':'历史报告 · 旧版未评分'
 if(current){
  $('points').textContent=score
  $('scorecard').style.setProperty('--fill',score+'%')
  $('coverage').textContent=(valid===4?'本拍得分':'局部评分')+' / 100　·　'+valid+' 项可评'
  $('badge').textContent=report.badge
  $('stability').textContent=sensitivity?'邻帧评分 '+(sensitivity[0]===sensitivity[1]?score+' 分':sensitivity.join('–')+' 分'):'相邻画面中部分关节被遮挡，评分仅供参考'
  for(const [id,label,s] of [['best',strength.score>=80?'本拍亮点':'相对强项',strength],['next',top.rank===1?'进阶挑战':top.rank===2?'继续打磨':'优先改进',top]]){
   const b=$(id)
   b.firstElementChild.textContent=label
   b.lastElementChild.textContent=id==='best'?report.highlight:top.rank===3?s.issue:s.tip
   b.onclick=()=>{select(s);$('phases-title').scrollIntoView({block:'start',behavior:'smooth'})}
  }
 }
 const basis=report.screen==='court'?'根据场地线和挥拍通过筛查，未确认球拍。':report.screen==='racket'?'检测到球拍和挥拍动作。':''
 $('basis').textContent=basis+(current?'屈伸、髋肩、空间、随挥各占 25%、35%、20%、20%。缺项不计，按其余权重折算。'+(report.depth?'肩髋转动来自单机位模型估算，其他距离和角度来自画面投影。':'角度和距离来自画面投影。'):'')+'仅供本拍复盘，机位、遮挡与时间定位会影响读数，无法测出实际力量或判定球员级别。'
 const list=$('breakdown')
 list.replaceChildren()
 function select(s){
  for(const b of list.children)b.setAttribute('aria-pressed',String(Number(b.dataset.n)===s.n))
  $('priority').textContent=s.title+' · '+(!s.rank?'未计分':s.rank===1?'值得保持':s.rank===2?'继续打磨':'建议改进')
  $('priority').className=s.rank>1?'warn':!s.rank?'unknown':''
  $('focus').textContent=s.issue||s.measure
  $('impact').textContent=s.effect||''
  $('impact').hidden=!s.effect
  $('coach-heading').textContent=!s.rank?'重拍建议':s.rank===1?'下一球继续做':'下一球这样练'
  $('cue').textContent=s.tip
  lesson.select(s)
  pics.display(report.photos?.[s.n])
  const look=s.freeHand?'注意收拍时另一只手的位置。':guide[s.n]
  $('evidence').textContent=s.rank?s.measure+'。'+look:s.measure
  $('practice').hidden=!s.rank
  $('drill').textContent=s.drill||''
  $('verify-part').hidden=!s.check
  $('verify').textContent=s.check||''
 }
 for(const s of report.sections){
  const b=document.createElement('button'),name=document.createElement('span'),tag=document.createElement('small')
  b.type='button';b.dataset.n=s.n
  name.textContent=s.title
  tag.textContent=!s.rank?'看不清':s.rank===1?'保持':s.rank===2?'打磨':'改进'
  tag.className=s.rank>1?'warn':s.rank?'':'unknown'
  b.append(name)
  if(current){
   const value=document.createElement('strong')
   value.textContent=s.score??'—'
   b.append(value)
  }
  b.append(tag);b.onclick=()=>select(s);list.append(b)
 }
 select(top)
 cleanup=()=>{lesson.dispose();pics.clear();list.replaceChildren();$('best').onclick=$('next').onclick=null}
}
