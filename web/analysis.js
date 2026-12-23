// Coordinates are in image pixels. Thresholds are coaching prompts, not physiological limits.
export const clamp=(x,a,b)=>Math.max(a,Math.min(x,b))
export const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
export const mid=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2]
export const visible=(p,...ids)=>ids.every(i=>p?.[i]?.[2]>.47)
export const center=p=>mid(mid(p[11],p[12]),mid(p[23],p[24]))
export const size=p=>dist(mid(p[11],p[12]),mid(p[23],p[24]))
export const median=a=>{let s=a.filter(Number.isFinite).sort((a,b)=>a-b);return s.length?s[Math.floor(s.length/2)]:null}
export function choose(poses,point,min=10){
 const choices=poses.filter(p=>visible(p,11,12,23,24)&&size(p)>min&&p[0][1]<center(p)[1])
 if(point) return choices.sort((a,b)=>dist(center(a),point)-dist(center(b),point))[0]
 return choices.sort((a,b)=>size(b)-size(a))[0]
}
export function angle(a,b,c){
 const m=dist(a,b),n=dist(b,c)
 return Math.round(Math.acos(clamp((m*m+n*n-dist(a,c)**2)/(2*m*n),-1,1))*180/Math.PI)
}
// Follow the same athlete outward from the confirmed frame, in both directions.
export function track(frames,point,min){
 const a=Array(frames.length).fill(null)
 for(const dir of [-1,1]){
  let anchor=point,scale=0
  for(let i=27;i>=0&&i<a.length;i+=dir){
   const p=choose(frames[i],anchor,min)
   if(!p||anchor&&dist(center(p),anchor)>(scale||size(p))*1.25||scale&&Math.abs(size(p)/scale-1)>.6) continue
   a[i]=p;anchor=center(p);scale=scale?scale*.7+size(p)*.3:size(p)
  }
 }
 return a
}
export function candidates(rows){
 const scored=[]
 for(let i=1;i<rows.length-1;i++){
  const {p,t}=rows[i],a=rows[i-1].p,b=rows[i+1].p
  if(!p||!a||!b||dist(center(a),center(b))>size(p)*1.7)continue
  for(const w of [15,16]){
   if(![p,a,b].every(r=>visible(r,w)))continue
   const off=r=>[r[w][0]-center(r)[0],r[w][1]-center(r)[1]]
   const vel=dist(off(a),off(b))/size(p)
   const span=visible(p,31-w)?dist(p[w],p[31-w])/size(p):0
   const level=Math.abs(off(p)[1]/size(p))
   const score=Math.min(vel,2)+Math.min(span,1.6)*.7-Math.max(0,level-.55)*1.4
   if(vel>.37)scored.push({t,score})
  }
 }
 const picks=[]
 for(const item of scored.sort((a,b)=>b.score-a.score))if(picks.length<3&&!picks.some(t=>Math.abs(t-item.t)<1.05)) picks.push(item.t)
 return picks
}
// One clip = 49 samples at 30 Hz. All windows are relative to the frame
// confirmed by the player. Scores are coaching heuristics, not skill ratings.
const ramp=(x,a,b)=>clamp((x-a)/(b-a),0,1)
const wrap=a=>((a+540)%360)-180
const round=Math.round
const phases=[
 [15,'屈膝与伸展','屈伸节奏',[15,27],['屈膝准备','触球附近'],'拍到髋、膝和脚踝，保留触球前的下沉动作。'],
 [22,'髋肩衔接','转体衔接',[18,27],['引拍末段','转体前挥'],'从斜后方拍，让肩线和腰带都留在画面里。'],
 [27,'挥拍空间','舒展击球',[21,27],['向前挥拍','触球附近'],'选球接近拍面的那一格，从持拍侧拍清手肘与手腕。'],
 [39,'随挥与平衡','落地平衡',[35,44],['随挥落脚','准备回位'],'多留半秒收拍画面，让两脚和上身同时入镜。']
]
function windowRows(ps,ids,lo,hi,fn){
 const rows=[]
 for(let i=lo;i<=hi;i++){
  if(!visible(ps[i],...ids))continue
  const v=fn(ps[i])
  if(v.every(Number.isFinite))rows.push({i,v})
 }
 return rows
}
// Return a real frame near the multivariate median. For shoulder/hip motion,
// take circular differences before computing the median (±180° wrap).
function typical(rows,min=3){
 if(rows.length<min)return null
 const m=rows[0].v.map((_,k)=>median(rows.map(row=>row.v[k])))
 const center=(rows[0].i+rows.at(-1).i)/2
 const cost=row=>row.v.reduce((s,x,k)=>s+Math.abs(x-m[k]),0)
 return [...rows].sort((a,b)=>cost(a)-cost(b)||Math.abs(a.i-center)-Math.abs(b.i-center))[0]
}
function loadLeg(ps,j){
 const ids=[j-2,j,j+2]
 const rows=windowRows(ps,ids,9,30,p=>[angle(...ids.map(k=>p[k]))]).filter(({v})=>v[0]>=75)
 const before=rows.filter(r=>r.i<=21),end=typical(rows.filter(r=>r.i>=25&&r.i<=29))
 if(!end||before.length<7)return null
 const bends=[]
 for(let i=11;i<=19;i++){
  const row=typical(before.filter(r=>Math.abs(r.i-i)<=2),4)
  if(row)bends.push(row)
 }
 const start=bends.sort((a,b)=>a.v[0]-b.v[0])[0]
 if(!start)return null
 const middle=typical(rows.filter(r=>r.i>=20&&r.i<=24))
 if(!middle)return null
 const a=start.v[0],b=end.v[0],d=b-a,late=b-middle.v[0]
 // A deep squat alone earns no bonus. Look for extension that carries
 // from the loading phase into the forward swing.
 const flex=ramp(174-a,0,39),drive=ramp(d,0,34)
 const link=ramp(late,-5,13)*(1-ramp(middle.v[0]-b,2,20))
 const sync=ramp(late/Math.max(10,d),.12,.65)
 const points=12+19*flex+23*drive+18*link+22*sync+6*ramp(b,124,170)
 return {ids,start,end,a,b,d,late,points}
}
function rotation(ps){
 const ids=[11,12,23,24]
 const hasDepth=p=>ids.every(k=>[p[k][3],p[k][5]].every(Number.isFinite))
 const depth=ps.slice(12,36).filter(p=>visible(p,...ids)&&hasDepth(p)).length>=18
 function axes(p){
  return [11,23].map(k=>depth?Math.atan2(p[k][5]-p[k+1][5],p[k][3]-p[k+1][3])*180/Math.PI:
   (p[k][0]-p[k+1][0])/size(p)*(k===11?100:155))
 }
 const raw=windowRows(ps,ids,12,37,p=>depth&&!hasDepth(p)?[NaN]:axes(p))
 if(raw.length<17)return
 const dif=(a,b)=>depth?wrap(a-b):a-b
 // Anchor each axis to a typical preparation value; ignore isolated flips.
 const ref=raw.find(r=>r.i>=16)
 const rows=raw.map(r=>({i:r.i,v:r.v.map((v,k)=>dif(v,ref.v[k]))}))
 const at=(lo,hi)=>typical(rows.filter(r=>r.i>=lo&&r.i<=hi))
 const a=at(14,20),b=at(25,29),c=at(33,37)
 if(!a||!b||!c)return
 const [s,h]=a.v.map((v,k)=>dif(b.v[k],v))
 const tail=dif(c.v[0],b.v[0])
 if(Math.abs(s)>150||Math.abs(h)>145||Math.abs(tail)>135)return
 const sc=Math.abs(s),hc=Math.abs(h),both=s*h>0
 // A camera looking square-on can conceal rotation in a width-only model.
 if(!depth&&Math.max(sc,hc)<10)return
 const early=at(21,24)
 if(!early)return
 const progress=Math.abs(dif(early.v[0],a.v[0]))
 const f=depth?1:.72
 const continuity=1-ramp(progress-sc,5*f,36*f)
 const timing=sc/(sc+Math.abs(tail)+.01)
 // Check how much of the turn is carried through the final ~150 ms.
 const finalTurn=Math.abs(dif(b.v[0],early.v[0]))
 const carries=ramp(finalTurn,5*f,54*f)
 const points=10+18*ramp(sc,5*f,85*f)+17*ramp(hc,3*f,64*f)+
  9*(both?1:0)+16*ramp(timing,.22,.76)+8*continuity+22*carries
 const delayed=timing<.46&&Math.abs(tail)>22*f
 const quiet=sc<38*f||hc<19*f
 const stall=!both||continuity<.48||finalTurn<14*f
 const label=delayed?'主要转肩出现在触球之后':quiet?'前挥时髋肩变化偏小':stall?'转肩与前挥衔接偏弱':'前挥时髋肩顺势展开'
 const measure=depth?'引拍到触球，肩线估计转了 '+round(sc)+'°，髋线约 '+round(hc)+'°':
  '肩线投影变幅约为躯干长的 '+round(sc)+'%，髋线约 '+round(hc/1.55)+'%'
 return {points:delayed||quiet||stall?Math.min(74,points):points,frames:[a.i,b.i],measure,label,depth,
  effect:delayed?'球快到拍面时，转肩还没跟上，手臂容易先去够球。':quiet?'前挥中躯干参与的迹象较少，留给手臂加速的时间更短。':stall?'触球前最后一段的转体和挥拍没有明显同步。':'从引拍到触球，腰带和肩线都在向击球方向转动。',
  tip:delayed?'来球落地前先侧身，前挥时让胸口随腰带一起转向来球。':quiet?'引拍时用非持拍手带肩转身，再让腰带带着胸口转回。':stall?'引拍后别停住胸口，让转身和挥拍连成一个动作。':'保留侧身准备，让转身自然带动手臂向前。'}
}
function evaluate(ps,hand){
 if(!ps[27]||ps.filter(Boolean).length<24)throw Error('没有稳定跟踪到球员。请点选画面中自己的躯干，或换一段光线较好、球员更大的视频。')
 const w=hand==='right'?16:15,length=median(ps.filter(Boolean).map(size))
 const hands=windowRows(ps,[w],14,36,p=>[(p[w][0]-center(p)[0])/length,(p[w][1]-center(p)[1])/length])
 if(hands.length<5||hands.filter(q=>dist(q.v,hands[0].v)>.18).length<2)throw Error('持拍手移动很小或被遮挡，请确认持拍手和击球时间，再试一次。')
 const sections=[]
 function add(ids,result,drill,check){
  const [n,title,badge,defaults,labels,retake]=phases[sections.length]
  const score=Number.isFinite(result?.points)?round(clamp(result.points,0,100)):null
  const rank=score===null?0:score>=80?1:score>=65?2:3
  sections.push({n,title,badge,score,rank,ids,frames:result?.frames??defaults,labels,
   measure:result?.measure??'连续画面不足，不计分',issue:result?.label??'这组关节没看清',
   freeHand:result?.freeHand,effect:result?.effect??'无法从这段画面可靠判断。',tip:result?.tip??retake,drill,check})
 }
 const leg=[loadLeg(ps,25),loadLeg(ps,26)].filter(Boolean).sort((a,b)=>b.points-a.points||a.a-b.a)[0]
 if(leg){
  const {points,start,end,a,b,d,late,ids}=leg,side=ids[1]===25?'左':'右'
  const early=late<Math.max(5,.29*d)&&d>=15,flat=d<12,high=a>153
  add(ids,{points:early||flat||high?Math.min(74,points):points,frames:[start.i,end.i],
   measure:side+'膝约 '+a+'° → '+b+'°，'+(d>=0?'伸展':'弯曲')+Math.abs(d)+'°',
   label:high?'准备时膝盖接近伸直':flat?'前挥时屈伸变化较小':early?'伸膝集中在前挥之前':d>26?'屈膝后顺势蹬伸':'前挥时有屈伸配合',
   effect:high?'准备时重心较高，遇到低球要额外下探。':flat?'这一侧膝盖从准备到触球的变化较小，留意是否一直蹲着打。':early?'这条腿在触球前已完成大部分伸展，留给向前送拍的幅度较小。':'膝盖先弯曲，再随前挥逐渐打开，给挥拍留出了节奏。',
   tip:high?'来球落地时就微屈双膝，让视线随球降低。':flat?'弯膝接球，向前送拍时让腿自然伸展。':early?'把起身留到前挥，试着让膝盖和拍头一起往前上方走。':'按来球高度调整下沉幅度，保持先屈再伸。'},
   '做 8 次慢速抛球正手，默念「沉下、送出」。','看前挥开始时，膝盖是否还留有伸展空间。')
 }else add([23,25,27])
 const turn=rotation(ps)
 add([11,12,23,24],turn,'做 6 次徒手转体，再用同样的节奏打 6 个慢球。','看前挥时肩线和腰带是否都已经转动。')
 const arm=[w-4,w-2,w]
 const reaches=windowRows(ps,arm,17,29,p=>[angle(...arm.map(k=>p[k])),100*dist(p[w],p[w-4])/length])
 const contact=typical(reaches.filter(r=>Math.abs(r.i-27)<=2),2)
 const before=typical(reaches.filter(r=>r.i<24),2)
 if(contact&&visible(ps[27],...arm)){
  const [deg,span]=contact.v
  const crowded=deg<108&&span<68,short=span<58
  const freedom=ramp(span,28,99),open=ramp(deg,62,145)
  // Allow bent- and straight-arm forehands. Projection alone is ambiguous.
  // Space is not improved by locking the elbow. Include the adjacent frames
  // and do not give a perfect mark for a single fully extended projection.
  const nearby=reaches.filter(r=>Math.abs(r.i-27)<=2)
  const typicalReach=median(nearby.map(r=>r.v[1]))
  const stable=1-ramp(median(nearby.map(r=>Math.abs(r.v[1]-typicalReach))),3,32)
  const points=14+34*freedom+18*open+16*Math.max(open,freedom)+15*stable
  add(arm,{points:crowded?Math.min(points,58):points,frames:[before?.i??21,contact.i],
   measure:'肘角约 '+deg+'°，肩腕间距约为躯干长的 '+round(span)+'%',
   label:crowded?'触球时手肘挤在身侧':short?'肩腕在画面中较靠近':span>=81?'触球时手臂舒展':'持拍手留有挥拍空间',
   effect:crowded?'肘角与肩腕间距都偏小，拍子向前通过的空间可能受限。':short?'机位也会缩短画面里的距离。先从侧面确认手臂有没有贴身。':'触球附近手腕和身体之间留有距离，肘部可以自然弯曲。',
   tip:crowded||short?'用最后两小步微调距离，让手肘能自然通过身侧。':'保留这段身侧空间，来球更近时先用脚找距离。'},
   '在同一位置喂 8 个慢球，最后两步小一点，让拍子从身侧顺畅通过。','看手肘是否自然伸展，避免刻意锁直。')
 }else add(arm)
 const support=[11,12,23,24,27,28]
 const base=windowRows(ps,support,30,48,p=>{
  const delta=Math.abs(center(p)[0]-mid(p[27],p[28])[0])/length
  const width=Math.abs(p[27][0]-p[28][0])/length
  const tilt=Math.abs(mid(p[11],p[12])[0]-mid(p[23],p[24])[0])/length
  return [delta,width,tilt]
 })
 const landing=typical(base.filter(r=>r.i<=39),5),ready=typical(base.filter(r=>r.i>=41),4)
 if(landing&&ready){
  const [x,width,lean]=landing.v,[y,width2,lean2]=ready.v
  const outside=Math.max(0,y-width2/2),back=Math.max(0,x-width/2)-outside
  // Assess trunk control over a moving support base. Never equate a narrow
  // two-dimensional stance with poor balance on its own.
  const control=1-ramp(outside,.04,.47),upright=1-ramp(lean2,.06,.48)
  const steady=1-ramp(Math.max(lean,lean2),.09,.49)
  const settle=1-ramp(-back,.02,.28)
  const recovery=windowRows(ps,[31-w,11,12,23,24],31,40,p=>[(mid(p[23],p[24])[1]-p[31-w][1])/length])
  const free=typical(recovery,4)
  const low=free&&free.v[0]<.2
  const posture=10+33*control+26*upright+17*steady+14*settle
  const points=free ? .77*posture+23*ramp(free.v[0],.04,.63):posture
  const off=outside>.15,tilting=lean2>.24
  add(support,{points:off||tilting?Math.min(points,74):points,frames:[low?free.i:landing.i,ready.i],freeHand:low?31-w:null,
   measure:low?'随挥时非持拍手接近髋部高度':'躯干离两脚中点的偏移约为躯干长的 '+round(x*100)+'% → '+round(y*100)+'%',
   label:low?'随挥时非持拍手垂得较低':off?'收拍后身体仍偏出支撑范围':tilting?'收拍时上身向一侧倾斜':back>.12?'随挥后重新找回平衡':'随挥落地后上身较稳',
   effect:low?'持拍手已挥过身体，另一只手仍在腰带附近，双手重新回到身前的路程更长。':off?'收拍后躯干投影仍在两脚外侧。若在跑动救球，再看下一步能否接住重心。':tilting?'收拍后的肩部与髋部横向错开，回到准备姿势还需要调整。':'随挥后上身保持在支撑范围附近，为下一步移动留了余地。',
   tip:low?'收拍时让另一只手迎向拍颈，接着把拍子带回身前。':off||tilting?'收拍后用一小步接住重心，保持上身稳定再回中。':'延续这次落脚节奏，收拍后让双手回到身前。'},
   '打 6 个交替落点的慢球，每次收拍后接一步回位。','看落脚后是否能直接迈向下一球。')
 }else add(support)
 const rated=sections.filter(s=>s.score!==null).sort((a,b)=>b.score-a.score)
 const valid=rated.length
 if(valid<2)throw Error('有效环节不足两项，无法评分。请选一段能看清肩髋、持拍手和双脚的正手。')
 // The preparation/transfer scores have greater weight than a single
 // contact photograph. Renormalize over visible phases only.
 const weights=[25,35,20,20]
 sections.forEach((s,i)=>{s.weight=weights[i]})
 const score=round(rated.reduce((sum,s)=>sum+s.score*s.weight,0)/rated.reduce((sum,s)=>sum+s.weight,0))
 const strength=rated[0],top=rated.at(-1)
 const highlight=strength.rank===1?strength.issue:strength.title+' · '+strength.score+' 分'
 const badge=strength.score>=80?strength.badge+'出色':strength.score>=65?strength.badge+'初见成效':'先打好动作基础'
 return {version:2,score,valid,badge,highlight,strength,top,sections,length,depth:!!turn?.depth}
}

// Re-use the measured track for sensitivity checks, never duplicate edge
// poses. Only compare estimates using exactly the same visible dimensions.
export function analyse(ps,hand){
 const result=evaluate(ps,hand)
 const scores=[result.score]
 for(const by of [-1,1]){
  const shifted=ps.map((_,i)=>ps[i+by]??null)
  if(!shifted[27])continue
  try{
   const next=evaluate(shifted,hand)
   if(next.sections.every((s,i)=>!!s.rank===!!result.sections[i].rank))scores.push(next.score)
  }catch{ /* An adjacent frame can legitimately be unavailable. */ }
 }
 result.sensitivity=scores.length===3?[Math.min(...scores),Math.max(...scores)]:null
 return result
}
