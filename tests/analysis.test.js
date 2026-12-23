import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { analyse, angle, choose, track, visible } from '../web/analysis.js'
import { candidates } from "../web/auto.js"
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
 assert.equal(duration,49)
})
test('occlusion suppresses knee and balance claims',()=>{
 const p=rotating();for(const row of p){row[27][2]=.1;row[28][2]=.1}
 const {sections}=analyse(p,'right')
 assert.equal(sections[0].rank,0)
 assert.equal(sections[3].rank,0)
 assert.doesNotMatch(sections[0].measure,/°/)
})
test('no tracking or still frame does not yield a fabricated diagnosis',()=>{
 assert.throws(()=>analyse(Array(49).fill(null),'right'),/跟踪/)
 assert.throws(()=>analyse(Array(49).fill(player(1)),'right'),/移动很小/)
 assert.deepEqual(candidates([{t:1},{t:2},{t:3}],5),[])
})
test('checks presence of local model weights and playable sample files',()=>{
 const dir='web/engine/move/',model=JSON.parse(readFileSync(dir+'model.json'))
 for(const b of model.weightsManifest)for(const path of b.paths)assert.ok(existsSync(dir+path))
 for(const name of ['engine/pose_landmarker_lite.task','assets/demo.webm','assets/demo.mp4','assets/cover.webp'])assert.ok(existsSync('web/'+name))
})

import {courtLines,hasRacket,preflight,racketScore,swingEvidence,validateStroke} from '../web/screening.js'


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
test('poor wrist visibility suppresses arm claims, clear crowding receives a concrete cue',()=>{
 const ps=series()
 for(const p of ps.slice(26,29)){
  p[14]=[146,91,.92];p[16]=[114,92,.97]
 }
 const r=analyse(ps,'right')
 assert.ok(r.sections[2].score<60)
 assert.match(r.sections[2].issue,/挤/)
 assert.match(r.sections[2].tip,/小步/)
 assert.match(r.sections[2].check,/自然/)
 ps[27][16][2]=0
 assert.equal(analyse(ps,'right').sections[2].rank,0)
})

import {keyframes,framing,captureEvidence} from '../web/evidence.js'
test('timestamps are drawn from the exact measured frames',()=>{
 const ps=series(),report=analyse(ps,'right')
 for(const s of report.sections){
  const photos=keyframes(ps,s,8.53)
  assert.deepEqual(photos.map(x=>x.i),s.frames)
  for(const q of photos)assert.equal(q.time,8.53+(q.i-27)/30)
 }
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
 assert.equal(keyframes(ps,arm,5)[1].i,arm.frames[1])
 assert.deepEqual(framing(ps[27],arm,report.length,270,290,ps[27]).lines,[])
})
test('stills survive a local structured clone without persisting the original video',async t=>{
 const poses=series(),report=analyse(poses,'right'),reads=[]
 const frames=poses.map(()=>({width:300,height:280}))
 const canvas={getContext:()=>({drawImage(){}}),toBlob:cb=>cb(new Blob(['photo'],{type:'image/jpeg'}))}
 globalThis.document={createElement:()=>canvas}
 t.after(()=>{delete globalThis.document})
 const captures=await captureEvidence({poses,frames,report,stamp:3,check(){},sourceAt:async t=>{reads.push(t);return {videoWidth:1200,videoHeight:1120}}})
 assert.equal(reads.length,new Set(report.sections.flatMap(s=>s.frames)).size)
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
 assert.ok([25,26].includes(leg.ids[1]))
 assert.notEqual(pics[0].i,15)
 for(const pic of pics){
  const geometry=framing(ps[pic.i],leg,report.length,270,290,ps[27])
  assert.ok(leg.measure.includes(geometry.degrees+'°'))
 }
 assert.equal(pics[0].time,7+(pics[0].i-27)/30)
})

function rotating(start=20){
 const frames=series()
 frames.forEach((p,i)=>{
  const yaw=Math.min(Math.max(0,i-start)*13,92)*Math.PI/180
  for(const k of [11,12,23,24]){
   const sign=k%2?1:-1
   p[k].push(sign*.18*Math.cos(yaw),0,sign*.18*Math.sin(yaw))
  }
 })
 return frames
}
test('rotating mostly after impact scores lower with the same endpoints',()=>{
 const a=analyse(rotating(),'right'),b=analyse(rotating(27),'right')
 assert.ok(a.score>b.score)
 assert.match(b.sections[1].issue,/触球之后/)
 assert.notEqual(a.strength.n,a.top.n)
 assert.deepEqual(a,analyse(rotating(),'right'))
 assert.ok(a.sections.every(s=>s.score>=0&&s.score<=100))
 assert.ok(a.sensitivity[0]<=a.score&&a.sensitivity[1]>=a.score)
 assert.ok(!('player' in a)&&!a.sections.some(s=>'reference' in s))
})
test('isolated visibility loss and camera translation do not give bonus points',()=>{
 const ps=rotating()
 const translated=ps.map((p,i)=>p.map(([x,y,...q])=>[2*x+4*i,2*y+55,...q]))
 assert.equal(analyse(ps,'right').score,analyse(translated,'right').score)
 ps[27][16][2]=0
 const result=analyse(ps,'right')
 assert.equal(result.valid,3)
 assert.equal(result.sections[2].score,null)
 assert.equal(result.sensitivity,null)
 assert.equal(result.score,Math.round(result.sections.reduce((s,r)=>s+r.score*r.weight,0)/80))
 for(const p of ps)p[27][2]=p[28][2]=0
 assert.throws(()=>analyse(ps,'right'),/有效环节/)
})
test('no comparison picker, media or athlete-specific scoring dependencies in the UI',()=>{
 for(const file of ['index.html','app.js','analysis.js','report.js','movie.js','evidence.js']){
  assert.doesNotMatch(readFileSync('web/'+file,'utf8'),/players\.js|referenceFor|pro-picker|example-player|选择对比球员/)
 }
})
import {baseline} from '../web/screening.js'
test('portrait baseline requires a long stripe near the feet and court surface on both sides',()=>{
 const img={width:320,height:500,data:new Uint8ClampedArray(320*500*4)}
 const paint=(from,to,color)=>{for(let y=from;y<to;y++)for(let x=0;x<320;x++)img.data.set(color,4*(320*y+x))}
 paint(0,500,[122,122,122,255]);paint(370,374,[238,239,244,255])
 assert.equal(baseline(img,.72),false)
 paint(300,370,[115,150,123,255]);paint(374,420,[100,125,107,255])
 assert.equal(baseline(img,.72),true)
 assert.equal(baseline(img,.4),false)
 assert.equal(baseline(img,NaN),false)
})
