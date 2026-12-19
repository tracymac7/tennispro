import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { analyse, angle, candidates, choose, track, visible } from '../web/analysis.js'
import { duration } from '../web/movie.js'

function player(i,scale=1,x=0){
 const p=Array.from({length:33},()=>[0,0,0])
 for(const [id,a,b] of [[0,100,30],[11,78,61],[12,122,61],[13,53,80],[14,155,83],[15,60,121-i],[16,203-i*2,83+i],[23,83,133],[24,117,133],[25,81,189],[26,126,190],[27,75,239],[28,128,239]])
  p[id]=[a*scale+x,b*scale,.95]
 return p
}
const series=()=>Array.from({length:49},(_,i)=>player(i))
test('geometric angles are in pixel space',()=>{
 assert.equal(angle([0,2],[0,1],[1,1]),90)
 assert.equal(angle([0,0],[0,1],[0,2]),180)
 assert.equal(visible(null,25),false)
})
test('a tap selects a smaller player and the tracker keeps that player',()=>{
 const frames=series().map((p,i)=>[p,player(i,.65,300)])
 assert.equal(choose(frames[27],null),frames[27][0])
 const ps=track(frames,[365,63],10)
 assert.equal(ps[15],frames[15][1])
 assert.equal(ps[35],frames[35][1])
})
test('switches striking arm and identifies knee extension prompt',()=>{
 const p=series(),r=analyse(p,'right'),l=analyse(p,'left')
 assert.deepEqual(r.sections.map(s=>s.n),[15,22,27,39])
 assert.deepEqual(r.sections[2].ids,[12,14,16])
 assert.deepEqual(l.sections[2].ids,[11,13,15])
 assert.equal(r.top.n,15)
 assert.equal(duration,41)
})
test('occlusion suppresses knee and balance claims',()=>{
 const p=series();for(const row of p){row[27][2]=.1;row[28][2]=.1}
 const {sections}=analyse(p,'right')
 assert.equal(sections[0].rank,0)
 assert.equal(sections[3].rank,0)
 assert.doesNotMatch(sections[0].measure,/°/)
})
test('no tracking or still frame does not yield a fabricated diagnosis',()=>{
 assert.throws(()=>analyse(Array(49).fill(null),'right'),/跟踪/)
 assert.throws(()=>analyse(Array(49).fill(player(1)),'right'),/移动很小/)
 assert.deepEqual(candidates([{t:1},{t:2},{t:3}]),[])
})
test('checks presence of local model weights and playable sample files',()=>{
 const dir='web/engine/move/',model=JSON.parse(readFileSync(dir+'model.json'))
 for(const b of model.weightsManifest)for(const path of b.paths)assert.ok(existsSync(dir+path))
 for(const name of ['engine/pose_landmarker_lite.task','assets/demo.webm','assets/demo.mp4','assets/rola.webp','assets/cover.webp'])assert.ok(existsSync('web/'+name))
})

import {courtLines,hasRacket,preflight,racketScore,swingEvidence,validateStroke} from '../web/screening.js'
import {referenceFor} from '../web/players.js'

