import {analyse,choose,track,clamp} from './analysis.js?v=28'
import {setupStudio} from './lesson.js?v=28'
import {handName,strokeName,isSlice} from './strokes.js?v=28'
import {checkout} from './payments.js?v=28'
import {setupSharing} from './sharing.js?v=28'
import {render,lessonStart,chaptersFor} from './movie.js?v=28'
import {showReport,clearReport} from './report.js?v=28'
import {captureEvidence} from './evidence.js?v=28'
import {baseline,courtLines,racketScore,hasRacket,racketLocation,racketMotion} from './screening.js?v=28'
import {findStroke,rankContacts,selectStroke,resolveMotionConflict,manualStroke,radius,noShot} from './auto.js?v=28'
import {bindInteractivePlayer} from './player.js?v=28'
import {setupPosterDialog} from './poster.js?v=28'
import {listEntries,saveEntry,deleteEntry,buildEntry,summarizeProgress,makeThumb,renderJournalSection} from './journal.js?v=28'

const $=id=>document.getElementById(id)
const v=$('input'),out=$('output'),file=$('file')
const sharing=setupSharing(checkout)
const poster=setupPosterDialog()
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))

let sourceURL,resultURL,model,modelMode='VIDEO',modelDelegate='CPU',clock=0,running=0,demo=false,job,nullAt=0
let activePlayer=null,activeFrames=[],activeShot=null,lastFile=null,lastWindow=null,movieReady=false,renderToken=0
let journalFilter='all',journalCache=[]

