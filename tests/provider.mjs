// All workerd outbound requests in this test route to this local mock.
export default {
  async fetch(request){
    const path=new URL(request.url).pathname
    if(request.method!=='GET' || !request.headers.has('Authorization'))return new Response(null,{status:400})
    if(request.headers.get('Authorization')==='Bearer redirect-test' && path.endsWith('/capabilities')){
      return Response.redirect('https://example.invalid/target',302)
    }
    if(path.endsWith('/capabilities') || path==='/target')return Response.json({provider_configured:true,
      capabilities:{purchase_entry:true,consumption:true,entitlement_query:true}})
    if(path.endsWith('/product'))return Response.json({capability_status:'ENABLED',billing_mode:'QUANTITY',
      charging_options:[{sku_id:'local',billing_mode:'QUANTITY',currency:'CNY',price:'1.90',quota_unit:'COUNT',quota_amount:1}]})
    return new Response(null,{status:404})
  }
}
