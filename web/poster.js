import {clamp,center,visible} from './analysis.js?v=28'
import {handName,strokeName} from './strokes.js?v=28'
import {home,supportsShare} from './sharing.js?v=28'
import {wristTrail} from './player.js?v=28'

const bones=[[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[24,26],[25,27],[26,28]]

function loadImage(src){
 return new Promise((resolve,reject)=>{
  const img=new Image()
  img.onload=()=>resolve(img)
  img.onerror=reject
  img.src=src
 })
}

async function drawQr(ctx,x,y,size){
 ctx.fillStyle='#ffffff'
 ctx.beginPath()
 if(ctx.roundRect)ctx.roundRect(x,y,size,size,14);else ctx.rect(x,y,size,size)
 ctx.fill()
 try{
  const {encode}=await import('./pay-qr.mjs')
  const {data}=encode(home,{border:2,ecc:'M'})
  const cell=Math.floor((size-16)/data.length)
  const pad=Math.floor((size-cell*data.length)/2)
  ctx.fillStyle='#081f19'
  data.forEach((row,ry)=>row.forEach((black,rx)=>{
   if(black)ctx.fillRect(x+pad+rx*cell,y+pad+ry*cell,cell,cell)
  }))
  return
 }catch{ /* Dev static preview lacks copied pay-qr.mjs; reuse QR from static poster asset. */ }
 try{
  const asset=await loadImage('rallylens-wechat.jpg')
  // Bottom-right QR crop in rallylens-wechat.jpg (1080x684)
  ctx.drawImage(asset,830,458,212,212,x+8,y+8,size-16,size-16)
 }catch{}
}

function wrapText(ctx,str,x,y,maxWidth,lineHeight,maxLines=2){
 const chars=Array.from(String(str||''))
 let line='',lines=[]
 for(const ch of chars){
  if(ctx.measureText(line+ch).width>maxWidth&&line){
   lines.push(line);line=ch
   if(lines.length===maxLines)break
  }else line+=ch
 }
 if(line&&lines.length<maxLines)lines.push(line)
 lines.forEach((l,i)=>ctx.fillText(l,x,y+i*lineHeight,maxWidth))
 return lines.length
}

export async function renderScorePoster({report,hand,stamp,frame,poses,photos}){
 const W=1080,H=1520
 const canvas=document.createElement('canvas')
 canvas.width=W;canvas.height=H
 const c=canvas.getContext('2d',{alpha:false})
 try{
  const bg=c.createLinearGradient(0,0,0,H)
  bg.addColorStop(0,'#071f1c');bg.addColorStop(.65,'#0b2c25');bg.addColorStop(1,'#081f19')
  c.fillStyle=bg;c.fillRect(0,0,W,H)
  const box=(x,y,w,h,fill,r=0)=>{
   c.fillStyle=fill;c.beginPath()
   if(r&&c.roundRect)c.roundRect(x,y,w,h,r);else c.rect(x,y,w,h)
   c.fill()
  }
  const text=(str,x,y,size,color='#f6fbf7',weight=600,maxW=980,align='left')=>{
   c.fillStyle=color;c.textAlign=align;c.textBaseline='middle'
   c.font=weight+' '+size+'px "PingFang SC","Microsoft YaHei",system-ui,sans-serif'
   c.fillText(String(str),x,y,maxW)
  }
  const kind=report.kind||'forehand'
  const date=new Date().toLocaleDateString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit'}).replaceAll('/','.')

  // Header
  box(48,44,44,44,'#d4fb53',13)
  c.strokeStyle='#081f19';c.lineWidth=3.2
  c.beginPath();c.arc(70,66,14,0,Math.PI*2);c.stroke()
  text('RallyLens / 拍序',108,66,34,'#d4fb53',800,400)
  text(handName(hand,kind)+' · '+date,W-48,66,25,'#c7dbd2',550,520,'right')

  // Contact Hero Photo Card
  const heroX=48,heroY=116,heroW=984,heroH=530
  c.save()
  box(heroX,heroY,heroW,heroH,'#10372e',26);c.clip()
  let drewHero=false
  if(frame&&poses?.[27]){
   const fw=frame.width,fh=frame.height,p=poses[27]
   const [x0,y0]=center(p),len=report.length
   const ratio=heroW/heroH
   const cropH=Math.min(fh,fw/ratio,len*4.3),cropW=cropH*ratio
   const sx=clamp(x0-cropW/2,0,fw-cropW)
   const sy=clamp(y0+len*(kind==='serve'?-.24:.28)-cropH/2,0,fh-cropH)
   c.drawImage(frame,sx,sy,cropW,cropH,heroX,heroY,heroW,heroH)
   const proj=q=>[heroX+(q[0]-sx)*heroW/cropW,heroY+(q[1]-sy)*heroH/cropH]
   // Neon wrist trail across swing
   const trail=wristTrail(poses,hand,32,20)
   if(trail.length>=2){
    c.lineCap='round';c.lineJoin='round'
    for(let k=1;k<trail.length;k++){
     const frac=k/(trail.length-1)
     const a=proj([trail[k-1].x,trail[k-1].y]),b=proj([trail[k].x,trail[k].y])
     c.beginPath();c.moveTo(a[0],a[1]);c.lineTo(b[0],b[1])
     c.strokeStyle='rgba(212,251,83,'+(0.25+0.75*frac)+')';c.lineWidth=3+7*frac;c.stroke()
    }
   }
   // Subtle skeleton overlay
   for(const [a,b] of bones){
    if(!visible(p,a,b))continue
    const A=proj(p[a]),B=proj(p[b])
    c.beginPath();c.moveTo(A[0],A[1]);c.lineTo(B[0],B[1])
    c.strokeStyle='rgba(212,251,83,.72)';c.lineWidth=3.5;c.stroke()
   }
   drewHero=true
  }else if(photos){
   const candidate=photos[27]?.[1]||photos[27]?.[0]||Object.values(photos).flat()[0]
   if(candidate?.image instanceof Blob){
    const u=URL.createObjectURL(candidate.image)
    try{
     const img=await loadImage(u)
     const scale=Math.max(heroW/img.width,heroH/img.height)
     const dw=img.width*scale,dh=img.height*scale
     c.drawImage(img,heroX+(heroW-dw)/2,heroY+(heroH-dh)/2,dw,dh)
     drewHero=true
    }finally{URL.revokeObjectURL(u)}
   }
  }
  const shade=c.createLinearGradient(0,heroY+heroH-180,0,heroY+heroH)
  shade.addColorStop(0,'rgba(7,31,28,0)');shade.addColorStop(1,'rgba(7,31,28,.88)')
  c.fillStyle=shade;c.fillRect(heroX,heroY+heroH-180,heroW,180)
  if(!drewHero)text(strokeName(kind)+'单拍动作复盘',heroX+heroW/2,heroY+heroH/2,38,'#c7dbd2',600,600,'center')
  box(heroX+22,heroY+22,250,46,'rgba(7,31,28,.82)',12)
  text('触球瞬间 · '+stamp.toFixed(2)+' 秒',heroX+40,heroY+45,23,'#f6fbf7',600,220)
  c.restore()

  // Score + Badge Band
  box(48,670,984,174,'#10372e',24)
  // Ring
  const cx=150,cy=757,rad=58
  c.beginPath();c.arc(cx,cy,rad,0,Math.PI*2);c.strokeStyle='rgba(255,255,255,.16)';c.lineWidth=11;c.stroke()
  c.beginPath();c.arc(cx,cy,rad,-Math.PI/2,-Math.PI/2+Math.PI*2*(report.score/100))
  c.strokeStyle='#d4fb53';c.lineWidth=11;c.lineCap='round';c.stroke()
  text(report.score,cx,cy+2,52,'#d4fb53',800,110,'center')
  text(strokeName(kind)+(report.valid===4?'动作评分':'局部评分')+' · '+report.valid+' 项可评',242,718,24,'#63ead1',650,740)
  text(report.badge,242,764,40,'#ffffff',750,740)
  text(report.sensitivity?'邻帧稳健度 '+report.sensitivity.join('–')+' 分':'本拍视觉姿态单机位复盘',242,808,22,'#bbccc6',500,740)

  // 4-Section Breakdown Grid (2x2)
  const cardW=480,cardH=108
  report.sections.forEach((s,idx)=>{
   const col=idx%2,row=Math.floor(idx/2)
   const bx=48+col*(cardW+24),by=866+row*(cardH+18)
   box(bx,by,cardW,cardH,'#10372e',18)
   text(s.title,bx+24,by+34,27,'#f6fbf7',650,270)
   const tag=!s.rank?'未计分':s.rank===1?'保持':s.rank===2?'打磨':'改进'
   text(s.rank?s.score+' 分 · '+tag:tag,bx+cardW-24,by+34,24,s.rank===1?'#d4fb53':s.rank?'#ffbf82':'#9fb2aa',680,190,'right')
   box(bx+24,by+72,cardW-48,12,'#214b3f',6)
   if(s.rank)box(bx+24,by+72,(cardW-48)*(s.score/100),12,s.rank===1?'#d4fb53':'#ffab57',6)
  })

  // Biomechanics Metrics Strip
  const metrics=(report.metrics||[]).slice(0,3)
  let nextY=1116
  if(metrics.length){
   const gap=16,mw=(984-gap*(metrics.length-1))/metrics.length
   metrics.forEach((m,i)=>{
    const mx=48+i*(mw+gap)
    box(mx,nextY,mw,86,'#0d2f27',16)
    text(m.label,mx+20,nextY+27,21,'#9dc2b5',550,mw-40)
    text(m.value,mx+20,nextY+59,25,m.tone==='good'?'#d4fb53':m.tone==='warn'?'#ffbf82':'#f6fbf7',700,mw-40)
   })
   nextY=1222
  }

  // Highlights & Next Cue
  box(48,nextY,984,132,'#10372e',20)
  text('本拍亮点',74,nextY+38,23,'#63ead1',700,120)
  text(report.highlight,196,nextY+38,25,'#ffffff',620,810)
  text('下一球改',74,nextY+88,23,'#ffbf82',700,120)
  c.font='550 24px "PingFang SC","Microsoft YaHei",sans-serif'
  c.fillStyle='#e8f3ed';c.textAlign='left';c.textBaseline='middle'
  wrapText(c,report.top.tip,196,nextY+88,810,30,1)

  // Footer + QR
  const footY=1376
  text('拍序 RallyLens · 浏览器本地网球动作分析',48,footY+36,27,'#f6fbf7',700,720)
  text('扫码体验单拍评分、挥拍轨迹慢放与 3D 骨架示范',48,footY+74,22,'#bbccc6',500,720)
  text('tennis.mistankite.com',48,footY+106,21,'#d4fb53',600,400)
  await drawQr(c,W-176,footY-4,128)

  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.92))
  if(!blob)throw Error('战绩海报生成失败')
  const day=new Date().toISOString().slice(0,10).replaceAll('-','')
  const filename='拍序-'+strokeName(kind)+'-'+report.score+'分-'+day+'.jpg'
  return {blob,url:URL.createObjectURL(blob),filename}
 }finally{canvas.width=0}
}

