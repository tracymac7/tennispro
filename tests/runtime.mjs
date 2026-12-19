import worker from './app.mjs'
export default {
  async test(){
    const req=new Request('https://tennis.mistankite.com/api/pay/readiness')
    const env={DB:{},OPCPAY_MODE:'verify',opcpay_api_key:crypto.randomUUID()}
    const result=await (await worker.fetch(req,env)).json()
    if(!result.ready || result.priceFen!==290 || result.charging!==false)throw Error('Worker SDK read-only check failed')
    const redirect=await (await worker.fetch(req,{...env,opcpay_api_key:'redirect-test'})).json()
    if(redirect.ready || !redirect.issue)throw Error('Unexpected redirect accepted')
  }
}
