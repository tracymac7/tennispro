import {referenceFor,exampleFor,phaseFrames} from './players.js?v=21'
import {annotate,lesson} from './evidence.js?v=21'

const $=id=>document.getElementById(id)
let cleanup=()=>{}
export function clearReport(){cleanup();cleanup=()=>{}}

function referenceMedia(pro){
 const photos=!!pro.photos,button=$('ref-picture'),modal=$('photo-dialog')
 button.hidden=!photos
 $('ref-video').hidden=photos
 $('example-error').hidden=true
 $('ref-player').textContent=pro.label
 $('ref-title').textContent=photos?'实拍定格':'动作示范'
 $('ref-credit').href='credits.html#'+pro.key
 if(!photos){
  $('ref-credit').textContent='视频来源与许可 ↗'
  return referenceVideo(pro)
 }
 const images=[button.querySelector('.pro-photo'),modal.querySelector('.pro-photo')]
 for(const img of images){
  img.style.backgroundImage='url('+pro.atlas+')'
  img.classList.toggle('mirror',pro.mirror)
 }
 button.onclick=()=>{$('output').pause();modal.showModal()}
 return {
  select(n){
   const i=phaseFrames.indexOf(n)
   for(const img of images)img.style.backgroundPosition=(i%2*100)+'% '+(Math.floor(i/2)*100)+'%'
   const title=pro.name+' · '+['屈膝蓄力','髋肩衔接','触球空间','随挥与回位'][i]
   button.setAttribute('aria-label','放大'+title+'照片')
   $('photo-heading').textContent=title+(pro.mirror?'（镜像）':'')
   $('photo-detail').textContent=pro.reference[i]
   $('ref-credit').textContent=pro.photos[i]+' ↗'
   return '实拍照片 '+(i+1)+' / 4 · 点图放大'
  },
  pause(){},
  stop(){
   if(modal.open)modal.close()
   button.onclick=null
   for(const img of images)img.style.backgroundImage=''
  }
 }
}

function referenceVideo(pro){
 const video=$('example-player'),toggle=$('example-toggle'),progress=$('example-position')
 const full=$('output'),speed=$('speed')
 let clip,speedIndex=0,started=false,loopId,ready=false,disposed=false
 const rates=[.25,.5,1]
 const files=video.canPlayType('video/mp4; codecs="avc1.42E01E"')?['mp4','webm']:['webm','mp4']
 const failure=$('example-error')
 failure.hidden=true
 video.muted=true
 video.classList.toggle('mirror',pro.mirror)
 function rate(){
  video.playbackRate=rates[speedIndex]
  speed.textContent=rates[speedIndex]+'×'
  speed.setAttribute('aria-label','示范速度 '+rates[speedIndex]+' 倍，点击切换')
 }
 function face(playing){
  toggle.classList.toggle('playing',playing)
  toggle.setAttribute('aria-label',playing?'暂停动作示范':'播放动作示范')
  toggle.querySelector('b').textContent=playing?'暂停':'播放示范'
 }
 function pause(){
  cancelAnimationFrame(loopId)
  video.pause()
  face(false)
 }
 function tick(){
  if(video.paused||disposed||!clip)return
  if(video.currentTime>=clip.end&&!video.seeking)video.currentTime=clip.start
  progress.value=Math.round((video.currentTime-clip.start)/(clip.end-clip.start)*1000)
  loopId=requestAnimationFrame(tick)
 }
 function position(){
  if(!ready||!clip)return
  rate()
  video.currentTime=clip.still
  progress.value=Math.round((clip.still-clip.start)/(clip.end-clip.start)*1000)
  toggle.disabled=progress.disabled=speed.disabled=false
 }
 const controller=new AbortController()
 let mediaURL
 // Static asset hosts may ignore byte ranges. Seek within a local media blob.
 async function load(){
  ready=false;pause()
  toggle.disabled=progress.disabled=speed.disabled=true
  if(disposed)return
  if(!files.length){
   failure.hidden=false;failure.textContent='示范视频未能加载，请检查网络。完整分析视频中也有同步示范。'
   return
  }
  const ext=files.shift()
  try{
   const response=await fetch(clip.file+'.'+ext,{signal:controller.signal})
   if(!response.ok)throw Error('asset')
   const media=await response.blob()
   if(disposed)return
   if(mediaURL)URL.revokeObjectURL(mediaURL)
   mediaURL=URL.createObjectURL(media)
   video.src=mediaURL
   video.load()
  }catch{if(!disposed)load()}
 }
 video.onloadedmetadata=()=>{ready=true;position()}
 video.onerror=()=>{if(!disposed)load()}
 video.onplay=()=>{
  full.pause()
  face(true)
  cancelAnimationFrame(loopId);tick()
 }
 video.onpause=()=>{if(video.paused){face(false);cancelAnimationFrame(loopId)}}
 full.addEventListener('play',pause)
 toggle.onclick=async()=>{
  if(!ready)return
  if(!video.paused){pause();return}
  if(!started||video.currentTime>=clip.end)video.currentTime=clip.start
  started=true
  rate()
  try{await video.play();failure.hidden=true}
  catch(e){
   if(disposed||e.name==='AbortError')return
   face(false);failure.hidden=false;failure.textContent='暂时无法播放，请再点一次播放示范。'
  }
 }
 progress.oninput=()=>{
  pause();started=true
  video.currentTime=clip.start+(clip.end-clip.start)*progress.value/1000
 }
 speed.onclick=()=>{speedIndex=(speedIndex+1)%rates.length;rate()}
 toggle.disabled=progress.disabled=speed.disabled=true
 return {
  select(n){
   pause();started=false
   const first=!clip
   clip=lesson(pro.key,n)
   if(first)load()
   position()
   return clip.watch
  },
  pause,
  stop(){
   disposed=true;controller.abort();pause()
   full.removeEventListener('play',pause)
   toggle.onclick=progress.oninput=speed.onclick=null
   video.onerror=video.onplay=video.onpause=video.onloadedmetadata=null
   video.removeAttribute('src');video.load()
   if(mediaURL)URL.revokeObjectURL(mediaURL)
  }
 }
}

