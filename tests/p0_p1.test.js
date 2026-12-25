import test from 'node:test'
import assert from 'node:assert/strict'
import {baseline,isCourtColor} from '../web/screening.js'
import {isOverhead} from '../web/recognition.js'
import {findStroke,manualStroke,resolveMotionConflict,radius} from '../web/auto.js'
import {analyse,angle3D,computeMetrics} from '../web/analysis.js'
import {gradeStroke} from '../web/coaching.js'
import {lessonFor,stepAt,contact} from '../web/skeleton.js'
import {syncLessonTime,wristTrail} from '../web/player.js'
import {buildEntry,summarizeProgress,trendPoints} from '../web/journal.js'

test('baseline accepts red clay and indoor warm courts while rejecting gray walls',()=>{
 assert.equal(isCourtColor(182,118,88),true)
 assert.equal(isCourtColor(122,122,122),false)
 const img={width:320,height:500,data:new Uint8ClampedArray(320*500*4)}
 const paint=(from,to,color)=>{for(let y=from;y<to;y++)for(let x=0;x<320;x++)img.data.set(color,4*(320*y+x))}
 paint(0,500,[182,118,88,255])
 paint(370,374,[242,240,238,255])
 assert.equal(baseline(img,.72),true)
 paint(0,500,[135,135,135,255])
 paint(370,374,[242,240,238,255])
 assert.equal(baseline(img,.72),false)
})

test('isOverhead ignores early prep or late celebration gestures outside contact window',()=>{
 const pose=(wristY)=>Array.from({length:33},(_,k)=>{
  if(k===11)return [180,150,.95]
  if(k===12)return [220,150,.95]
  if(k===23)return [185,250,.95]
  if(k===24)return [215,250,.95]
  if(k===14)return [230,wristY+40,.95]
  if(k===16)return [225,wristY,.95]
  return [200,200,.95]
 })
 // High wrist only at frames 0..4 and 44..48 (not in active contact window 16..36)
 const safe=Array.from({length:49},(_,i)=>pose(i<5||i>43?40:210))
 assert.equal(isOverhead(safe),false)
 // High wrist near contact (frames 25..29) still detected as overhead
 const smash=Array.from({length:49},(_,i)=>pose(i>=25&&i<=29?40:210))
 assert.equal(isOverhead(smash),true)
})

test('findStroke supports startAt for multi-shot scanning and manualStroke evaluates user anchor',async()=>{
 const swing=t=>{
  const p=Array.from({length:33},()=>[0,0,0])
  const reach=Math.max(0,Math.min(1,1+t/.36)),finish=Math.max(0,Math.min(1,t/.28))
  const turn=15+20*reach-15*finish
  const x=57+75*reach-185*finish,y=-35+55*reach-113*finish
  for(const [k,a,b] of [[0,0,-100],[11,-turn,-50],[12,turn,-50],[23,-22,50],[24,22,50],
    [13,-46,-17],[14,54,-22],[15,-48,10],[16,x,y],[25,-28,127],[26,27,128],[27,-42,190],[28,37,190]]){
   p[k]=[a+210,b+120,.96]
  }
  return p
 }
 // Two swings at t=2s and t=6s: scanning with startAt=3s finds the second swing!
 const second=await findStroke(10,t=>swing(t<4?t-2:t-6),peak=>peak,()=>{},{startAt:3})
 assert.ok(second&&second.t>5.5&&second.t<6.5)

 const raw=Array.from({length:49+2*radius},(_,i)=>[swing((i-radius-27)/30)])
 const manual=manualStroke(raw,2,15,5,[210,120],'forehand','right',1)
 assert.ok(manual)
 assert.equal(manual.report.screen,'manual')
 assert.equal(manual.report.automatic,false)
 assert.equal(manual.shift,1)
 assert.ok(Number.isFinite(manual.report.score))

 // Motion conflict resolves to compatible nearby candidate instead of immediately failing
 const fakeSlice={kind:'slice',hand:'right',stamp:2,quality:5.4,poses:manual.poses}
 const fakeSingle={kind:'single',hand:'right',stamp:2.05,quality:4.9,poses:manual.poses}
 const resolved=resolveMotionConflict([fakeSlice,fakeSingle],{scores:[.8],lines:0},fakeSlice,'up')
 assert.equal(resolved?.kind,'single')
 assert.equal(resolved?.report.racketMotion,'up')
})

