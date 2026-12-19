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
const sample=(ps,n,f,r=1)=>median(ps.slice(n-r,n+r+1).map(p=>p?f(p):null))
function joint(ps,n,j){
 return sample(ps,n,p=>visible(p,j-2,j,j+2)?angle(p[j-2],p[j],p[j+2]):null)
}
export function analyse(ps,hand){
 if(!ps[27]||ps.filter(Boolean).length<24)throw Error('没有稳定跟踪到球员。请点选画面中自己的躯干，或换一段光线较好、球员更大的视频。')
 const w=hand==='right'?16:15
 const length=median(ps.filter(Boolean).map(size))
 const hands=ps.slice(14,37).filter(p=>visible(p,w)).map(p=>[(p[w][0]-center(p)[0])/length,(p[w][1]-center(p)[1])/length])
 if(hands.length>=8&&hands.every(pt=>dist(hands[0],pt)<.18))throw Error('这段画面里的持拍手移动很小，请确认持拍手和击球时间，再试一次。')
 const knee=[25,26].map(j=>({j,start:joint(ps,15,j),end:joint(ps,27,j)})).filter(x=>x.start&&x.end).sort((a,b)=>a.start-b.start)[0]
 const width=n=>sample(ps,n,p=>Math.abs(p[11][0]-p[12][0]))
 const shoulder=[width(15),width(22),width(27)]
 const elbow=joint(ps,27,w-2)
 const shift=n=>sample(ps,n,p=>visible(p,27,28)?(center(p)[0]-mid(p[27],p[28])[0])/length:null)
 const lean=shift(39)
 const pose=ps[27]
 const reach=visible(pose,w)?dist(pose[w],pose[w-4])/length:null
 const sections=[]
 function add(n,title,measure,reference,tip,rank,ids,drill){
  sections.push({n,title,measure,reference,tip,rank,ids,drill})
 }
 let j=knee?.j||25,delta=knee?knee.end-knee.start:null
 const side=j===25?'左':'右'
 const legCue=!knee?'膝踝被遮挡，重拍时请把双脚留在画面里。':knee.start>158?'准备时腿较直。先用小碎步找稳，再屈膝接球。':delta<4?'屈膝后伸展不明显。试着让腿的伸展带动转身。':'能看到由屈到伸。保持节奏，不必刻意起跳。'
 add(15,'屈膝蓄力',knee?side+'膝投影角从 '+knee.start+'° 到触球时 '+knee.end+'°':'膝踝关键点不足，暂不判断伸展幅度','罗拉先屈膝降低身体，向前挥拍时双腿逐渐伸展。',legCue,!knee?0:knee.start>158?5:delta<4?4:1,[j-2,j,j+2],'做 8 次慢速影子挥拍。在引拍末停一下，感受双脚支撑，再让腿伸展、身体转向击球方向。')
 const rot=shoulder.every(Number.isFinite)?Math.round((shoulder[2]-shoulder[0])/length*100):null
 const hipWidth=n=>sample(ps,n,p=>Math.abs(p[23][0]-p[24][0]))
 const hips=[hipWidth(15),hipWidth(22)]
 const hipChange=hips.every(Number.isFinite)?Math.round(Math.abs(hips[1]-hips[0])*100/length):null
 const early=rot!=null&&Math.abs(shoulder[1]-shoulder[0])<.07*length
 const trunk=rot==null||hipChange==null?'髋肩轮廓不清，暂不判断转体':hipChange<5&&early?'前段髋线和肩线变化都小，检查是否手先拉拍。':early?'髋线已有变化，肩线变化较小。检查胸口是否跟上。':hipChange<5?'肩线变化更明显，检查下肢支撑是否跟上。':'髋、肩的投影都在变，保持身体带着手臂走。'
 add(22,'髋肩衔接',rot==null?'肩部轮廓不清，暂不判断转体': '蓄力到触球，双肩水平间距'+(rot>=0?'增大':'缩小')+Math.abs(rot)+'% 躯干长','罗拉的腿开始伸展时，身体也开始转回，拍头仍在后方。',trunk,rot==null||hipChange==null?0:early||hipChange<5?3:1,[11,12,23,24],'半速挥拍 8 次。想象腰带扣先转向来球，胸口跟上，手臂自然带出。用回放核对顺序。')
 const tight=reach!=null&&reach<.64&&elbow!=null&&elbow<115
 add(27,'触球空间',elbow?'持拍侧肘部投影角约 '+elbow+'°':'手臂遮挡或模糊，肘角暂不可读','罗拉的持拍手和身体之间留有空隙，挥拍能顺势向前。',!elbow?'重拍时让持拍侧朝向镜头，避免手腕被躯干挡住。':tight?'手臂看起来偏挤。提前调整脚步，给挥拍留出空间。':'保持身侧的挥拍空间，肘部自然弯曲，无需锁直。',!elbow?0:tight?6:1,[w-4,w-2,w],'用慢速落地球练 10 次。先移动到舒适距离，再向身前挥拍。对照回放，检查手肘有没有被挤回腰旁。')
 const drift=lean!=null&&Math.abs(lean)>.36
 add(39,'随挥与回位',lean==null?'双脚未同时识别，无法判断回位位置':'随挥时躯干中心偏离两踝中点约 '+Math.round(Math.abs(lean)*100)+'% 躯干长','罗拉随挥后重新分开双脚，球拍回到身前准备下一球。',lean==null?'让镜头拍到落脚和下一步，检查能否顺畅回位。':drift?'躯干偏向一侧。移动击球后，检查下一步能否站稳。':'躯干接近双脚中间，保持随挥后快速回位的节奏。',lean==null?0:drift?3:1,[11,12,23,24,27,28],'练 8 次击球后回位。随挥后用小步恢复平衡，拍头回到身前，再准备下一拍。')
 let top=[...sections].sort((a,b)=>b.rank-a.rank)[0]
 if(top.rank===0)throw Error('这段画面缺少可用的关节点，请选一段能看到完整挥拍和双脚的正手。')
 if(top.rank===1)top=sections.find(s=>s.n===27&&s.rank)||top
 return {sections,top,length}
}
