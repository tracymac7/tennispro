import {variants,isOverhead} from './recognition.js?v=28'
// Coarse-to-fine stroke search. All positions are relative to the moving
// torso, in units of torso length. A high action score never affects selection.
import {gradeStroke} from './coaching.js?v=28'
import {isSlice} from './strokes.js?v=28'
import {InsufficientEvidence,center,clamp,dist,median,size,track,visible} from './analysis.js?v=28'
import {swingEvidence,preflight,validateStroke} from './screening.js?v=28'

export const noShot='没能确认击球类型，请换一段完整的挥拍视频。'
const before=.501,after=.734
const side=w=>w===16?'right':'left'
const cap=x=>clamp(x,0,1)
const topTwo=values=>values.sort((a,b)=>b-a).slice(0,2).reduce((sum,x)=>sum+x,0)/2
const validTime=(t,duration)=>t>=before&&t<=duration-after

// Successive blocks overlap for motion context only. The last block includes
// the tail even on long recordings with nothing visible in the first seconds.
export function* blocks(duration,startAt=0){
 const origin=Math.max(0,startAt)
 for(let start=origin;start<duration-after;start+=7){
  const end=Math.min(duration,start+7)
  yield {start,end,first:Math.max(0,Math.floor(10*start)-4),last:Math.min(Math.ceil(duration*10)-1,Math.ceil(10*end)+4)}
 }
}
function wrist(p,w){
 if(!visible(p,w,11,12,23,24))return null
 const s=size(p),[cx,cy]=center(p)
 const x=(p[w][0]-cx)/s,y=(p[w][1]-cy)/s
 const span=visible(p,31-w)?dist(p[w],p[31-w])/s:null
 const reach=dist(p[w],p[w-4])/s
 const axis=(p[12][0]-p[11][0]+p[24][0]-p[23][0])*(w===16?1:-1)/s
 return {x,y,span,reach,axis,confidence:p[w][2]}
}
const samePerson=(a,b)=>b&&dist(center(a),center(b))<1.65*size(a)&&Math.abs(size(b)/size(a)-1)<.55
function neighbors(rows,i,p,w,direction){
 const points=[]
 for(let j=1;j<=4;j++){
  const other=rows[i+direction*j]?.p
  if(!samePerson(p,other))continue
  const q=wrist(other,w)
  if(q)points.push(q)
 }
 return points
}

// Preserve candidates for both hands. A fast wrist may vanish for a frame
// at impact, so look across a short gap and refine at higher resolution.
export function candidates(rows,duration,block={start:0,end:duration}){
 const peaks=[]
 for(const [i,{p,t}] of rows.entries()){
  if(!p||t<block.start||t>=block.end||t<before-.32||t>duration-after+.32)continue
  for(const w of [15,16]){
   const a=neighbors(rows,i,p,w,-1),b=neighbors(rows,i,p,w,1)
   const q=wrist(p,w)??a[0]??b[0]
   if(!q||a.length+b.length<3||!a.length||!b.length||q.y< -2.18||q.y>1.2)continue
   const travel=(u,v)=>Math.hypot(u.x-v.x,u.y-v.y)
   const speed=Math.max(travel(a[0],b[0]),travel(q,b[0]),travel(a[0],q))
   const range=Math.max(...a.flatMap(u=>b.map(v=>travel(u,v))))
   if(speed<.23||range<.48)continue
   const rise=Math.max(...b.map(v=>q.y-v.y))
   const outward=q.axis*q.x
   const quality=1.3*cap(speed/1.45)+.7*cap(range/1.7)+.65*cap(Math.abs(q.x)/1.22)+
    .65*cap(outward)+.85*cap(rise/.85)+.6*cap((q.span??.7)/1.35)-.52*Math.abs(q.y)
   const bonus=q.y< -1.12?2.45:q.span!=null&&q.span<.45 ? .85 : 0
   peaks.push({t:clamp(t,before,duration-after),hand:side(w),point:center(p),quality:quality+bonus})
  }
 }
 const unique=[]
 for(const peak of peaks.sort((a,b)=>b.quality-a.quality)){
  if(!unique.some(other=>Math.abs(peak.t-other.t)<.56))unique.push(peak)
 }
 return unique
}

