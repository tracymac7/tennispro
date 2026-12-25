// Pose-only proposals. x points towards the player's own hitting side, y down.
// Values are in torso lengths. A proposal still needs court/racket evidence.
import {center,dist,median,size,visible,angle,clamp} from './analysis.js?v=28'
const unit=x=>clamp(x,0,1)
const mid=(a,k)=>median(a.map(v=>v[k]))
const range=(a,lo,hi)=>a.filter(p=>p.i>=lo&&p.i<=hi)
const highest=(a,k)=>median(a.map(p=>p[k]).sort((a,b)=>a-b).slice(0,3))
const lowest=(a,k)=>median(a.map(p=>p[k]).sort((a,b)=>b-a).slice(0,3))
function observations(ps,w){
 const sign=w===16?1:-1
 const axis=p=>(p[12][0]-p[11][0]+p[24][0]-p[23][0])/size(p)
 // Use the more open frames for orientation. The shoulders can become
 // edge-on, or temporarily swap order, in the middle of the backswing.
 const axes=ps.filter(p=>visible(p,11,12,23,24)).map(axis).filter(v=>Math.abs(v)>.22)
 if(axes.length<5)return []
 const dir=Math.sign(axes.reduce((a,b)=>a+b,0))*sign
 const track=[]
 ps.forEach((p,i)=>{
  if(!visible(p,w,11,12,23,24))return
  const [x,y]=center(p),s=size(p),other=31-w
  if(s<1)return
  const both=visible(p,other)
  const reach=dist(p[w],p[w-4])/s
  if(reach>1.95)return
  track.push({i,x:dir*(p[w][0]-x)/s,y:(p[w][1]-y)/s,reach,
   span:both?dist(p[w],p[other])/s:null,ox:both?dir*(p[other][0]-x)/s:null,
   elbow:visible(p,w-2)?angle(p[w-4],p[w-2],p[w]):null})
 })
 return track
}
function service(a,b,q){
 if(q.y> -1.12||q.reach<.72||q.elbow==null||q.elbow<111)return
 const high=range(a,24,30).filter(r=>r.y< -1.07),down=range(a,30,44)
 const toss=range(b,0,22),fold=range(b,24,36)
 const prep=range(a,0,25)
 if(high.length<2||toss.length<5||fold.length<3||down.length<4||prep.length<2)return
 const peak=toss.reduce((m,r)=>r.y<m.y?r:m)
 const lift=toss.filter(v=>v.i<=peak.i-3&&v.y>peak.y+.45)
 const drop=mid(fold,'y')-peak.y
 const rises=lowest(prep,'y')-q.y
 // An arm parked overhead before the sequence is typical of a smash.
 if(toss.filter(r=>r.y< -1.25).length>=9&&toss.slice(0,4).every(r=>r.y< -1.16))return
 if(peak.y> -.99||drop<.62||rises<.32||mid(down,'y')-q.y<.63)return
 // A held pointing arm on a smash isn't sufficient evidence of a toss.
 if(lift.length<2&&!(peak.i<=11&&toss.filter(v=>v.y< -.9).length>=2&&drop>1.05))return
 if(q.y>highest(high,'y')+.14)return
 return {kind:'serve',quality:7.1+unit(-q.y-1)+unit(drop/1.5)+unit(rises/1.5)-Math.abs(27-mid(high,'i'))*.09}
}
function ground(a,q){
 const pre=range(a,7,24),post=range(a,30,44),near=range(a,24,30),swing=range(a,19,35)
 if(pre.length<4||post.length<4||near.length<3||q.y<-.84||q.y>1.09||q.reach<.27)return
 const early=range(a,6,21),late=range(a,31,40)
 if(early.length<3||late.length<3)return
 const pairs=swing.filter(r=>r.span!==null)
 const together=pairs.filter(r=>r.span<.46)
 const lift=q.y-highest(post,'y')
 const cross=mid(post,'x')-mid(pre,'x')
 const separated=range(a,24,44).filter(p=>p.span>.6)
 const start=highest(pre,'x'),end=lowest(post,'x')
 const speed=Math.hypot(mid(late,'x')-mid(pre,'x'),mid(late,'y')-mid(pre,'y'))
 if(together.length>=6&&together.length>=.7*pairs.length&&
    together.some(r=>r.i<=26)&&together.some(r=>r.i>=30)&&
    start<-.32&&end>-.21&&cross>.36&&lift>.32&&speed>.72&&q.x<.24){
  const follow=range(a,30,39).filter(p=>p.span!==null)
  if(follow.length<3||mid(follow,'span')>.55)return
  const close=mid(together,'span')
  return {kind:'double',quality:5.7+unit(cross/1.4)+unit(lift)+unit(together.length/14)-close-.55*Math.abs(q.x+.44)}
 }
 if(separated.length<3||together.length>6&&together.length>.68*pairs.length)return
 const high=highest(early,'y'),drop=q.y-high,after=mid(late,'y')-q.y
 const across=q.x-start,forward=end-q.x
 const elevated=early.filter(r=>r.y<-.22)
 const prepX=mid(elevated,'x')
 const finish=range(a,39,47)
 const level=finish.length>=2&&mid(finish,'y')>-.45&&mid(late,'y')>-.33&&after>-.42&&mid(post,'y')>-.36
 const fromBack=prepX<-.15&&cross>.57&&forward>.27
 const fromFore=prepX>.33&&mid(post,'x')<.27&&cross<-.46&&q.x>.01&&mid(range(a,37,46),'y')>-.24
 // Slice is inferred from an elevated preparation, a descending wrist
 // and a low continuation. No claim about ball spin or racket face.
 if(elevated.length>=3&&drop>.53&&level&&q.y>-.19&&speed>.7&&
    (fromBack||fromFore)&&q.reach>.47&&Math.abs(q.x)<1.45&&high> -1.3){
  return {kind:fromBack?'slice':'foreSlice',quality:5+unit(drop)+.45*unit((drop-.72)/.45)+unit(Math.abs(cross)/1.2)+unit(q.reach)-Math.abs(after)*.65}
 }
 const drive=elevated.length<5||drop<.87||mid(late,'y')<-.45
 const spreads=mid(range(a,34,44).filter(p=>p.span!==null),'span')>.72||end>1.02
 const followThrough=end>.74||highest(post,'y')<-.56
 if(drive&&spreads&&followThrough&&start<-.34&&end>.25&&cross>.64&&lift>.39&&forward>.09&&across>.05&&q.x<.53&&
    mid(late,'y')<-.05&&speed>.84&&mid(separated,'span')>.76&&lowest(pre,'y')>.02){
  return {kind:'single',quality:4.85+unit(cross/1.25)+unit(lift)+unit(q.reach)-.55*Math.abs(q.x+.13)}
 }
}
export function variants(poses,overhead=isOverhead(poses)){
 const right=observations(poses,16),left=observations(poses,15),matches=[]
 for(const [hand,a,b] of [['right',right,left],['left',left,right]]){
  const q=a.find(p=>p.i===27)
  if(!q)continue
  const proposal=service(a,b,q)||(overhead?null:ground(a,q))
  if(proposal)matches.push({...proposal,hand})
 }
 return matches
}

// Reject the recovery from a high hit in the active contact window as a
// possible groundstroke, without letting early prep or late gestures misfire.
export function isOverhead(poses){
 return [15,16].some(w=>poses.slice(16,37).filter(p=>visible(p,w,w-2)&&
  (center(p)[1]-p[w][1])>size(p)*1.18&&(center(p)[1]-p[w-2][1])>size(p)*.72&&Math.abs(center(p)[0]-p[w][0])<size(p)*.72).length>=3)
}
