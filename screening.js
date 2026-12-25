import {center,dist,size,visible,InsufficientEvidence} from './analysis.js?v=28'

// Look for thin painted lines on an otherwise fairly even playing surface.
// This is supporting evidence only, never sufficient without a moving player.
export function courtLines({data,width:w,height:h}){
 const lum=new Float32Array(w*h)
 for(let k=0;k<lum.length;k++)lum[k]=(data[4*k]+2*data[4*k+1]+data[4*k+2])*.25
 function band(horizontal){
  const bins=new Map(),steps=horizontal?8:18,run=horizontal?w:h
  const gap=Math.max(4,Math.round(Math.min(w,h)*.025))
  const off=horizontal?gap*w:gap
  const floor=Math.max(gap,Math.floor(h*.4))
  for(let u=horizontal?gap:floor;u<run-gap;u+=2){
   for(let v=horizontal?floor:gap;v<(horizontal?h:w)-gap;v++){
    const x=horizontal?u:v,y=horizontal?v:u
    const i=y*w+x,L=lum[i],a=lum[i-off],b=lum[i+off]
    if(L<122||L-Math.max(a,b)<29||Math.abs(a-b)>40)continue
    if(Math.max(data[i*4],data[i*4+1],data[i*4+2])-Math.min(data[i*4],data[i*4+1],data[i*4+2])>75)continue
    for(let m=-steps;m<=steps;m++){
     const key=m*4096+Math.round((v-m*u/24)/3)
     const bin=bins.get(key)
     if(!bin)bins.set(key,{start:u,last:u,count:1})
     else if(u!==bin.last){
      bin.last=u
      if(++bin.count>=run*(horizontal ? .08 : .065)&&u-bin.start>=.18*run)return true
     }
    }
   }
  }
  return false
 }
 return band(true)&&band(false)
}
export function racketScore(detections,p){
 if(!p)return 0
 const scale=size(p)
 let best=0
 for(const {categories,boundingBox:b} of detections){
  const cat=categories?.find(c=>c.categoryName==='tennis racket')
  if(!cat||!b)continue
  const pos=[b.originX+b.width/2,b.originY+b.height/2]
  if(dist(pos,center(p))>3*scale || Math.max(b.width,b.height)>scale*3)continue
  if([15,16].some(i=>visible(p,i)&&dist(p[i],pos)<1.8*scale) ||
     (![15,16].some(i=>visible(p,i))&&dist(center(p),pos)<2*scale))best=Math.max(best,cat.score)
 }
 return best
}
export function hasRacket(scores){
 return scores.some(s=>s>=.48)||scores.filter(s=>s>=.26).length>=2
}
export function preflight(rows){
 const tracked=rows.filter(r=>r.p)
 if(tracked.length<3)return 'missing'
 for(const w of [15,16]){
  let start
  for(const {p} of tracked){
   if(!visible(p,w))continue
   const a=center(p),r=size(p)
   const xy=[(p[w][0]-a[0])/r,(p[w][1]-a[1])/r]
   if(!start)start=xy
   if(dist(xy,start)>.32)return 'motion'
  }
 }
 return 'still'
}
// Normalise motion against each frame's torso to reduce camera and walking effects.
export function swingEvidence(poses,hand){
 const w=hand==='right'?16:15
 const points=[]
 for(let i=8;i<=46;i++){
  const p=poses[i]
  if(!visible(p,w,11,12,23,24))continue
  const [x,y]=center(p),s=size(p)
  points.push({i,x:(p[w][0]-x)/s,y:(p[w][1]-y)/s})
 }
 const near=points.filter(q=>Math.abs(q.i-27)<=7 && Math.abs(q.y)<1.1)
 if(points.length<5||near.length<2)return false
 // Require multiple observations on both sides of a movement, not one outlier.
 const swings=points.filter(a=>points.some(b=>b.i>a.i+1&&b.i-a.i<=16&&b.i>=20&&a.i<=33&&
  Math.abs(a.x-b.x)>.22&&Math.hypot(a.x-b.x,a.y-b.y)>.4))
 const xs=points.map(p=>p.x).sort((a,b)=>a-b)
 return swings.length>=2 && xs.at(-2)-xs[1]>.25
}
export function validateStroke(poses,hand,scores,lines,kind='forehand'){
 if(!poses[27]||poses.filter(Boolean).length<24)throw new InsufficientEvidence('没有持续跟踪到球员。')
 if(kind==='forehand'&&!swingEvidence(poses,hand))throw new InsufficientEvidence('缺少完整的挥拍轨迹。')
 if(hasRacket(scores))return 'racket'
 if(lines>=2)return 'court'
 throw new InsufficientEvidence('没有足够的网球线索。')
}

