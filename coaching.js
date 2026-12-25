import {analyse,angle,center,clamp,computeMetrics,dist,InsufficientEvidence,loadLeg,median,mid,rotation,size,summarize,typical,visible,windowRows} from './analysis.js?v=28'
import {isSlice,strokes} from './strokes.js?v=28'

const ramp=(x,lo,hi)=>clamp((x-lo)/(hi-lo),0,1)
const pct=x=>Math.round(100*x)+'%'
const high=(rows,k)=>[...rows].sort((a,b)=>b.v[k]-a.v[k])[1]
const tags=[15,22,27,39]
const defaults=[[15,27],[15,26],[22,27],[33,43]]
const axis=[11,12,23,24],support=[...axis,27,28]
const arm=w=>[w-4,w-2,w]
const observed=(p,w)=>(p[w-4][1]-p[w][1])/size(p)
const open=(p,w)=>angle(...arm(w).map(id=>p[id]))

// All measurements refer to frames in the same 49-sample track. Each pair
// contains real observations, so evidence captions and numbers stay aligned.
function evaluate(ps,hand,kind){
 const w=hand==='right'?16:15,f=31-w,serve=kind==='serve',slice=isSlice(kind),two=kind==='double'
 const length=median(ps.filter(Boolean).map(size)),sections=[]
 if(!ps[27]||ps.filter(Boolean).length<24||!Number.isFinite(length))throw new InsufficientEvidence()
 const rows=(ids,lo,hi,fn)=>windowRows(ps,ids,lo,hi,fn)
 function section(title,ids,labels,metric,words,mark){
  const n=tags[sections.length]
  const [good,bad,benefit,risk,keep,tip,drill,check]=words
  const score=Number.isFinite(metric?.points)?Math.round(clamp(metric.points,0,100)):null
  const rank=score==null?0:score>=80?1:score>=65?2:3
  const ok=rank===1
  sections.push({n,kind,title,badge:title,ids,labels,score,rank,mark,
   lessonKey:metric?.lessonKey??null,
   frames:metric?.frames||defaults[sections.length],measure:metric?.measure||'连续画面不足，不计分',
   issue:!rank?'这组关节没看清':ok?good:bad,effect:!rank?'这一项缺少连续的关节位置。':ok?benefit:risk,
   tip:!rank?'用固定机位拍下双手和双脚，击球前后各多留一秒。':ok?keep:tip,drill,check})
 }
 const leg=[25,26].map(j=>loadLeg(ps,j)).filter(Boolean).sort((a,b)=>b.points-a.points)[0]
 const legKey=leg?(slice?(leg.a>156?'high':Math.abs(leg.d)>24?'bobbing':null):
  (leg.a>153?'high':leg.d<12?'flat':leg.late<Math.max(5,.29*leg.d)&&leg.d>=15?'early':null)):null
 const legs=leg&&{
  points:slice?25+43*ramp(177-leg.a,0,35)+32*(1-ramp(Math.abs(leg.d),15,50)):leg.points,
  frames:[leg.start.i,leg.end.i],lessonKey:legKey,
  measure:(leg.ids[1]===25?'左':'右')+'膝约 '+leg.a+'° → '+leg.b+'°'}
 if(serve)section('屈膝蹬伸',leg?.ids||[23,25,27],['蓄力准备','向上击球'],legs,
  ['屈膝后向上伸展','蹬伸与向上挥拍衔接偏弱','膝盖的打开延续到了向上挥拍阶段。','准备时的屈膝或向上挥拍时的伸展不明显。','延续先蓄力再向上伸展的节奏。','抛球时自然屈膝，向上挥拍时再顺势伸展。','做 6 次不击球的慢速发球，配合屈膝和向上伸展。','向上挥拍前，膝盖是否还留有伸展空间？'])
 else if(slice)section('重心控制',leg?.ids||[23,25,27],['屈膝迎球','切削通过'],legs,
  ['低位支撑比较稳定','击球前后下肢支撑不够稳定','膝盖保留弯曲，击球时高度变化较小。','膝盖接近伸直或前后屈伸变化较大，低球更难控制。','保持下肢柔和，按球高调整站位。','先屈膝适应球高，切过球时避免突然站起。','用 6 个慢球练习保持头部高度切过球。','切球时头部是否突然抬起？'])
 else section('屈膝与伸展',leg?.ids||[23,25,27],['反拍蓄力','转体送拍'],legs,
  ['腿部屈伸跟上了反拍','反拍时屈伸配合偏少','前挥时双腿给转体留出了空间。','下沉和起身的节奏不明显，容易靠上肢够球。','继续用小步找好距离，屈膝后向前送拍。','先用小步对准反拍侧，屈膝后随前挥起身。','做 6 次跨步反拍，感受脚下支撑再向前送拍。','前挥开始时膝盖是否仍有余量？'])
 let depth=false,turnMetric=null
 if(serve){
  const toss=rows(arm(f),0,23,p=>[observed(p,f),open(p,f)])
  const a=high(toss,0),b=typical(rows(arm(f),25,33,p=>[observed(p,f)]))
  const m=toss.length>=5&&a&&b&&{frames:[a.i,b.i],
   points:15+32*ramp(a.v[0],.23,1.03)+27*ramp(a.v[1],90,163)+26*ramp(a.v[0]-b.v[0],.13,1.17),
   lessonKey:a.v[0]<.65?'tossLow':a.v[1]<130?'tossBent':a.v[0]-b.v[0]<.48?'tossStiff':null,
   measure:'抛球手高出同侧肩约 '+pct(a.v[0])+' 躯干长，肘角约 '+a.v[1]+'°'}
  section('抛球臂配合',arm(f),['抛球臂举起','引臂回收'],m,
   ['抛球臂举起后顺势回收','抛球臂的上举和回收可再连贯','抛球侧手臂先向上延伸，随挥拍臂加速回收。','抛球侧的上举幅度、肘部伸展或回收变化偏小。','保留向上引导，再随转体收回的顺序。','抛球手向上延伸，再随着击球肩上送收向胸前。','单练 8 次抛球和举臂，先不挥拍。','抛球臂能否自然上举，再收向躯干？'],'toss')
 }else if(slice){
  const a=high(rows(arm(w),6,22,p=>[observed(p,w)]),0),b=typical(rows(arm(w),25,29,p=>[observed(p,w)]),2)
  const m=a&&b&&{frames:[a.i,b.i],points:18+42*ramp(a.v[0],-.54,.1)+40*ramp(a.v[0]-b.v[0],.22,.88),
   lessonKey:a.v[0]<-.22?'lowPrep':a.v[0]-b.v[0]<.42?'smallDrop':null,
   measure:'从高位到触球，手腕相对肩部下降约 '+pct(a.v[0]-b.v[0])+' 躯干长'}
  section('高位准备',arm(w),['高位引拍','向前切入'],m,
   ['引拍留出了切入空间','引拍高度或下降幅度偏小','持拍手从较高位置下降，随后能够向前送出。','准备位置接近触球高度，给向前切入留下的空间较小。','保持高位准备，再顺着来球高度送出。','侧身时先提起拍头，落到球的高度后向前送。','沿一条想象中的水平线慢挥 8 次，先高后平。','确认手腕从高位进入击球区。'],'height')
 }else{
  const ids=two?axis:[...axis,w-2,w]
  let m
  if(two){
   m=rotation(ps)
   turnMetric=m
   depth=!!m?.depth
  }else{
   // Compare the visible shoulder width and arm extension in the two
   // actual photos. A one-hander can remain side-on through impact.
   const shape=p=>[dist(p[w],p[w-4])/length,dist(p[11],p[12])/length]
   const a=typical(rows(ids,14,20,shape)),b=typical(rows(ids,24,28,shape),2)
   if(a&&b){
    const change=Math.abs(b.v[1]-a.v[1])
    m={frames:[a.i,b.i],measure:'肩线投影变幅约为躯干长的 '+pct(change)+'，肩腕间距从 '+pct(a.v[0])+' 变为 '+pct(b.v[0]),
     lessonKey:change<.11?'noCoil':b.v[0]-a.v[0]<.08?'noExtend':null,
     points:37+33*ramp(b.v[0]-a.v[0],-.12,.36)+30*ramp(change,.02,.29)}
   }
  }
  section(two?'转体带拍':'侧身展开',ids,['侧身引拍','反拍前挥'],m,two?
   ['双手跟着躯干转回','髋肩转动与双手前挥衔接偏弱','前挥时肩和髋都参与转动。','转体的变化量或时机与挥拍配合不足，双手容易先用力。','双手放松，继续让躯干带拍转回。','用双肩带两手一起引拍，让腰带先转回，再把双手送向来球。','双手握拍做 8 次慢速反拍，把转体和送拍连起来。','双手前送时胸口是否也在转动？']:
   ['侧身后持拍臂逐渐展开','侧身与手臂展开的配合不明显','从引拍到迎球，肩线变化伴随持拍臂展开。','机位可能压缩距离，也可能是前挥时手臂展开偏少。','保持侧身，给持拍肩向前送出的空间。','引拍时用另一只手托住拍颈，前挥时放开，让持拍肩带手臂送出。','做 6 次托拍颈、放手、向前挥出的分解练习。','放开拍颈后，持拍臂是否顺势展开？'])
 }
 if(two){
  const together=rows([15,16],18,35,p=>[dist(p[15],p[16])/length])
  const a=typical(together.filter(r=>r.i<26),2),b=typical(together.filter(r=>r.i>=27&&r.i<=32),2)
  const gap=median(together.map(r=>r.v[0]))
  const diff=median(together.map(r=>Math.abs(r.v[0]-gap)))
  const m=a&&b&&{frames:[a.i,b.i],measure:'两腕间距约为躯干长的 '+pct(a.v[0])+' → '+pct(b.v[0]),
   lessonKey:gap>.34?'wideGrip':diff>.085||Math.abs(a.v[0]-b.v[0])>.14?'driftGrip':null,
   points:14+43*(1-ramp(gap,.18,.48))+24*(1-ramp(diff,.025,.15))+19*(1-ramp(Math.abs(a.v[0]-b.v[0]),.04,.24))}
  section('双手协同',[15,16],['双手引拍','双手通过'],m,
   ['双腕间距稳定','两腕距离或变化偏大','两手靠近并同步通过击球区。','挥拍中两腕在画面上的间距偏大或不稳定，也可能有短暂遮挡。','保持双手随身体同步前送，握拍放松。','双手保持同一握距，感受上方那只手把拍子送向前。','双手轻握球拍做 8 次慢挥，保持握距。','触球前后，两只手是否一直一起走？'],'pair')
 }else{
  const start=slice?25:16,end=slice?36:29
  const r=rows(arm(w),start,end,p=>[open(p,w),dist(p[w],p[w-4])/length,observed(p,w)])
  const a=typical(r.filter(p=>p.i<=(slice?28:23)),2),b=typical(r.filter(p=>p.i>=(slice?31:25)),2)
  const m=a&&b&&{frames:[a.i,b.i]}
  if(m){
   const [deg,reach,height]=b.v
   m.measure='肘角约 '+deg+'°，肩腕间距约为躯干长的 '+pct(reach)
   m.points=serve?12+40*ramp(height,.43,1.08)+32*ramp(deg,105,165)+16*ramp(reach,.6,1.1):
    slice?16+35*ramp(reach,.38,1.03)+21*ramp(deg,77,151)+28*(1-ramp(a.v[2]-height,.08,.56)):
    12+43*ramp(reach,.34,1.09)+32*ramp(deg,86,155)+13*ramp(reach-a.v[1],-.08,.22)
   m.lessonKey=serve?(height<.72?'reachLow':deg<135?'elbowBent':null):
    slice?(a.v[2]-height>.28?'chopDown':reach<.68?'shortExtend':null):
    (deg<112&&reach<.7?'crowded':reach<.65?'short':null)
  }
  section(serve?'高点击球':slice?'切削延伸':'击球伸展',arm(w),slice?['切入球位','向前延伸']:serve?['向上挥拍','高点击球']:['拍臂前送','触球附近'],m,serve?
   ['击球臂向上伸展充分','击球臂向上的空间偏小','挥拍臂在头顶上方展开，击球位置较高。','画面里肩腕高度差偏小或肘部仍较弯，留意是否等球落下才挥拍。','保持向上迎球，再自然随挥。','抛球后向上迎球，肘部自然展开，避免强行锁直。','先做 6 次半速向上挥拍，再加入抛球。','球拍到达高点时，上臂能否自然伸展？']:slice?
   ['切入后手臂继续延伸','切入后延伸空间偏小','手臂通过击球区后仍保持伸展。','拍臂有较早回收或继续向下的迹象。','保留向前滑过球的动作。','让拍头从较高处落到球的高度，再沿目标方向送出。','想象拍头沿网带向前滑动，慢练 8 次。','触球后还有向前的一段吗？']:
   ['单反击球空间充足','单反触球附近拍臂偏收','拍臂在触球附近自然展开。','手腕和肩膀在画面中较近，可能挤住了送拍空间。','继续用脚找距离，自然舒展地送拍。','提前调整站位，在身体前侧迎球，避免把肘部锁死。','慢速喂球 6 次，体会侧前方的触球空间。','持拍臂能否自然向外展开？'])
 }
 if(kind==='single'){
  const a=typical(rows([15,16],22,29,p=>[dist(p[15],p[16])/length]),2)
  const b=typical(rows([15,16],32,42,p=>[dist(p[15],p[16])/length]))
  section('分臂平衡',[15,16],['拍臂前挥','分臂随挥'],a&&b&&{frames:[a.i,b.i],
   lessonKey:b.v[0]<1.15||b.v[0]-a.v[0]<.2?'noSpread':null,
   points:22+48*ramp(b.v[0],.6,1.95)+30*ramp(b.v[0]-a.v[0],-.13,.68),
   measure:'两腕间距约为躯干长的 '+pct(a.v[0])+' → '+pct(b.v[0])},
   ['两臂分开保持平衡','随挥时两臂分开较少','持拍手向前时，另一只手留在反方向。','非持拍手可能跟着拍子一起转，注意收拍后的稳定性。','保持两臂自然展开。','放开拍颈，让另一只手向后展开来平衡挥拍。','练 6 次单反定格，随挥后稳住一秒。','两只手是否向不同方向展开？'],'pair')
 }else{
  const feet=rows(support,30,48,p=>{
   const dx=Math.abs(center(p)[0]-mid(p[27],p[28])[0])/length
   const span=Math.abs(p[27][0]-p[28][0])/length
   return [dx,Math.max(0,dx-span/2),Math.abs(mid(p[11],p[12])[0]-mid(p[23],p[24])[0])/length]
  })
  const a=typical(feet.filter(r=>r.i<=38)),b=typical(feet.filter(r=>r.i>=41))
  section(serve?'落地回位':'随挥回位',support,[serve?'落地缓冲':'随挥收拍','恢复平衡'],a&&b&&{
   frames:[a.i,b.i],measure:'躯干偏离两脚中点约 '+pct(a.v[0])+' → '+pct(b.v[0])+' 躯干长',
   lessonKey:b.v[1]>.16?'off':b.v[2]>.24?'tilt':null,
   points:14+39*(1-ramp(b.v[1],.02,.5))+27*(1-ramp(b.v[2],.07,.47))+20*(1-ramp(b.v[1]-a.v[1],.01,.24))},
   ['收势后重心回稳','收势后上身仍有偏移','躯干回到支撑范围内，便于接下一球。','身体投影仍偏离支撑范围或侧倾较多。',serve?'落地缓冲后及时回到准备姿势。':'保留小步回位，双手回到身前。',serve?'随挥后用前脚柔和地接住重心，下一步恢复准备姿势。':'收拍后用小步接住重心，让肩膀回到髋部上方。','慢练 6 次，每次击球后接一步回位。','能否顺势迈出下一步？'])
 }
 return summarize(sections,length,depth,strokes[kind].weights,kind,computeMetrics(ps,hand,kind,length,turnMetric))
}
export function gradeStroke(poses,hand,kind){
 if(!Object.hasOwn(strokes,kind))throw new InsufficientEvidence('击球类型未确认')
 if(kind==='forehand')return analyse(poses,hand)
 return analyse(poses,hand,(ps,h)=>evaluate(ps,h,kind))
}
