import {isSlice} from './strokes.js?v=28'

// Each stroke has a separate timeline; each section changes the coaching
// focus and the two markers that are highlighted in the renderer.
const cues={
 double:{
  names:['双手引拍','合力前挥','转体收拍'],
  15:['反拍侧找好支撑，双膝微屈。','双腿随前挥逐渐打开，髋部向前转。','收拍后膝盖放松，回到准备位置。'],
  22:['两手随肩膀一起转向反拍侧。','看蓝色髋线转回，橙色肩线跟进。','胸口转向击球方向，拍子收向另一侧。'],
  27:['两手保持握距，一起把球拍带到身侧。','看橙蓝两臂协同送拍，两腕一起通过击球区。','手臂随身体转动，球拍自然收起。'],
  39:['脚下站稳，让出反拍侧的空间。','双手前挥时，重心平稳转移。','收拍后双手回到身前，准备移动。']
 },
 single:{
  names:['侧身托拍','放手前送','分臂平衡'],
  15:['侧身时保留屈膝，准备向前移动。','支撑腿伸展，顺势向前送出球拍。','放松双膝，恢复平衡。'],
  22:['非持拍手托住拍颈，肩膀侧转。','保持侧身，持拍肩带着手臂向前。','随挥时再逐渐转回，准备下一球。'],
  27:['转肩引拍，给拍头留出加速空间。','在身体侧前方迎球，手臂舒展，肘部不锁死。','手臂顺着挥拍方向继续向前上方伸展。'],
  39:['托拍颈的手协助转肩。','放开拍颈，非持拍手开始向后展开。','橙色拍臂前送，蓝色手臂向后保持平衡。']
 },
 slice:{
  names:['高位准备','向前切入','平送回位'],
  15:['屈膝适应来球高度。','切入时稳住髋部，避免突然起身。','将拍子送出，再回到准备姿势。'],
  22:['转肩时提起拍头，手腕在击球位置上方。','从高处顺势落到来球的高度。','拍头继续向前，避免只往下砍。'],
  27:['让球拍在身体侧面做好准备。','拍头落到球的高度，手臂自然伸展。','看黄色轨迹，切过球后继续向前送。'],
  39:['双脚分开，膝盖保持弹性。','重心稳定，非持拍手协助平衡。','随挥结束后把拍子带回身前。']
 },
 serve:{
  names:['抛球蓄力','向上击球','随挥落地'],
  15:['抛球时自然屈膝，身体保持平衡。','双膝伸展，把身体送向上方。','落地屈膝缓冲，再准备下一拍。'],
  22:['看橙色抛球臂向上延伸，另一只手准备挥拍。','抛球臂收向胸前，挥拍侧的肩膀向上。','手臂随身体向前回收。'],
  27:['持拍臂屈肘，拍头朝上。','拍头从身后向上，手臂在高处舒展。','挥拍臂顺势收向身体另一侧。'],
  39:['脚下站稳，再完成抛球。','向上伸展，把重心送向前方。','双膝放松，接住重心再回位。']
 }
}
// Specific coaching prompts for non-forehand findings. Keeps generic cues
// unchanged whenever lessonKey is omitted.
const specialEmphasis={
 high:[0,'看蓝色髋线先下沉，双膝提前弯曲蓄力。'],
 flat:[1,'对照髋部高度，随前挥让双膝明显伸展。'],
 early:[1,'前挥开始时膝盖仍留有余量，不要提前站直。'],
 bobbing:[1,'切削通过时稳住蓝色髋线，避免突然站起或下坠。'],
 late:[1,'触球前蓝色髋线先转回，橙色肩线紧跟着带拍。'],
 small:[1,'用躯干转体带动双臂，不要只用手臂去推球。'],
 pause:[2,'转体与送拍连贯衔接，不要在触球前停顿。'],
 tossLow:[0,'抛球臂充分向头顶上方伸展，再顺势放球。'],
 tossBent:[0,'抛球时保持肘部舒展上送，减少小臂甩球。'],
 tossStiff:[1,'向上挥拍时把抛球臂主动收向胸前，带动转肩。'],
 lowPrep:[0,'侧身准备时先把拍头和手腕抬高于来球位置。'],
 smallDrop:[1,'让手腕从高位顺势落到来球高度，再向前切入。'],
 noCoil:[0,'引拍时用非持拍手托住拍颈，把持拍肩充分侧转。'],
 noExtend:[1,'放开拍颈后让持拍肩顺势向前展开手臂。'],
 wideGrip:[1,'触球前后橙蓝两腕保持稳定握距，合力向前送。'],
 driftGrip:[1,'挥拍中双手紧贴握把同步通过，避免中途分离。'],
 reachLow:[1,'迎着上升高点向上挥拍，不要等球落低才触球。'],
 elbowBent:[1,'头顶触球瞬间让持拍肘自然展开，增加击球高度。'],
 chopDown:[2,'看黄色拍头轨迹，落到球位后沿水平向前延伸，别一味下砍。'],
 shortExtend:[2,'切过球后继续向前送出手臂，拉长控制距离。'],
 crowded:[1,'提前用脚步留出身侧距离，让单反拍臂自然展开。'],
 short:[1,'在身体侧前方迎球，把肩腕舒展距离拉出来。'],
 noSpread:[2,'拍臂向前延伸时，蓝色非持拍手向反方向展开保持平衡。'],
 off:[2,'收拍后双脚接住重心，让上身回到支撑范围内。'],
 tilt:[2,'落地时让双肩回到髋部上方，保持躯干平稳。']
}
export function specialLesson({kind,n,lessonKey}){
 const spec=cues[isSlice(kind)?'slice':kind]
 if(!spec?.[n])return null
 const serve=kind==='serve',single=kind==='single'
 const arms=n===22&&(serve||isSlice(kind))
 const paired=n===27&&kind==='double'||n===39&&single
 const legend=n===15?['双膝','髋部']:arms?(serve?['抛球臂','持拍臂']:['持拍臂','另一臂']):
  n===22?['肩线','髋线']:paired?['持拍侧','另一侧']:n===27?['持拍臂','腰侧']:['双脚','支撑线']
 const cuts=[0,serve ? .425:.405,.67],at=[serve ? .35:.315,n===15||n===22 ? .525:.625,n===39&&!single ? .93:.77]
 const [customFocus,tip]=lessonKey&&specialEmphasis[lessonKey]?specialEmphasis[lessonKey]:[]
 const focus=customFocus??(n===39?2:1)
 return {legend,noInset:arms||single,focus,steps:spec.names.map((name,i)=>({name,start:cuts[i],at:at[i],hint:i===focus&&tip?tip:spec[n][i]}))}
}