export function setupPosterDialog(){
 const $=id=>document.getElementById(id)
 const dialog=$('poster-dialog'),img=$('poster-img'),save=$('poster-save'),shareBtn=$('poster-share'),status=$('poster-status')
 if(!dialog)return {open(){},clear(){}}
 let active=null
 function clear(){
  if(active?.url)URL.revokeObjectURL(active.url)
  active=null
  if(img)img.removeAttribute('src')
  if(save){save.removeAttribute('href');save.removeAttribute('download')}
  if(shareBtn)shareBtn.hidden=true
  if(status){status.hidden=true;status.textContent=''}
 }
 dialog.onclose=()=>{if(!dialog.open)clear()}
 shareBtn.onclick=async()=>{
  if(!active?.file||shareBtn.disabled)return
  shareBtn.disabled=true
  try{await navigator.share({files:[active.file]})}
  catch(e){if(e.name!=='AbortError'){status.hidden=false;status.textContent='无法呼起系统分享，请点击「保存海报图片」后发到微信。'}}
  finally{shareBtn.disabled=false}
 }
 return {
  async open(payload){
   clear()
   status.hidden=false;status.textContent='正在生成个人战绩海报…'
   dialog.showModal()
   try{
    const res=await renderScorePoster(payload)
    if(!dialog.open){URL.revokeObjectURL(res.url);return}
    let file=null
    try{file=new File([res.blob],res.filename,{type:'image/jpeg'})}catch{}
    active={...res,file}
    img.src=res.url
    save.href=res.url;save.download=res.filename
    const canShare=!!file&&supportsShare(navigator,{files:[file]})
    shareBtn.hidden=!canShare
    status.hidden=true;status.textContent=''
   }catch(e){
    status.hidden=false;status.textContent=e.message||'海报生成失败，请重试。'
   }
  },
  clear(){if(dialog.open)dialog.close();clear()}
 }
}
