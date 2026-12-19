import {opcpay} from 'opcpay'
import {inspect,matches} from './plans.js'

const HOME='https://tennis.mistankite.com'
const INDEX=/*INDEX_HTML*/ null
const sdk=env=>new opcpay({apiKey:env.opcpay_api_key})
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
async function limit(db,request){
  // A bounded set of rotating, coarse rate buckets. Do not store addresses.
  const minute=Math.floor(Date.now()/60000)
  const bucket=(await digest(minute+'|'+(request.headers.get('cf-connecting-ip')||'shared'))).slice(0,3)
  const row=await query(db,`INSERT INTO pay_limits(bucket,since,hits) VALUES(?,?,1)
    ON CONFLICT(bucket) DO UPDATE SET hits=CASE WHEN since=excluded.since THEN hits+1 ELSE 1 END,
    since=excluded.since RETURNING hits`,bucket,minute).first()
  ensure(row?.hits<=60,429,'limit')
}
// The site's anonymous session identifies the buyer. A review ID, a payment
// redirect or a browser-supplied account ID never authorizes a purchase.
const guestName='__Host-rl-guest'
const guestHash=token=>digest('rallylens:guest:v1:'+token)
async function guest(db,request){
  const cookies=(request.headers.get('cookie')||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(guestName+'='))
  ensure(cookies.length<=1,401,'session')
  const token=cookies[0]?.slice(guestName.length+1)
  if(!token || !/^[0-9a-f]{64}$/.test(token))return null
  const row=await query(db,'SELECT buyer FROM pay_buyers WHERE token_hash=?',await guestHash(token)).first()
  return row?.buyer??null
}
async function issueGuest(db){
  const token=uuid()+uuid()
  await query(db,'INSERT INTO pay_buyers(token_hash,buyer,created) VALUES(?,?,?)',
    await guestHash(token),'rl'+uuid(),Date.now()).run()
  return json({ok:true},200,{'Set-Cookie':guestName+'='+token+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=31536000'})
}
const orderFor=(db,id)=>query(db,'SELECT * FROM pay_reviews WHERE review=?',id).first()
const granted=r=>({state:'unlocked',reference:r.purchase})
const wait=r=>({state:'pending',reference:r.purchase})
const publicPlan=p=>({priceFen:p.priceFen,unit:p.unit,units:p.units})
function checkOwner(v,r,key){
  return v?.idempotency_key===key && (v.user_id==null || v.user_id===r.buyer)
}
function unpack(record,r,kind){
  if(!record?.response)return record
  const key=kind==='purchase'?r.purchase:r.redeem
  ensure(checkOwner(record,r,key) && record.kind===kind && (!record.sku_id || record.sku_id===r.sku),409,'review')
  return record.response
}
async function finish(db,r,v){
  if(!checkOwner(v,r,r.redeem))return wait(r)
  if(v.status==='FAILED' && v.confirmed===false){
    await query(db,"UPDATE pay_reviews SET state='review' WHERE review=? AND state='consuming' AND redeem=?",r.review,r.redeem).run()
    throw new PayError(409,'review')
  }
  if(v.status!=='SUCCEEDED' || v.confirmed!==true || v.consumed!==r.units || v.quota_unit!==r.quota_unit)return wait(r)
  const receipt=JSON.stringify({order:v.consume_order_id??null,key:v.idempotency_key,unit:v.quota_unit,used:v.consumed,confirmed:true})
  // A unique redeem key, receipt and local grant are committed together.
  await query(db,`UPDATE pay_reviews SET state='unlocked',granted=?,receipt=? WHERE review=? AND state='consuming' AND redeem=?`,
    Date.now(),receipt,r.review,r.redeem).run()
  const current=await orderFor(db,r.review)
  return current.state==='unlocked'?granted(current):wait(r)
}
async function redeem(db,r,client,retry){
  if(r.state==='consuming'){
    // Read first, even if a previous successful debit has left the balance at zero.
    const record=await client.consumption(r.buyer,r.redeem).catch(()=>null)
    const receipt=unpack(record,r,'consume')
    if(receipt && (receipt.status!=='UNKNOWN' || !checkOwner(receipt,r,r.redeem)))return finish(db,r,receipt)
    if(!retry || Date.now()-r.attempted<65000)return wait(r)
  }
  const claimed=await query(db,`UPDATE pay_reviews SET state='consuming',attempted=?
    WHERE review=? AND buyer=? AND state=? AND (attempted IS NULL OR attempted<=?) RETURNING review`,
    Date.now(),r.review,r.buyer,r.state,Date.now()-65000).first()
  if(!claimed){
    const current=await orderFor(db,r.review)
    return current.state==='unlocked'?granted(current):wait(r)
  }
  const result=await client.consume({userId:r.buyer,idempotencyKey:r.redeem,amount:r.units,reason:r.reason}).catch(()=>null)
  return finish(db,r,result)
}
async function checkout(db,r,client,features){
  let offer
  if(r.state==='waiting'){
    if(features.purchase_request_query){
      const lookup=await client.purchaseQuery(r.buyer,r.purchase).catch(()=>null)
      offer=unpack(lookup,r,'purchase')
    }
  }else{
    const locked=await query(db,"UPDATE pay_reviews SET state='waiting' WHERE review=? AND state='new' RETURNING review",r.review).first()
    if(!locked)throw new PayError(503,'pending')
  }
  if(!offer || (offer.status==='UNKNOWN' && checkOwner(offer,r,r.purchase))){
    offer=await client.purchase({userId:r.buyer,idempotencyKey:r.purchase,skuId:r.sku,callbackURL:r.callback})
  }
  ensure(checkOwner(offer,r,r.purchase) && offer.status==='READY',503,'pending')
  const chosen=offer.charging_option
  if(chosen)ensure(matches(chosen,r.quota_unit,r.units) && chosen.sku_id===r.sku &&
    (r.price_version===null || String(chosen.price_version)===r.price_version),409,'plan')
  const until=offer.expire_time?Date.parse(offer.expire_time):null
  ensure(!Number.isFinite(until) || until>Date.now(),409,'expired')
  const link=new URL(offer.purchase_url)
  const allowed=link.hostname==='ai6666.com'||link.hostname.endsWith('.ai6666.com')||
    link.hostname==='alipay.com'||link.hostname.endsWith('.alipay.com')||link.hostname==='alipay.cn'||link.hostname.endsWith('.alipay.cn')
  ensure(!link.username && !link.password && !link.port &&
    ((link.protocol==='https:' && allowed) || (link.protocol==='alipays:' && link.hostname==='platformapi')),502,'link')
  return {state:'waiting',url:offer.purchase_url,reference:r.purchase,expires:Number.isFinite(until)?until:null}
}
async function operate(action,id,buyer,env,client){
  const db=env.DB
  let r=await orderFor(db,id)
  if(!r && action!=='start' && action!=='prepare')throw new PayError(404,'missing')
  if(r){
    ensure(r.buyer===buyer,403,'owner')
    if(r.state==='unlocked')return granted(r)
    if(r.state==='review')throw new PayError(409,'review')
  }
  const {plan,features}=await inspect(client,env)
  ensure(plan,409,'plan')
  if(!r){
    await query(db,`INSERT INTO pay_reviews(review,buyer,sku,cents,purchase,redeem,units,reason,state,created,callback,quota_unit,price_version)
      VALUES(?,?,?,?,?,?,?,?,'new',?,?,?,?) ON CONFLICT(review) DO NOTHING`,
      id,buyer,plan.sku,plan.priceFen,'buy'+uuid(),'use'+uuid(),plan.units,'拍序单条正手分析视频解锁',
      Date.now(),HOME+'/?pay=return&review='+id,plan.unit,plan.version).run()
    r=await orderFor(db,id)
    ensure(r?.buyer===buyer,403,'owner')
    if(r.state==='unlocked')return granted(r)
  }
  ensure(r.sku===plan.sku && r.cents===plan.priceFen && r.units===plan.units && r.quota_unit===plan.unit &&
    r.price_version===plan.version && !!r.callback,409,'plan')
  if(r.state==='consuming')return redeem(db,r,client,action==='unlock')
  ensure(['new','waiting'].includes(r.state),409,'review')
  const a=await client.access(buyer,r.units)
  ensure((!a.capability_status || a.capability_status==='ENABLED') && (!a.user_id || a.user_id===buyer) &&
    (!a.quota_unit || a.quota_unit===r.quota_unit),409,'plan')
  // OPCPay quantity plans may omit decision. Use the explicit quantity fields
  // in that case, but never reinterpret a denial, an unknown or a null balance.
  const remaining=typeof a.remaining==='string' && /^\d+$/.test(a.remaining)?Number(a.remaining):a.remaining
  const balance=Number.isSafeInteger(remaining) && remaining>=0
  const noDecision=a.decision==null || a.decision===''
  if(a.access_granted===true && a.requires_consumption===true && (noDecision || a.decision==='ALLOW') &&
    a.quota_unit===r.quota_unit && balance && remaining>=r.units){
    if(action==='unlock')return redeem(db,r,client,true)
    return {state:'ready',reference:r.purchase,...publicPlan(plan)}
  }
  const short=balance && remaining<r.units
  const needsPurchase=a.decision==='PURCHASE_REQUIRED' && (remaining==null || short)
  const emptyQuota=noDecision && short && a.quota_unit===r.quota_unit
  ensure(a.access_granted===false && (needsPurchase || emptyQuota),503,'access')
  if(action==='start')return checkout(db,r,client,features)
  if(r.state==='new')return {state:'insufficient',reference:r.purchase}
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
// Only public display data are cached per binding. Recheck before each operation.
// A short per-binding cache limits provider requests during verification.
// Expose only enumerated availability and the matched public offer, never SKU IDs or raw messages.
const preflightCache=new WeakMap()
async function verify(env){
  const cached=preflightCache.get(env)
  if(cached && cached.until>Date.now())return cached.value
  let value
  try{
    const {ready,provider,features,plan,product,options}=await inspect(sdk(env),env)
    const states=['NOT_CONFIGURED','CONFIGURING','PENDING','ACTION_REQUIRED','ENABLED','DISABLED','TERMINATED']
    value={ready,charging:false,provider,features,
      status:states.includes(product.capability_status)?product.capability_status:'UNKNOWN',
      offers:options.length,...(plan?publicPlan(plan):{})}
  }catch(e){
    const issue=[401,403].includes(e?.status)?'authorization':e?.status===429?'limited':
      e?.code==='INVALID_RESPONSE'?'invalid_response':e?.status?'provider':'network'
    value={ready:false,charging:false,issue}
  }
  preflightCache.set(env,{value,until:Date.now()+30000})
  return value
}
const displayCache=new WeakMap()
async function display(env){
  let cached=displayCache.get(env)
  if(!cached || Date.now()>=cached.until){
    const {plan}=await inspect(sdk(env),env)
    cached={until:Date.now()+30000,value:plan?{enabled:true,...publicPlan(plan)}:{enabled:false}}
    displayCache.set(env,cached)
  }
  return cached.value
}
export async function payments(request,env){
  const url=new URL(request.url),action=url.pathname.slice('/api/pay/'.length)
  try{
    const enabled=env.OPCPAY_MODE==='live' && !!env.opcpay_api_key && !!env.DB
    if(action==='config' && request.method==='GET'){
      if(!enabled)return json({enabled:false})
      if(url.origin!==HOME)return json({enabled:true,canonical:HOME})
      return json(await display(env))
    }
    if(action==='readiness' && request.method==='GET'){
      ensure(url.origin===HOME && env.OPCPAY_MODE==='verify' && env.opcpay_api_key && env.DB,404,'offline')
      return json(await verify(env))
    }
    ensure(enabled,503,'offline')
    ensure(['session','prepare','start','check','unlock'].includes(action),404,'missing')
    ensure(request.method==='POST',405,'method')
    ensure(url.origin===HOME && request.headers.get('origin')===HOME,403,'origin')
    const input=await payload(request)
    ensure(input && !Array.isArray(input) && typeof input==='object',400,'format')
    if(action==='session')ensure(Object.keys(input).length===0,400,'format')
    else ensure(Object.keys(input).length===1 && typeof input.review==='string' && reviewPattern.test(input.review),400,'format')
    await limit(env.DB,request)
    const buyer=await guest(env.DB,request)
    if(action==='session')return buyer?json({ok:true}):await issueGuest(env.DB)
    // Verify the cookie made a round trip before even requesting a hosted payment link.
    ensure(buyer,401,'session')
    return json(await operate(action,input.review,buyer,env,sdk(env)))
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
