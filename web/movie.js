import {Muxer,ArrayBufferTarget} from './engine/mp4-muxer.mjs'
import {clamp,center,visible,median} from './analysis.js?v=21'
import {referenceFor,exampleFor,phaseFrames} from './players.js?v=21'

export const duration=41, fps=24
const mint='#63ead1',lime='#d4fb53',dim='#bbccc6',chalk='#f6fbf7',bg='#071f1c'
const bones=[[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[24,26],[25,27],[26,28]]
function painter(canvas,{frames,poses,report,atlas,hand,demo}){
 const c=canvas.getContext('2d',{alpha:false}),w=frames[0].width,h=frames[0].height
 const pro=referenceFor(report.player,hand),notes=pro.notes
 const example=exampleFor(pro.key)
 const cw=334,ch=377,y=165
 const cropH=Math.min(h,w*ch/cw,report.length*5.4),cropW=cropH*cw/ch
 const points=poses.map((p,j)=>{
  const near=poses.slice(Math.max(0,j-4),j+5).filter(Boolean).map(center)
  const fallback=center(poses[27])
  return [(median(near.map(q=>q[0]))??fallback[0]),(median(near.map(q=>q[1]))??fallback[1])+report.length*.32]
 })
 function box(x,y,w,h,color,r=0){
  c.fillStyle=color;c.beginPath()
  if(r&&c.roundRect)c.roundRect(x,y,w,h,r);else c.rect(x,y,w,h)
  c.fill()
 }
 function label(str,x,y,sz=28,color=chalk,weight=600,max=662){
  c.font=weight+' '+sz+'px "PingFang SC","Microsoft YaHei",system-ui,sans-serif'
  c.textBaseline='middle';c.fillStyle=color;c.fillText(str,x,y,max)
 }
 function paragraph(str,x,y,sz,width,rows=2,color=chalk){
  c.font='550 '+sz+'px "PingFang SC","Microsoft YaHei",system-ui,sans-serif'
  let lines=['']
  for(const ch of str){
   let n=lines.length-1
   if(c.measureText(lines[n]+ch).width>width&&lines.length<rows&&!/[，。、！？]/.test(ch))lines.push(ch)
   else lines[n]+=ch
  }
  lines.forEach((line,i)=>label(line,x,y+i*(sz+10),sz,color,550,width))
 }
 function line(a,b,color,width=4){
  c.beginPath();c.moveTo(...a);c.lineTo(...b);c.strokeStyle=color;c.lineWidth=width;c.stroke()
 }
 function dot(p,color){
  c.beginPath();c.arc(...p,6,0,Math.PI*2);c.fillStyle=color;c.fill();c.lineWidth=2;c.strokeStyle=bg;c.stroke()
 }
 function pictures(i,active,photo){
  const p=poses[i],sx=clamp(points[i][0]-cropW/2,0,w-cropW),sy=clamp(points[i][1]-cropH/2,0,h-cropH)
  const pos=id=>[20+(p[id][0]-sx)*cw/cropW,y+(p[id][1]-sy)*ch/cropH]
  c.save();box(20,y,cw,ch,bg,13);c.clip()
  c.drawImage(frames[i],sx,sy,cropW,cropH,20,y,cw,ch)
  if(p){
   for(const [a,b] of bones){
    if(!visible(p,a,b))continue
    const focus=active?.ids.includes(a)&&active?.ids.includes(b)
    line(pos(a),pos(b),'#09241e66',focus?8:4)
    line(pos(a),pos(b),focus?lime:'#64f7dcaf',focus?5:2.5)
   }
   for(const k of active?.ids||[])if(visible(p,k))dot(pos(k),lime)
   if(active?.n===39&&visible(p,27,28))line(pos(27),pos(28),lime)
  }
  c.restore()
  c.save();box(366,y,cw,ch,bg,13);c.clip()
  if(pro.mirror){c.translate(1066,0);c.scale(-1,1)}
  const sw=352*cw/ch,ox=(384-sw)/2
  if(pro.photos){
   const w=atlas.width/2,h=atlas.height/2
   c.drawImage(atlas,(photo%2)*w,Math.floor(photo/2)*h,w,h,366,y,cw,ch)
  }else c.drawImage(atlas,(i%7)*384+ox,Math.floor(i/7)*352,sw,352,366,y,cw,ch)
  if(active&&notes?.[i]){
   for(const chain of notes[i]){
    const a=chain.map(([x,z])=>[366+(x-ox)*cw/sw,y+z*ch/352])
    a.forEach((q,j)=>{if(j)line(a[j-1],q,lime,4)})
    a.forEach(q=>dot(q,lime))
   }
  }
  c.restore()
 }
 return t=>{
  const phase=t<5?-1:t<35?Math.floor((t-5)/7.5):4
  const recap=phase===4
  const s=recap?report.top:report.sections[phase]
  const elapsed=phase===-1?t:recap?t-35:t-5-phase*7.5
  const i=phase===-1?Math.min(48,Math.floor(t*10)):recap?s.n:s.n-12+Math.min(12,Math.floor(elapsed*7))
  box(0,0,720,1080,bg)
  label('RallyLens  /  拍序',24,43,30,lime,750)
  label('正手发力链',516,43,28,dim,550,177)
  box(20,83,680,4,'#335049',2);box(20,83,680*t/duration,4,lime,2)
  label(demo?'示例  ·  '+example.name:'你的正手',23,127,26,mint,650,320)
  label(pro.label,370,127,26,lime,650,322)
  const photo=phaseFrames.indexOf(s?.n??27)
  pictures(i,i===s?.n?s:null,photo)
  label(i===27?'触球附近':(i<27?'触球前 ':'触球后 ')+(Math.abs(i-27)/30).toFixed(2)+' 秒',23,579,25,dim)
  label(pro.photos?'实拍定格':phase===-1?'同步慢放':i===s.n?'关键帧定格':'慢放观察',558,579,24,dim,550,138)
  if(phase===-1){
   label('看清一次正手发力',22,664,50,chalk,750)
   paragraph(pro.photos?'左侧慢放本次正手，右侧用四张不同时刻的实拍照片，分环节对照动作。':'用触球帧对齐两段实拍，先看腿和躯干，再看持拍手与身体的距离。',24,746,32,670)
   box(21,844,678,123,'#163c33',18)
   label(report.top.rank>1?'优先检查 · '+report.top.title:'继续保持',44,880,26,mint)
   label(report.top.issue,44,928,33,lime,700,634)
  }else if(recap){
   label('下一组练习  /  '+s.title,22,656,40,lime,720)
   paragraph(s.drill,24,733,31,670,4)
   paragraph('练完自查  /  '+s.check,24,910,26,669,3,dim)
  }else{
   label(s.title+(s.rank>1?'  /  '+s.issue:!s.rank?'  /  画面不足':''),22,643,37,chalk,760)
   label(s.measure,23,700,29,mint,620,670)
   paragraph(s.reference,23,759,28,670,2,dim)
   box(20,842,680,143,'#173e34',15)
   label('试着这样做',41,872,24,lime)
   paragraph(s.tip,41,915,29,638)
  }
  label('二维画面估计，不能测出实际力量或髋肩旋转角度。',24,1010,20,dim,500)
  const credit=pro.photos?pro.photos[photo]:pro.credit
  label(credit+' · '+(pro.photos?'裁切':'节选、裁切、标注')+(pro.mirror?'、镜像':''),24,1038,16,dim,450)
  label((demo?example.credit+' · ':'')+'tennis.mistankite.com/credits.html#'+pro.key,24,1062,16,dim,450)
 }
}
const sleep=n=>new Promise(resolve=>setTimeout(resolve,n))
const config={codec:'avc1.42001f',width:720,height:1080,bitrate:2600000,framerate:fps,avc:{format:'avc'},latencyMode:'realtime'}
async function mp4(canvas,draw,progress,check){
 const target=new ArrayBufferTarget()
 const mux=new Muxer({target,video:{codec:'avc',width:720,height:1080,frameRate:fps},fastStart:'in-memory'})
 let failure
 const encoder=new VideoEncoder({output:(chunk,meta)=>{try{mux.addVideoChunk(chunk,meta)}catch(e){failure=e}},error:e=>{failure=e}})
 try{
  encoder.configure(config)
  for(let k=0;k<duration*fps;k++){
   check()
   if(failure)throw failure
   const t=k/fps
   // Keep moving portions fluid and encode held annotations at 4 fps.
   if((t>=35||t>=5&&(t-5)%7.5>1.8)&&k%6&&k!==duration*fps-1)continue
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
  if(window.VideoEncoder&&window.VideoFrame&&(await VideoEncoder.isConfigSupported(config).catch(()=>null))?.supported){
   try{return await mp4(canvas,draw,f=>progress(f,'MP4'),check)}catch(e){check();console.warn('MP4 fallback',e.name)}
  }
  return await record(canvas,draw,f=>progress(f,'实时录制'),check)
 }finally{canvas.width=0}
}