test('missing people and a static pose are rejected before a report can be produced',()=>{
 assert.equal(preflight(Array.from({length:22},()=>({p:null}))),'missing')
 assert.equal(preflight(Array.from({length:22},()=>({p:player(0)}))),'still')
 assert.equal(preflight(series().map(p=>({p}))),'motion')
 assert.throws(()=>validateStroke(Array(49).fill(null),'right',[.8],2),/没有持续/)
 assert.throws(()=>validateStroke(Array(49).fill(player(15)),'right',[.8],3),/挥拍/)
})
test('a moving arm without tennis evidence and a single stray wrist detection are insufficient',()=>{
 const ps=series()
 assert.ok(swingEvidence(ps,'right'))
 assert.throws(()=>validateStroke(ps,'right',[.32],0),/网球线索/)
 assert.equal(validateStroke(ps,'right',[.32,.36],0),'racket')
 assert.equal(validateStroke(ps,'right',[],2),'court')
 for(const p of ps)p[16][2]=0
 assert.equal(swingEvidence(ps,'right'),false)
 const jump=Array.from({length:49},()=>player(0))
 jump[27][16][0]+=170
 assert.equal(swingEvidence(jump,'right'),false)
})
test('racket must belong near the tracked player, with repeated or strong observations',()=>{
 const hit=(x=154,categoryName='tennis racket')=>({categories:[{categoryName,score:.7}],boundingBox:{originX:x,originY:90,width:48,height:45}})
 assert.equal(racketScore([hit(1000),hit(154,'sports ball')],player(2)),0)
 assert.equal(hasRacket([racketScore([hit()],player(2))]),true)
 assert.equal(hasRacket([.28,0,0]),false)
})
test('court fallback needs two directions of painted lines',()=>{
 const img={width:320,height:200,data:new Uint8ClampedArray(320*200*4).fill(70)}
 const pixel=(x,y)=>img.data.fill(200,(320*y+x)*4,(320*y+x)*4+3)
 assert.equal(courtLines(img),false)
 for(let i=10;i<300;i++)pixel(i,110)
 assert.equal(courtLines(img),false)
 for(let i=90;i<177;i++)pixel(160,i)
 assert.equal(courtLines(img),true)
})
test('switching reference changes footage, prompts and handedness but never the measured problem',()=>{
 const ps=series()
 const a=analyse(ps,'right','rola'),b=analyse(ps,'right','sharapova')
 assert.equal(a.top.issue,b.top.issue)
 assert.deepEqual(a.sections.map(s=>s.measure),b.sections.map(s=>s.measure))
 assert.ok(b.sections.every(s=>s.reference.includes('莎拉波娃')&&s.issue&&s.effect&&s.check))
 assert.ok(a.sections.every(s=>s.reference.includes('罗拉')))
 assert.equal(referenceFor('rola','left').mirror,false)
 assert.equal(referenceFor('sharapova','left').mirror,true)
 assert.equal(referenceFor('sharapova','right').mirror,false)
 assert.equal(referenceFor(undefined,'right').key,'rola')
 for(const k of ['sharapova','rola']){
  const ref=referenceFor(k,'right')
  assert.ok(existsSync('web/'+ref.atlas))
  assert.deepEqual(Object.keys(ref.notes),['15','22','27','39'])
 }
})
test('poor wrist visibility suppresses arm claims, clear crowding receives a concrete cue',()=>{
 const ps=series()
 for(const p of ps.slice(26,29)){
  p[14]=[146,91,.92];p[16]=[114,92,.97]
 }
 const r=analyse(ps,'right')
 assert.equal(r.top.n,27)
 assert.match(r.top.issue,/偏挤/)
 assert.match(r.top.tip,/小步/)
 assert.match(r.top.check,/不贴腰/)
 ps[27][16][2]=0
 assert.equal(analyse(ps,'right').sections[2].rank,0)
})

import {keyframes,framing,lesson,captureEvidence} from '../web/evidence.js'
test('each comparison uses the two relevant original moments and their own timestamps',()=>{
 const ps=series(),report=analyse(ps,'right')
 const times=report.sections.map(s=>keyframes(ps,s,8.53))
 assert.deepEqual(times.map(group=>group.map(pic=>pic.i)),[[15,27],[15,22],[22,27],[39,46]])
 assert.equal(times[0][0].time.toFixed(2),'8.13')
 assert.equal(times[1][1].time.toFixed(2),'8.36')
 assert.equal(times[2][1].time.toFixed(2),'8.53')
 assert.equal(times[3][0].time.toFixed(2),'8.93')
})
test('only visible joints can have marks and the crop stays within the original',()=>{
 const ps=series(),report=analyse(ps,'right')
 for(const s of report.sections){
  const shot=framing(ps[s.n],s,report.length,270,290,ps[27])
  assert.ok(shot.sx>=0&&shot.sy>=0&&shot.sx+shot.side<=270&&shot.sy+shot.side<=290)
  assert.ok(shot.lines.length>=1)
  assert.ok(shot.lines.every(l=>l.points.every(p=>p.every(x=>x>=0&&x<=500))))
  assert.equal(framing(null,s,report.length,270,290,ps[27]).lines.length,0)
 }
 const arm=report.sections[2]
 ps[27][16][2]=0
 assert.equal(keyframes(ps,arm,5)[1].i,26)
 assert.deepEqual(framing(ps[27],arm,report.length,270,290,ps[27]).lines,[])
})
test('the pro demonstrations align to the correct player and cover the selected phase',()=>{
 for(const [player,target] of [['rola',55],['sharapova',71]]){
  const ranges=[15,22,27,39].map(n=>lesson(player,n))
  assert.equal(ranges[2].still,target/29.97)
  assert.ok(ranges.every(r=>r.start>0&&r.start<r.still&&r.still<r.end&&r.end<3.4&&r.watch))
  assert.equal(new Set(ranges.map(r=>r.start)).size,4)
  for(const ext of ['mp4','webm'])assert.ok(existsSync('web/'+ranges[0].file+'.'+ext))
 }
})
test('stills survive a local structured clone without persisting the original video',async t=>{
 const poses=series(),report=analyse(poses,'right'),reads=[]
 const frames=poses.map(()=>({width:300,height:280}))
 const canvas={getContext:()=>({drawImage(){}}),toBlob:cb=>cb(new Blob(['photo'],{type:'image/jpeg'}))}
 globalThis.document={createElement:()=>canvas}
 t.after(()=>{delete globalThis.document})
 const captures=await captureEvidence({poses,frames,report,stamp:3,check(){},sourceAt:async t=>{reads.push(t);return {videoWidth:1200,videoHeight:1120}}})
 assert.equal(reads.length,5)
 assert.ok(reads.every((n,i)=>!i||n>reads[i-1]))
 const shots=Object.values(structuredClone(captures)).flat()
 assert.equal(shots.length,8)
 assert.ok(shots.every(p=>p.image.type==='image/jpeg'&&!p.src&&!p.url))
 assert.equal(canvas.width,0)
})

