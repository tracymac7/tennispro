import {analyse,choose,track,candidates,clamp} from './analysis.js?v=21'
import {checkout} from './payments.js?v=22'
import {render} from './movie.js?v=21'
import {referenceFor,players,roster,exampleFor} from './players.js?v=21'
import {showReport,clearReport} from './report.js?v=21'
import {captureEvidence} from './evidence.js?v=21'
import {courtLines,preflight,racketScore,hasRacket,validateStroke} from './screening.js?v=21'
const $=id=>document.getElementById(id)
const v=$('input'),out=$('output'),slider=$('seek'),file=$('file')
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))
let sourceURL,resultURL,model,clock=0,running=0,point=null,demo=false,job,nullAt=0
const padBefore=.901,padAfter=.734
const constrain=t=>clamp(t,padBefore,v.duration-padAfter)
function screen(name){
 for(const id of ['home','edit','busy','done'])$(id).hidden=name!==id
 $('error').hidden=true;window.scrollTo(0,0)
}
function announce(title,percent,note){
 $('status').textContent=title;$('progress').value=percent;$('message').textContent=note
}
function stopResult(){
 clearReport()
 checkout.clear()
 out.pause();out.removeAttribute('src');out.load()
 if(resultURL)URL.revokeObjectURL(resultURL)
 resultURL=null;$('share').onclick=null;$('save').removeAttribute('href')
}
function reset(){
 running++;job?.abort();stopResult();v.pause();v.removeAttribute('src');v.load()
 if(sourceURL)URL.revokeObjectURL(sourceURL)
 sourceURL=null;file.value='';setPoint(null);screen('home');checkout.history()
}
function notice(err){
 $('error').textContent=err.message||'视频处理失败，请换一个视频重试。'
 $('error').hidden=false;$('error').scrollIntoView({block:'nearest'})
}
function task(back,fn){
 const token=++running
 job?.abort();job=new AbortController()
 const signal=job.signal
 const check=()=>{if(token!==running||signal.aborted)throw new DOMException('已取消','AbortError')}
 screen('busy')
 $('cancel').onclick=()=>{if(back==='home')reset();else{running++;job.abort();screen('edit');seekTo(nullAt)}}
 fn(check,signal).catch(e=>{
  if(token!==running)return
  if(back==='home')reset();else{screen(back);seekTo(nullAt)}
  notice(e)
 })
}
function waitMedia(event,signal,trigger){
 return new Promise((resolve,reject)=>{
  const clean=()=>{clearTimeout(timer);v.removeEventListener(event,ok);v.removeEventListener('error',fail);signal.removeEventListener('abort',fail)}
  const ok=()=>{clean();resolve()}
  const fail=()=>{clean();reject(Error('无法解码或定位到这段视频。请使用可播放的 H.264 MP4 或 WebM 再试。'))}
  const timer=setTimeout(fail,18000)
  v.addEventListener(event,ok);v.addEventListener('error',fail);signal.addEventListener('abort',fail)
  try{trigger()}catch{fail()}
 })
}
async function seek(t,signal){
 t=clamp(t,0,v.duration-.001)
 if(!v.seeking&&v.readyState>=2&&Math.abs(t-v.currentTime)<.0003)return
 await waitMedia('seeked',signal,()=>{v.currentTime=t})
}
function thumb(max){
 const c=document.createElement('canvas'),r=Math.min(1,max/Math.max(v.videoWidth,v.videoHeight))
 c.width=Math.round(v.videoWidth*r);c.height=Math.round(v.videoHeight*r)
 const ctx=c.getContext('2d',{alpha:false,willReadFrequently:true})
 return {c,read:()=>ctx.drawImage(v,0,0,c.width,c.height)}
}
async function engine(){
 if(model)return model
 try{
  const gl=document.createElement('canvas').getContext('webgl2')
  if(!gl){model=await (await import('./cpu.js')).cpuEngine();return model}
  gl.getExtension('WEBGL_lose_context')?.loseContext()
  const {PoseLandmarker,FilesetResolver}=await import('./engine/vision_bundle.mjs')
  const files=await FilesetResolver.forVisionTasks(new URL('./engine',import.meta.url).href)
  model=await PoseLandmarker.createFromOptions(files,{baseOptions:{modelAssetPath:new URL('./engine/pose_landmarker_lite.task',import.meta.url).href,delegate:'CPU'},runningMode:'VIDEO',numPoses:2,minPoseDetectionConfidence:.37,minPosePresenceConfidence:.4,minTrackingConfidence:.45})
  return model
 }catch(e){
  console.warn(e.name,e.message)
  try{model=await (await import('./cpu.js')).cpuEngine();return model}
  catch{throw Error('姿态模型加载失败。请检查网络后重试，或在最新版 Chrome 中打开本站。')}
 }
}
async function infer(c){
 if(model.single)return model.infer(c,point)
 try{return runPose(c)}catch{
  try{model.close()}catch{}
  model=await (await import('./cpu.js')).cpuEngine()
  return model.infer(c,point)
 }
}
function runPose(c){
 const result=model.detectForVideo(c,clock+=50)
 return result.landmarks.map(arr=>arr.map(l=>[l.x*c.width,l.y*c.height,l.visibility??1]))
}
let detectorPromise
async function racketModel(){
 if(!detectorPromise)detectorPromise=(async()=>{
  const {ObjectDetector,FilesetResolver}=await import('./engine/vision_bundle.mjs')
  const files=await FilesetResolver.forVisionTasks(new URL('./engine',import.meta.url).href)
  return ObjectDetector.createFromOptions(files,{
   baseOptions:{modelAssetPath:new URL('./engine/efficientdet_lite0.tflite',import.meta.url).href,delegate:'CPU'},
   runningMode:'IMAGE',categoryAllowlist:['tennis racket'],scoreThreshold:.25,maxResults:4})
 })().catch(()=>{detectorPromise=null;return null})
 return detectorPromise
}
function sampleContext(detector){
 const image=document.createElement('canvas')
 image.width=320
 const ctx=image.getContext('2d',{willReadFrequently:true,alpha:false})
 const scores=[]
 let lines=0
 return {
  add(frame,pose){
   if(!pose)return
   if(lines<2){
    image.height=Math.min(500,Math.round(320*frame.height/frame.width))
    ctx.drawImage(frame,0,0,image.width,image.height)
    if(courtLines(ctx.getImageData(0,0,image.width,image.height)))lines++
   }
   if(detector&&!hasRacket(scores)){
    try{scores.push(racketScore(detector.detect(frame).detections,pose))}
    catch{detector=null}
   }
  },
  get scores(){return scores},get lines(){return lines}
 }
}
async function locate(check,signal){
 await engine();check()
 const {c,read}=thumb(640),rows=[]
 const context=sampleContext(await racketModel());check()
 const end=Math.min(v.duration,12)
 const count=Math.ceil(end*10)
 try{
  for(let i=0;i<count;i++){
   const t=i/10
   check();await seek(t,signal);check();read()
   const p=choose(await infer(c),null,c.height*.044)
   rows.push({t,p})
   if(i%Math.max(1,Math.floor(count/14))===0)context.add(c,p)
   announce('正在检查网球动作',10+86*(i+1)/count,'检查球员、球拍和挥拍动作 · 已看过 '+t.toFixed(1)+' 秒')
   if(i%3===0)await sleep(1)
  }
  const state=preflight(rows)
  const contextOk=hasRacket(context.scores)||context.lines>=2
  // A long recording can start with an empty court. Leave the rest seekable.
  if(v.duration<=12){
   if(state==='missing')throw Error('没有看清连续出镜的球员。请上传能看清球员全身和球拍的网球正手视频。')
   if(state==='still')throw Error('没有找到明显挥拍。请保留一次完整的网球正手，拍到持拍手和双脚。')
   if(!contextOk)throw Error('没有看清网球拍或场地线，请换一段球拍清晰、场地线入镜的正手视频。')
  }
  const times=candidates(rows.filter(({t})=>t>=padBefore-.101&&t<=v.duration-padAfter+.1)).map(constrain)
  return {times,found:state==='motion'&&contextOk}
 }finally{c.width=0}
}
// Only load the small shared thumbnail grid before the user starts an analysis.
for(const [index,id] of roster.entries()){
 const player=players[id],label=document.createElement('label'),input=document.createElement('input')
 const card=document.createElement('span'),shot=document.createElement('i')
 const name=document.createElement('b'),mode=document.createElement('em')
 input.type='radio';input.name='pro';input.value=id;input.checked=id==='djokovic'
 shot.className='shot';shot.setAttribute('aria-hidden','true')
 shot.style.backgroundPosition=(index%3*50)+'% '+(Math.floor(index/3)*50)+'%'
 name.textContent=player.name
 mode.textContent=player.video?'同步视频':'分段照片'
 card.append(shot,name,mode);label.append(input,card);$('pros').append(label)
}
const selectedPro=()=>document.querySelector('[name=pro]:checked').value
const selectedHand=()=>document.querySelector('[name=hand]:checked').value
function pairNote(){
 const pro=referenceFor(selectedPro(),selectedHand())
 $('pair-note').textContent=pro.name+'（'+(pro.hand==='left'?'左手':'右手')+'）'+
  (pro.mirror?'将镜像显示。':'保留原方向。')+
  (pro.video?'两段视频按触球时刻对齐，可慢放对照。':'用 4 张不同时刻的实拍照片分段对照，无连续慢放。')
}
let demoPlayer
for(const el of document.querySelectorAll('[name=pro],[name=hand]'))el.onchange=()=>{
 if(demo&&el.name==='pro'&&demoPlayer!==exampleFor(selectedPro())){setPoint(null);loadClip();return}
 pairNote()
}
function loadClip(f){
 if(f&&f.size>500*1024**2){file.value='';notice(Error('文件超过 500 MB，请先裁剪出一次清晰的正手。'));return}
 demo=!f
 demoPlayer=demo?exampleFor(selectedPro()):null
 const demoFile=demoPlayer?.video.file
 task('home',async(check,signal)=>{
  announce('正在读取视频',2,'原片在本机处理。请保持页面打开。')
  const paths=demo?(v.canPlayType('video/mp4; codecs="avc1.42E01E"')?[demoFile+'.mp4',demoFile+'.webm']:[demoFile+'.webm',demoFile+'.mp4']):[sourceURL=URL.createObjectURL(f)]
  for(let i=0;i<paths.length;i++){
   check()
   try{
    // Some static hosts return the whole demo even for a byte-range request.
    // Seek in a local Blob, exactly as for an uploaded file.
    if(demo){
     const response=await fetch(paths[i],{signal})
     if(!response.ok)throw Error('示例视频暂时无法加载。')
     const blob=await response.blob();check()
     if(sourceURL)URL.revokeObjectURL(sourceURL)
     sourceURL=URL.createObjectURL(blob)
    }
    await waitMedia('loadeddata',signal,()=>{v.src=sourceURL;v.load()});break
   }
   catch(e){if(i===paths.length-1)throw e}
  }
  check()
  if(!Number.isFinite(v.duration)||v.duration<1.7||v.duration>120.1||!v.videoWidth)throw Error('请选择 1.7 秒到 2 分钟、能正常拖动进度条的视频。')
  slider.max=v.duration
  announce('准备姿态识别',7,'首次使用会加载本地分析模型，请保持页面打开。')
  const {times:choices,found}=demo?{times:[demoPlayer.video.contact/demoPlayer.video.fps],found:true}:await locate(check,signal)
  check()
  $('suggestions').replaceChildren()
  for(const t of choices){
   const b=document.createElement('button')
   b.textContent=t.toFixed(2)+' 秒';b.dataset.t=t
   b.onclick=()=>seekTo(t);$('suggestions').append(b)
  }
  $('tip').textContent=demo?'已对齐'+demoPlayer.name+'的示例正手，可直接生成。':
   !found?'前 12 秒未确认网球动作。可以拖到后面的正手，生成前会再次检查。':
   choices.length?'已找到疑似挥拍。请选择一次正手并微调触球点。':'请手动定位一次正手，生成前会再次核对。'
  if(demo)document.querySelector('[name=hand][value='+demoPlayer.hand+']').checked=true
  pairNote()
  const t=choices[0]??v.duration/2
  await seek(t,signal);check();screen('edit');sync()
 })
}
function sync(){
 if(!v.src)return
 slider.value=v.currentTime;$('stamp').textContent=v.currentTime.toFixed(2)+' s'
 for(const b of $('suggestions').children)b.classList.toggle('active',Math.abs(+b.dataset.t-v.currentTime)<.018)
}
function seekTo(t){v.pause();v.currentTime=clamp(t,0,v.duration-.001);sync()}
function setPoint(xy){
 point=xy;$('pin').hidden=$('unpin').hidden=!point
 if(!point)return
 const r=v.getBoundingClientRect(),s=$('screen').getBoundingClientRect()
 $('pin').style.left=r.left-s.left+xy[0]*r.width+'px'
 $('pin').style.top=r.top-s.top+xy[1]*r.height+'px'
}
v.onclick=e=>{v.pause();const r=v.getBoundingClientRect();setPoint([(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height])}
window.addEventListener('resize',()=>{if(!$('edit').hidden)setPoint(point)})
$('unpin').onclick=()=>setPoint(null)
$('preview').onclick=()=>{if(v.paused){v.playbackRate=.5;v.play().catch(notice)}else v.pause()}
v.ontimeupdate=sync;v.onplay=()=>{$('preview').textContent='暂停'};v.onpause=()=>{$('preview').textContent='播放'}
slider.oninput=()=>seekTo(+slider.value)
for(const b of document.querySelectorAll('[data-step]'))b.onclick=()=>seekTo(v.currentTime+(+b.dataset.step))
$('make').onclick=()=>{
 v.pause();nullAt=v.currentTime
 if(Math.abs(nullAt-constrain(nullAt))>.002){notice(Error('这次击球太靠近片头或片尾。触球前请保留 0.9 秒，之后至少留 0.74 秒。'));return}
 const hand=selectedHand(),pro=referenceFor(selectedPro(),hand)
 task('edit',async(check,signal)=>{
  announce('正在加载分析模型',3,'首次分析需要加载约 15 MB 的模型和运行组件。')
  await engine();check()
  const context=demo?null:sampleContext(await racketModel());check()
  const frames=[],raw=[],{c,read}=thumb(800)
  try{
   for(let i=0;i<49;i++){
    check();await seek(nullAt+(i-27)/30,signal);check()
    read()
    raw.push(await infer(c))
    const snapshot=document.createElement('canvas');snapshot.width=c.width;snapshot.height=c.height
    snapshot.getContext('2d',{alpha:false}).drawImage(c,0,0);frames.push(snapshot)
    announce('正在追踪关节',7+36*(i+1)/49,'正在分析第 '+(i+1)+' / 49 个采样画面。')
    if(i%3===0)await sleep(1)
   }
   const poses=track(raw,point&&[point[0]*c.width,point[1]*c.height],c.height*.044)
   if(context){
    announce('正在复核这次挥拍',43,'核对所选球员与球拍、场地的位置。')
    for(const i of [15,6,33,12,0,39,24,18,45,9,21,27,30,36,42,48]){
     check();context.add(frames[i],poses[i])
     if(hasRacket(context.scores))break
     await sleep(1)
    }
   }
   const screening=context?validateStroke(poses,hand,context.scores,context.lines):'demo'
   const report=analyse(poses,hand,pro.key)
   report.screen=screening
   announce('正在截取动作关键帧',44,'从原片提取蓄力、前挥、触球和回位画面。')
   report.photos=await captureEvidence({frames,poses,report,stamp:nullAt,check,sourceAt:async t=>{
    await seek(t,signal);return v
   }})
   check()
   const atlas=new Image();atlas.src=pro.atlas
   try{await atlas.decode()}catch{throw Error('对比素材暂时加载失败，请检查网络后重试。')}

   check()
   const blob=await render({frames,poses,report,atlas,hand,demo},(f,mode)=>announce('正在合成分析视频',44+55*f,mode+' · '+Math.round(f*100)+'%　请让页面保持在前台。'),check)
   check();await showResult(blob,report,hand,check)
  }finally{for(const a of frames)a.width=0;c.width=0}
 })
}
async function showResult(blob,report,hand,check,restored=null){
 if(blob.size<5000)throw Error('视频未能正确生成，请换用新版浏览器。')
 stopResult()
 resultURL=URL.createObjectURL(blob)
 const ext=blob.type.includes('mp4')?'mp4':'webm',name='RallyLens-'+Date.now()+'.'+ext
 out.src=resultURL
 const download={href:resultURL,name,label:'下载 '+ext.toUpperCase()+' 视频 · '+(blob.size/1048576).toFixed(1)+' MB'}
 showReport(report,hand,nullAt,demo)
 $('chapters').replaceChildren()
 for(const [j,s] of report.sections.entries()){
  const b=document.createElement('button'),stamp=document.createElement('span')
  const time=5+j*7.5
  stamp.textContent='00:'+String(time).padStart(time%1?4:2,'0')
  b.append(s.title,stamp)
  b.onclick=()=>{if(!checkout.chapter())return;out.currentTime=time;out.play().catch(()=>{});out.scrollIntoView({block:'center',behavior:'smooth'})}
  $('chapters').append(b)
 }
 const files=[new File([blob],name,{type:blob.type})]
 $('share').hidden=!navigator.canShare?.({files})
 $('share').onclick=()=>checkout.allowed()&&navigator.share({files}).catch(e=>{if(e.name!=='AbortError')notice(Error('无法调用分享菜单，请点下载视频。'))})
 check()
 $('redo').hidden=!!restored
 await checkout.attach({blob,report,hand,time:nullAt,demo},restored,download)
 check();screen('done');out.muted=true
 // The full replay stays paused until the viewer chooses to use the first watch.

}
$('redo').onclick=()=>{stopResult();screen('edit');seekTo(nullAt);setPoint(point)}
for(const b of document.querySelectorAll('.reset'))b.onclick=reset
$('pick').onclick=()=>{file.value='';file.click()}
file.onchange=()=>{if(file.files[0])loadClip(file.files[0])}
$('demo').onclick=()=>loadClip()
for(const id of ['privacy','guide','about'])$(id).onclick=()=>{
 $('info').replaceChildren($(id+'-text').content.cloneNode(true));$('modal').showModal()
}
const drop=$('drop')
drop.ondragover=e=>{e.preventDefault();drop.classList.add('over')}
drop.ondragleave=()=>drop.classList.remove('over')
drop.ondrop=e=>{e.preventDefault();drop.classList.remove('over');if(e.dataTransfer.files[0])loadClip(e.dataTransfer.files[0])}

checkout.init(async record=>{
 reset()
 const token=++running
 demo=false;nullAt=record.time
 const check=()=>{if(token!==running)throw new DOMException('已取消','AbortError')}
 try{await showResult(record.blob,record.report,record.hand,check,record)}
 catch(e){if(e.name!=='AbortError')notice(e)}
})
