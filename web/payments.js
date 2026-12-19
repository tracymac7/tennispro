// Only the opaque review ID goes over the wire. Video and pose data stay on the device.
const $ = id=>document.getElementById(id)
const out=$('output'), modal=$('checkout'), link=$('pay-link'), action=$('pay-action'), check=$('pay-check')
const note=$('access-note'), qr=$('pay-code'), status=$('pay-status'), replay=$('replay')
const messages={
  device:'浏览器未保留购买凭据。请允许本站使用 Cookie，并返回原浏览器查询。',
  owner:'购买凭据不匹配，请回到发起付款的浏览器。不要重复付款。',
  storage:'本机无法暂存视频，请检查剩余空间或退出无痕模式。暂时未发起支付。',
  offline:'支付尚未开启，暂时无需付款。',
  plan:'支付宝套餐尚未匹配，暂时无法下单。',
  limit:'查询过于频繁，请稍后再试。',
  expired:'原付款入口已过期。如已付款请查询解锁，切勿重复付款。',
  link:'付款链接未通过验证，请稍后重试。',
  review:'核销未完成，请保留订单编号联系网站运营者，不要重复购买。',
  pending:'正在确认订单，请稍后查询，无需重新付款。',
  unavailable:'暂时无法确认支付结果，请保留本页并稍后重试。已付款请勿重复支付。'
}
let current=null,restore,epoch=0,timer,expiry
const timeout=ms=>typeof AbortSignal.timeout==='function'?AbortSignal.timeout(ms):undefined
const config=fetch('/api/pay/config',{cache:'no-store',signal:timeout(6000)})
  .then(r=>r.json()).catch(()=>({enabled:false}))
async function request(action,review){
  const response=await fetch('/api/pay/'+action,{
    method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(review?{review}:{}),signal:timeout(30000)
  })
  const body=await response.json()
  if(!response.ok)throw Error(body.error||'unavailable')
  return body
}

