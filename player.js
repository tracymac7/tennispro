import {clamp,center,visible,median,angle} from './analysis.js?v=28'
import {drawSwing,contact} from './skeleton.js?v=28'
import {handName} from './strokes.js?v=28'

const bones=[[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[24,26],[25,27],[26,28]]
const speeds=[.25,.5,.1,1]

// Map user 49-frame index (contact at frame 27) onto the 3D teaching timeline
// (contact at 0.625) so both views strike the ball at the exact same instant.
export function syncLessonTime(index){
 const i=clamp(index,0,48)
 if(i<=27)return .14+(i/27)*(contact-.14)
 return contact+((i-27)/21)*(.96-contact)
}

export function wristTrail(poses,hand,upTo,maxLen=18){
 const w=hand==='right'?16:15
 const end=clamp(Math.floor(upTo),0,poses.length-1)
 const start=Math.max(0,end-maxLen)
 const pts=[]
 for(let i=start;i<=end;i++){
  const p=poses[i]
  if(visible(p,w))pts.push({i,x:p[w][0],y:p[w][1]})
 }
 return pts
}

export function bindInteractivePlayer({frames,poses,report,hand,stamp}){
 const $=id=>document.getElementById(id)
 const box=$('interactive-box'),canvas=$('interactive-stage')
 if(!box||!canvas||!frames?.length)return {setSection(){},pause(){},dispose(){}}
 const ctx=canvas.getContext('2d',{alpha:false})
 const playBtn=$('play-toggle'),prevBtn=$('play-prev'),nextBtn=$('play-next')
 const range=$('play-range'),speedBtn=$('play-speed'),clockEl=$('play-clock')
 const trailBtn=$('play-trail'),marksBtn=$('play-marks'),compareBtn=$('play-compare')
 const phaseButtons=Array.from($('play-phases')?.children||[])
 const kind=report.kind||'forehand',length=report.length
 const w=frames[0].width,h=frames[0].height
 const centers=poses.map((p,i)=>{
  const near=poses.slice(Math.max(0,i-3),i+4).filter(Boolean).map(center)
  const fallback=center(poses[27]||poses.find(Boolean))
  return [0,1].map(k=>median(near.map(q=>q[k]))??fallback[k])
 })
 let section=report.top||report.sections[0]
 let framePos=0,rateIndex=0,trailOn=true,marksOn=true,compareOn=false
 let playing=!matchMedia('(prefers-reduced-motion: reduce)').matches
 let raf=0,lastNow=0,disposed=false,isVisible=!window.IntersectionObserver

 // Pre-render 3D comparison onto an offscreen canvas at its native 900x600 size.
 const rigCanvas=document.createElement('canvas')
 rigCanvas.width=900;rigCanvas.height=600
 const rigCtx=rigCanvas.getContext('2d',{alpha:false})

 function drawUserPanel(x,y,pw,ph,idx){
  const i=clamp(Math.round(idx),0,frames.length-1)
  const p=poses[i],[x0,y0]=centers[i]
  const ratio=pw/ph
  const cropH=Math.min(h,w/ratio,length*4.6),cropW=cropH*ratio
  const sx=clamp(x0-cropW/2,0,w-cropW)
  const sy=clamp(y0+length*(kind==='serve'&&i<=30?-.28:.32)-cropH/2,0,h-cropH)
  const project=q=>[x+(q[0]-sx)*pw/cropW,y+(q[1]-sy)*ph/cropH]
  ctx.save()
  ctx.beginPath();ctx.rect(x,y,pw,ph);ctx.clip()
  ctx.drawImage(frames[i],sx,sy,cropW,cropH,x,y,pw,ph)
  // Draw glowing wrist swing path trail
  if(trailOn){
   const trail=wristTrail(poses,hand,i,18)
   if(trail.length>=2){
    ctx.lineCap='round';ctx.lineJoin='round'
    for(let k=1;k<trail.length;k++){
     const frac=k/(trail.length-1)
     const a=project([trail[k-1].x,trail[k-1].y]),b=project([trail[k].x,trail[k].y])
     ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1])
     ctx.strokeStyle='rgba(7,31,28,'+(0.55*frac)+')'
     ctx.lineWidth=3+9*frac;ctx.stroke()
     ctx.strokeStyle=trail[k].i>=25&&trail[k].i<=29?'rgba(255,171,87,'+(0.35+0.65*frac)+')':'rgba(212,251,83,'+(0.22+0.78*frac)+')'
     ctx.lineWidth=2+5*frac;ctx.stroke()
    }
    const tip=project([trail.at(-1).x,trail.at(-1).y])
    if(Math.abs(i-27)<=2){
     const flash=1-Math.abs(i-27)/3
     ctx.beginPath();ctx.arc(tip[0],tip[1],14+(1-flash)*14,0,Math.PI*2)
     ctx.strokeStyle='rgba(212,251,83,'+flash+')';ctx.lineWidth=3;ctx.stroke()
    }
    ctx.beginPath();ctx.arc(tip[0],tip[1],6,0,Math.PI*2)
    ctx.fillStyle='#d4fb53';ctx.fill();ctx.strokeStyle='#081f19';ctx.lineWidth=2;ctx.stroke()
   }
  }
  // Draw active section joints & subtle skeleton
  if(marksOn&&p){
   const ids=section?.ids||[]
   ctx.lineCap='round'
   for(const [a,b] of bones){
    if(!visible(p,a,b))continue
    const active=ids.includes(a)&&ids.includes(b)
    const A=project(p[a]),B=project(p[b])
    ctx.beginPath();ctx.moveTo(A[0],A[1]);ctx.lineTo(B[0],B[1])
    if(active){
     ctx.strokeStyle='rgba(8,24,18,.82)';ctx.lineWidth=8;ctx.stroke()
     ctx.strokeStyle=a===23&&b===24?'#52e2fa':'#ffab57';ctx.lineWidth=4;ctx.stroke()
    }else{
     ctx.strokeStyle='rgba(212,251,83,.34)';ctx.lineWidth=2;ctx.stroke()
    }
   }
   for(const k of ids){
    if(!visible(p,k))continue
    const pt=project(p[k])
    ctx.beginPath();ctx.arc(pt[0],pt[1],5.5,0,Math.PI*2)
    ctx.fillStyle='#d4fb53';ctx.fill();ctx.strokeStyle='#071f1c';ctx.lineWidth=2;ctx.stroke()
   }
  }
  // Live angle/status pill
  const rel=(i-27)/30
  const relText=i===27?'触球 0.00s':(rel>0?'+':'')+rel.toFixed(2)+'s'
  let liveAngle=''
  if(marksOn&&p&&section&&section.ids.length===3&&visible(p,...section.ids)){
   const deg=angle(...section.ids.map(id=>p[id]))
   if(Number.isFinite(deg))liveAngle=' · '+deg+'°'
  }
  const badgeText=(compareOn?'你的动作 · ':'')+relText+liveAngle
  ctx.font='650 '+(compareOn?20:22)+'px ui-monospace,"PingFang SC",sans-serif'
  const tw=ctx.measureText(badgeText).width+28
  ctx.fillStyle=i===27?'rgba(212,251,83,.95)':'rgba(7,31,28,.84)'
  ctx.beginPath()
  if(ctx.roundRect)ctx.roundRect(x+14,y+14,tw,38,10);else ctx.rect(x+14,y+14,tw,38)
  ctx.fill()
  ctx.fillStyle=i===27?'#081f19':'#f4fbf7'
  ctx.textAlign='left';ctx.textBaseline='middle'
  ctx.fillText(badgeText,x+28,y+33)
  ctx.restore()
 }

 function paint(){
  const idx=clamp(Math.round(framePos),0,frames.length-1)
  if(compareOn){
   if(canvas.width!==960||canvas.height!==540){canvas.width=960;canvas.height=540}
   ctx.fillStyle='#081f19';ctx.fillRect(0,0,960,540)
   drawUserPanel(0,0,478,540,idx)
   const u=syncLessonTime(idx)
   drawSwing(rigCtx,section?.n||27,hand,u,false,kind)
   // Center-crop the 900x600 3D canvas into the right 478x540 slot.
   const srcW=Math.round(600*(478/540)),srcX=Math.round((900-srcW)/2)
   ctx.drawImage(rigCanvas,srcX,0,srcW,600,482,0,478,540)
   ctx.fillStyle='#1f4a3d';ctx.fillRect(478,0,4,540)
   ctx.fillStyle='rgba(7,31,28,.82)'
   ctx.beginPath()
   if(ctx.roundRect)ctx.roundRect(496,14,174,34,9);else ctx.rect(496,14,174,34)
   ctx.fill()
   ctx.fillStyle='#d4fb53';ctx.font='600 17px "PingFang SC",sans-serif';ctx.textAlign='left';ctx.textBaseline='middle'
   ctx.fillText('3D 示范 · 触球同步',510,31)
  }else{
   if(canvas.width!==720||canvas.height!==720){canvas.width=720;canvas.height=720}
   ctx.fillStyle='#081f19';ctx.fillRect(0,0,720,720)
   drawUserPanel(0,0,720,720,idx)
  }
  range.value=String(idx)
  const absTime=Math.max(0,stamp+(idx-27)/30)
  clockEl.textContent=absTime.toFixed(2)+'s · #'+(idx+1)+'/49'
  const anchors=[15,27,39]
  phaseButtons.forEach((b,k)=>b.setAttribute('aria-pressed',String(Math.abs(idx-anchors[k])<=2)))
 }

 function tick(now){
  if(lastNow){
   const dt=Math.min(100,now-lastNow)/1000
   framePos=(framePos+dt*30*speeds[rateIndex])%frames.length
  }
  lastNow=now
  paint()
  raf=requestAnimationFrame(tick)
 }
 function sync(){
  cancelAnimationFrame(raf);lastNow=0
  playBtn.textContent=playing?'暂停':'播放'
  const canRun=!disposed&&playing&&isVisible&&!document.hidden&&!box.hidden&&!document.querySelector('dialog[open]')
  if(canRun)raf=requestAnimationFrame(tick)
 }
 const observer=window.IntersectionObserver?new IntersectionObserver(([entry])=>{isVisible=entry.isIntersecting;sync()}):null
 observer?.observe(canvas)
 const dialogs=new MutationObserver(sync)
 for(const d of document.querySelectorAll('dialog'))dialogs.observe(d,{attributes:true,attributeFilter:['open']})
 document.addEventListener('visibilitychange',sync)

 function freeze(next){playing=false;framePos=clamp(next,0,frames.length-1);sync();paint()}
 playBtn.onclick=()=>{playing=!playing;sync()}
 prevBtn.onclick=()=>freeze(Math.round(framePos)-1)
 nextBtn.onclick=()=>freeze(Math.round(framePos)+1)
 range.max=String(frames.length-1)
 range.oninput=()=>freeze(Number(range.value))
 speedBtn.textContent=speeds[rateIndex]+'×'
 speedBtn.onclick=()=>{rateIndex=(rateIndex+1)%speeds.length;speedBtn.textContent=speeds[rateIndex]+'×'}
 trailBtn.setAttribute('aria-pressed','true')
 trailBtn.onclick=()=>{trailOn=!trailOn;trailBtn.setAttribute('aria-pressed',String(trailOn));paint()}
 marksBtn.setAttribute('aria-pressed','true')
 marksBtn.onclick=()=>{marksOn=!marksOn;marksBtn.setAttribute('aria-pressed',String(marksOn));paint()}
 compareBtn.setAttribute('aria-pressed','false')
 compareBtn.onclick=()=>{compareOn=!compareOn;compareBtn.setAttribute('aria-pressed',String(compareOn));canvas.classList.toggle('split',compareOn);paint()}
 const phaseFrames=[15,27,39]
 phaseButtons.forEach((b,k)=>{b.onclick=()=>freeze(phaseFrames[k])})
 canvas.setAttribute('aria-label',handName(hand,kind)+'交互慢放与轨迹')
 canvas.classList.remove('split')
 paint();sync()
 return {
  setSection(next){section=next;paint()},
  pause(){if(playing){playing=false;sync()}},
  resume(){sync()},
  dispose(){
   disposed=true;cancelAnimationFrame(raf)
   observer?.disconnect();dialogs.disconnect()
   document.removeEventListener('visibilitychange',sync)
   playBtn.onclick=prevBtn.onclick=nextBtn.onclick=range.oninput=speedBtn.onclick=null
   trailBtn.onclick=marksBtn.onclick=compareBtn.onclick=null
   phaseButtons.forEach(b=>{b.onclick=null})
   rigCanvas.width=0
  }
 }
}