test('3D angle and biomechanics metrics quantify kinematic lead, head stability and swing path',()=>{
 assert.equal(angle3D([0,0,0,0,1,0],[0,0,0,0,0,0],[0,0,0,1,0,0]),90)
 assert.equal(angle3D([0,0,0],[0,0,0],[0,0,0]),null)
 const frames=Array.from({length:49},(_,i)=>{
  const p=Array.from({length:33},()=>[0,0,0])
  // Hips accelerate earlier (frames 16..23) than shoulders (frames 20..28)
  const hipYaw=Math.min(Math.max(0,i-16)*11,72)*Math.PI/180
  const shYaw=Math.min(Math.max(0,i-20)*12,92)*Math.PI/180
  const set=(k,x,y,wx,wy,wz)=>{p[k]=[x,y,.95,wx,wy,wz]}
  set(0,100,30,0,-.5,0)
  set(11,78,61,.18*Math.cos(shYaw),-.3,.18*Math.sin(shYaw))
  set(12,122,61,-.18*Math.cos(shYaw),-.3,-.18*Math.sin(shYaw))
  set(23,83,133,.15*Math.cos(hipYaw),.2,.15*Math.sin(hipYaw))
  set(24,117,133,-.15*Math.cos(hipYaw),.2,-.15*Math.sin(hipYaw))
  set(13,53,80,.25,-.1,0);set(14,155,83,-.28,-.05,.05)
  set(15,60,120,.3,.1,0);set(16,200-i*2.4,150-i*2.8,-.45,.05,.25)
  set(25,81,189,.12,.6,0);set(26,126,190,-.12,.6,0)
  set(27,75,239,.12,1,0);set(28,128,239,-.12,1,0)
  return p
 })
 const report=analyse(frames,'right')
 assert.ok(Array.isArray(report.metrics)&&report.metrics.length>=3)
 const kinetic=report.metrics.find(m=>m.key==='kinetic')
 const head=report.metrics.find(m=>m.key==='head')
 const path=report.metrics.find(m=>m.key==='path')
 const elbow3d=report.metrics.find(m=>m.key==='elbow3d')
 assert.ok(kinetic&&kinetic.leadMs>0&&kinetic.xFactor>0)
 assert.ok(head&&head.driftPct<=11&&head.tone==='good')
 assert.ok(path&&path.deg>10&&path.tone==='good')
 assert.ok(elbow3d&&Number.isFinite(elbow3d.deg3d))
 assert.deepEqual(computeMetrics(frames,'right','forehand').map(m=>m.key),report.metrics.map(m=>m.key))
})

test('non-forehand strokes provide targeted lessonKeys without altering default cues',()=>{
 const variants=[
  ['serve',15,'high'],['serve',22,'tossLow'],['serve',27,'reachLow'],['serve',39,'off'],
  ['double',27,'wideGrip'],['single',22,'noCoil'],['single',39,'noSpread'],['slice',27,'chopDown']
 ]
 for(const [kind,n,lessonKey] of variants){
  const base=lessonFor({kind,n})
  const specific=lessonFor({kind,n,lessonKey})
  assert.notEqual(specific.steps[specific.focus].hint,base.steps[specific.focus].hint)
  specific.steps.forEach(({at},i)=>assert.equal(stepAt(specific,at),i))
 }
 assert.equal(lessonFor({kind:'single',n:22}).noInset,true)
 assert.equal(lessonFor({kind:'double',n:22}).noInset,false)
})

test('interactive player aligns user frame 27 to exact 3D contact and extracts wrist trail',()=>{
 assert.equal(syncLessonTime(27),contact)
 assert.ok(syncLessonTime(0)<syncLessonTime(15)&&syncLessonTime(15)<syncLessonTime(27))
 assert.ok(syncLessonTime(27)<syncLessonTime(39)&&syncLessonTime(39)<syncLessonTime(48))
 const poses=Array.from({length:49},(_,i)=>{
  const p=Array.from({length:33},()=>[0,0,0])
  p[16]=[100+i*3,200-i*2,.95]
  return p
 })
 const trail=wristTrail(poses,'right',27,10)
 assert.equal(trail.length,11)
 assert.equal(trail[0].i,17)
 assert.equal(trail.at(-1).i,27)
})

test('training journal summarizes score progress, personal bests and SVG trend polyline',()=>{
 const mockReport=(score,legScore)=>({
  kind:'forehand',score,valid:4,badge:'转体衔接出色',highlight:'转体出色',
  top:{n:15,title:'屈膝与伸展',issue:'屈膝偏少',tip:'提前屈膝',drill:'慢练'},
  sections:[{n:15,title:'屈膝与伸展',score:legScore,rank:2,measure:'150°→165°'}],
  metrics:[]
 })
 const e1={...buildEntry({report:mockReport(74,68),hand:'right',stamp:2}),created:1000}
 const e2={...buildEntry({report:mockReport(79,72),hand:'right',stamp:2}),created:2000}
 const e3={...buildEntry({report:mockReport(85,80),hand:'right',stamp:2}),created:3000}
 const progress=summarizeProgress([e2,e1],e3)
 assert.equal(progress.count,3)
 assert.equal(progress.delta,6)
 assert.equal(progress.isNewBest,true)
 assert.equal(progress.sectionDeltas[15],8)

 const trend=trendPoints([e3,e1,e2],'forehand',320,92)
 assert.equal(trend.count,3)
 assert.equal(trend.best,85)
 assert.equal(trend.points.length,3)
 assert.ok(trend.points[0].x<trend.points[1].x&&trend.points[1].x<trend.points[2].x)
 assert.ok(trend.points[2].y<trend.points[0].y)
})
