// The merchant approved a single video at CNY 1.90. Only a matching real SKU can be sold.
// Public price policy is independent of provider availability. It does not authorize a payment.
export function unlockPolicy(env){
  const points=Number(env.OPCPAY_POINTS_PER_VIDEO)
  return {enabled:true,priceFen:190,unit:env.OPCPAY_POINTS_PER_VIDEO?'POINT':'COUNT',
    units:Number.isSafeInteger(points) && points>0?points:1}
}
const flags=['entitlement_query','purchase_entry','consumption','purchase_request_query','transaction_query']
export function matches(o,unit,units){
  return !!o && typeof o.sku_id==='string' && !!o.sku_id.trim() &&
    o.billing_mode==='QUANTITY' && (!o.entitlement_rule || o.entitlement_rule==='QUOTA') &&
    o.currency==='CNY' && /^1\.90?$/.test(String(o.price)) &&
    o.quota_unit===unit && o.quota_amount===units
}
export async function inspect(client,env){
  const [caps,product]=await Promise.all([client.capabilities(),client.product()])
  const features=Object.fromEntries(flags.map(k=>[k,caps.capabilities?.[k]===true]))
  const options=Array.isArray(product.charging_options)?product.charging_options:[]
  const pointMode=!!env.OPCPAY_POINTS_PER_VIDEO
  const unit=pointMode?'POINT':'COUNT'
  const units=pointMode?Number(env.OPCPAY_POINTS_PER_VIDEO):1
  const found=options.filter(o=>matches(o,unit,units) && (!env.OPCPAY_SKU_ID || env.OPCPAY_SKU_ID===o.sku_id))
  const ready=caps.provider_configured===true && features.entitlement_query && features.purchase_entry && features.consumption &&
    product.capability_status==='ENABLED' && product.billing_mode==='QUANTITY' && (!product.quota_unit || product.quota_unit===unit) &&
    Number.isSafeInteger(units) && units>0 && (!pointMode || !!env.OPCPAY_SKU_ID) && found.length===1
  const plan=ready?{sku:found[0].sku_id,priceFen:Math.round(Number(found[0].price)*100),unit,units,
    version:found[0].price_version==null?null:String(found[0].price_version)}:null
  return {ready,features,plan,product,options,provider:caps.provider_configured===true}
}