function screen(name){
 for(const id of ['home','retry','busy','done'])$(id).hidden=name!==id
 $('error').hidden=true;window.scrollTo(0,0)
}
function announce(title,percent,note){
 $('status').textContent=title;$('progress').value=percent;$('message').textContent=note
}
function freeFrames(list,keepSet=null){
 for(const f of list||[])if(f&&!keepSet?.has(f))f.width=0
}
function setFilmView(mode){
 const interactive=mode==='interactive'&&!$('interactive-box').hidden
 $('tab-interactive').setAttribute('aria-selected',String(interactive))
 $('tab-movie').setAttribute('aria-selected',String(!interactive))
 $('interactive-box').hidden=!interactive
 $('movie-box').hidden=interactive
 if(interactive){out.pause();activePlayer?.resume()}
 else activePlayer?.pause()
}
function stopResult(keepCache=null){
 const keepSet=keepCache?.frames?new Set(keepCache.frames):null
 renderToken++
 activePlayer?.dispose();activePlayer=null
 freeFrames(activeFrames,keepSet);activeFrames=[]
 if(lastWindow){
  if(lastWindow!==keepCache)freeFrames(lastWindow.frames,keepSet)
  lastWindow=null
 }
 activeShot=null;movieReady=false
 poster.clear()
 sharing.clear()
 clearReport()
 checkout.clear()
 out.pause();out.removeAttribute('src');out.load()
 if(resultURL)URL.revokeObjectURL(resultURL)
 resultURL=null;$('save').removeAttribute('href')
 $('share').disabled=false;$('share-quick').disabled=false
 $('view-tabs').hidden=true
 $('interactive-box').hidden=true
 $('movie-box').hidden=false
 $('render-bar').hidden=true
 $('next-shot').hidden=true
 $('adjust-panel').hidden=true
 $('adjust-panel').open=false
}
function releaseInput(){
 const preview=$('manual-preview')
 if(preview){preview.pause();preview.removeAttribute('src');preview.load()}
 v.pause();v.removeAttribute('src');v.load()
 if(sourceURL)URL.revokeObjectURL(sourceURL)
 sourceURL=null;file.value=''
}
function reset(){
 running++;job?.abort();lastFile=null;stopResult();releaseInput();screen('home');checkout.history();refreshJournal()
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

// Share one FilesetResolver and prefer GPU acceleration with automatic CPU/MoveNet fallback.
let visionFilesPromise
async function visionFiles(){
 if(!visionFilesPromise)visionFilesPromise=(async()=>{
  const mod=await import('./engine/vision_bundle.mjs')
  const files=await mod.FilesetResolver.forVisionTasks(new URL('./engine',import.meta.url).href)
  return {mod,files}
 })().catch(e=>{visionFilesPromise=null;throw e})
 return visionFilesPromise
}
function hasWebGL2(){
 try{
  const c=document.createElement('canvas'),gl=c.getContext('webgl2')
  if(!gl)return false
  gl.getExtension('WEBGL_lose_context')?.loseContext()
  return true
 }catch{return false}
}
async function createPoseLandmarker(delegate){
 const {mod:{PoseLandmarker},files}=await visionFiles()
 return PoseLandmarker.createFromOptions(files,{
  baseOptions:{modelAssetPath:new URL('./engine/pose_landmarker_lite.task',import.meta.url).href,delegate},
  runningMode:'VIDEO',numPoses:2,minPoseDetectionConfidence:.37,minPosePresenceConfidence:.4,minTrackingConfidence:.45
 })
}
async function engine(){
 if(model)return model
 const webgl=hasWebGL2()
 if(!webgl){model=await (await import('./cpu.js')).cpuEngine();return model}
 for(const delegate of ['GPU','CPU']){
  try{
   model=await createPoseLandmarker(delegate)
   modelDelegate=delegate;modelMode='VIDEO'
   return model
  }catch(e){console.warn('Pose '+delegate+' fallback',e.name,e.message)}
 }
 try{model=await (await import('./cpu.js')).cpuEngine();return model}
 catch{throw Error('姿态模型加载失败。请检查网络后重试，或在最新版 Chrome 中打开本站。')}
}
// Switch runningMode cleanly between IMAGE (non-contiguous coarse scans) and
// VIDEO (contiguous 30 Hz windows) so stale ROI/smoothing state never leaks across jumps.
async function setPoseMode(mode){
 if(!model||model.single)return
 if(mode==='VIDEO'&&modelMode==='VIDEO'){
  try{await model.setOptions({runningMode:'IMAGE'});modelMode='IMAGE'}catch{}
 }
 if(modelMode!==mode){
  try{await model.setOptions({runningMode:mode});modelMode=mode}
  catch{ /* Keep current mode if setOptions is unavailable. */ }
 }
}
function extractPoses(result,c){
 return result.landmarks.map((arr,i)=>arr.map((l,k)=>{
  const xyz=result.worldLandmarks?.[i]?.[k]
  return [l.x*c.width,l.y*c.height,l.visibility??1,xyz?.x,xyz?.y,xyz?.z]
 }))
}
async function infer(c,mode='VIDEO'){
 if(model.single)return model.infer(c,null)
 try{
  if(mode==='IMAGE'&&modelMode==='IMAGE')return extractPoses(model.detect(c),c)
  return extractPoses(model.detectForVideo(c,clock+=34),c)
 }catch{
  // If GPU fails mid-run, downgrade to MediaPipe CPU first before MoveNet.
  try{model.close()}catch{}
  if(modelDelegate==='GPU'){
   try{
    model=await createPoseLandmarker('CPU')
    modelDelegate='CPU';modelMode='VIDEO'
    await setPoseMode(mode)
    if(mode==='IMAGE'&&modelMode==='IMAGE')return extractPoses(model.detect(c),c)
    return extractPoses(model.detectForVideo(c,clock+=34),c)
   }catch{}
  }
  model=await (await import('./cpu.js')).cpuEngine()
  return model.infer(c,null)
 }
}
let detectorPromise
async function racketModel(){
 if(!detectorPromise)detectorPromise=(async()=>{
  const {mod:{ObjectDetector},files}=await visionFiles()
  const delegates=hasWebGL2()?['GPU','CPU']:['CPU']
  for(const delegate of delegates){
   try{
    return await ObjectDetector.createFromOptions(files,{
     baseOptions:{modelAssetPath:new URL('./engine/efficientdet_lite0.tflite',import.meta.url).href,delegate},
     runningMode:'IMAGE',categoryAllowlist:['tennis racket'],scoreThreshold:.25,maxResults:4})
   }catch{}
  }
  return null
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

// Sample a contiguous 30 Hz window around peak.t and evaluate automatically or manually.
async function inspect(peak,detector,check,signal,progress,manualOpts=null){
 const pad=demo?0:radius,total=49+2*pad
 const {c,read}=thumb(800),frames=[],raw=[]
 let keepWindow=false,selected=null
 try{
  await setPoseMode('VIDEO')
  for(let i=0;i<total;i++){
   check()
   const t=peak.t+(i-27-pad)/30
   await seek(t,signal);check()
   read()
   raw.push(t<0||t>=v.duration?[]:await infer(c,'VIDEO'));check()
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
   const poses=track(raw,null,min),hand='right'
   shot={start:0,stamp:peak.t,hand,kind:'forehand',poses,report:{...analyse(poses,hand),screen:'demo'}}
  }else if(manualOpts){
   const centerPose=choose(raw[27+pad]||[],null,min)
   const pt=centerPose?null:null
   shot=manualStroke(raw,peak.t,min,v.duration,pt,manualOpts.kind,manualOpts.hand,0)
   if(!shot)return null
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
     let pt
     try{pt=racketLocation(detector.detect(frames[shot.start+i]).detections,shot.poses[i],shot.hand)}
     catch{break}
     if(pt)samples.push({...pt,i})
     await sleep(1)
    }
    const motion=racketMotion(samples)
    if(motion){
     shot=resolveMotionConflict(ranked,context,shot,motion)
     if(!shot)return null
     shot.report.racketMotion=motion
    }
   }
   shot.report.automatic=true
  }
  shot.report.model=model.single?'MoveNet · 二维投影':'MediaPipe · '+(modelDelegate==='GPU'?'GPU 加速':'姿态估计')
  selected=frames.slice(shot.start,shot.start+49)
  const baseShift=shot.start-pad
  const windowCache=demo?null:{raw,anchor:peak.t,baseShift,min,duration:v.duration,point:peak.point?[peak.point[0]*c.width,peak.point[1]*c.height]:null,frames}
  if(windowCache)keepWindow=true
  return {...shot,frames:selected,windowCache}
 }finally{
  c.width=0
  if(!keepWindow){
   for(const frame of frames)if(!selected?.includes(frame))frame.width=0
  }
 }
}

async function locate(check,signal,startAt=0){
 // Load pose and racket models in parallel to cut cold-start wait time.
 const [,detector]=await Promise.all([engine(),demo?Promise.resolve(null):racketModel()])
 check()
 if(demo)return inspect({t:71/29.97},null,check,signal,f=>announce('正在分析示例正手',10+75*f,'正在追踪关节和挥拍轨迹。'))
 const {c,read}=thumb(640),duration=v.duration
 try{
  await setPoseMode('IMAGE')
  return await findStroke(duration,async (t,block)=>{
   await setPoseMode('IMAGE')
   await seek(t,signal);check();read()
   const pose=choose(await infer(c,'IMAGE'),null,c.height*.044)
   check()
   const span=Math.max(.1,duration-startAt)
   const portion=(block.start-startAt+.6*clamp(t-block.start,0,block.end-block.start))/span
   announce('正在识别击球类型',10+70*clamp(portion,0,1),'已检查 '+t.toFixed(1)+' / '+duration.toFixed(1)+' 秒 · 请保持页面打开')
   if(Math.round(t*10)%3===0)await sleep(1)
   return pose
  },async (peak,index,count,block)=>{
   const point=[peak.point[0]/c.width,peak.point[1]/c.height]
   return inspect({...peak,point},detector,check,signal,f=>{
    const span=Math.max(.1,duration-startAt)
    const portion=(block.start-startAt+(block.end-block.start)*(.6+.4*(index+f)/count))/span
    announce(index?'正在核对下一次挥拍':'正在识别击球瞬间',10+70*clamp(portion,0,1),'自动判断持拍手和挥拍轨迹 · '+Math.round(f*100)+'%')
   })
  },check,{startAt})
 }finally{c.width=0}
}

function showRetryScreen(canManual){
 const panel=$('manual-panel'),preview=$('manual-preview'),slider=$('manual-time'),clockOut=$('manual-clock')
 if(canManual&&sourceURL&&Number.isFinite(v.duration)&&v.duration>=1.7){
  panel.hidden=false;panel.open=false
  const minT=.55,maxT=Math.max(minT+.1,v.duration-.75)
  const initial=clamp(v.duration/2,minT,maxT)
  slider.min=minT.toFixed(2);slider.max=maxT.toFixed(2);slider.value=initial.toFixed(2)
  clockOut.textContent=initial.toFixed(2)+' s'
  preview.src=sourceURL
  preview.onloadedmetadata=()=>{preview.currentTime=initial}
  slider.oninput=()=>{
   const t=Number(slider.value)
   clockOut.textContent=t.toFixed(2)+' s'
   preview.currentTime=t
  }
 }else{
  panel.hidden=true
  releaseInput()
 }
 screen('retry')
 $('retry-title').focus()
}

function buildDownloadName(report,ext){
 const day=new Date().toISOString().slice(0,10).replaceAll('-','')
 const kind=strokeName(report.kind||'forehand')
 const pts=Number.isFinite(report.score)?'-'+report.score+'分':''
 return 'RallyLens-'+kind+pts+'-'+day+'.'+ext
}

function bindMovieReady(blob,report,hand,check,restored=null){
 return (async()=>{
  if(blob.size<5000)throw Error('视频未能正确生成，请换用新版浏览器。')
  if(resultURL)URL.revokeObjectURL(resultURL)
  resultURL=URL.createObjectURL(blob)
  const ext=blob.type.includes('mp4')?'mp4':'webm'
  const name=buildDownloadName(report,ext)
  out.src=resultURL
  const download={href:resultURL,name,label:'下载 '+ext.toUpperCase()+' 视频 · '+(blob.size/1048576).toFixed(1)+' MB'}
  $('chapters').replaceChildren()
  for(const {time,title} of chaptersFor(report)){
   const b=document.createElement('button'),stampEl=document.createElement('span')
   stampEl.textContent='00:'+String(time).padStart(time%1?4:2,'0')
   b.append(title,stampEl)
   b.onclick=()=>{
    if(!checkout.chapter())return
    setFilmView('movie')
    out.currentTime=time;out.play().catch(()=>{})
    out.scrollIntoView({block:'center',behavior:'smooth'})
   }
   $('chapters').append(b)
  }
  check()
  await checkout.attach({blob,report,hand,time:nullAt,demo},restored,download)
  check()
  sharing.attach(blob,download,$('result-heading').textContent)
  movieReady=true
  $('tab-movie').disabled=false
  $('tab-movie').textContent='完整分析视频'
  $('share').disabled=false;$('share-quick').disabled=false
  $('render-bar').hidden=true
  out.muted=true
 })()
}

// Show report, interactive trail player and journal immediately while MP4 renders in the background.
async function showInstantResult(shot,check,{recordJournal=true,keepCache=null}={}){
 const {report,hand,frames,poses,stamp,windowCache}=shot
 stopResult(keepCache)
 nullAt=stamp
 activeFrames=frames
 lastWindow=windowCache||null
 activeShot={report,hand,frames,poses,stamp}

 // Compare against local training journal & optionally persist non-demo shots.
 let progress=null
 if(!demo){
  const existing=await listEntries()
  const entry=buildEntry({report,hand,stamp,thumb:await makeThumb(frames[27])})
  progress=summarizeProgress(existing,entry)
  if(recordJournal){
   await saveEntry(entry)
   journalCache=await listEntries()
  }
 }
 check()
 // Show interactive player + full report right away (0-second wait for report!).
 $('view-tabs').hidden=false
 $('interactive-box').hidden=false
 $('tab-movie').disabled=true
 $('tab-movie').textContent='完整视频合成中…'
 setFilmView('interactive')
 activePlayer=bindInteractivePlayer({frames,poses,report,hand,stamp})
 showReport(report,hand,stamp,demo,{onSelect:s=>activePlayer?.setSection(s),progress})

 // Setup post-report calibration & multi-shot "next shot" entry for personal clips.
 if(!demo&&lastWindow){
  $('adjust-panel').hidden=false
  $('adjust-kind').value=report.kind||'forehand'
  $('adjust-hand').value=hand
  $('adjust-shift').value=String(clamp((shot.shift??lastWindow.baseShift)-lastWindow.baseShift,-3,3))
 }
 $('next-shot').hidden=demo||!lastFile||!Number.isFinite(v.duration)||v.duration<=stamp+1.4

 // Show non-blocking background render progress while MP4 encodes.
 $('render-bar').hidden=false
 $('render-progress').value=0
 $('render-note').textContent='报告已就绪 · 正在后台合成 49 秒 MP4 视频 (0%)…'
 $('save').querySelector('span').textContent='视频合成中…'
 $('share').disabled=true;$('share-quick').disabled=true
 $('chapters').replaceChildren()
 screen('done')

 // Kick off background MP4 synthesis without blocking the user from exploring the report.
 const bgToken=++renderToken
 const bgCheck=()=>{check();if(bgToken!==renderToken)throw new DOMException('已取消','AbortError')}
 report.lessonStart=lessonStart
 render({frames,poses,report,hand,demo,stamp},(f,mode)=>{
  if(bgToken!==renderToken)return
  const pct=Math.round(f*100)
  $('render-progress').value=pct
  $('render-note').textContent='正在后台合成分析视频 ('+mode+' · '+pct+'%)…'
  $('save').querySelector('span').textContent='视频合成中 · '+pct+'%'
 },bgCheck).then(async blob=>{
  bgCheck()
  await bindMovieReady(blob,report,hand,bgCheck)
 }).catch(e=>{
  if(bgToken!==renderToken||e.name==='AbortError')return
  $('render-bar').hidden=false
  $('render-note').textContent='完整视频合成失败：'+(e.message||'请尝试使用新版 Chrome 或 Safari。')
  $('tab-movie').textContent='视频合成失败'
  $('save').querySelector('span').textContent='无法生成视频'
 })
}

// Restored historical clips from IndexedDB already have an encoded video Blob (no raw 49 frames).
async function showRestoredResult(blob,report,hand,check,restored){
 stopResult()
 showReport(report,hand,nullAt,demo)
 $('view-tabs').hidden=true
 $('interactive-box').hidden=true
 $('movie-box').hidden=false
 activeShot={report,hand,frames:null,poses:null,stamp:nullAt}
 await bindMovieReady(blob,report,hand,check,restored)
 screen('done')
}

async function openVideoSource(f,check,signal){
 const demoFile='assets/demo'
 const paths=demo?(v.canPlayType('video/mp4; codecs="avc1.42E01E"')?[demoFile+'.mp4',demoFile+'.webm']:[demoFile+'.webm',demoFile+'.mp4']):[sourceURL=URL.createObjectURL(f)]
 for(let i=0;i<paths.length;i++){
  check()
  try{
   if(demo){
    const response=await fetch(paths[i],{signal})
    if(!response.ok)throw Error('示例视频暂时无法加载。')
    const blob=await response.blob();check()
    if(sourceURL)URL.revokeObjectURL(sourceURL)
    sourceURL=URL.createObjectURL(blob)
   }
   await waitMedia('loadeddata',signal,()=>{v.src=sourceURL;v.load()});break
  }catch(e){if(i===paths.length-1)throw e}
 }
 check()
 if(!Number.isFinite(v.duration)||v.duration>120.1||!v.videoWidth)throw Error('请重新上传一段可播放、时长在 2 分钟内的视频。')
}

function loadClip(f,{startAt=0}={}){
 if(f&&f.size>500*1024**2){reset();notice(Error('文件超过 500 MB，请先裁剪出一次完整的击球。'));return}
 demo=!f
 if(f)lastFile=f;else lastFile=null
 task(async(check,signal)=>{
  announce('正在读取视频',4,'原片在本机处理。请保持页面打开。')
  if(!startAt){
   releaseInput()
   await openVideoSource(f,check,signal)
  }else if(!sourceURL||!v.videoWidth){
   await openVideoSource(f,check,signal)
  }
  if(v.duration<1.7){showRetryScreen(false);return}
  announce('正在准备动作识别',9,'首次使用会加载本地分析模型，请保持页面打开。')
  const shot=await locate(check,signal,startAt)
  if(!shot){
   check()
   if(startAt>0){
    screen('done')
    notice(Error('后面没有找到更多清晰的击球。'))
    return
   }
   showRetryScreen(!demo)
   return
  }
  const {report,hand,frames,poses,stamp}=shot
  announce('正在截取关键帧并生成报告',88,handName(hand,report.kind)+' · 原片约 '+stamp.toFixed(2)+' 秒')
  report.photos=await captureEvidence({frames,poses,report,stamp,check,sourceAt:async t=>{
   check();await seek(t,signal);check();return v
  }})
  check()
  if(demo)releaseInput()
  await showInstantResult(shot,check)
 })
}

// Run P0 manual fallback from the retry screen using user-selected contact time, stroke and hand.
function runManualAnalysis(){
 if(!sourceURL||!v.videoWidth)return
 const t=Number($('manual-time').value),kind=$('manual-kind').value,hand=$('manual-hand').value
 const preview=$('manual-preview')
 if(preview)preview.pause()
 task(async(check,signal)=>{
  announce('正在按手动位置分析',12,handName(hand,kind)+' · 约 '+t.toFixed(2)+' 秒')
  await engine();check()
  const shot=await inspect({t},null,check,signal,f=>announce('正在追踪这一拍的动作',15+70*f,'提取 30 Hz 骨架轨迹 · '+Math.round(f*100)+'%'),{kind,hand})
  if(!shot){check();showRetryScreen(true);notice(Error('该位置附近未能稳定识别出全身关节，请拖动到球员清晰入镜的触球瞬间再试。'));return}
  announce('正在生成动作报告',88,handName(hand,kind)+' · 原片约 '+shot.stamp.toFixed(2)+' 秒')
  shot.report.photos=await captureEvidence({frames:shot.frames,poses:shot.poses,report:shot.report,stamp:shot.stamp,check,sourceAt:async at=>{
   check();await seek(at,signal);check();return v
  }})
  check()
  await showInstantResult(shot,check)
 })
}

// Run P0 in-report calibration directly from cached 73-frame pose window (<20ms!).
function applyAdjustment(){
 if(!lastWindow)return
 const kind=$('adjust-kind').value,hand=$('adjust-hand').value,delta=Number($('adjust-shift').value)||0
 const cached=lastWindow
 const targetShift=clamp((cached.baseShift||0)+delta,-radius,radius)
 const shot=manualStroke(cached.raw,cached.anchor,cached.min,cached.duration,cached.point,kind,hand,targetShift)
 if(!shot){notice(Error('该设置下可见关节不足两项，请换一个动作类型或触球帧偏移。'));return}
 shot.report.model=model?.single?'MoveNet · 二维投影':'MediaPipe · '+(modelDelegate==='GPU'?'GPU 加速':'姿态估计')
 const selected=cached.frames.slice(shot.start,shot.start+49)
 const token=++running
 const check=()=>{if(token!==running)throw new DOMException('已取消','AbortError')}
 // Preserve cached window frames across stopResult via keepCache.
 ;(async()=>{
  shot.report.photos=await captureEvidence({frames:selected,poses:shot.poses,report:shot.report,stamp:shot.stamp,check,sourceAt:async()=>null})
  check()
  await showInstantResult({...shot,frames:selected,windowCache:cached},check,{recordJournal:false,keepCache:cached})
 })().catch(e=>{
  if(e.name!=='AbortError')notice(e)
 })
}

// Local training journal on home screen
async function refreshJournal(){
 journalCache=await listEntries()
 renderJournalSection(journalCache,{
  filter:journalFilter,
  onFilter:k=>{journalFilter=k;refreshJournal()},
  onOpen:openJournalDetail,
  onDelete:async id=>{
   if(!confirm('确认删除这条本机训练记录？'))return
   await deleteEntry(id);await refreshJournal()
  }
 })
}
function openJournalDetail(entry){
 const box=$('journal-detail'),modal=$('journal-modal')
 if(!box||!modal)return
 $('journal-modal-title').textContent=handName(entry.hand,entry.kind)+' · '+entry.score+' 分'
 box.replaceChildren()
 const head=document.createElement('p')
 head.textContent=new Date(entry.created).toLocaleString('zh-CN')+' · '+entry.badge+' · 本拍亮点：'+entry.highlight
 const grid=document.createElement('div');grid.className='j-grid'
 for(const s of entry.sections||[]){
  const card=document.createElement('div');card.className='j-card'
  const sm=document.createElement('small'),st=document.createElement('strong'),ms=document.createElement('small')
  sm.textContent=s.title;st.textContent=s.score!=null?s.score+' 分':'未计分';ms.textContent=s.measure||''
  card.append(sm,st,ms);grid.append(card)
 }
 const tip=document.createElement('p')
 tip.textContent='优先改进（'+entry.top.title+'）：'+entry.top.tip
 box.append(head,grid,tip)
 modal.showModal()
}

setupStudio()
$('retry-title').textContent=noShot
for(const b of document.querySelectorAll('.reset'))b.onclick=reset
$('pick').onclick=$('upload-again').onclick=()=>{file.value='';file.click()}
file.onchange=()=>{if(file.files[0])loadClip(file.files[0])}
$('demo').onclick=()=>loadClip()
$('manual-run').onclick=runManualAnalysis
$('adjust-apply').onclick=applyAdjustment
$('next-shot').onclick=()=>{if(lastFile)loadClip(lastFile,{startAt:nullAt+.9})}
$('tab-interactive').onclick=()=>setFilmView('interactive')
$('tab-movie').onclick=()=>{if(movieReady)setFilmView('movie')}
$('poster-btn').onclick=()=>{
 if(!activeShot)return
 poster.open({
  report:activeShot.report,hand:activeShot.hand,stamp:activeShot.stamp,
  frame:activeShot.frames?.[27]||null,poses:activeShot.poses||null,photos:activeShot.report.photos||null
 })
}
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
 try{await showRestoredResult(record.blob,record.report,record.hand,check,record)}
 catch(e){if(e.name!=='AbortError')notice(e)}
})
refreshJournal()
