import test,{afterEach} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {setImmediate as tick} from 'node:timers/promises'

const elements=new Map()
function element(key){
  if(!elements.has(key))elements.set(key,{
    hidden:true,open:false,querySelector:tag=>element(key+'/'+tag),
    setAttribute(name,value){this[name]=value},
    removeAttribute(name){delete this[name]},
    replaceChildren(){this.childElementCount=0},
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
  assert.equal(element('save/span').textContent,download.label)
  assert.equal(save['aria-haspopup'],'dialog')
  assert.doesNotMatch(element('storage-tip').textContent,/¥|解锁|付[款费]|支付宝/)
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

function prepareFixture(t,reply){
  const calls=[]
  t.mock.method(globalThis,'fetch',async(path,options)=>{
    if(path.endsWith('/config'))return Response.json(live)
    if(path.endsWith('/session'))return Response.json({ok:true})
    calls.push([path,JSON.parse(options.body).review])
    return reply(calls.length)
  })
  t.mock.timers.enable({apis:['setTimeout']})
  return calls
}
const unavailable=()=>Response.json({error:'unavailable'},{status:503})
const review='8'.repeat(32)
test('one transient prepare error recovers with the same ID and no purchase or unlock',async t=>{
  const calls=prepareFixture(t,n=>n===2?Response.json({state:'insufficient',reference:'order'}):unavailable())
  await attach({review})
  await tick()
  t.mock.timers.tick(1000)
  await tick()
  assert.deepEqual(calls,Array(2).fill(['/api/pay/prepare',review]))
  assert.equal(element('pay-action').textContent,'支付宝购买 ¥1.90')
  assertLocked()
  await element('pay-action').onclick()
  t.mock.timers.tick(1000)
  await tick()
  assert.equal(calls.length,3)
  assert.deepEqual(calls[2],['/api/pay/start',review])
  assertLocked()
})
test('a second failure leaves a manual retry without a download or payment',async t=>{
  const calls=prepareFixture(t,unavailable)
  await attach({review})
  await tick()
  for(let i=0;i<2;i++){t.mock.timers.tick(1000);await tick()}
  assert.deepEqual(calls,Array(2).fill(['/api/pay/prepare',review]))
  assert.equal(element('pay-action').textContent,'重试')
  assert.match(element('pay-status').textContent,/暂时无法查询可用次数/)
  assertLocked()
})
test('closing the payment window cancels a queued retry',async t=>{
  const calls=prepareFixture(t,unavailable)
  await attach({review})
  await tick()
  checkout.clear()
  t.mock.timers.tick(1000)
  await tick()
  assert.equal(calls.length,1)
  assert.equal(element('checkout').open,false)
})


test('home and first watch omit pricing, restricted actions show the price before any purchase',async t=>{
  const html=readFileSync(new URL('../web/index.html',import.meta.url),'utf8')
  const screens=html.split('<dialog id="checkout"')[0]
  assert.doesNotMatch(screens,/¥|￥|解锁|购买|支付宝|付款|收费|免费|payNotice|access-note/)
  assert.match(screens,/重新播放/)
  assert.match(screens,/保存或分享/)
  const calls=[]
  t.mock.method(globalThis,'fetch',async path=>{calls.push(path);return Response.json(live)})
  checkout.init(()=>assert.fail('unexpected restore'))
  await tick()
  assert.deepEqual(calls,[])
  await attach()
  const player=element('output'),replay=element('replay'),dialog=element('checkout')
  assert.equal(dialog.open,false)
  assert.equal(checkout.chapter(),true)
  assert.equal(replay.hidden,true)
  assertLocked()
  player.onended()
  assert.equal(replay.hidden,false)
  assert.equal(dialog.open,false)
  assertLocked()
  for(const open of [replay.onclick,player.onplay,checkout.chapter,checkout.allowed,
    ()=>save.onclick({preventDefault(){}}),()=>save.onkeydown({key:'Enter',preventDefault(){}})]){
    open()
    assert.equal(dialog.open,true)
    assert.equal(element('pay-amount').textContent,'¥1.90')
    element('pay-close').onclick()
    assert.equal(dialog.open,false)
    assertLocked()
  }
  assert.deepEqual(calls,['/api/pay/config'])
})

test('unlocking from the video share entry resumes only that requested share',async t=>{
 const calls=[]
 t.mock.method(globalThis,'fetch',async path=>{
  if(path.endsWith('/config'))return Response.json(live)
  return Response.json({state:'unlocked',reference:'verified'})
 })
 // Exercise a previously stored result requiring a fresh server confirmation.
 await attach({review,reference:'verified'})
 element('pay-close').onclick()
 await tick()
 assertLocked()
 assert.equal(checkout.allowed(()=>calls.push('continue')),false)
 await tick()
 assert.equal(element('pay-action').textContent,'继续分享视频')
 assert.deepEqual(calls,[])
 await element('pay-action').onclick()
 assert.deepEqual(calls,['continue'])
 assert.equal(checkout.allowed(),true)
 assert.equal(element('checkout').open,false)
})
