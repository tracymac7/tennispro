import test,{afterEach} from 'node:test'
import assert from 'node:assert/strict'
import {setImmediate as tick} from 'node:timers/promises'

const elements=new Map()
function element(key){
  if(!elements.has(key))elements.set(key,{
    hidden:true,open:false,querySelector:tag=>element(key+'/'+tag),
    setAttribute(name,value){this[name]=value},
    removeAttribute(name){delete this[name]},
    pause(){},showModal(){this.open=true},close(){this.open=false},
    addEventListener(name,cb){this['on'+name]=cb}
  })
  return elements.get(key)
}
globalThis.document={getElementById:element,addEventListener(){}}
globalThis.window={addEventListener(){}}
globalThis.location=new URL('https://tennis.mistankite.com/')
const {checkout}=await import('../web/payments.js')
const download={href:'blob:local-video',name:'rally.mp4',label:'下载 MP4 视频 · 4.6 MB'}
const live={enabled:true,priceFen:190,unit:'COUNT',units:1}
const paidClip={review:'f'.repeat(32),unlocked:true,reference:'paid-order'}
const save=element('save')
const attach=(stored,demo=false)=>checkout.attach({demo},stored,download)
function assertLocked(){
  assert.equal(save.href,undefined)
  assert.equal(save.download,undefined)
  assert.equal(save.role,'button')
  assert.equal(element('save/span').textContent,'¥1.90 解锁并下载')
  assert.equal(element('output').loop,false)
}
afterEach(()=>checkout.clear())

test('a failed, canceled, unrecognized or stale config cannot expose the MP4 link',async t=>{
  let reply
  t.mock.method(globalThis,'fetch',async()=>reply())
  for(reply of [
    ()=>{throw new DOMException('Timed out','TimeoutError')},
    ()=>{throw new TypeError('offline')},
    ()=>new Response('<html>bad gateway</html>'),
    ()=>Response.json({error:'unavailable'},{status:503}),
    ()=>Response.json({enabled:false}),
    ()=>Response.json({enabled:false,mode:'free'},{status:500}),
    ()=>Response.json({enabled:true,priceFen:290}),
    ()=>Response.json(null),()=>Response.json(live)
  ]){
    await attach()
    assertLocked()
    checkout.clear()
  }
})
test('a tab opened in free mode rechecks on the next analysis and removes the previous href',async t=>{
  let config={enabled:false,mode:'free'}
  t.mock.method(globalThis,'fetch',async()=>Response.json(config))
  await attach()
  assert.equal(save.href,download.href)
  config=live
  checkout.clear()
  assert.equal(save.href,undefined)
  await attach()
  assertLocked()
})
test('the example remains downloadable and cannot make the next personal result free',async t=>{
  t.mock.method(globalThis,'fetch',async()=>{throw Error('network')})
  await attach(null,true)
  assert.equal(save.href,download.href)
  assert.equal(save.download,download.name)
  checkout.clear()
  await attach()
  assertLocked()
  assert.equal(checkout.allowed(),false)
  assert.ok(element('checkout').open)
})
test('a local unlocked flag and a mismatched response cannot restore a download',async t=>{
  t.mock.method(globalThis,'fetch',async path=>Response.json(path.endsWith('/config')?live:
    {state:'unlocked',reference:'another-order'}))
  await attach({...paidClip})
  await tick()
  assertLocked()
})
test('only a matching confirmed server grant restores the real download and sharing',async t=>{
  t.mock.method(globalThis,'fetch',async path=>Response.json(path.endsWith('/config')?live:
    {state:'unlocked',reference:paidClip.reference}))
  await attach({...paidClip})
  await tick()
  assert.equal(save.href,download.href)
  assert.equal(save.download,download.name)
  assert.equal(element('save/span').textContent,download.label)
  assert.equal(checkout.allowed(),true)
  assert.equal(element('output').loop,true)
})
