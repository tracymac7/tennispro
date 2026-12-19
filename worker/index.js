// Cloudflare Worker. Use OPCPay's HTTPS API directly, never the Node CLI in a browser.
const HOME = 'https://tennis.mistankite.com'
const ORIGIN = 'https://ai6666.com/opcpay/api/pay/v1'
const PRICE = 290
const INDEX = /*INDEX_HTML*/ null
const COOKIE = '__Host-rl-checkout'
const uuid = () => crypto.randomUUID().replaceAll('-', '')
const reviewPattern = /^[0-9a-f]{32}$/
const headers = {'content-type':'application/json; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer'}
const json = (result,status=200,extra={}) => new Response(JSON.stringify(result),{status,headers:{...headers,...extra}})
class PayError extends Error {
  constructor(status,code){ super(code);this.status=status }
}
function ensure(ok,status=503,code='unavailable'){ if(!ok) throw new PayError(status,code) }
async function digest(value){
  const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))
  return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('')
}
function query(db,sql,...args){ return db.prepare(sql).bind(...args) }
function provider(key,send){
  return async (path,body) => {
    const response = await send(ORIGIN+path,{
      method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(9000),
      headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
      body:body?JSON.stringify(body):undefined
    })
    ensure(response.ok)
    const data=await response.json()
    ensure(data && typeof data==='object' && !Array.isArray(data))
    return data
  }
}
function single(option){
  return option && typeof option.sku_id==='string' && option.sku_id.length>0 &&
    option.currency==='CNY' && /^2\.90?$/.test(String(option.price)) &&
    (option.billing_mode??'QUANTITY')==='QUANTITY' && option.quota_unit==='COUNT' &&
    Number(option.quota_amount)===1
}
async function plan(call,env){
  const product=await call('/product')
  const list=product.charging_options?.filter(o=>single(o) && (!env.OPCPAY_SKU_ID || o.sku_id===env.OPCPAY_SKU_ID))
  ensure(product.capability_status==='ENABLED' && product.billing_mode==='QUANTITY' &&
    (!product.quota_unit || product.quota_unit==='COUNT') && list?.length===1,409,'plan')
  return list[0].sku_id
}
async function limit(db,request){
  // A bounded set of rotating, coarse rate buckets. Do not store addresses.
  const minute=Math.floor(Date.now()/60000)
  const bucket=(await digest(minute+'|'+(request.headers.get('cf-connecting-ip')||'shared'))).slice(0,3)
  const row=await query(db,`INSERT INTO pay_limits(bucket,since,hits) VALUES(?,?,1)
    ON CONFLICT(bucket) DO UPDATE SET hits=CASE WHEN since=excluded.since THEN hits+1 ELSE 1 END,
    since=excluded.since RETURNING hits`,bucket,minute).first()
  ensure(row?.hits<=60,429,'limit')
}
async function identity(db,request){
  const token=request.headers.get('cookie')?.split(/;\s*/).find(p=>p.startsWith(COOKIE+'='))?.slice(COOKIE.length+1)
  if(!token || !/^[a-f0-9]{64}$/.test(token)) return null
  return (await query(db,'SELECT buyer FROM pay_buyers WHERE token_hash=?',await digest(token)).first())?.buyer
}
async function device(db,buyer){
  if(buyer) return json({ok:true})
  const token=uuid()+uuid()
  await query(db,'INSERT INTO pay_buyers(token_hash,buyer,created) VALUES(?,?,?)',await digest(token),'rl'+uuid(),Date.now()).run()
  return json({ok:true},200,{'set-cookie':COOKIE+'='+token+'; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=31536000'})
}
const orderFor=(db,id)=>query(db,'SELECT * FROM pay_reviews WHERE review=?',id).first()
const granted = r => ({state:'unlocked',reference:r.purchase})
const wait = r => ({state:'pending',reference:r.purchase})
function validReceipt(r,v){
  return v?.idempotency_key===r.redeem && v.status==='SUCCEEDED' && v.confirmed===true &&
    v.consumed===r.units && v.quota_unit==='COUNT' && (!v.user_id || v.user_id===r.buyer)
}
async function finish(db,r,v){
  if(!validReceipt(r,v)){
    if(v?.idempotency_key===r.redeem && v.status==='FAILED' && v.confirmed===false){
      await query(db,"UPDATE pay_reviews SET state='review' WHERE review=? AND state='consuming'",r.review).run()
      throw new PayError(409,'review')
    }
    return wait(r)
  }
  const receipt=JSON.stringify({order:v.consume_order_id??null,key:v.idempotency_key,unit:v.quota_unit,used:v.consumed,confirmed:true})
  await query(db,`UPDATE pay_reviews SET state='unlocked',granted=?,receipt=? WHERE review=? AND state='consuming' AND redeem=?`,
    Date.now(),receipt,r.review,r.redeem).run()
  const current=await orderFor(db,r.review)
  return current.state==='unlocked'?granted(current):wait(r)
}
async function redeem(db,r,call,retry){
  // A lost HTTP response may already have spent a credit. Resolve it before any replay.
  if(r.state==='consuming'){
    const record=await call('/consumption',{user_id:r.buyer,idempotency_key:r.redeem}).catch(()=>null)
    const receipt=record?.response??record
    if(receipt || !retry || Date.now()-r.attempted<30000) return finish(db,r,receipt)
  }
  const claimed=await query(db,`UPDATE pay_reviews SET state='consuming',attempted=?
    WHERE review=? AND buyer=? AND state=? AND (attempted IS NULL OR attempted<=?) RETURNING review`,
    Date.now(),r.review,r.buyer,r.state,Date.now()-30000).first()
  if(!claimed){
    const current=await orderFor(db,r.review)
    return current.state==='unlocked'?granted(current):wait(r)
  }
  const result=await call('/consume',{user_id:r.buyer,idempotency_key:r.redeem,amount:r.units,reason:r.reason}).catch(()=>null)
  return finish(db,r,result)
}
async function checkout(db,r,call){
  const keys={user_id:r.buyer,idempotency_key:r.purchase}
  let offer
  if(r.state==='waiting'){
    const lookup=await call('/purchase/query',keys).catch(()=>null)
    if(lookup?.response) offer=lookup.response
  } else {
    const locked=await query(db,"UPDATE pay_reviews SET state='waiting' WHERE review=? AND state='new' RETURNING review",r.review).first()
    if(!locked) return wait(r)
  }
  // Always replay the same purchase id, including after timeout or concurrent tabs.
  if(!offer) offer=await call('/purchase',{...keys,sku_id:r.sku,callback_url:HOME+'/?pay=return'})
  ensure(offer.idempotency_key===r.purchase && offer.status==='READY',503,'pending')
  if(offer.charging_option) ensure(single(offer.charging_option) && offer.charging_option.sku_id===r.sku,409,'plan')
  const until=offer.expire_time?Date.parse(offer.expire_time):null
  ensure(!Number.isFinite(until) || until>Date.now(),409,'expired')
  const link=new URL(offer.purchase_url)
  const allowed=link.hostname==='ai6666.com'||link.hostname.endsWith('.ai6666.com')||
    link.hostname==='alipay.com'||link.hostname.endsWith('.alipay.com')||link.hostname==='alipay.cn'||link.hostname.endsWith('.alipay.cn')
  ensure(!link.username && !link.password && !link.port &&
    ((link.protocol==='https:' && allowed) || (link.protocol==='alipays:' && link.hostname==='platformapi')),502,'link')
  return {state:'waiting',url:offer.purchase_url,reference:r.purchase,expires:Number.isFinite(until)?until:null}
}
async function operate(action,id,buyer,env,call){
  const db=env.DB
  let r=await orderFor(db,id)
  const existed=!!r
  if(!r && action==='start'){
    const sku=await plan(call,env)
    await query(db,`INSERT INTO pay_reviews(review,buyer,sku,cents,purchase,redeem,units,reason,state,created)
      VALUES(?,?,?,?,?,?,1,?,'new',?) ON CONFLICT(review) DO NOTHING`,
      id,buyer,sku,PRICE,'buy'+uuid(),'use'+uuid(),'拍序单条正手分析视频解锁',Date.now()).run()
    r=await orderFor(db,id)
  }
  ensure(r,404,'missing')
  ensure(r.buyer===buyer,403,'owner')
  if(r.state==='unlocked') return granted(r)
  if(r.state==='review') throw new PayError(409,'review')
  if(r.state==='consuming') return redeem(db,r,call,action==='unlock')
  if(action==='start' && existed) ensure((await plan(call,env))===r.sku,409,'plan')
  const access=await call('/access',{user_id:buyer,amount:1})
  ensure(!access.capability_status || access.capability_status==='ENABLED',409,'plan')
  const hasCredit=access.access_granted===true && access.requires_consumption===true &&
    access.quota_unit==='COUNT' && Number(access.remaining)>=1 && (!access.decision || access.decision==='ALLOW')
  if(hasCredit){
    if(action==='unlock') return redeem(db,r,call,true)
    return {state:'ready',reference:r.purchase}
  }
  ensure(access.access_granted===false && access.decision!=='DENY' &&
    (access.decision==='PURCHASE_REQUIRED' || access.remaining===0),503,'pending')
  if(action==='start') return checkout(db,r,call)
  return {state:'waiting',reference:r.purchase}
}
async function payload(request){
  ensure(request.headers.get('content-type')?.split(';')[0]==='application/json',415,'format')
  ensure(Number(request.headers.get('content-length')||0)<=256,413,'format')
  const reader=request.body?.getReader()
  ensure(reader,400,'format')
  let str=''
  const decoder=new TextDecoder()
  while(true){
    const {done,value}=await reader.read()
    if(done) break
    str+=decoder.decode(value)
    if(str.length>256){await reader.cancel();throw new PayError(413,'format')}
  }
  try{return JSON.parse(str)} catch {throw new PayError(400,'format')}
}
export async function payments(request,env,send=fetch){
  const url=new URL(request.url), action=url.pathname.slice('/api/pay/'.length)
  try{
    const enabled=env.OPCPAY_MODE==='live' && !!env.opcpay_api_key
    if(action==='config' && request.method==='GET'){
      return json({enabled,priceFen:PRICE,canonical:enabled && url.origin!==HOME?HOME:null})
    }
    // Opt-in read-only preflight. No buyer, checkout or credit is created.
    if(action==='readiness' && request.method==='GET'){
      ensure(url.origin===HOME && env.OPCPAY_MODE==='verify' && env.opcpay_api_key && env.DB,404,'offline')
      await limit(env.DB,request)
      await plan(provider(env.opcpay_api_key,send),env)
      return json({ready:true,priceFen:PRICE,count:1,charging:false})
    }
    ensure(enabled && env.DB,503,'offline')
    ensure(['device','start','check','unlock'].includes(action),404,'missing')
    ensure(request.method==='POST',405,'method')
    ensure(url.origin===HOME && request.headers.get('origin')===HOME,403,'origin')
    const input=await payload(request)
    ensure(input && !Array.isArray(input) && typeof input==='object' &&
      (action==='device'?Object.keys(input).length===0:
        Object.keys(input).length===1 && typeof input.review==='string' && reviewPattern.test(input.review)),400,'format')
    await limit(env.DB,request)
    const buyer=await identity(env.DB,request)
    if(action==='device') return await device(env.DB,buyer)
    ensure(buyer,403,'device')
    return json(await operate(action,input.review,buyer,env,provider(env.opcpay_api_key,send)))
  }catch(e){
    return e instanceof PayError?json({error:e.message},e.status):json({error:'unavailable'},503)
  }
}
export default {
  async fetch(request,env){
    const url=new URL(request.url)
    if(url.pathname.startsWith('/api/pay/')) return payments(request,env)
    if(env.OPCPAY_MODE==='live' && env.opcpay_api_key && url.origin!==HOME && url.pathname==='/') return Response.redirect(HOME+'/',302)
    if((url.pathname==='/' || url.pathname==='/index.html') && INDEX)
      return new Response(INDEX,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache'}})
    if(env.ASSETS) return env.ASSETS.fetch(request)
    return new Response('Not Found',{status:404})
  }
}
