import {players} from './players.js?v=21'
import {clamp,center,visible,mid,size,angle,representative} from './analysis.js?v=21'

// All target indices are relative to the user's confirmed frame (27 at 30 Hz).
// The second interval is a real clip from the chosen professional's demonstration.
const phases={
 15:{stills:[[15,'准备蓄力'],[27,'触球附近']],window:[7,31],watch:'看膝盖如何先弯曲，再随前挥伸展。'},
 22:{stills:[[15,'引拍末段'],[22,'向前挥拍']],window:[11,32],watch:'先盯住腰带，再看胸口如何跟着转向前方。'},
 27:{stills:[[22,'前挥途中'],[27,'触球附近']],window:[17,35],watch:'看最后一步如何留出距离，让拍子向前挥出。'},
 39:{stills:[[39,'随挥落脚'],[46,'准备回位']],window:[26,48],watch:'看收拍后的第一步，以及球拍何时回到身前。'}
}
export function lesson(player,n){
 const video=players[player]?.video
 if(!video)return null
 const {window:[from,b],watch}=phases[n]
 // Keep the near-side umpire's chair out of the isolated footwork replay.
 const a=player==='alcaraz'&&n===15?13:from
 const time=i=>(video.contact+i-27)/video.fps
 return {file:video.file,start:time(a),end:time(b),still:time(n),watch}
}
export function keyframes(poses,section,stamp){
 return phases[section.n].stills.map(([target,label])=>{
  const i=representative(poses,target,section.ids)?.i??target
  return {i,label,time:stamp+(i-27)/30}
 })
}

// Preserve the actual image and the marks separately so the player can hide them.
export function framing(p,section,length,width,height,anchor){
 const scale=p?clamp(size(p),.75*length,1.25*length):length
 const [x,y]=center(p||anchor)
 const n=section.n,ids=section.ids
 const ok=visible(p,...ids)
 const focus=ok?ids.map(id=>p[id]):[]
 const points=[[x,y-scale*1.05],[x,y+scale*(n===15||n===39?2.2:.9)],...focus]
 const xs=points.map(v=>v[0]),ys=points.map(v=>v[1])
 const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys)
 const side=Math.min(width,height,Math.max(scale*(n===15||n===39?4.4:3.25),right-left+.72*scale,bottom-top+.65*scale))
 const sx=clamp((left+right-side)/2,0,width-side),sy=clamp((top+bottom-side)/2,0,height-side)
 const frame={sx,sy,side,lines:[],reading:'此帧关节不清晰'}
 const norm=([a,b])=>[(a-sx)*500/side,(b-sy)*500/side]
 if(!ok||focus.map(norm).some(([a,b])=>a<0||a>500||b<0||b>500))return frame
 const line=(pts,tone='warm',dashed=false)=>frame.lines.push({points:pts.map(norm),tone,dashed})
 if(n===15||n===27){
  const deg=angle(...focus)
  if(!Number.isFinite(deg))return frame
  line(focus)
  frame.degrees=deg
  const name=n===15?(ids[1]===25?'左膝':'右膝'):(ids[1]===13?'左肘':'右肘')
  frame.reading=name+'约 '+deg+'°'
 }else if(n===22){
  line([p[11],p[12]]);line([p[23],p[24]],'cool')
  frame.reading='橙线看肩，蓝线看髋'
 }else{
  const ankles=mid(p[27],p[28]),body=center(p)
  line([p[27],p[28]],'cool')
  line([body,[body[0],ankles[1]]],'warm',true)
  line([ankles,[ankles[0],body[1]]],'cool',true)
  const sep=Math.round(Math.abs(body[0]-ankles[0])*100/length)
  frame.reading=sep<8?'躯干接近双脚中间':'躯干偏向画面'+(body[0]<ankles[0]?'左':'右')+'侧'
 }
 return frame
}
export async function captureEvidence({poses,frames,report,stamp,sourceAt,check}){
 const canvas=document.createElement('canvas')
 const ctx=canvas.getContext('2d',{alpha:false})
 const tasks=report.sections.flatMap(section=>keyframes(poses,section,stamp).map((spec,k)=>({section,spec,k})))
 const photos={}
 try{
  let last=-1,original=null
  for(const {section,spec,k} of tasks.sort((a,b)=>a.spec.i-b.spec.i)){
   const {i}=spec,frame=frames[i]
   check()
   // Re-read only these moments at source resolution. The sampled canvas is
   // still usable if a mobile decoder cannot seek a second time.
   if(last!==i){
    try{original=await sourceAt(spec.time)}catch{check();original=null}
    check();last=i
   }
   const src=original||frame
   const rx=(src.videoWidth||frame.width)/frame.width,ry=(src.videoHeight||frame.height)/frame.height
   const {sx,sy,side,reading,lines,degrees}=framing(poses[i],section,report.length,frame.width,frame.height,poses[27])
   const dim=clamp(Math.round(side*rx),360,864)
   canvas.width=canvas.height=dim
   ctx.imageSmoothingQuality='high'
   ctx.drawImage(src,sx*rx,sy*ry,side*rx,side*ry,0,0,dim,dim)
   const image=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.91))
   if(!image)throw Error('关键帧保存失败，请重新选择视频。')
   photos[section.n]??=[]
   photos[section.n][k]={...spec,image,reading,lines,degrees}
  }
  return photos
 }finally{canvas.width=0}
}
export function annotate(ctx,lines){
 ctx.clearRect(0,0,500,500)
 ctx.lineCap='round';ctx.lineJoin='round'
 for(const {points,tone,dashed} of lines){
  const color=tone==='cool'?'#4deaff':'#ff973a'
  ctx.beginPath()
  points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y))
  ctx.setLineDash(dashed?[10,8]:[])
  ctx.strokeStyle='rgba(8,24,18,.9)';ctx.lineWidth=dashed?7:12;ctx.stroke()
  ctx.strokeStyle=color;ctx.lineWidth=dashed?4:7;ctx.stroke()
  ctx.setLineDash([])
  for(const [x,y] of points){
   ctx.beginPath();ctx.arc(x,y,dashed?5:8,0,Math.PI*2)
   ctx.fillStyle=color;ctx.fill()
   ctx.strokeStyle='#102b22';ctx.lineWidth=4;ctx.stroke()
   ctx.strokeStyle='#fff';ctx.lineWidth=1.8;ctx.stroke()
  }
 }
}