// An extended arm should be on its own side of the torso, sweep inwards
// and rise or continue across the body. Reject locked two-handed swings,
// overhead contacts, single-frame spikes and simple return-to-ready motions.
function contactQuality(poses,w){
 const points=poses.map(p=>wrist(p,w)),q=points[27]
 if(!q||q.y<-.86||q.y>.86||Math.abs(q.x)<.44||q.reach<.38)return null
 const near=points.slice(24,31).filter(Boolean)
 const prep=points.slice(13,25).filter(Boolean),post=points.slice(29,42).filter(Boolean)
 if(near.length<3||prep.length<3||post.length<3)return null
 const axis=median(near.map(r=>r.axis))
 const sign=Math.sign(axis)
 if(Math.abs(axis)<.12||q.x*sign<.44)return null
 const peers=near.filter(r=>r.x*sign>.37&&Math.abs(r.y)<1)
 if(peers.length<2)return null
 const spacing=near.map(r=>r.span).filter(Number.isFinite)
 if(spacing.length>=3&&median(spacing)<.5)return null
 if(points.slice(17,41).filter(r=>r?.span>.46).length<3&&Math.abs(axis)<.38)return null
 // The guide arm also reaches out during preparation. When the torso opens
 // and the other wrist immediately swings wide, reject that early reach.
 const later=points.slice(32,41).filter(Boolean)
 if(later.length>=3&&sign*median(later.map(r=>r.axis))<-.16&&
    median(later.map(r=>r.x*r.axis))>.03)return null
 const across=topTwo(post.map(r=>(q.x-r.x)*sign))
 const up=topTwo(post.map(r=>q.y-r.y))
 const inward=topTwo(points.slice(29,36).filter(Boolean).map(r=>(q.x-r.x)*sign))
 if(across<.53||up<.13&&across<1.1||inward<.2)return null
 const turn=Math.abs(median(prep.map(r=>r.axis))-axis)
 const travel=topTwo(prep.map(r=>Math.hypot(q.x-r.x,q.y-r.y)))
 if(travel<.26&&turn<.19)return null
 if(turn<.09&&up<.32)return null
 // A descending arm with a low finish may be a cut. In the absence of
 // clear upward movement, do not grade it as a conventional forehand.
 if(post.filter(r=>r.y<.05).length<2&&q.y-median(prep.map(r=>r.y))>.34)return null
 const nearby=points.slice(25,30).filter(Boolean)
 const low=Math.max(...points.slice(21,29).filter(Boolean).map(r=>r.y))
 const extension=cap(Math.abs(q.x)/1.36)+cap(q.reach/1.1)
 return extension+.68*cap(across/1.55)+.82*cap(up/.78)+.6*cap(inward/1.3)+
  .55*cap(turn/.7)+.48*cap(travel/1.1)+.47*cap((q.span??.85)/1.45)+
  .33*q.confidence+.19*nearby.length-.43*Math.abs(q.y)-.38*cap(low-q.y)
}
export const radius=12
// Offsets are integer sample indices. Scoring, annotation and rendering share
// the exact slice, even if the best contact is not the first estimate.
export function rankContacts(raw,anchor,min,duration,point){
 const ranked=[]
 for(let shift=-radius;shift<=radius;shift++){
  const stamp=anchor+shift/30
  if(!validTime(stamp,duration))continue
  const start=radius+shift
  const poses=track(raw.slice(start,start+49),point,min)
  if(!poses[27]||poses.filter(Boolean).length<24)continue
  const overhead=isOverhead(poses)
  for(const hit of variants(poses,overhead))ranked.push({stamp,start,poses,...hit})
  if(overhead)continue
  for(const w of [15,16]){
   const quality=contactQuality(poses,w)
   if(quality===null||quality<4.38||!swingEvidence(poses,side(w)))continue
   ranked.push({stamp,start,quality,hand:side(w),poses,kind:'forehand'})
  }
 }
 // Resolve the guide hand crossing in front during a forehand. A short
 // crossing that ends at the body cannot outrank a full stroke on the other side.
 for(const shot of ranked){
  if(['single','slice'].includes(shot.kind)&&ranked.some(r=>r.kind==='forehand'&&r.hand!==shot.hand&&r.quality>5.15&&Math.abs(shot.stamp-r.stamp)<.32))shot.quality-=3
 }
 return ranked.sort((a,b)=>b.quality-a.quality)
}

