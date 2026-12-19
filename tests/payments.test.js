import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync,readdirSync} from 'node:fs'
import {payments} from '../worker/index.js'

const origin='https://tennis.mistankite.com', first='a'.repeat(32), second='b'.repeat(32)
const sku={sku_id:'one',currency:'CNY',price:'2.90',quota_amount:1,quota_unit:'COUNT',billing_mode:'QUANTITY'}
function harness(opts={}){
  const db=new DatabaseSync(':memory:')
  for(const f of readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort())db.exec(readFileSync('drizzle/'+f,'utf8'))
  const env={OPCPAY_MODE:'live',opcpay_api_key:'test-only',
    DB:{prepare:sql=>({bind:(...args)=>({first:()=>db.prepare(sql).get(...args),run:()=>db.prepare(sql).run(...args)})})}}
  const calls=[], buys=new Map(), spent=new Map()
  const balance={value:0}
  const fake=async (url,init)=>{
    const path=url.split('/api/pay/v1')[1],body=init.body?JSON.parse(init.body):{}
    assert.equal(init.headers.Authorization,'Bearer test-only')
    calls.push({path,body})
    const id=body.idempotency_key
    switch(path){
      case '/product': return Response.json({capability_status:'ENABLED',billing_mode:'QUANTITY',quota_unit:'COUNT',charging_options:[{...sku,...opts.sku}]})
      case '/purchase':
        if(!buys.has(id))buys.set(id,{status:'READY',idempotency_key:id,purchase_url:opts.link||'https://render.alipay.com/x',charging_option:sku})
        if(opts.dropBuy){opts.dropBuy=false;throw Error('timeout')}
        return Response.json(buys.get(id))
      case '/purchase/query':return Response.json({response:buys.get(id)})
      case '/access':return Response.json({access_granted:balance.value>0,requires_consumption:true,remaining:balance.value,quota_unit:'COUNT',...opts.access})
      case '/consumption':
        if(!spent.has(id))return Response.json({},{status:404})
        return Response.json(spent.get(id))
      case '/consume':{
        if(opts.beforeSend){opts.beforeSend=false;throw Error('unavailable')}
        if(!spent.has(id)){
          assert.ok(balance.value>0)
          balance.value--
          spent.set(id,{status:'SUCCEEDED',confirmed:true,consumed:1,quota_unit:'COUNT',idempotency_key:id,...opts.result})
        }
        if(opts.drop){opts.drop=false;throw Error('client timeout')}
        return Response.json(spent.get(id))
      }
    }
    throw Error(path)
  }
  async function post(action,review=first,cookie='',extra={},withOrigin=origin){
    const response=await payments(new Request(origin+'/api/pay/'+action,{
      method:'POST',headers:{origin:withOrigin,cookie,'content-type':'application/json'},
      body:JSON.stringify({...(action==='device'?{}:{review}),...extra})}),env,fake)
    return {...await response.json(),code:response.status,cookie:response.headers.get('set-cookie')?.split(';')[0]}
  }
  async function login(){const init=await post('device');assert.ok(init.cookie?.startsWith('__Host-rl-checkout='));return (a,id=first,extra={},host=origin)=>post(a,id,init.cookie,extra,host)}
  return {env,post,login,balance,calls,buys,spent,db,fake}
}
test('default deployment is free, mock routes and cross-origin actions are never available',async()=>{
  const {env,calls,post}=harness()
  const config=async()=>await (await payments(new Request(origin+'/api/pay/config'),env)).json()
  assert.deepEqual(await config(),{enabled:true,canonical:null,priceFen:290})
  assert.equal((await post('mock')).code,404)
  assert.equal((await post('device',first,'',{},'https://example.com')).code,403)
  assert.equal((await post('start')).code,403)
  env.OPCPAY_MODE='demo';assert.equal((await config()).enabled,false)
  env.OPCPAY_MODE='live';delete env.opcpay_api_key
  assert.equal((await config()).enabled,false)
  assert.equal((await post('start')).code,503)
  assert.equal(calls.length,0)
})
test('one confirmed use per video, including simultaneous clicks, reload and different owners',async()=>{
  const h=harness(),a=await h.login(),b=await h.login()
  const x=await a('start')
  assert.equal(x.state,'waiting')
  assert.equal((await a('start')).reference,x.reference)
  assert.equal((await a('check')).state,'waiting')
  assert.equal((await a('unlock')).state,'waiting')
  assert.equal(h.buys.size,1)
  assert.equal(h.spent.size,0)
  assert.equal((await b('check')).code,403)
  assert.equal((await a('start',first,{user_id:'test',price:1})).code,400)
  const purchase=h.calls.find(c=>c.path==='/purchase').body
  assert.equal(purchase.sku_id,'one')
  assert.equal(purchase.callback_url,origin+'/?pay=return')
  h.balance.value=1
  assert.equal((await a('check')).state,'ready')
  assert.equal(h.spent.size,0)
  const results=await Promise.all([a('unlock'),a('unlock'),a('unlock')])
  assert.ok(results.some(x=>x.state==='unlocked'))
  assert.equal((await a('check')).state,'unlocked')
  assert.equal((await a('start')).state,'unlocked')
  assert.equal((await a('unlock')).state,'unlocked')
  assert.equal((await b('unlock')).code,403)
  assert.equal(h.calls.filter(c=>c.path==='/consume').length,1)
  assert.equal(h.spent.size,1)
  assert.equal((await a('start',second)).state,'waiting')
  assert.equal(h.buys.size,2)
  assert.equal(new Set(h.calls.filter(c=>c.path==='/purchase').map(c=>c.body.user_id)).size,1)
})
test('loss of purchase and consume responses restores the original order and delivery',async()=>{
  const h=harness({dropBuy:true,drop:true}),go=await h.login()
  assert.equal((await go('start')).code,503)
  assert.equal((await go('start')).state,'waiting')
  assert.equal(h.buys.size,1)
  h.balance.value=1
  assert.equal((await go('unlock')).state,'pending')
  assert.equal((await go('check')).state,'unlocked')
  assert.equal(h.balance.value,0)
  assert.equal(h.spent.size,1)
})
test('network interruption before consume reuses saved parameters, even without a visible receipt',async()=>{
  const h=harness({beforeSend:true}),go=await h.login()
  h.balance.value=1
  assert.equal((await go('start')).state,'ready')
  assert.equal(h.buys.size,0)
  assert.equal((await go('unlock')).state,'pending')
  assert.equal((await go('check')).state,'pending')
  h.db.exec('UPDATE pay_reviews SET attempted=1')
  assert.equal((await go('unlock')).state,'unlocked')
  const calls=h.calls.filter(c=>c.path==='/consume')
  assert.equal(calls.length,2)
  assert.deepEqual(calls[0].body,calls[1].body)
  assert.equal(h.spent.size,1)
})
test('wrong currency, amount, mode, units or a non-provider URL cannot start checkout',async()=>{
  for(const input of [{price:'2.99'},{quota_unit:'POINT'},{quota_amount:2},{currency:'USD'},{billing_mode:'ONE_TIME'}]){
    const h=harness({sku:input}),go=await h.login()
    assert.equal((await go('start')).error,'plan')
    assert.equal(h.buys.size,0)
  }
  const h=harness({link:'https://example.com/payment'}),go=await h.login()
  assert.equal((await go('start')).error,'link')
})
test('mismatched and uncertain consumption results never grant or trigger a new purchase',async()=>{
  for(const result of [{quota_unit:'POINT'},{status:'UNKNOWN'},{status:'PROCESSING'},{confirmed:false},{consumed:2},{idempotency_key:'other'},{status:'FAILED',confirmed:false}]){
    const h=harness({result}),go=await h.login()
    h.balance.value=1
    assert.equal((await go('start')).state,'ready')
    assert.notEqual((await go('unlock')).state,'unlocked')
    assert.notEqual((await go('check')).state,'unlocked')
    assert.equal(h.buys.size,0)
    assert.equal(h.db.prepare('SELECT granted FROM pay_reviews').get().granted,null)
  }
})
test('device and IP retries are limited without storing raw addresses',async t=>{
  t.mock.method(Date,'now',()=>1712345600000)
  const h=harness(),go=await h.login()
  for(let i=0;i<59;i++)await go('check')
  assert.equal((await go('check')).code,429)
  assert.equal(h.calls.length,0)
})
test('readiness verifies the configured product without making payment available',async()=>{
  const h=harness()
  h.env.OPCPAY_MODE='verify'
  const res=await payments(new Request(origin+'/api/pay/readiness'),h.env,h.fake)
  assert.deepEqual(await res.json(),{ready:true,priceFen:290,count:1,charging:false})
  assert.equal((await h.post('start')).code,503)
  assert.deepEqual(h.calls.map(x=>x.path),['/product'])
  assert.equal(h.db.prepare('SELECT count(*) AS n FROM pay_buyers').get().n,0)
  assert.equal(h.db.prepare('SELECT count(*) AS n FROM pay_reviews').get().n,0)
})
