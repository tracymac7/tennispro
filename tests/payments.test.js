import test,{afterEach,mock} from 'node:test'
afterEach(()=>mock.restoreAll())
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync,readdirSync} from 'node:fs'
import {payments} from '../worker/index.js'

const origin='https://tennis.mistankite.com', first='a'.repeat(32), second='b'.repeat(32)
const sku={sku_id:'one',currency:'CNY',price:'1.90',quota_amount:1,quota_unit:'COUNT',billing_mode:'QUANTITY'}
function harness(opts={}){
  const db=new DatabaseSync(':memory:')
  for(const f of readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort())db.exec(readFileSync('drizzle/'+f,'utf8'))
  const env={OPCPAY_MODE:'live',opcpay_api_key:crypto.randomUUID(),
    DB:{prepare:sql=>({bind:(...args)=>({first:()=>db.prepare(sql).get(...args),run:()=>db.prepare(sql).run(...args)})})}}
  const calls=[], buys=new Map(), spent=new Map()
  const balance={value:0}
  const choice={...sku,...opts.sku}
  const browsers=new Map()
  const fake=async (url,init)=>{
    const path=url.split('/api/pay/v1')[1],body=init.body?JSON.parse(init.body):{}
    assert.equal(url,'https://ai6666.com/opcpay/api/pay/v1'+path)
    assert.equal(init.headers.Authorization,'Bearer '+env.opcpay_api_key)
    assert.equal(init.redirect,'error')
    calls.push({path,body,method:init.method})
    const id=body.idempotency_key
    switch(path){
      case '/capabilities':return Response.json({provider_configured:opts.provider??true,capabilities:{
        entitlement_query:true,purchase_entry:true,consumption:true,purchase_request_query:true,...opts.features}})
      case '/product':return Response.json({capability_status:'ENABLED',billing_mode:'QUANTITY',quota_unit:choice.quota_unit,charging_options:[choice],...opts.product})
      case '/purchase':
        if(!buys.has(id))buys.set(id,{status:'READY',idempotency_key:id,purchase_url:opts.link||'https://render.alipay.com/x',charging_option:choice})
        if(opts.dropBuy){opts.dropBuy=false;throw Error('timeout')}
        return Response.json(buys.get(id))
      case '/purchase/query':return Response.json({kind:'purchase',user_id:body.user_id,idempotency_key:id,response:buys.get(id)})
      case '/access':return Response.json({access_granted:balance.value>=body.amount,decision:balance.value>=body.amount?'ALLOW':'PURCHASE_REQUIRED',requires_consumption:true,remaining:balance.value,quota_unit:choice.quota_unit,...opts.access})
      case '/consumption':
        if(opts.unknown)return Response.json({status:'UNKNOWN',idempotency_key:id})
        if(opts.envelope)return Response.json({kind:'consume',user_id:body.user_id,idempotency_key:id,response:spent.get(id)})
        if(!spent.has(id))return Response.json({},{status:404})
        return Response.json(spent.get(id))
      case '/consume':{
        if(opts.beforeSend){opts.beforeSend=false;throw Error('unavailable')}
        if(!spent.has(id)){
          assert.ok(balance.value>=body.amount)
          balance.value-=body.amount
          spent.set(id,{status:'SUCCEEDED',confirmed:true,consumed:body.amount,quota_unit:choice.quota_unit,idempotency_key:id,...opts.result})
        }
        if(opts.drop){opts.drop=false;throw Error('client timeout')}
        return Response.json(spent.get(id))
      }
    }
    throw Error(path)
  }
  // Mock the network boundary. All paths, request formats and headers come from the real SDK.
  mock.method(globalThis,'fetch',fake)
  async function post(action,review=first,cookie='',extra={},withOrigin=origin,headers={}){
    const response=await payments(new Request(origin+'/api/pay/'+action,{
      method:'POST',headers:{origin:withOrigin,cookie,'content-type':'application/json',...headers},
      body:JSON.stringify(action==='session'?extra:{review,...extra})}),env)
    const data=await response.text()
    assert.ok(!data.includes(env.opcpay_api_key))
    return {...JSON.parse(data),code:response.status,setCookie:response.headers.get('set-cookie')}
  }
  function browser(name=Symbol()){
    return async (action,id=first,extra={},host=origin)=>{
      if(!browsers.has(name)){
        const init=await post('session')
        assert.equal(init.ok,true)
        browsers.set(name,init.setCookie.split(';')[0])
      }
      return post(action,id,browsers.get(name),extra,host)
    }
  }
  return {env,post,browser,balance,calls,buys,spent,db,fake}
}
test('only explicit free mode is free on the public site, mock and cross-origin actions are rejected',async()=>{
  const {env,calls,post}=harness()
  const config=async()=>await (await payments(new Request(origin+'/api/pay/config'),env)).json()
  env.OPCPAY_MODE='off';assert.deepEqual(await config(),{enabled:false,mode:'free'});env.OPCPAY_MODE='live'
  assert.equal((await post('mock')).code,404)
  assert.equal((await post('start',first,'',{},'https://example.com')).code,403)
  assert.equal((await post('start')).code,401)
  assert.equal((await post('device')).code,404)
  env.OPCPAY_MODE='demo';assert.equal((await config()).error,'offline')
  env.OPCPAY_MODE='live';delete env.opcpay_api_key
  assert.equal((await config()).error,'offline')
  assert.equal((await post('start')).code,503)
  assert.equal(calls.length,0)
})
test('one confirmed use per video, including simultaneous clicks, reload and different owners',async()=>{
  const h=harness(),a=h.browser(),b=h.browser()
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
  assert.equal(purchase.callback_url,origin+'/?pay=return&review='+first)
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
  const h=harness({dropBuy:true,drop:true}),go=h.browser()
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
  const h=harness({beforeSend:true}),go=h.browser()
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
test('live price is 190 fen for one unlock, including decimal values with a single fractional digit',async()=>{
  for(const price of ['1.90','1.9',1.9]){
    const h=harness({sku:{price}})
    const config=await payments(new Request(origin+'/api/pay/config'),h.env)
    assert.deepEqual(await config.json(),{enabled:true,priceFen:190,unit:'COUNT',units:1})
    assert.equal(h.buys.size,0)
    assert.equal((await h.browser()('start')).state,'waiting')
    const row=h.db.prepare('SELECT cents,units,quota_unit FROM pay_reviews').get()
    assert.deepEqual({...row},{cents:190,units:1,quota_unit:'COUNT'})
  }
})
test('a stale page cannot start an order after the provider changes the price',async()=>{
  const product={charging_options:[sku]},h=harness({product})
  const res=await payments(new Request(origin+'/api/pay/config'),h.env)
  assert.equal((await res.json()).priceFen,190)
  product.charging_options=[{...sku,price:'2.90'}]
  assert.equal((await h.browser()('start')).error,'plan')
  assert.equal(h.buys.size+h.spent.size,0)
})
test('wrong currency, amount, mode, units or a non-provider URL cannot start checkout',async()=>{
  for(const input of [{price:'2.90'},{price:'1.91'},{price:'1.89'},{price:'1.901'},{price:'2.99'},{quota_unit:'POINT'},{quota_amount:2},{currency:'USD'},{billing_mode:'ONE_TIME'}]){
    const h=harness({sku:input}),go=h.browser()
    assert.equal((await go('start')).error,'plan')
    assert.equal(h.buys.size,0)
  }
  const h=harness({link:'https://example.com/payment'}),go=h.browser()
  assert.equal((await go('start')).error,'link')
})
test('mismatched and uncertain consumption results never grant or trigger a new purchase',async()=>{
  for(const result of [{quota_unit:'POINT'},{status:'UNKNOWN'},{status:'PROCESSING'},{confirmed:false},{consumed:2},{idempotency_key:'other'},{status:'FAILED',confirmed:false}]){
    const h=harness({result}),go=h.browser()
    h.balance.value=1
    assert.equal((await go('start')).state,'ready')
    assert.notEqual((await go('unlock')).state,'unlocked')
    assert.notEqual((await go('check')).state,'unlocked')
    assert.equal(h.buys.size,0)
    assert.equal(h.db.prepare('SELECT granted FROM pay_reviews').get().granted,null)
  }
})
test('IP retries are limited without storing raw addresses',async t=>{
  t.mock.method(Date,'now',()=>1712345600000)
  const h=harness(),go=h.browser()
  for(let i=0;i<59;i++)await go('check')
  assert.equal((await go('check')).code,429)
  assert.equal(h.calls.length,0)
})
test('readiness verifies the configured product without making payment available',async()=>{
  const h=harness()
  h.env.OPCPAY_MODE='verify'
  const res=await payments(new Request(origin+'/api/pay/readiness'),h.env)
  assert.deepEqual(await res.json(),{ready:true,priceFen:190,unit:'COUNT',units:1,charging:false,provider:true,
    status:'ENABLED',offers:1,features:{purchase_entry:true,entitlement_query:true,consumption:true,
      purchase_request_query:true,transaction_query:false}})
  assert.equal((await h.post('start')).code,503)
  assert.equal((await h.post('session')).code,503)
  assert.deepEqual(h.calls.map(x=>x.path),['/capabilities','/product'])
  assert.ok(h.calls.every(c=>c.method==='GET'))
  assert.equal(h.db.prepare('SELECT count(*) AS n FROM pay_buyers').get().n,0)
  assert.equal(h.db.prepare('SELECT count(*) AS n FROM pay_reviews').get().n,0)
})
test('disabled or ambiguous plans and required capabilities never lead to a purchase',async()=>{
  for(const opts of [{provider:false},{features:{entitlement_query:false}},{features:{purchase_entry:false}},
    {features:{consumption:false}},{product:{capability_status:'PENDING'}},{product:{charging_options:[sku,sku]}}]){
    const h=harness(opts)
    assert.deepEqual(await (await payments(new Request(origin+'/api/pay/config'),h.env)).json(),
      {enabled:true,priceFen:190,unit:'COUNT',units:1})
    assert.equal(h.calls.length,0)
    assert.equal((await h.browser()('start')).error,'plan')
    assert.ok(h.calls.every(c=>c.method==='GET'))
    assert.equal(h.buys.size+h.spent.size,0)
  }
})
test('the validated browser session selects the same guest on reload and ignores client identity',async()=>{
  const h=harness(),go=h.browser('alice')
  for(const field of ['price','amount','user_id','sku_id','paid','callback_url','idempotency_key']){
    assert.equal((await go('start',first,{[field]:1})).code,400)
  }
  assert.equal(h.calls.length,0)
  const start=await go('start')
  assert.equal((await h.browser('alice')('check')).reference,start.reference)
  assert.equal((await h.browser('bob')('check')).error,'owner')
  assert.ok(!JSON.stringify(h.calls).includes('alice') && !JSON.stringify(h.calls).includes('login@'))
  assert.deepEqual(h.calls.slice(0,4).map(c=>c.path),['/capabilities','/product','/access','/purchase'])
})
test('disabled purchase lookup falls back only to the original purchase and all original parameters',async()=>{
  const h=harness({features:{purchase_request_query:false},dropBuy:true}),go=h.browser()
  assert.equal((await go('start')).code,503)
  assert.equal((await go('start')).state,'waiting')
  assert.equal(h.buys.size,1)
  assert.ok(!h.calls.some(c=>c.path==='/purchase/query'))
  const calls=h.calls.filter(c=>c.path==='/purchase')
  assert.equal(calls.length,2)
  assert.deepEqual(calls[0].body,calls[1].body)
})
test('explicit POINT selection uses exactly the server-configured amount throughout',async()=>{
  const h=harness({sku:{quota_unit:'POINT',quota_amount:30}}),go=h.browser()
  h.env.OPCPAY_POINTS_PER_VIDEO='30'
  assert.equal((await go('start')).error,'plan')
  h.env.OPCPAY_SKU_ID='one'
  h.balance.value=29
  assert.equal((await go('start')).state,'waiting')
  h.balance.value=30
  const ready=await go('check')
  assert.equal(ready.units,30)
  assert.equal(ready.unit,'POINT')
  assert.equal((await go('unlock')).state,'unlocked')
  assert.equal(h.balance.value,0)
  assert.ok(h.calls.filter(c=>['/access','/consume'].includes(c.path)).every(c=>c.body.amount===30))
})
test('denied, contradictory or indeterminate access never starts checkout or consumes',async()=>{
  for(const access of [{decision:'DENY'},{decision:'UNKNOWN'},{decision:'PURCHASE_REQUIRED',remaining:2},
    {decision:'ALLOW',access_granted:true,requires_consumption:false,remaining:2},{quota_unit:'POINT'}]){
    const h=harness({access}),go=h.browser()
    assert.ok((await go('start')).code>=400)
    assert.ok((await go('unlock')).code>=400)
    assert.equal(h.buys.size+h.spent.size,0)
  }
})
test('a crash during local delivery recovers the confirmed record, with no second debit',async()=>{
  const h=harness({envelope:true}),go=h.browser('player')
  h.balance.value=1
  await go('start')
  h.db.exec("CREATE TRIGGER failed BEFORE UPDATE OF granted ON pay_reviews BEGIN SELECT RAISE(ABORT,'offline'); END")
  assert.equal((await go('unlock')).code,503)
  assert.equal(h.balance.value,0)
  h.db.exec('DROP TRIGGER failed')
  assert.equal((await h.browser('player')('check')).state,'unlocked')
  assert.equal(h.calls.filter(c=>c.path==='/consume').length,1)
  assert.ok(h.db.prepare('SELECT receipt,granted FROM pay_reviews').get().granted)
})
test('UNKNOWN recovery uses same ID and never blindly debits on a page return',async()=>{
  const h=harness({drop:true,unknown:true}),go=h.browser()
  h.balance.value=1
  await go('start')
  assert.equal((await go('unlock')).state,'pending')
  h.db.exec('UPDATE pay_reviews SET attempted=1')
  assert.equal((await go('check')).state,'pending')
  assert.equal(h.calls.filter(c=>c.path==='/consume').length,1)
  assert.equal((await go('unlock')).state,'unlocked')
  const debits=h.calls.filter(c=>c.path==='/consume')
  assert.deepEqual(debits[0].body,debits[1].body)
  assert.equal(h.spent.size,1)
})
test('preflight with a rejected key strips provider error contents and creates no records',async()=>{
  const h=harness()
  h.env.OPCPAY_MODE='verify'
  mock.method(globalThis,'fetch',async()=>Response.json({error:h.env.opcpay_api_key},{status:401}))
  const req=new Request(origin+'/api/pay/readiness')
  assert.deepEqual(await (await payments(req,h.env)).json(),{ready:false,charging:false,issue:'authorization'})
  assert.equal(h.db.prepare('SELECT count(*) AS n FROM pay_limits').get().n,0)
  assert.equal(h.db.prepare('SELECT count(*) AS n FROM pay_buyers').get().n,0)
})
test('guest credentials are server-issued, host-only, non-scriptable and reused across tabs',async()=>{
  const h=harness()
  const issue=await h.post('session')
  assert.equal(issue.ok,true)
  assert.match(issue.setCookie,/^__Host-rl-guest=[0-9a-f]{64}; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=31536000$/)
  const cookie=issue.setCookie.split(';')[0]
  const token=cookie.split('=')[1]
  assert.equal((await h.post('session',first,cookie)).setCookie,null)
  assert.equal(h.db.prepare('SELECT count(*) AS n FROM pay_buyers').get().n,1)
  const buyer=h.db.prepare('SELECT buyer,token_hash FROM pay_buyers').get()
  assert.notEqual(buyer.token_hash,token)
  assert.equal(h.calls.length,0)
  const ready=await h.post('prepare',first,'other=v; '+cookie)
  assert.equal(ready.state,'insufficient')
  assert.equal(h.spent.size+h.buys.size,0)
  assert.equal((await h.post('start',first,cookie)).reference,ready.reference)
  assert.equal((await h.post('check',first,cookie)).state,'waiting')
  assert.ok(h.calls.filter(c=>c.body.user_id).every(c=>c.body.user_id===buyer.buyer))
  assert.ok(!JSON.stringify(h.calls).includes(token))
})
test('blocked cookies, fabricated identity and cross-site attempts never reach the payment provider',async()=>{
  const h=harness()
  assert.equal((await h.post('session',first,'',{},'https://example.com')).code,403)
  assert.equal((await h.post('session',first,'',{user_id:'bad'})).code,400)
  assert.equal(h.db.prepare('SELECT count(*) AS n FROM pay_buyers').get().n,0)
  const cookie=(await h.post('session')).setCookie.split(';')[0]
  for(const c of ['', '__Host-rl-guest='+first+second,cookie+'; '+cookie,'__Host-rl-guest=bad']){
    for(const op of ['prepare','start','check','unlock']){
      const r=await h.post(op,first,c,{},origin,{'oai-authenticated-user-id':'fake','oai-authenticated-user-email':'test@example.invalid'})
      assert.equal(r.error,'session')
    }
  }
  assert.equal(h.calls.length,0)
  assert.equal(h.db.prepare('SELECT count(*) AS n FROM pay_reviews').get().n,0)
})
test('a second browser cannot claim a paid or pending clip using only its return URL',async()=>{
  const h=harness(),original=h.browser(),other=h.browser()
  const order=await original('prepare')
  assert.equal(order.state,'insufficient')
  assert.equal(h.buys.size,0)
  assert.equal((await original('start')).state,'waiting')
  h.balance.value=1
  for(const op of ['prepare','start','check','unlock'])assert.equal((await other(op)).error,'owner')
  assert.equal(h.spent.size,0)
  assert.equal((await original('check')).state,'ready')
  assert.equal((await original('unlock')).state,'unlocked')
  assert.equal((await original('check')).reference,order.reference)
  assert.equal((await other('check')).error,'owner')
  assert.equal(h.spent.size,1)
})
test('quantity offers without an optional decision support purchase, recheck and one confirmed debit',async()=>{
  const access={decision:undefined},h=harness({access}),go=h.browser()
  assert.equal((await go('prepare')).state,'insufficient')
  assert.equal(h.buys.size,0)
  assert.equal((await go('start')).state,'waiting')
  h.balance.value=1
  access.remaining='1'
  assert.equal((await go('check')).state,'ready')
  assert.equal(h.spent.size,0)
  assert.equal((await go('unlock')).state,'unlocked')
  assert.equal(h.spent.size,1)
  assert.equal((await go('check')).state,'unlocked')
})
test('missing decisions do not allow invalid, missing or contradictory balances to trigger payment',async()=>{
  for(const fields of [{remaining:null},{remaining:undefined},{remaining:-1},{remaining:''},{remaining:false},
    {remaining:'0e0'},{remaining:1},{quota_unit:undefined},{decision:'DENY'},{decision:'UNKNOWN'}]){
    const h=harness({access:{decision:undefined,...fields}})
    assert.equal((await h.browser()('start')).error,'access')
    assert.equal(h.spent.size+h.buys.size,0)
  }
})