function photosPanel(demo,ref){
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
  ref.pause();$('output').pause()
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

function describeKnee(photos){
 const [a,b]=photos.map(pic=>pic.degrees)
 if(![a,b].every(Number.isFinite))return ''
 const delta=b-a
 return Math.abs(delta)<4?'从准备到触球，两帧的屈膝幅度接近。':
  delta>0?'从准备到触球，膝盖伸展了约 '+delta+'°。':'触球时膝盖比准备时多弯了约 '+(-delta)+'°。'
}
const look={
 15:'看橙线的弯折，膝盖越直，夹角越大。',
 22:'对比两张图里肩线和髋线的长短变化。',
 27:'看橙线标出的肩、肘、腕，注意触球时肘部是否挤在身侧。',
 39:'橙色虚线经过躯干中心，蓝色虚线经过两脚中点。看两条线有没有靠拢。'
}
const good={
 15:'双腿有支撑，按来球高度调整屈膝幅度',
 22:'髋和肩都有转动迹象，保持连贯',
 27:'触球时没有明显挤肘，保留挥拍空间',
 39:'随挥时身体没有明显偏出，保持回位节奏'
}
export function showReport(report,hand,stamp,demo){
 const pro=referenceFor(report.player,hand),top=report.top
 const source=demo?'示例 · '+exampleFor(pro.key).name:'个人分析'
 $('who').textContent=source+'  /  '+(hand==='right'?'右手':'左手')+'正手  ·  选定触球 '+stamp.toFixed(2)+' 秒'
 const ref=referenceMedia(pro),pictures=photosPanel(demo,ref)
 const basis=report.screen==='court'?'本次依据场地线和挥拍筛查，未明确识别到球拍。':report.screen==='racket'?'本次检测到球拍和挥拍动作。':''
 $('basis').textContent=basis+'时间取自原片，截图选自关键时刻附近的代表帧。角度为二维估计，机位和遮挡会影响读数。'+(pro.photos?'四张照片在不同时刻拍摄，只对照姿势。':'示范供观察动作顺序，无需照搬角度。')
 const list=$('breakdown')
 list.replaceChildren()
 function select(s){
  const issue=s.rank>1,unknown=s.rank===0
  for(const b of list.children)b.setAttribute('aria-pressed',String(Number(b.dataset.n)===s.n))
  $('priority').textContent=unknown?'画面不足 · 暂不判断':issue?(s.n===top.n?'优先改这里':'还要留意'):'这一点可以保持'
  $('priority').className=issue?'warn':unknown?'unknown':''
  $('focus').textContent=unknown?s.measure:issue?(s.issue||s.tip):good[s.n]
  $('impact').textContent=unknown?'关节被遮挡时无法可靠判断。':issue?(s.effect||''):''
  $('impact').hidden=!$('impact').textContent
  const photos=report.photos?.[s.n]
  pictures.display(photos)
  const guide=photos?.every(photo=>photo.lines.length)?look[s.n]:''
  const explain=photos&&s.n===15&&guide?describeKnee(photos):''
  $('evidence').textContent=[guide,unknown?'':explain||s.measure+'。'].filter(Boolean).join('')||'关键点不清晰的地方未作标记。'
  const watch=ref.select(s.n)
  $('contrast').textContent=s.reference
  $('coach-heading').textContent=unknown?'重拍建议':issue?'下一球这样改':'下一球继续做'
  $('cue').textContent=s.tip
  $('practice').hidden=unknown
  $('drill').textContent=s.drill
  $('verify-part').hidden=!s.check
  $('verify').textContent=s.check||''
  $('watch').textContent=watch
 }
 for(const s of report.sections){
  const b=document.createElement('button'),name=document.createElement('span'),tag=document.createElement('small')
  b.type='button';b.dataset.n=s.n
  name.textContent=s.title
  tag.textContent=!s.rank?'看不清':s.rank===1?'保持':s.n===top.n?'优先改进':'留意'
  tag.className=s.rank>1?'warn':s.rank?'':'unknown'
  b.append(name,tag);b.onclick=()=>select(s);list.append(b)
 }
 select(top)
 cleanup=()=>{pictures.clear();ref.stop();list.replaceChildren()}
}
