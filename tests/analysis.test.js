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