test('a single erratic knee frame cannot contradict the marked photograph',()=>{
 const ps=series()
 for(const i of [14,16])ps[i][25][0]=111
 ps[15][25][0]=80
 const report=analyse(ps,'right')
 const leg=report.sections[0],pics=keyframes(ps,leg,7)
 assert.equal(leg.ids[1],25)
 assert.notEqual(pics[0].i,15)
 for(const pic of pics){
  const geometry=framing(ps[pic.i],leg,report.length,270,290,ps[27])
  assert.ok(leg.measure.includes(geometry.degrees+'°'))
 }
 assert.equal(pics[0].time,7+(pics[0].i-27)/30)
})

import {roster,players,phaseFrames,exampleFor} from '../web/players.js'
test('nine distinct players keep the diagnosis and change the visual reference for all four phases',()=>{
 const ps=series(),baseline=analyse(ps,'right','rola')
 const credits=readFileSync('web/credits.html','utf8')
 assert.deepEqual(roster.map(id=>players[id].name),['德约科维奇','阿尔卡拉斯','莎拉波娃','费德勒','纳达尔','辛纳','李娜','小威廉姆斯','罗拉'])
 assert.equal(new Set(roster.map(id=>players[id].atlas)).size,9)
 assert.equal(roster.filter(id=>players[id].video).length,4)
 for(const id of roster){
  const p=referenceFor(id,'right'),result=analyse(ps,'right',id)
  assert.equal(result.player,id)
  assert.notEqual(exampleFor(id).name,p.name)
  assert.equal(p.mirror,p.hand==='left')
  assert.equal(referenceFor(id,'left').mirror,p.hand==='right')
  assert.deepEqual(result.sections.map(s=>s.measure),baseline.sections.map(s=>s.measure))
  assert.deepEqual(result.sections.map(s=>s.n),phaseFrames)
  assert.ok(result.sections.every(s=>s.reference.includes(p.name)))
  const page=credits.split('id="'+id+'"')[1].split('</section>')[0]
  assert.equal((page.match(/<li>/g)||[]).length,p.photos?4:1)
  const grid=readFileSync('web/'+p.atlas)
  assert.equal(grid.toString('ascii',8,12),'WEBP')
  if(p.photos){
   assert.equal(p.photos.length,4)
   assert.ok(p.photos.every(credit=>page.includes(credit.split(' · ')[0])))
   assert.ok(phaseFrames.every(n=>lesson(id,n)===null))
  }else{
   const hit=lesson(id,27)
   assert.equal(hit.still,p.video.contact/p.video.fps)
   for(const ext of ['mp4','webm'])assert.ok(existsSync('web/'+hit.file+'.'+ext))
   if(['djokovic','alcaraz'].includes(id)){
    assert.equal(hit.file,'assets/'+id)
    assert.ok(phaseFrames.every(n=>lesson(id,n).end<58/30))
   }
  }
 }
 assert.equal(referenceFor('__proto__','right').key,'rola')
})