// Preserve the rendered clip when a mobile payment switches apps or reloads the page.
async function local(op,key){
  try{
    const db=await new Promise((resolve,reject)=>{
      const r=indexedDB.open('rallylens-purchases',1)
      r.onupgradeneeded=()=>r.result.createObjectStore('clips',{keyPath:'review'})
      r.onsuccess=()=>resolve(r.result)
      r.onerror=r.onblocked=()=>reject(Error('storage'))
    })
    try{
      return await new Promise((resolve,reject)=>{
        const tx=db.transaction('clips',op==='getAll'?'readonly':'readwrite')
        const store=tx.objectStore('clips')
        const q=key===undefined?store[op]():store[op](key)
        tx.oncomplete=()=>resolve(q.result)
        tx.onabort=tx.onerror=()=>reject(Error('storage'))
      })
    }finally{db.close()}
  }catch{throw Error('storage')}
}
async function historyList(){
  const list=$('recent-list')
  const all=await local('getAll').catch(()=>[])
  list.replaceChildren()
  for(const item of all.sort((a,b)=>b.created-a.created)){
    if(Date.now()-item.created>7*86400000){await local('delete',item.review).catch(()=>{});continue}
    const row=document.createElement('div'),open=document.createElement('button'),remove=document.createElement('button')
    open.textContent=new Date(item.created).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})+
      ' · '+(item.unlocked?'已解锁':'查订单')+' · '+item.report.top.title
    open.onclick=()=>restore(item)
    remove.textContent='移除'
    remove.onclick=async()=>{
      if(!confirm('移除本机保存的这条成片后，无法从云端找回。确认移除？')) return
      await local('delete',item.review)
      await historyList()
    }
    row.append(open,remove);list.append(row)
  }
  $('recent').hidden=!list.childElementCount
}
function update(){
  const locked=current?.locked
  out.loop=!locked
  note.hidden=!current?.paidMode
  note.textContent=locked?(current.seen?'首次观看已结束。解锁后可反复回看。':'首次观看免费 · 回放、下载和分享 ¥2.90'):'已解锁 · 可回放、下载和分享'
  replay.hidden=!locked || !current.seen
  replay.textContent='¥2.90 解锁回放'
  $('storage-tip').textContent=current?.saved?'本机暂存 7 天，请尽快下载。清除浏览器数据后无法恢复。':'离开网页前请保存，网站不会保留成片。'
  $('save').querySelector('span').textContent=locked?'¥2.90 解锁并下载':current?.saveText||'下载视频'
  if(locked) $('save').removeAttribute('href')
  else if(current) $('save').href=current.href
  $('save').tabIndex=0
  if(locked)$('save').setAttribute('role','button')
  else $('save').removeAttribute('role')
  $('save').onkeydown=event=>{
    if(current?.locked && ['Enter',' '].includes(event.key)){event.preventDefault();show()}
  }
}
function stopTimers(){clearTimeout(timer);clearTimeout(expiry)}
function hideCode(){
  link.hidden=qr.hidden=true;link.removeAttribute('href');qr.width=1
}
function button(title,fn){
  action.textContent=title;action.hidden=false;action.onclick=fn
}
function reference(value){
  $('pay-ref').hidden=!value
  $('pay-ref').textContent=value?'订单编号 '+value:''
}
function dismiss(){
  stopTimers();epoch++;if(modal.open)modal.close()
  hideCode();action.onclick=null;action.hidden=check.hidden=true
  if(current)current.busy=false
}
async function unlock(c){
  c.locked=false;c.saved=true;c.record.unlocked=true;update()
  stopTimers();hideCode();check.hidden=true;reference(c.record.reference)
  status.textContent='已解锁。请及时把视频保存到手机。'
  button('返回视频',()=>{dismiss();if(c.seen){out.currentTime=0;out.play().catch(()=>{})}})
  await local('put',c.record).catch(()=>{})
}
async function showCode(url,until,tag){
  link.href=url;link.hidden=false
  if(until){
    clearTimeout(expiry)
    expiry=setTimeout(()=>{if(tag===epoch){hideCode();status.textContent=messages.expired}},Math.min(until-Date.now(),2147483647))
  }
  try{
    const {encode}=await import('./pay-qr.mjs')
    if(tag!==epoch || link.hidden)return
    const {data}=encode(url,{border:4,ecc:'M'})
    const size=data.length,ctx=qr.getContext('2d')
    qr.width=qr.height=size*5
    ctx.fillStyle='white';ctx.fillRect(0,0,qr.width,qr.height);ctx.fillStyle='#071f1c'
    data.forEach((row,y)=>row.forEach((black,x)=>{if(black)ctx.fillRect(x*5,y*5,5,5)}))
    qr.hidden=false
  }catch{ /* The original hosted checkout link remains usable without a QR. */ }
}
async function submit(op){
  const c=current,tag=epoch
  if(!c?.locked || c.busy || !modal.open)return
  c.busy=true;clearTimeout(timer)
  action.disabled=check.disabled=true
  status.textContent=op==='start'?'正在准备支付宝订单…':'正在核对解锁状态…'
  try{
    if(!c.saved){
      await local('put',c.record)
      if(tag!==epoch)return
      c.saved=true;update()
    }
    if(tag!==epoch)return
    if(op==='start')await request('device')
    if(tag!==epoch)return
    const result=await request(op,c.record.review)
    if(tag!==epoch)return
    if(result.reference && !c.record.reference){
      c.record.reference=result.reference
      reference(result.reference)
      await local('put',c.record).catch(()=>{})
      if(tag!==epoch)return
    }
    action.hidden=check.hidden=true
    if(result.state==='unlocked')return await unlock(c)
    if(result.state==='ready'){
      hideCode()
      status.textContent='已确认 1 次可用权益，解锁本条后不再重复扣次。'
      button('使用 1 次解锁本条',()=>submit('unlock'))
    }else if(result.state==='pending'){
      hideCode();status.textContent=messages.pending
      button('重新核验这次解锁',()=>submit('unlock'))
    }else if(result.state==='waiting'){
      if(result.url) await showCode(result.url,result.expires,tag)
      if(tag!==epoch)return
      check.hidden=false
      status.textContent='请在支付宝完成付款，返回本页后查询。已付款请勿重复支付。'
      if(link.hidden)button('查看原支付入口',()=>submit('start'))
      if(c.rounds++<12)timer=setTimeout(()=>{if(tag===epoch && !document.hidden)submit('check')},15500)
    }else throw Error('pending')
  }catch(e){
    if(tag!==epoch)return
    status.textContent=messages[e.message]||messages.unavailable
    if(['plan','link','expired','review','owner','device'].includes(e.message))hideCode()
    if(e.message==='missing'){status.textContent='这条视频尚未创建订单，可继续购买。';button('准备支付宝订单',()=>submit('start'))}
    else if(!['owner','review','expired'].includes(e.message))button('重试',()=>submit(op))
    else action.hidden=true
    check.hidden=!c.saved || ['owner','review','device'].includes(e.message)
  }finally{if(tag===epoch){c.busy=false;action.disabled=check.disabled=false}}
}
function show(){
  const c=current
  if(!c?.locked || modal.open)return
  out.pause();epoch++;c.rounds=0
  hideCode();reference(c.record.reference)
  action.disabled=check.disabled=false;check.hidden=true
  status.textContent='本条首次观看免费。付款后可在本机反复回看。'
  button('支付宝解锁 ¥2.90',()=>submit('start'))
  modal.showModal()
  if(c.saved) submit('check')
}
export const checkout={
  init(onRestore){
    restore=onRestore
    config.then(async cfg=>{
      if(cfg.enabled && cfg.canonical){location.replace(cfg.canonical);return}
      $('payNotice').hidden=!cfg.enabled
      await historyList()
      if(new URLSearchParams(location.search).get('pay')==='return'){
        history.replaceState(null,'',location.pathname)
        $('payNotice').hidden=false
        $('payNotice').textContent='请在原浏览器打开本机解锁记录，核验购买结果。已付款请勿重复支付。'
        if(!$('recent').hidden)$('recent').scrollIntoView({block:'center'})
      }
    })
    $('pay-close').onclick=dismiss
    modal.oncancel=e=>{e.preventDefault();dismiss()}
    check.onclick=()=>submit('check')
    window.addEventListener('pageshow',()=>{if(modal.open && current?.saved && !check.hidden)submit('check')})
    document.addEventListener('visibilitychange',()=>{if(!document.hidden && modal.open && current?.saved && !check.hidden)submit('check')})
    $('save').onclick=e=>{if(current?.locked){e.preventDefault();show()}}
    replay.onclick=show
    out.addEventListener('ended',()=>{
      if(current?.locked){current.seen=true;update()}
    })
    out.addEventListener('play',()=>{
      if(current?.locked && current.seen){out.pause();show()}
    })
  },
  async attach(data,stored){
    const cfg=await config
    const paidMode=!data.demo && cfg.enabled===true && cfg.priceFen===290
    current={paidMode,locked:paidMode,seen:!!stored,saved:!!stored,
      href:$('save').href,saveText:$('save').querySelector('span').textContent,
      record:stored||{...data,review:paidMode?crypto.randomUUID().replaceAll('-',''):null,created:Date.now()}}
    update()
    if(stored && paidMode)show()
  },
  allowed(){if(current?.locked){show();return false}return true},
  chapter(){if(current?.locked && current.seen){show();return false}return true},
  history:historyList,
  clear(){dismiss();current=null;replay.hidden=note.hidden=true}
}
