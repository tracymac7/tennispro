// Only the opaque review ID goes over the wire. Video and pose data stay on the device.
const $ = id=>document.getElementById(id)
const out=$('output'), modal=$('checkout'), link=$('pay-link'), action=$('pay-action'), check=$('pay-check')
const note=$('access-note'), qr=$('pay-code'), status=$('pay-status'), replay=$('replay')
const price=cfg=>'¥'+(cfg.priceFen/100).toFixed(2)
const quota=cfg=>cfg.units+(cfg.unit==='POINT'?' 积分':' 次')
const messages={
  session:'无法读取购买凭据。请允许本站使用 Cookie，返回原浏览器重试。已付款请勿重复购买。',
  owner:'此浏览器无法验证原订单。请回到付款时的浏览器，保留订单编号，不要重复付款。',
  storage:'本机无法暂存视频，请检查剩余空间或退出无痕模式。暂时未发起支付。',
  offline:'暂时无法连接支付宝，请稍后重试。已付款请勿重复支付。',
  plan:'支付宝套餐尚未匹配，暂时无法下单。',
  limit:'查询过于频繁，请稍后再试。',
  expired:'原付款入口已过期。如已付款请查询解锁，切勿重复付款。',
  link:'付款链接未通过验证，请稍后重试。',
  review:'核销未完成，请保留订单编号联系网站运营者，不要重复购买。',
  access:'暂时无法核实可用次数，请稍后重试。已付款请勿重复购买。',
  pending:'正在确认订单，请稍后查询，无需重新付款。',
  unavailable:'暂时无法确认支付结果，请保留本页并稍后重试。已付款请勿重复支付。'
}
let current=null,restore,epoch=0,timer,expiry
const timeout=ms=>typeof AbortSignal.timeout==='function'?AbortSignal.timeout(ms):undefined
// A missing or slow configuration is not an entitlement. Only an explicit
// free policy, the built-in example or a server-confirmed unlock exposes a download.
const lockedOffer=Object.freeze({enabled:true,priceFen:190,unit:'COUNT',units:1})
const free=Object.freeze({enabled:false})
async function configuration(){
  try{
    const response=await fetch('/api/pay/config',{cache:'no-store',signal:timeout(4000)})
    if(response.status===404 && ['localhost','127.0.0.1','[::1]'].includes(location.hostname))return free
    if(response.ok){
      const cfg=await response.json()
      if(cfg?.enabled===false && cfg.mode==='free')return free
      if(cfg?.canonical==='https://tennis.mistankite.com' && location.origin!==cfg.canonical){
        location.replace(cfg.canonical+location.search)
        return lockedOffer
      }
      if(cfg?.enabled===true && cfg.priceFen===lockedOffer.priceFen &&
        ((cfg.unit==='COUNT' && cfg.units===1) ||
         (cfg.unit==='POINT' && Number.isSafeInteger(cfg.units) && cfg.units>0)))return cfg
    }
  }catch{ /* The checkout can still contact the server when the user clicks. */ }
  return lockedOffer
}
function notice(cfg){
  $('payNotice').hidden=!cfg.enabled
  if(cfg.enabled)$('payNotice').textContent='首次观看免费 · '+price(cfg)+'/条解锁回放、下载和分享 · 免登录'
}
async function request(action,review){
  const response=await fetch('/api/pay/'+action,{
    method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(action==='session'?{}:{review}),signal:timeout(30000)
  })
  const body=await response.json()
  if(!response.ok)throw Object.assign(Error(body.error||'unavailable'),{status:response.status})
  return body
}
function temporary(e){
  return e instanceof TypeError || e.name==='TimeoutError' ||
    (e.message==='unavailable' && [502,503,504].includes(e.status))
}

