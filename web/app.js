import {analyse,choose,track,clamp} from './analysis.js?v=26'
import {setupStudio} from './lesson.js?v=26'
import {handName,isSlice} from './strokes.js?v=26'
import {checkout} from './payments.js?v=26'
import {render,lessonStart,chaptersFor} from './movie.js?v=26'
import {showReport,clearReport} from './report.js?v=26'
import {captureEvidence} from './evidence.js?v=26'
import {baseline,courtLines,racketScore,hasRacket,racketLocation,racketMotion} from './screening.js?v=26'
import {findStroke,rankContacts,selectStroke,radius,noShot} from './auto.js?v=26'
const $=id=>document.getElementById(id)
const v=$('input'),out=$('output'),file=$('file')
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))
let sourceURL,resultURL,model,clock=0,running=0,demo=false,job,nullAt=0
function screen(name){
 for(const id of ['home','retry','busy','done'])$(id).hidden=name!==id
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
function releaseInput(){
 v.pause();v.removeAttribute('src');v.load()
 if(sourceURL)URL.revokeObjectURL(sourceURL)
 sourceURL=null;file.value=''
}
function reset(){
 running++;job?.abort();stopResult();releaseInput();screen('home');checkout.history()
}
function notice(err){
 $('error').textContent=err.message||'视频处理失败，请换一个视频重试。'
 $('error').hidden=false;$('error').scrollIntoView({block:'nearest'})
}
function task(fn){
 const token=++running
 job?.abort();job=new AbortController()
 const signal=job.signal
 const check=()=>{if(token!==running||signal.aborted)throw new DOMException('已取消','AbortError')}
 screen('busy')
 $('cancel').onclick=reset
 fn(check,signal).catch(e=>{
  if(token!==running)return
  reset()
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
 if(model.single)return model.infer(c,null)
 try{return runPose(c)}catch{
  try{model.close()}catch{}
  model=await (await import('./cpu.js')).cpuEngine()
  return model.infer(c,null)
 }
}
function runPose(c){
 const result=model.detectForVideo(c,clock+=50)
 return result.landmarks.map((arr,i)=>arr.map((l,k)=>{
  const xyz=result.worldLandmarks?.[i]?.[k]
  return [l.x*c.width,l.y*c.height,l.visibility??1,xyz?.x,xyz?.y,xyz?.z]
 }))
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
 let lines=0,baselines=0
 return {
  add(frame,pose){
   if(!pose)return
   if(lines<2){
    image.height=Math.min(500,Math.round(320*frame.height/frame.width))
    ctx.drawImage(frame,0,0,image.width,image.height)
    const pixels=ctx.getImageData(0,0,image.width,image.height)
    if(courtLines(pixels))lines++
    if(baselines<3){
     const feet=[pose[27],pose[28]].filter(q=>q?.[2]>.47)
     if(feet.length&&baseline(pixels,Math.max(...feet.map(q=>q[1]))/frame.height))baselines++
    }
   }
   if(detector&&lines<2&&baselines<3&&!hasRacket(scores)){
    try{scores.push(racketScore(detector.detect(frame).detections,pose))}
    catch{detector=null}
   }
  },
  get scores(){return scores},get lines(){return baselines>=3?2:lines}
 }
}
// Keep each attempt isolated. Only the accepted 49-frame slice survives.
async function inspect(peak,detector,check,signal,progress){
 const pad=demo?0:radius,total=49+2*pad
 const {c,read}=thumb(800),frames=[],raw=[]
 let selected
 try{
  for(let i=0;i<total;i++){
   check()
   const t=peak.t+(i-27-pad)/30
   await seek(t,signal);check()
   read()
   raw.push(t<0||t>=v.duration?[]:await infer(c));check()
   const frame=document.createElement('canvas')
   frame.width=c.width;frame.height=c.height
   frame.getContext('2d',{alpha:false}).drawImage(c,0,0)
   frames.push(frame)
   progress((i+1)/total)
   if(i%3===0)await sleep(1)
  }
  const min=c.height*.044
  let shot
  if(demo){
   // The bundled tutorial clip has a known contact and no scene gate.
   const poses=track(raw,null,min),hand='right'
   shot={start:0,stamp:peak.t,hand,poses,report:{...analyse(poses,hand),screen:'demo'}}
  }else{
   const point=[peak.point[0]*c.width,peak.point[1]*c.height]
   const ranked=rankContacts(raw,peak.t,min,v.duration,point)
   if(!ranked.length)return null
   const context=sampleContext(detector)
   const {start,poses}=ranked[0]
   for(const i of [15,33,12,6,39,24,18,45,9,21,27,30,36,42,48,0]){
    check()
    if(poses[i])context.add(frames[start+i],poses[i])
    if(hasRacket(context.scores)||context.lines>=2)break
    await sleep(1)
   }
   shot=selectStroke(ranked,context)
   if(!shot)return null
   if(detector&&(isSlice(shot.kind)||shot.kind==='single'||shot.kind==='forehand')){
    const samples=[]
    for(const i of [12,17,21,27,31,35]){
     check()
     if(!shot.poses[i])continue
     let point
     try{point=racketLocation(detector.detect(frames[shot.start+i]).detections,shot.poses[i],shot.hand)}
     catch{break}
     if(point)samples.push({...point,i})
     await sleep(1)
    }
    const motion=racketMotion(samples)
    if(isSlice(shot.kind)&&motion==='up'||!isSlice(shot.kind)&&motion==='down')return null
    if(motion)shot.report.racketMotion=motion
   }
   shot.report.automatic=true
  }
  shot.report.model=model.single?'MoveNet · 二维投影':'MediaPipe · 姿态估计'
  selected=frames.slice(shot.start,shot.start+49)
  return {...shot,frames:selected}
 }finally{
  c.width=0
  for(const frame of frames)if(!selected?.includes(frame))frame.width=0
 }
}

async function locate(check,signal){
 await engine();check()
 if(demo)return inspect({t:71/29.97},null,check,signal,f=>announce('正在分析示例正手',8+41*f,'正在追踪关节和挥拍轨迹。'))
 const detector=await racketModel();check()
 const {c,read}=thumb(640),duration=v.duration
 try{
  return await findStroke(duration,async (t,block)=>{
   await seek(t,signal);check();read()
   const pose=choose(await infer(c),null,c.height*.044)
   check()
   const portion=(block.start+.6*clamp(t-block.start,0,block.end-block.start))/duration
   announce('正在识别击球类型',8+41*portion,'已检查 '+t.toFixed(1)+' / '+duration.toFixed(1)+' 秒 · 请保持页面打开')
   if(Math.round(t*10)%3===0)await sleep(1)
   return pose
  },async (peak,index,count,block)=>{
   const point=[peak.point[0]/c.width,peak.point[1]/c.height]
   return inspect({...peak,point},detector,check,signal,f=>{
    const portion=(block.start+(block.end-block.start)*(.6+.4*(index+f)/count))/duration
    announce(index?'正在核对下一次挥拍':'正在识别击球瞬间',8+41*portion,'自动判断持拍手和挥拍轨迹 · '+Math.round(f*100)+'%')
   })
  },check)
 }finally{c.width=0}
}
function retryUpload(){
 releaseInput();screen('retry');$('retry-title').focus()
}
function loadClip(f){
 if(f&&f.size>500*1024**2){reset();notice(Error('文件超过 500 MB，请先裁剪出一次完整的击球。'));return}
 demo=!f
 const demoFile='assets/demo'
 task(async(check,signal)=>{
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
  if(!Number.isFinite(v.duration)||v.duration>120.1||!v.videoWidth)throw Error('请重新上传一段可播放、时长在 2 分钟内的视频。')
  if(v.duration<1.7){retryUpload();return}
  announce('正在准备动作识别',7,'首次使用会加载本地分析模型，请保持页面打开。')
  const shot=await locate(check,signal)
  if(!shot){check();retryUpload();return}
  const {report,hand,frames,poses,stamp}=shot
  nullAt=stamp
  try{
   check()
   announce('正在生成动作报告',50,handName(hand,report.kind)+' · 原片约 '+stamp.toFixed(2)+' 秒')
   report.photos=await captureEvidence({frames,poses,report,stamp,check,sourceAt:async t=>{
    check();await seek(t,signal);check();return v
   }})
   check();releaseInput()
   const blob=await render({frames,poses,report,hand,demo,stamp},(f,mode)=>announce('正在合成分析视频',52+47*f,mode+' · '+Math.round(f*100)+'%　请让页面保持在前台。'),check)
   report.lessonStart=lessonStart
   check();await showResult(blob,report,hand,check)
  }finally{for(const a of frames)a.width=0}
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
 for(const {time,title} of chaptersFor(report)){
  const b=document.createElement('button'),stamp=document.createElement('span')
  stamp.textContent='00:'+String(time).padStart(time%1?4:2,'0')
  b.append(title,stamp)
  b.onclick=()=>{if(!checkout.chapter())return;out.currentTime=time;out.play().catch(()=>{});out.scrollIntoView({block:'center',behavior:'smooth'})}
  $('chapters').append(b)
 }
 const files=[new File([blob],name,{type:blob.type})]
 $('share').hidden=!navigator.canShare?.({files})
 $('share').onclick=()=>checkout.allowed()&&navigator.share({files}).catch(e=>{if(e.name!=='AbortError')notice(Error('无法调用分享菜单，请点下载视频。'))})
 check()
 await checkout.attach({blob,report,hand,time:nullAt,demo},restored,download)
 check();screen('done');out.muted=true
 // The full replay stays paused until the viewer chooses to use the first watch.

}
setupStudio()
$('retry-title').textContent=noShot
for(const b of document.querySelectorAll('.reset'))b.onclick=reset
$('pick').onclick=$('upload-again').onclick=()=>{file.value='';file.click()}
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
 demo=!!record.demo;nullAt=record.time
 const check=()=>{if(token!==running)throw new DOMException('已取消','AbortError')}
 try{await showResult(record.blob,record.report,record.hand,check,record)}
 catch(e){if(e.name!=='AbortError')notice(e)}
})
