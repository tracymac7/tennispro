import {referenceFor} from './players.js?v=21'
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
// Pick the observed frame closest to the local median, rather than putting
// measurements from one pose on a photograph of another. Keep the time on ties.
export function representative(ps,n,ids){
 const metrics=p=>{
  if(ids.length===3)return [angle(...ids.map(j=>p[j]))]
  if(ids.length===4)return [Math.abs(p[11][0]-p[12][0]),Math.abs(p[23][0]-p[24][0])]
  return [center(p)[0]-mid(p[27],p[28])[0]]
 }
 const rows=[n,n-1,n+1].filter(i=>visible(ps[i],...ids)).map(i=>({i,v:metrics(ps[i])}))
  .filter(row=>row.v.every(Number.isFinite))
 if(!rows.length)return null
 const med=rows[0].v.map((_,k)=>median(rows.map(row=>row.v[k])))
 const error=row=>row.v.reduce((sum,x,k)=>sum+Math.abs(x-med[k]),0)
 return rows.sort((a,b)=>error(a)-error(b))[0]
}
function joint(ps,n,j){
 return representative(ps,n,[j-2,j,j+2])?.v[0]??null
}
export function analyse(ps,hand,player='rola'){
 const pro=referenceFor(player,hand)
 if(!ps[27]||ps.filter(Boolean).length<24)throw Error('没有稳定跟踪到球员。请点选画面中自己的躯干，或换一段光线较好、球员更大的视频。')
 const w=hand==='right'?16:15
 const length=median(ps.filter(Boolean).map(size))
 const hands=ps.slice(14,37).filter(p=>visible(p,w)).map(p=>[(p[w][0]-center(p)[0])/length,(p[w][1]-center(p)[1])/length])
 if(hands.length>=8&&hands.every(pt=>dist(hands[0],pt)<.18))throw Error('这段画面里的持拍手移动很小，请确认持拍手和击球时间，再试一次。')
 const knee=[25,26].map(j=>({j,start:joint(ps,15,j),end:joint(ps,27,j)})).filter(x=>x.start&&x.end).sort((a,b)=>a.start-b.start)[0]
 const trunkAt=n=>representative(ps,n,[11,12,23,24])?.v
 const startWidths=trunkAt(15),forwardWidths=trunkAt(22)
 const armFrame=representative(ps,27,[w-4,w-2,w])
 const elbow=armFrame?.v[0]??null
 const shift=n=>{
  const row=representative(ps,n,[11,12,23,24,27,28])
  return row?row.v[0]/length:null
 }
 const lean=shift(39)
 const pose=armFrame?ps[armFrame.i]:null
 const reach=pose&&visible(ps[27],w)?dist(pose[w],pose[w-4])/length:null
 const sections=[]
 function add(n,title,measure,tip,rank,ids,drill,issue,effect,check){
  const reference=pro.reference[sections.length]
  sections.push({n,title,measure,reference,tip,rank,ids,drill,issue,effect,check})

 }
 const j=knee?.j||25,delta=knee?knee.end-knee.start:null
 const side=j===25?'左':'右'
 const tall=knee&&knee.start>158 && knee.end>154
 const late=knee&&!tall&&delta<4&&knee.start<155
 const legCue=!knee?'重拍时把膝盖和双脚都留在画面里。':tall?'引拍时先用小碎步找好距离，落脚时屈膝，再蹬地转身。':late?'先站稳，前挥时让腿自然伸展，带动腰和肩转向前方。':'保留屈膝的弹性，随来球高度调整，不必刻意跳起。'
 add(15,'屈膝蓄力',knee?side+'膝在准备时约 '+knee.start+'°，触球时约 '+knee.end+'°':'膝盖或脚踝被挡住了',legCue,!knee?0:tall?5:late?4:1,[j-2,j,j+2],
  '慢挥 8 次。每次引拍后停一拍，感觉脚下踩稳，再连贯地蹬地、转身、挥拍。',
  tall?'准备时'+side+'腿较直，留给蹬地的空间小':late?'从蓄力到触球，'+side+'腿伸展不明显':'屈膝与支撑',
  tall?'遇到低球时，手臂可能要单独向下够球。':'如果双腿一直蹲着，前挥就更依赖手臂。低球时可以多保持一会儿屈膝。',
  '引拍能稳住，向前挥拍时身体自然升起，不用踮脚抢着起身。')
 const readable=!!(startWidths&&forwardWidths)
 const change=k=>readable?Math.round(Math.abs(forwardWidths[k]-startWidths[k])*100/length):null
 const shoulderChange=change(0),hipChange=change(1)
 const quiet=readable&&shoulderChange<7,still=readable&&hipChange<5
 const trunk=!readable?'换个斜侧机位，让双肩和髋部保持可见。':quiet&&still?'蹬地后让腰带扣先转向前方，再让胸口带着手臂走。':quiet?'腰转动后，让胸口接着转向出球方向，别只把手往前送。':still?'先踩稳再转髋，让肩跟着髋走，避免只转上半身。':'保持身体带着手臂一起向前挥拍的节奏。'
 add(22,'髋肩衔接',!readable?'髋肩轮廓不清楚':'前挥初段，髋宽变化约为躯干长的 '+hipChange+'%，肩宽变化约为 '+shoulderChange+'%',trunk,!readable?0:quiet||still?3:1,[11,12,23,24],
  '半速挥拍 8 次。前 4 次把一只手放在腰带处感受转髋，后 4 次放松双臂，连起来挥。',
  quiet&&still?'前挥初段，髋和肩的转动迹象都不明显':quiet?'髋部在动，肩部跟进不明显':still?'肩部在动，髋部参与不明显':'髋肩配合',
  '如果提前用手拉拍，腿和躯干的动作就很难带动拍头。机位也会影响这一判断。',
  '前挥时先看到腰部启动，胸口跟上，手臂随后挥出。')
 const arm=Number.isFinite(elbow)&&Number.isFinite(reach)
 const tight=arm&&reach<.64&&elbow<115
 add(27,'触球空间',arm?'触球时肘角约 '+elbow+'°，肩到手腕的距离约为躯干长的 '+Math.round(reach*100)+'%':'触球时手腕或手肘被遮挡',
  !arm?'从持拍侧斜拍，让手腕和肘部露出来。':tight?'提前用小步让开球路，留出身侧空间，向斜前方挥拍。':'保持身侧的挥拍空间，肘部自然弯曲，无需锁直。',
  !arm?0:tight?6:1,[w-4,w-2,w],
  '练 10 个慢速落地球。球落地前先调整站位，触球后继续把拍子向前送，再自然收拍。',
  tight?'触球时手臂偏挤，手腕离肩较近':'触球时的挥拍空间',
  '如果离球太近，手肘容易缩到腰边，拍子难以顺畅向前挥。',
  '触球时肘部不贴腰，拍子能顺势向前走，不用临时往后躲。')
 const drift=lean!=null&&Math.abs(lean)>.36
 const endShift=shift(46)
 const persistent=drift&&endShift!=null&&Math.sign(endShift)===Math.sign(lean)&&Math.abs(endShift)>.32
 add(39,'随挥与回位',lean==null?'随挥时双脚没有同时入镜':Math.abs(lean)<.08?'随挥时身体中心接近两踝中点':'随挥时身体中心偏向画面'+(lean<0?'左':'右')+'侧，距两踝中点约为躯干长的 '+Math.round(Math.abs(lean)*100)+'%',
  lean==null?'拍到落脚和下一步，再检查能否顺畅回位。':drift?'先完成随挥，再用一两步稳住身体，把球拍带回身前。':'保持随挥后用小步回位的节奏。',
  lean==null?0:persistent?4:drift?2:1,[11,12,23,24,27,28],
  '练 8 组连续两球。第一球随挥后把拍子带回身前，再接同伴随机喂来的第二球。',
  drift?'随挥时身体偏向一侧，留意第一步回位':'随挥后的平衡',
  '跑动中出现侧倾很常见。如果收拍后仍不稳，下一球向反方向启动就会慢。',
  '第二球来之前，双脚已能向任一侧启动，拍头回到身前。')
 const ordered=[...sections].sort((a,b)=>b.rank-a.rank)
 if(!ordered[0].rank)throw Error('这段画面缺少可用的关节点，请选一段能看到完整挥拍和双脚的正手。')
 const top=ordered[0].rank===1?sections.find(s=>s.n===27&&s.rank)||ordered[0]:ordered[0]
 return {sections,top,length,player:pro.key}
}
