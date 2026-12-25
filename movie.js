import {handName,strokeName} from './strokes.js?v=28'
import {Muxer,ArrayBufferTarget} from './engine/mp4-muxer.mjs'
import {clamp,center,visible,median} from './analysis.js?v=28'

import {drawSwing,rotationInset,lessonFor,stepAt,lessonSeconds,orange,blue} from './skeleton.js?v=28'

export const lessonStart=35, summaryStart=lessonStart+lessonSeconds, duration=summaryStart+6, fps=24
export function chaptersFor(report){
 const items=report.sections.map((s,j)=>({title:s.title,time:5+j*7.5}))
 if(report.lessonStart===lessonStart)items.push({title:'发力示范 · '+report.top.title,time:lessonStart})
 return items
}
export function heldFrame(t){
 return t>=summaryStart||t>=5&&t<lessonStart&&(t-5)%7.5>3.5
}
const mint='#63ead1',lime='#d4fb53',dim='#bbccc6',chalk='#f6fbf7',bg='#071f1c'
const bones=[[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[24,26],[25,27],[26,28]]
function painter(canvas,{frames,poses,report,hand,demo,stamp}){
 const c=canvas.getContext('2d',{alpha:false}),w=frames[0].width,h=frames[0].height
 const {length,score,badge,strength,top,valid,sections}=report
 const kind=report.kind||'forehand',name=strokeName(kind),lesson=lessonFor(top)
 const gold='#ffbf82',base='#10372e',light='#245144'
 const points=poses.map((p,i)=>{
  const near=poses.slice(Math.max(0,i-3),i+4).filter(Boolean).map(center)
  const fallback=center(poses[27])
  return [0,1].map(k=>median(near.map(q=>q[k]))??fallback[k])
 })
 function box(x,y,width,height,color,r=0){
  c.fillStyle=color;c.beginPath()
  if(r&&c.roundRect)c.roundRect(x,y,width,height,r);else c.rect(x,y,width,height)
  c.fill()
 }
 function text(str,x,y,size,color=chalk,bold=600,width=650,align='left'){
  c.fillStyle=color;c.textAlign=align;c.textBaseline='middle'
  c.font=bold+' '+size+'px "PingFang SC","Microsoft YaHei",sans-serif'
  c.fillText(String(str),x,y,width)
 }
 function paragraph(str,y,width=605,size=29){
  const chars=Array.from(str),max=Math.floor(width/size)
  // Balance both lines so the period never sits on a line of its own.
  const split=chars.length<=max?chars.length:Math.ceil(chars.length/2)
  const cut=split+(chars[split]&&'。！，、？'.includes(chars[split])?1:0)
  text(chars.slice(0,cut).join(''),54,y,size,chalk,540,width)
  if(cut<chars.length)text(chars.slice(cut).join(''),54,y+size+11,size,chalk,540,width)
 }
 function shot(i,y,height,section,hold){
  const p=poses[i],[x0,y0]=points[i],width=660
  const ratio=width/height
  const cropH=Math.min(h,w/ratio,length*4.56),cropW=cropH*ratio
  const sx=clamp(x0-cropW/2,0,w-cropW),sy=clamp(y0+length*(kind==='serve'&&i<=30?-.28:.37)-cropH/2,0,h-cropH)
  c.save()
  box(30,y,width,height,base,22);c.clip()
  c.drawImage(frames[i],sx,sy,cropW,cropH,30,y,width,height)
  const project=q=>[30+(q[0]-sx)*width/cropW,y+(q[1]-sy)*height/cropH]
  if(section&&p){
   const ids=section.ids
   c.lineCap='round'
   const mark=(a,b,color)=>{
    c.beginPath();c.moveTo(...project(a));c.lineTo(...project(b))
    c.strokeStyle='#0616118c';c.lineWidth=8;c.stroke()
    c.strokeStyle=color;c.lineWidth=4;c.stroke()
   }
   if(section.mark==='pair'&&visible(p,15,16)){
    mark(p[15],p[16],gold)
   }else if(section.n===39&&visible(p,...ids)){
    const ankles=[(p[27][0]+p[28][0])/2,(p[27][1]+p[28][1])/2]
    mark(p[27],p[28],mint)
    mark(center(p),[center(p)[0],ankles[1]],gold)
    if(section.freeHand&&visible(p,section.freeHand))mark(p[section.freeHand],p[section.freeHand+8],gold)
   }else{
    for(const [a,b] of bones)if(ids.includes(a)&&ids.includes(b)&&visible(p,a,b))
     mark(p[a],p[b],a===23&&b===24?mint:gold)
   }
   for(const k of ids)if(visible(p,k)){
    c.beginPath();c.arc(...project(p[k]),6,0,Math.PI*2);c.fillStyle=lime;c.fill()
    c.strokeStyle=bg;c.lineWidth=2;c.stroke()
   }
  }
  c.restore()
  const label=hold??(section?'慢放':'原片慢放')
  box(44,y+14,288,44,'#001912d9',10)
  text(label+'   /   '+(stamp+(i-27)/30).toFixed(2)+' 秒',59,y+36,22,chalk,600,257)
 }
 function header(t,label){
  box(0,0,720,1080,bg)
  text('RallyLens   /   拍序',30,45,30,lime,720)
  text(label,690,45,26,dim,520,370,'right')
  box(30,82,660,4,light);box(30,82,660*t/duration,4,lime)
  text('单拍训练参考 · '+valid+' 项可评 · 角度和距离受拍摄方向影响',30,1020,21,dim,460)
  text(demo?'Maria Sharapova on Amelia Island · Jack Kennard · CC BY 2.0 · 节选标注':'tennis.mistankite.com    /    '+handName(hand,kind),30,1051,demo?17:21,dim,500)
 }
 function highlights(y){
  text(strength.score>=80?'本拍亮点':'相对强项',32,y,25,mint)
  text(report.highlight,177,y,30,chalk,650,505)
  text(top.rank===1?'进阶挑战':top.rank===2?'继续打磨':'优先改进',32,y+57,25,gold)
  text(top.rank===3?top.issue:top.title,177,y+57,30,chalk,650,505)
 }
 function scoreTitle(y){
  text(score,28,y,111,lime,800,174)
  text('/ 100',184,y+18,31,dim,560)
  text(name+(valid===4?'动作评分':'局部评分'),311,y-26,25,mint)
  text(badge,310,y+22,38,chalk,680,375)
 }
 return t=>{
  if(t<5){
   header(t,demo?'示例复盘':'我的'+name)
   scoreTitle(167)
   const start=Math.max(0,Math.ceil(27-stamp*30))
   shot(Math.min(48,start+Math.floor(t*11)),255,585)
   highlights(891)
  }else if(t>=summaryStart){
   header(t,'这一拍的成绩单')
   scoreTitle(178)
   sections.forEach((s,k)=>{
    const y=306+83*k
    text(s.title,32,y,29)
    box(222,y-6,365,13,light,6)
    if(s.rank)box(222,y-6,s.score*3.65,13,s.rank===1?lime:gold,6)
    text(s.score??'—',686,y,34,s.rank?chalk:dim,680,90,'right')
   })
   highlights(665)
   box(30,789,660,202,base,20)
   text('下一组练习   /   '+top.title,54,830,27,lime)
   paragraph(top.drill,887,600,30)
  }else if(t>=lessonStart){
   const u=(t-lessonStart)/lessonSeconds,i=stepAt(lesson,u)
   header(t,'发力示范 · '+top.title)
   text(handName(hand,kind)+'   /   慢放',32,131,26,dim,600,328)
   for(const [j,label] of lesson.legend.entries()){
    const x=390+150*j
    box(x,127,29,8,j?blue:orange,4)
    text(label,x+40,131,24,chalk,600,109)
   }
   c.save()
   box(30,169,660,440,base,18);c.clip()
   c.translate(30,169);c.scale(660/900,660/900)
   drawSwing(c,top.n,hand,u,false,kind)
   if(top.n===22&&!lesson.noInset)rotationInset(c,u,hand,kind)
   c.restore()
   lesson.steps.forEach(({name},j)=>{
    box(30+j*224,633,212,64,i===j?lime:base,13)
    text(name,136+j*224,665,29,i===j?bg:chalk,650,193,'center')
   })
   paragraph(lesson.steps[i].hint,742,610,29)
   box(30,831,660,156,base,18)
   text('下一球   /   '+top.title,54,867,25,lime)
   paragraph(top.tip,913,600,27)
  }else{
   const j=Math.floor((t-5)/7.5),s=sections[j],u=(t-5)%7.5
   const [a,b]=s.frames,start=Math.max(0,Math.ceil(27-stamp*30),a-6),end=Math.min(48,b+5)
   header(t,'0'+(j+1)+'   /   04     '+s.title)
   const k=u<3.5?-1:u<5.3?0:1
   const i=k<0?roundFrame(start,end,u/3.5):s.frames[k]
   shot(i,108,520,s,k<0?null:s.labels[k])
   const status=!s.rank?'未计分':s.rank===1?'值得保持':s.rank===2?'继续打磨':'建议改进'
   text(status+(s.rank?'   /   '+s.score+' 分':''),32,671,27,s.rank>1?gold:mint)
   text(s.issue,30,728,39,chalk,720)
   text(s.measure,32,784,27,dim,520)
   box(30,831,660,156,base,18)
   text(s.rank?'下一球这样练':'拍摄建议',54,867,25,lime)
   paragraph(s.tip,913,600,27)
  }
 }
}
function roundFrame(a,b,t){return Math.round(a+(b-a)*t)}
const sleep=n=>new Promise(resolve=>setTimeout(resolve,n))
const encoderProfiles=[
 {codec:'avc1.64001f',latencyMode:'quality'},
 {codec:'avc1.4d001f',latencyMode:'quality'},
 {codec:'avc1.42001f',latencyMode:'realtime'}
].map(p=>({width:720,height:1080,bitrate:2600000,framerate:fps,avc:{format:'avc'},...p}))
async function pickEncoderConfig(){
 if(!window.VideoEncoder||!window.VideoFrame)return null
 for(const cfg of encoderProfiles){
  const res=await VideoEncoder.isConfigSupported(cfg).catch(()=>null)
  if(res?.supported)return res.config||cfg
 }
 return null
}
async function mp4(canvas,draw,progress,check,cfg){
 const target=new ArrayBufferTarget()
 const mux=new Muxer({target,video:{codec:'avc',width:720,height:1080,frameRate:fps},fastStart:'in-memory'})
 let failure
 const encoder=new VideoEncoder({output:(chunk,meta)=>{try{mux.addVideoChunk(chunk,meta)}catch(e){failure=e}},error:e=>{failure=e}})
 try{
  encoder.configure(cfg)
  for(let k=0;k<duration*fps;k++){
   check()
   if(failure)throw failure
   const t=k/fps
   // Keep moving portions fluid and encode held annotations at 4 fps.
   if(heldFrame(t)&&k%6&&k!==duration*fps-1)continue
   draw(t)
   const frame=new VideoFrame(canvas,{timestamp:Math.round(t*1e6),duration:Math.round(1e6/fps)})
   try{encoder.encode(frame,{keyFrame:k%48===0})}finally{frame.close()}
   if(encoder.encodeQueueSize>6)await encoder.flush()
   if(k%6===0){progress(t/duration);await sleep(1)}
  }
  await encoder.flush();if(failure)throw failure
  mux.finalize()
  return new Blob([target.buffer],{type:'video/mp4'})
 }finally{if(encoder.state!=='closed')encoder.close()}
}
async function record(canvas,draw,progress,check){
 const mime=window.MediaRecorder&&['video/mp4;codecs=avc1.42001f','video/webm;codecs=vp8','video/webm','video/mp4'].find(m=>MediaRecorder.isTypeSupported(m))
 if(!mime||!canvas.captureStream)throw Error('这个浏览器不能合成视频，请换用新版 Chrome 或 Safari。')
 const stream=canvas.captureStream(fps),chunks=[]
 let rec,error
 try{
  rec=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:2600000})
  const end=new Promise(resolve=>{rec.onstop=resolve})
  rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
  rec.onerror=e=>{error=e.error||Error('视频编码失败')}
  draw(0);rec.start(1000)
  const start=performance.now()
  for(let i=0;i<duration*fps;){
   check()
   if(document.hidden)throw Error('切到后台会中断录制，请保持页面可见后重新生成。')
   if(error)throw error
   draw(i/fps);progress(i/fps/duration)
   await sleep(Math.max(0,start+(i+1)*1000/fps-performance.now()))
   i=Math.max(i+1,Math.floor((performance.now()-start)*fps/1000))
  }
  rec.stop();await end
  if(!chunks.length||error)throw Error('没有录到视频，请换用新版浏览器。')
  return new Blob(chunks,{type:mime.split(';')[0]})
 }finally{if(rec?.state==='recording')rec.stop();stream.getTracks().forEach(t=>t.stop())}
}
export async function render(data,progress,check){
 const canvas=document.createElement('canvas');canvas.width=720;canvas.height=1080
 const draw=painter(canvas,data)
 try{
  const cfg=await pickEncoderConfig()
  if(cfg){
   try{return await mp4(canvas,draw,f=>progress(f,'MP4'),check,cfg)}catch(e){check();console.warn('MP4 fallback',e.name)}
  }
  return await record(canvas,draw,f=>progress(f,'实时录制'),check)
 }finally{canvas.width=0}
}
