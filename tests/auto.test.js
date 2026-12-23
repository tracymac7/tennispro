import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {findStroke,rankContacts,selectStroke,radius,candidates} from '../web/auto.js'
const noop=()=>{}
const scene={scores:[],lines:3}
// A torso 100 px tall. Prepare at waist height, extend on the hitting
// side, then sweep up across the body. Mirror both anatomy and coordinates.
function swing(t,hand='right',kind='stroke'){
 const p=Array.from({length:33},()=>[0,0,0])
 const reach=Math.max(0,Math.min(1,1+t/.36)),finish=Math.max(0,Math.min(1,t/.28))
 const turn=15+20*reach-15*finish
 const x=57+75*reach-185*finish,y=-35+55*reach-113*finish
 for(const [k,a,b] of [[0,0,-100],[11,-turn,-50],[12,turn,-50],[23,-22,50],[24,22,50],
   [13,-46,-17],[14,54,-22],[15,-48,10],[16,x,y],[25,-28,127],[26,27,128],[27,-42,190],[28,37,190]]){
  p[k]=[a+210,b+120,.96]
 }
 if(kind==='paired')p[15]=[p[16][0]-8,p[16][1]+5,.95]
 if(kind==='serve')p[16][1]-=160
 if(hand==='left'){
  for(const k of [11,13,15,23,25,27])[p[k],p[k+1]]=[p[k+1],p[k]]
  for(const q of p)q[0]=420-q[0]
 }
 return p
}
const raw=(hand,kind,offset=0)=>Array.from({length:49+2*radius},(_,i)=>[swing((i-radius-27-offset)/30,hand,kind)])
const rank=frames=>rankContacts(frames,2,15,5,[210,120])
for(const hand of ['left','right']){
 test(hand+' hand detected and coarse peak corrected without manual input',()=>{
  const data=raw(hand,'stroke',6)
  const action=selectStroke(rank(data),scene)
  assert.equal(action.hand,hand)
  assert.ok(Math.abs(action.stamp-2.2)<.085)
  assert.equal(action.poses[27],data[action.start+27][0])
  assert.equal(action.poses.length,49)
  assert.equal(action.report.screen,'court')
  assert.ok(Number.isFinite(action.report.score))
 })
}
test('recognise coupled wrists and reject static, unconfirmed overhead and missing tennis context',()=>{
 assert.equal(rank(raw('right','paired'))[0]?.kind,'double')
 assert.equal(rank(raw('right','serve')).length,0)
 assert.equal(rank(Array(73).fill([swing(0)])).length,0)
 assert.equal(selectStroke(rank(raw()),{lines:1,scores:[.31]}),null)
 assert.equal(selectStroke(rank(raw()),{lines:0,scores:[.53]}).report.screen,'racket')
})
test('fall through a bad candidate and find a stroke after the first 12 seconds',async()=>{
 const seen=[],probed=[]
 const result=await findStroke(18,t=>{
  seen.push(t)
  return swing(t-(t<7?2:15.2))
 },peak=>{
  probed.push(peak.t)
  return peak.t>14?peak:null
 },noop)
 assert.ok(result.t>14.8&&result.t<15.6)
 assert.ok(probed.some(t=>t<3))
 assert.equal(seen.length,new Set(seen).size)
})
test('stop scanning immediately on success, and keep a usable shot across a block boundary',async()=>{
 const times=[]
 const result=await findStroke(119,t=>{times.push(t);return swing(t-7)},peak=>peak,noop)
 assert.ok(Math.abs(result.t-7)<.25)
 assert.ok(Math.max(...times)<15)
})
test('no motion asks for a new clip, decoding failures and cancellation propagate',async()=>{
 assert.equal(await findStroke(16,()=>null,()=>assert.fail(),noop),null)
 await assert.rejects(findStroke(4,()=>{throw Error('decode')},noop,noop),/decode/)
 let calls=0
 await assert.rejects(findStroke(10,()=>{calls++},noop,()=>{if(calls>=4)throw Error('cancelled')}),/cancelled/)
 assert.equal(calls,4)
 assert.deepEqual(candidates([],5),[])
})
test('a single missed center frame can be rescued by adjacent high-rate frames',()=>{
 const frames=raw()
 frames[27+radius]=[]
 const result=selectStroke(rank(frames),scene)
 assert.ok(result&&result.stamp!==2)
 assert.ok(Math.abs(result.stamp-2)<.11)
})
test('upload goes straight to analysis with no selection or retry editor',()=>{
 const html=readFileSync('web/index.html','utf8'),app=readFileSync('web/app.js','utf8')
 assert.doesNotMatch(html+app,/选定一次|重新选帧|指定持拍手|id="(?:edit|seek|make|redo|suggestions)"|screen\('edit'\)/)
 assert.match(html,/重新上传视频/)
 assert.match(app,/await findStroke/)
})
