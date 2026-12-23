import {test} from 'node:test'
import assert from 'node:assert/strict'
import {lessonFor,stepAt,poseAt,ballAt,contact,lessonSeconds,drawSwing,rotationInset} from '../web/skeleton.js'
import {chaptersFor,lessonStart,summaryStart,duration,heldFrame,fps} from '../web/movie.js'

const distance=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]))
test('the pelvis leads the overlapping shoulder turn, followed by racket contact and recovery',()=>{
 const back=poseAt(.31),drive=poseAt(.39),strike=poseAt(contact)
 assert.ok(drive.hip<back.hip&&drive.shoulder===back.shoulder)
 assert.ok(strike.hip<drive.hip&&strike.shoulder<drive.shoulder)
 assert.ok(drive.pelvis[1]<strike.pelvis[1])
 assert.deepEqual(ballAt(contact),strike.sweet)
 assert.ok(ballAt(contact-.05)[2]>strike.sweet[2]&&ballAt(contact+.05)[2]>strike.sweet[2])
 for(const key of ['pelvis','chest','sweet'])assert.ok(distance(poseAt(0)[key],poseAt(1)[key])<1e-7)
})
test('fixed segment lengths and planted toes through every encoded frame',()=>{
 for(let k=0;k<=lessonSeconds*fps;k++){
  const {limbs}=poseAt(k/(lessonSeconds*fps))
  for(const [i,{arm,leg,toe}] of limbs.entries()){
   assert.deepEqual(toe,poseAt(0).limbs[i].toe)
   for(const [a,b,c] of [[arm,.316,.289],[leg,.447,.432]]){
    assert.ok(Math.abs(distance(a[0],a[1])-b)<1e-7)
    assert.ok(Math.abs(distance(a[1],a[2])-c)<1e-7)
   }
  }
 }
})
test('each coaching variant targets a matching, reachable still and does not change the generic cue',()=>{
 for(const [n,variants] of [[15,['high','flat','early']],[22,['small','late','pause']],[27,['crowded','short']],[39,['low','off','tilt']]]){
  const base=lessonFor({n})
  for(const lessonKey of variants){
   const lesson=lessonFor({n,lessonKey})
   assert.notEqual(lesson.steps[lesson.focus].hint,base.steps[lesson.focus].hint)
   lesson.steps.forEach(({at},i)=>assert.equal(stepAt(lesson,at),i))
  }
  assert.deepEqual(base,lessonFor({n}))
 }
 assert.equal(lessonFor({n:0}),null)
})
test('the lesson is mirrored for a left forehand, with no reversed text or invalid projection',()=>{
 for(const hand of ['right','left']){
  const calls=[]
  const c=new Proxy({createLinearGradient(){return {addColorStop(){}}}},{get:(target,name)=>target[name]??((...args)=>{
   for(const a of args)if(typeof a==='number')assert.ok(Number.isFinite(a))
   if(name==='scale'||name==='fillText')calls.push([name,...args])
  })})
  for(const n of [15,22,27,39])for(const camera of [false,true])drawSwing(c,n,hand,contact,camera)
  rotationInset(c,.4,hand)
  assert.equal(calls.filter(a=>a[0]==='scale'&&a[1]===-1).length,hand==='left'?8:0)
  assert.equal(calls.at(-1)[1],'髋肩俯视')
 }
})
test('new chapter plays at full rate, restored 41-second movies keep their four chapters',()=>{
 const sections=[{title:'膝'},{title:'髋肩'},{title:'空间'},{title:'随挥'}],report={sections,top:sections[1]}
 assert.deepEqual(chaptersFor(report).map(s=>s.time),[5,12.5,20,27.5])
 assert.deepEqual(chaptersFor({...report,lessonStart}).at(-1),{title:'发力示范 · 髋肩',time:35})
 assert.equal(summaryStart,43);assert.equal(duration,49)
 assert.ok(heldFrame(34)&&heldFrame(43))
 for(let k=0;k<lessonSeconds*fps;k++)assert.equal(heldFrame(lessonStart+k/fps),false)
})
