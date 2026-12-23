import test from 'node:test'
import assert from 'node:assert/strict'
import {gradeStroke} from '../web/coaching.js'
import {candidates,rankContacts,selectStroke} from '../web/auto.js'
import {racketLocation,racketMotion} from '../web/screening.js'
import {poseAt,ballAt,contact,lessonFor,stepAt} from '../web/skeleton.js'
import {framing} from '../web/evidence.js'
import {strokeName,isSlice} from '../web/strokes.js'
const scene={scores:[.71],lines:0}
const kinds=['forehand','single','double','slice','foreSlice','serve']
const bound=t=>Math.min(1,Math.max(0,t))
// Independent projected trajectories, not samples from the animation rig.
function body(kind,i,left=false){
 const p=Array.from({length:33},()=>[0,0,0])
 const t=i-39,drive=bound((t+10)/10),rise=bound((t+4)/4),end=bound(t/10),load=bound((t+22)/9)
 const axis=12+22*drive-9*end,lift=13*drive
 const xy=(k,x,y)=>{p[k]=[280+x,230+y-lift,.93]}
 xy(0,0,-100);xy(11,-axis,-50);xy(12,axis,-50);xy(23,-18,50);xy(24,18,50)
 xy(25,-52+20*drive,111);xy(26,53-21*drive,111);xy(27,-35,182+lift);xy(28,35,182+lift)
 let x=54+65*drive-165*end,y=-20+40*drive-110*end,other=[-46,15]
 if(kind==='single'||kind==='double'||kind==='slice'){
  x=-85+52*drive+120*end;y=20-99*end
  other=[-31-65*end,-4]
  if(kind==='double')other=[x-12,y+6]
 }
 if(isSlice(kind))y=-62+87*drive-9*end
 if(kind==='serve'){
  x=50-36*rise-35*end;y=5-165*rise+220*end
  other=[-21,35-166*load+156*bound((t+9)/9)]
 }
 xy(15,...other);xy(16,x,y);xy(13,(other[0]-axis)/2,other[1]/2-12)
 xy(14,(x+axis)/2,(y-50)/2+(kind==='serve'?3:18))
 if(left){
  for(const k of [11,13,15,23,25,27])[p[k],p[k+1]]=[p[k+1],p[k]]
  for(const a of p)a[0]=560-a[0]
 }
 return p
}
const sequence=(kind,left)=>Array.from({length:73},(_,i)=>[body(kind,i,left)])
for(const kind of kinds)for(const left of [false,true]){
 test('automatic '+kind+' '+(left?'left':'right')+' uses its own report and lesson',()=>{
  const frames=sequence(kind,left)
  const coarse=frames.flatMap(([p],i)=>i%3?[]:[{p,t:i/30}])
  assert.ok(candidates(coarse,73/30).some(p=>Math.abs(p.t-1.3)<=.401))
  const ranked=rankContacts(frames,1.3,10,73/30,null)
  const shot=selectStroke(ranked,scene)
  assert.equal(shot?.kind,kind,JSON.stringify(ranked.slice(0,3).map(x=>[x.kind,x.hand,x.quality])))
  assert.equal(shot.hand,left?'left':'right')
  assert.equal(shot.report.kind,kind)
  assert.equal(shot.report.sections.length,4)
  assert.ok(shot.report.valid>=2&&Number.isFinite(shot.report.score))
  assert.equal(shot.report.sections.reduce((n,s)=>n+s.weight,0),100)
  assert.equal(selectStroke(ranked,{scores:[],lines:0}),null)
  for(const section of shot.report.sections){
   const lesson=lessonFor(section)
   lesson.steps.forEach(({at},j)=>assert.equal(stepAt(lesson,at),j))
   if(kind!=='forehand')assert.equal(section.kind,kind)
   if(!section.rank)continue
   assert.ok(section.tip&&section.effect&&section.drill&&section.check)
   for(const k of section.frames){
    const frame=framing(shot.poses[k],section,shot.report.length,560,500,shot.poses[27])
    assert.ok(frame.lines.length,section.title)
   }
  }
 })
}
test('a close disagreement never falls back to a forehand report',()=>{
 const shots=rankContacts(sequence('single'),1.3,10,73/30,null)
 assert.ok(shots.length)
 assert.equal(selectStroke([shots[0],{...shots[0],kind:'forehand'}],scene),null)
 assert.throws(()=>gradeStroke([],null,'volley'))
 assert.equal(strokeName(undefined),'正手')
})
test('fewer than two observed items will not be scored',()=>{
 const ps=sequence('serve').slice(12,61).map(([p])=>p)
 for(const p of ps)for(const k of [13,14,15,16,25,26,27,28])p[k][2]=0
 assert.throws(()=>gradeStroke(ps,'right','serve'))
})
test('the rating and the demonstrated cue change when the hitting arm folds',()=>{
 const ps=sequence('single').slice(12,61).map(([p])=>p)
 for(const p of ps.slice(23,31)){
  p[14]=[p[12][0]-42,p[12][1]+42,.95]
  p[16]=[p[12][0]-94,p[12][1]+71,.95]
 }
 const extended=gradeStroke(ps,'right','single')
 for(const p of ps.slice(23,31)){
  p[14]=[p[12][0]+4,p[12][1]+45,.95]
  p[16]=[p[12][0]+9,p[12][1]+12,.95]
 }
 const bent=gradeStroke(ps,'right','single')
 assert.ok(bent.sections[2].score<extended.sections[2].score)
 assert.notEqual(bent.sections[2].tip,extended.sections[2].tip)
})
test('the detector needs several consistent racket positions and ignores other objects',()=>{
 const p=body('single',39)
 const d={categories:[{categoryName:'tennis racket',score:.72}],boundingBox:{originX:165,originY:195,width:55,height:51}}
 assert.ok(racketLocation([d],p,'right'))
 assert.equal(racketLocation([{...d,categories:[{categoryName:'person',score:.9}]}],p,'right'),null)
 const path=[12,16,27,34].map(i=>({i,y:i*.05}))
 assert.equal(racketMotion(path),'down')
 assert.equal(racketMotion(path.slice(1)),null)
 assert.equal(racketMotion(path.map(({i,y})=>({i,y:-y}))),'up')
})
test('all racket paths meet the ball, paired hands stay on one grip and services start from the tossing hand',()=>{
 const paths=new Set()
 for(const kind of kinds){
  assert.deepEqual(ballAt(contact,kind),poseAt(contact,kind).sweet)
  paths.add(poseAt(.43,kind).sweet.join(','))
 }
 assert.equal(paths.size,kinds.length)
 for(let i=0;i<=192;i++){
  const [a,b]=poseAt(i/192,'double').limbs
  const d=Math.hypot(...a.arm[2].map((v,j)=>v-b.arm[2][j]))
  assert.ok(Math.abs(d-.112)<1e-4)
 }
 assert.ok(ballAt(.44,'serve')[1]>ballAt(contact,'serve')[1])
})
