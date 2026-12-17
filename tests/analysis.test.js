import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { analyse, angle, candidates, choose, track, visible } from '../dist/analysis.js'
import { duration } from '../dist/movie.js'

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
 const dir='dist/engine/move/',model=JSON.parse(readFileSync(dir+'model.json'))
 for(const b of model.weightsManifest)for(const path of b.paths)assert.ok(existsSync(dir+path))
 for(const name of ['engine/pose_landmarker_lite.task','assets/demo.webm','assets/demo.mp4','assets/rola.webp','assets/cover.webp'])assert.ok(existsSync('dist/'+name))
})