// Recognize green, blue, red clay/terracotta and warm indoor court surfaces
// while rejecting neutral gray/white walls and generic floors.
export function isCourtColor(r,g,b){
 const green=g-r>9&&g-b>9
 const blue=b-r>22&&b-g>7
 const clay=r-b>24&&r-g>10&&g-b>4&&r>95&&r<238
 return green||blue||clay
}

// Tight portrait crops often exclude the sideline. Look for a long,
// narrow painted stripe on a court surface near the feet.
// This weaker cue needs repeated observations AND a separate swing check.
export function baseline({data,width:w,height:h},footY){
 if(h<=w||!Number.isFinite(footY))return false
 const stride=4*w,gap=Math.max(5,Math.round(w*.023)),bins=new Map()
 const from=Math.max(gap,Math.floor(h*Math.max(.4,footY-.17)))
 const to=Math.min(h-gap,Math.round(h*Math.min(.92,footY+.17)))
 const lum=k=>(data[k]+2*data[k+1]+data[k+2])*.25
 const court=k=>isCourtColor(data[k],data[k+1],data[k+2])
 for(let x=0;x<w;x+=3){
  for(let y=from;y<to;y++){
   const k=y*stride+4*x,a=k-gap*stride,b=k+gap*stride
   if(lum(k)<165||lum(k)-Math.max(lum(a),lum(b))<24||!court(a)||!court(b))continue
   const rgb=[data[k],data[k+1],data[k+2]]
   if(Math.max(...rgb)-Math.min(...rgb)>46)continue
   for(let m=-10;m<=10;m++){
    const key=m*4096+Math.round((y-x*m/32)/4)
    const bin=bins.get(key)
    if(!bin)bins.set(key,{first:x,last:x,count:1})
    else if(x!==bin.last){
     bin.last=x
     if(++bin.count*3>=w*.38&&x-bin.first>=w*.6)return true
    }
   }
  }
 }
 return false
}

// Follow the centre of the detected racket box, relative to the same player.
// Sparse detections can corroborate a descent or contradict a slice, but
// cannot determine spin or the angle of the strings.
export function racketLocation(detections,p,hand){
 const w=hand==='right'?16:15
 if(!visible(p,w,11,12,23,24))return null
 const s=size(p),origin=center(p)
 let best=null
 for(const hit of detections){
  const b=hit.boundingBox,score=hit.categories?.find(c=>c.categoryName==='tennis racket')?.score
  if(!(score>=.32)||!b||Math.max(b.width,b.height)>3*s)continue
  const pt=[b.originX+b.width/2,b.originY+b.height/2]
  const near=dist(pt,p[w])/s
  if(near>1.42||near<.06||dist(origin,pt)>3.2*s)continue
  if(visible(p,31-w)&&dist(pt,p[31-w])/s+.24<near)continue
  if(!best||best.score<score)best={x:(pt[0]-origin[0])/s,y:(pt[1]-origin[1])/s,score}
 }
 return best
}
export function racketMotion(samples){
 const before=samples.filter(x=>x.i<=22),after=samples.filter(x=>x.i>=27)
 if(before.length<2||after.length<2)return null
 const mean=arr=>arr.reduce((sum,o)=>sum+o.y,0)/arr.length
 const change=mean(after)-mean(before)
 return change>.32?'down':change<-.38?'up':null
}
