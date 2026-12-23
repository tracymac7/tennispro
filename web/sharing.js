// Never use the current location as share data. It can contain a payment return
// or an anchor for a report that only exists in this browser.
export const home='https://tennis.mistankite.com/'
export const pageShare=Object.freeze({title:'拍序 RallyLens · 网球动作分析',url:home})

export function supportsShare(nav,data){
 if(typeof nav.share!=='function')return false
 try{
  if(typeof nav.canShare==='function')return nav.canShare(data)===true
  return !data.files
 }catch{return false}
}
export function shareHelp({video,moments,inside,clean,native,mobile,webm}){
 const target=moments?'分享到朋友圈':'发送给朋友'
 if(!video){
  if(inside&&clean)return '点微信右上角「···」，选择「'+target+'」。也可以长按上方海报保存。'
  if(inside)return (moments?'长按保存海报，发到朋友圈。':'长按海报转发给好友。')+'也可以复制首页链接，在微信中打开，再点「···」选择「'+target+'」。'
  if(!mobile){
   return moments?'用手机微信扫描海报上的二维码，打开后点右上角「···」，选择「分享到朋友圈」。':'复制链接粘贴到微信聊天，或把海报发给好友。好友可扫码打开首页。'
  }
  const first=native?'在系统分享中选「'+(moments?'朋友圈':'微信')+'」。如果没有该选项，':''
  return first+(moments?'将链接发到微信文件传输助手，打开后点「···」选择「分享到朋友圈」。':'复制链接粘贴到微信聊天，或保存海报发给好友。')
 }
 if(webm)return '这条成片是 WebM 格式。可以作为文件发给微信好友。发朋友圈前请先转为 MP4 并保存到手机相册。'
 if(!mobile)return moments?'下载视频后，通过微信文件传输助手发到手机。保存到相册，再从微信「发现」的朋友圈发布。':'下载成片，拖入电脑微信的好友聊天窗口，确认发送。'
 const choose=moments?'打开微信「发现」里的朋友圈，点相机选择成片。':'在微信好友聊天中点「＋」选择成片。'
 const menu=native?'在系统分享中选「'+(moments?'朋友圈':'微信')+'」。若找不到，先保存到相册，再':'先下载视频并保存到相册，再'
 return (inside?'微信右上角只分享网页。':'')+menu+choose
}
export function setupSharing(checkout){
 const $=id=>document.getElementById(id)
 const sheet=$('share-sheet'),save=$('save-clip'),system=$('system-share')
 const chat=$('to-chat'),timeline=$('to-moments'),manual=$('copy-manual')
 const ua=navigator.userAgent||''
 const inside=/MicroMessenger/i.test(ua)&&!/wxwork/i.test(ua)
 const mobile=/Android|iPhone|iPod|iPad|Mobile/i.test(ua)||navigator.maxTouchPoints>1
 $('wechat-tip').hidden=!(inside&&mobile)
 let current=null,session=null
 const say=message=>{
  $('share-status').hidden=!message
  $('share-status').textContent=message
 }
 function reset(){
  session=null
  save.removeAttribute('href')
  save.removeAttribute('download')
  save.hidden=true
  system.hidden=true;system.disabled=false
  manual.hidden=true;manual.value=''
  $('clip-label').textContent=$('clip-file').textContent=''
  say('')
 }
 function present(moments){
  const s=session
  if(!s)return
  s.moments=moments
  chat.setAttribute('aria-pressed',String(!moments))
  timeline.setAttribute('aria-pressed',String(moments))
  manual.hidden=true
  say('')
  $('share-help').textContent=shareHelp({video:!!s.clip,moments,inside,mobile,
   clean:location.href===home,native:s.native,webm:s.clip?.blob.type.includes('webm')})
 }
 function open(clip){
  if(sheet.open)return
  reset()
  $('output').pause()
  let data=pageShare
  if(clip){
   // Construct a file only after the grant is checked, using the rendered
   // movie (never the uploaded source). Older WebViews may lack File.
   try{data={files:[new File([clip.blob],clip.download.name,{type:clip.blob.type})]}}
   catch{data=null}
   const ext=clip.blob.type.includes('mp4')?'MP4':'WebM'
   $('clip-label').textContent=clip.label
   $('clip-file').textContent=ext+' · '+(clip.blob.size/1048576).toFixed(1)+' MB · 含个人画面和分析'
   save.href=clip.download.href;save.download=clip.download.name
   save.textContent='下载 '+ext+' 视频'
   save.hidden=false
  }
  // A page shared via the WeChat menu stays in WeChat. The browser's
  // native sheet is useful for files and for links in other browsers.
  const native=!!data&&(!inside||!!clip)&&supportsShare(navigator,data)
  session={clip,data,native}
  $('share-title').textContent=clip?'分享分析视频':'分享拍序网页'
  $('page-preview').hidden=$('link-tools').hidden=!!clip
  $('clip-preview').hidden=!clip
  system.hidden=!native
  system.querySelector('span').textContent=clip?'用系统分享视频':'用系统分享网页'
  present(false)
  sheet.showModal()
 }
 function video(){
  const clip=current
  if(!clip)return
  const resume=()=>{if(current===clip&&checkout.allowed())open(clip)}
  if(checkout.allowed(resume))open(clip)
 }
 const valid=s=>s&&sheet.open&&(!s.clip||(current===s.clip&&checkout.allowed()))
 save.onclick=ev=>{
  if(!session?.clip||!valid(session)){ev.preventDefault();return}
  say(inside?'若微信未保存文件，请保留当前页面。切换浏览器不会带走成片。':
    mobile?'若视频在「文件」或「下载」里，请打开后选择保存到相册。':'下载后可通过电脑微信发送文件。')
 }
 system.onclick=async()=>{
  const s=session
  if(!s?.native||!valid(s)||system.disabled)return
  system.disabled=true;say('')
  try{
   // Keep the original click activation. Resolving means the system took
   // over, not that the user posted to a particular target.
   await navigator.share(s.data)
  }catch(e){
   if(session===s&&e.name!=='AbortError')say(s.clip?'无法打开系统分享，请下载视频后在微信里选择成片。':'无法打开系统分享，请复制链接或保存海报。')
  }finally{if(session===s)system.disabled=false}
 }
 $('copy-page').onclick=async()=>{
  const s=session
  if(!s||s.clip||!sheet.open)return
  try{
   await navigator.clipboard.writeText(home)
   if(session===s)say(s.moments?'链接已复制。用微信打开链接，再从右上角菜单发到朋友圈。':'链接已复制，粘贴到微信聊天即可。')
  }catch{
   if(session!==s)return
   manual.value=home;manual.hidden=false;manual.focus();manual.select()
   say('请长按或选中上面的链接，手动复制。')
  }
 }
 $('save-poster').onclick=()=>{if(mobile)say('若没有保存提示，请长按上方海报保存到相册。')}
 $('share-site').onclick=$('share-page').onclick=()=>open(null)
 $('share').onclick=$('share-quick').onclick=video
 chat.onclick=()=>present(false)
 timeline.onclick=()=>present(true)
 sheet.onclose=()=>{if(!sheet.open)reset()}
 return {
  attach(blob,download,label){current={blob,download,label}},
  clear(){current=null;if(sheet.open)sheet.close();reset()}
 }
}