// Serialize first use across tabs. The session token stays in an HttpOnly cookie.
// The subsequent request proves the cookie was accepted before checkout.
async function ensureGuest(){
  const open=async()=>{
    const session=await request('session')
    if(session.ok!==true)throw Error('session')
  }
  if(navigator.locks?.request)await navigator.locks.request('rallylens-guest',open)
  else await open()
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
  const locked=current?.locked, fee=locked?price(current.cfg):''
  out.loop=!locked
  note.hidden=!current?.paidMode
  note.textContent=locked?(current.seen?'首次观看已结束。解锁后可反复回看。':'首次观看免费 · 回放、下载和分享 '+fee):'已解锁 · 可回放、下载和分享'
  replay.hidden=!locked || !current.seen
  replay.textContent=fee+' 解锁回放'
  $('storage-tip').textContent=locked?'支持支付宝付款 · 无需登录，付款后请返回此浏览器。':
    current.saved?'本机暂存 7 天，请尽快下载。清除浏览器数据后无法恢复。':'离开网页前请保存，网站不会保留成片。'
  const save=$('save')
  save.querySelector('span').textContent=locked?fee+' 解锁并下载':current.download.label
  save.querySelector('use').setAttribute('href',locked?'#lock':'#download')
  save.tabIndex=0
  if(locked){
    save.removeAttribute('href');save.removeAttribute('download')
    save.setAttribute('role','button')
  }else{
    save.href=current.download.href;save.download=current.download.name
    save.removeAttribute('role')
  }
  $('share').textContent=locked?'解锁后分享':'保存或分享'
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
  status.textContent=op==='prepare'?'正在查询本机可用次数…':op==='start'?'正在获取支付宝付款入口…':'正在核对解锁状态…'
  try{
    if(!c.saved){
      await local('put',c.record)
      if(tag!==epoch)return
      c.saved=true;update()
    }
    if(tag!==epoch)return
    if(op==='prepare')await ensureGuest()
    if(tag!==epoch)return
    let result
    try{
      result=await request(op,c.record.review)
    }catch(e){
      // Only retry the initial entitlement lookup, never purchase or redemption.
      if(op!=='prepare' || !temporary(e))throw e
      if(tag!==epoch)return
      status.textContent='查询可用次数时连接中断，正在重试…'
      await new Promise(resolve=>setTimeout(resolve,650))
      if(tag!==epoch)return
      result=await request('prepare',c.record.review)
    }
    if(tag!==epoch)return
    if(result.reference && !c.record.reference){
      c.record.reference=result.reference
      reference(result.reference)
      await local('put',c.record).catch(()=>{})
      if(tag!==epoch)return
    }
    action.hidden=check.hidden=true
    if(result.state==='unlocked'){
      if(!result.reference || result.reference!==c.record.reference)throw Error('unavailable')
      return await unlock(c)
    }
    if(result.state==='ready'){
      hideCode()
      if(result.unit!==c.cfg.unit || result.units!==c.cfg.units || result.priceFen!==c.cfg.priceFen)throw Error('plan')
      status.textContent='可用额度充足。解锁这条视频将扣除 '+quota(result)+'，之后回看不再扣减。'
      button('使用 '+quota(result)+'解锁本条',()=>submit('unlock'))
    }else if(result.state==='pending'){
      hideCode();status.textContent=messages.pending
      button('重新核验这次解锁',()=>submit('unlock'))
    }else if(result.state==='insufficient'){
      hideCode()
      status.textContent='使用支付宝购买 '+quota(c.cfg)+'，付款后回到此浏览器解锁。'
      button('支付宝购买 '+price(c.cfg),()=>submit('start'))
    }else if(result.state==='waiting'){
      if(result.url) await showCode(result.url,result.expires,tag)
      if(tag!==epoch)return
      check.hidden=false
      status.textContent='请在支付宝完成付款，然后返回此浏览器查询。已付款请勿重复支付。'
      if(link.hidden)button('查看原支付入口',()=>submit('start'))
      if(c.rounds++<12)timer=setTimeout(()=>{if(tag===epoch && !document.hidden)submit('check')},15500)
    }else throw Error('pending')
  }catch(e){
    if(tag!==epoch)return
    status.textContent=op==='prepare' && (temporary(e) || !messages[e.message])?
      '暂时无法查询可用次数，请稍后重试。':messages[e.message]||messages.unavailable
    if(['plan','link','expired','review','owner','session','access'].includes(e.message))hideCode()
    if(e.message==='missing'){
      status.textContent='没有查到这条视频的解锁记录。已付款请保留订单编号，不要重复购买。'
      action.hidden=true
    }else if(e.message==='session'){
      if(!c.record.reference)button('重试',()=>submit('prepare'))
      else action.hidden=true
    }else if(!['owner','review','expired'].includes(e.message))button('重试',()=>submit(op))
    else action.hidden=true
    check.hidden=!c.record.reference || ['owner','review','missing','session'].includes(e.message)
  }finally{if(tag===epoch){c.busy=false;action.disabled=check.disabled=false}}
}
function show(){
  const c=current
  if(!c?.locked || modal.open)return
  out.pause();epoch++;c.rounds=0
  hideCode();reference(c.record.reference)
  action.disabled=check.disabled=false;check.hidden=true
  $('pay-amount').textContent=price(c.cfg)
  action.hidden=true
  modal.showModal()
  submit(c.record.reference?'check':'prepare')
}
export const checkout={
  init(onRestore){
    restore=onRestore
    configuration().then(async cfg=>{
      notice(cfg)
      const query=new URLSearchParams(location.search)
      await historyList()
      if(cfg.enabled && query.get('pay')==='return'){
        history.replaceState(null,'',location.pathname)
        const review=query.get('review')
        const row=/^[a-f0-9]{32}$/.test(review)?await local('get',review).catch(()=>null):null
        // The return URL can only identify a local clip. attach() rechecks the server.
        if(row && Date.now()-row.created<=7*86400000 && !current){await restore(row);return}
        $('payNotice').textContent='请在原浏览器打开本机解锁记录，核验购买结果。已付款请勿重复支付。'
        if(!$('recent').hidden)$('recent').scrollIntoView({block:'center'})
      }
    })
    $('pay-close').onclick=dismiss
    modal.oncancel=e=>{e.preventDefault();dismiss()}
    check.onclick=()=>submit('check')
    window.addEventListener('pageshow',()=>{if(modal.open && current?.saved && !check.hidden)submit('check')})
    document.addEventListener('visibilitychange',()=>{if(!document.hidden && modal.open && current?.saved && !check.hidden)submit('check')})
    $('save').onclick=e=>{if(!current || current.locked){e.preventDefault();show()}}
    replay.onclick=show
    out.addEventListener('ended',()=>{
      if(current?.locked){current.seen=true;update()}
    })
    out.addEventListener('play',()=>{
      if(current?.locked && current.seen){out.pause();show()}
    })
  },
  async attach(data,stored,download){
    const tag=epoch
    const cfg=data.demo===true?free:await configuration()
    if(tag!==epoch)return
    if(!data.demo)notice(cfg)
    const paidMode=cfg.enabled
    current={cfg,paidMode,locked:paidMode,seen:!!stored,saved:!!stored,download,
      record:stored||{...data,review:paidMode?crypto.randomUUID().replaceAll('-',''):null,created:Date.now()}}
    update()
    if(stored && paidMode)show()
  },
  allowed(){if(!current || current.locked){show();return false}return true},
  chapter(){if(current?.locked && current.seen){show();return false}return true},
  history:historyList,
  clear(){
    dismiss();current=null;replay.hidden=note.hidden=true
    $('save').removeAttribute('href');$('save').removeAttribute('download')
  }
}