// A bad frame or an unscorable side must not prevent trying other candidates.
// Only a tennis context in THIS shot is sufficient, never one in another clip.
export function selectStroke(ranked,context){
 const best=ranked[0]
 if(!best)return null
 // If two different movements explain this hit about equally well, skip it.
 const conflict=ranked.some(r=>{
  if(r.kind===best.kind||Math.abs(r.stamp-best.stamp)>=.36)return false
  return best.quality-r.quality<.4
 })
 if(conflict)return null
 for(const shot of ranked){
  if(shot.kind!==best.kind||shot.hand!==best.hand||best.quality-shot.quality>.65)continue
  try{
   const screen=validateStroke(shot.poses,shot.hand,context.scores,context.lines,shot.kind)
   const report=gradeStroke(shot.poses,shot.hand,shot.kind)
   report.screen=screen
   return {...shot,report}
  }catch(e){
   if(!(e instanceof InsufficientEvidence))throw e
  }
 }
 return null
}

// Re-evaluate a cached 73-frame window using user-confirmed stroke type, hand
// and optional ±frame shift (used for manual fallback and post-report tuning).
export function manualStroke(raw,anchor,min,duration,point,kind,hand,shift=0){
 const offsets=[shift]
 for(let d=1;d<=3;d++){
  if(shift+d<=radius)offsets.push(shift+d)
  if(shift-d>=-radius)offsets.push(shift-d)
 }
 for(const delta of offsets){
  const start=radius+delta
  if(start<0||start+49>raw.length)continue
  const stamp=clamp(anchor+delta/30,0,duration)
  const poses=track(raw.slice(start,start+49),point,min)
  if(!poses[27]||poses.filter(Boolean).length<16)continue
  try{
   const report=gradeStroke(poses,hand,kind)
   report.screen='manual'
   report.automatic=false
   return {stamp,start,poses,hand,kind,report,shift:delta}
  }catch(e){
   if(!(e instanceof InsufficientEvidence))throw e
  }
 }
 return null
}

// When racket motion contradicts the top proposal (e.g. slice vs single/forehand),
// try compatible nearby proposals before giving up on the candidate window.
export function resolveMotionConflict(ranked,context,shot,motion){
 const mismatch=s=>isSlice(s.kind)&&motion==='up'||!isSlice(s.kind)&&motion==='down'
 if(!motion||!mismatch(shot))return shot
 for(const alt of ranked){
  if(alt.kind===shot.kind||Math.abs(alt.stamp-shot.stamp)>.32||mismatch(alt))continue
  if(shot.quality-alt.quality>1.4)continue
  try{
   const screen=validateStroke(alt.poses,alt.hand,context.scores,context.lines,alt.kind)
   const report=gradeStroke(alt.poses,alt.hand,alt.kind)
   report.screen=screen
   report.racketMotion=motion
   return {...alt,report}
  }catch(e){
   if(!(e instanceof InsufficientEvidence))throw e
  }
 }
 return null
}

// Scan just until a verified shot is found. Recheck other time windows on a
// miss, but propagate decoding, model and cancellation errors unchanged.
export async function findStroke(duration,read,probe,check,options={}){
 const startAt=options.startAt??0
 const cache=new Map(),tried=[]
 for(const block of blocks(duration,startAt)){
  const rows=[]
  for(let i=block.first;i<=block.last;i++){
   check()
   if(!cache.has(i))cache.set(i,await read(i/10,block))
   rows.push({t:i/10,p:cache.get(i)})
  }
  for(const key of cache.keys())if(key<block.last-9)cache.delete(key)
  if(preflight(rows)!=='motion')continue
  const peaks=candidates(rows,duration,block)
  for(const [index,peak] of peaks.entries()){
   if(peak.t<startAt)continue
   if(tried.some(t=>Math.abs(peak.t-t)<.18))continue
   tried.push(peak.t)
   check()
   const shot=await probe(peak,index,peaks.length,block)
   check()
   if(shot)return shot
  }
 }
 return null
}
