import worker from './app.mjs'
export default {
  async test(){
    const req=new Request('https://tennis.mistankite.com/api/pay/readiness')
    const env={DB:{},OPCPAY_MODE:'verify',opcpay_api_key:crypto.randomUUID()}
    const result=await (await worker.fetch(req,env)).json()
    if(!result.ready || result.priceFen!==190 || result.charging!==false)throw Error('Worker SDK read-only check failed')
    const config=new Request('https://tennis.mistankite.com/api/pay/config')
    const offer=await (await worker.fetch(config,{...env,OPCPAY_MODE:'live'})).json()
    if(!offer.enabled || offer.priceFen!==190 || offer.unit!=='COUNT' || offer.units!==1)throw Error('Invalid live pricing')
    const redirect=await (await worker.fetch(req,{...env,opcpay_api_key:'redirect-test'})).json()
    if(redirect.ready || !redirect.issue)throw Error('Unexpected redirect accepted')
  }
}
