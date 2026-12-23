import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {home,setupSharing,shareHelp,supportsShare} from '../web/sharing.js'

function setup({userAgent='Android Mobile',url=home,capability=()=>true,locked=false,fail}={}){
 const nodes=new Map(),sent=[],copied=[]
 const $=id=>{
  if(!nodes.has(id))nodes.set(id,{
   id,open:false,hidden:false,setAttribute(key,value){this[key]=value},removeAttribute(key){delete this[key]},
   querySelector(key){return $(id+' '+key)},showModal(){this.open=true},close(){this.open=false;this.onclose()},
   pause(){},focus(){this.focused=true},select(){this.selected=true}
  })
  return nodes.get(id)
 }
 globalThis.document={getElementById:$}
 globalThis.location=new URL(url)
 const nav={userAgent,canShare:capability,share:async p=>{sent.push(p);if(fail)throw fail},
  clipboard:{writeText:async text=>copied.push(text)}}
 Object.defineProperty(globalThis,'navigator',{value:nav,configurable:true})
 const pay={locked,calls:0,allowed(next){
  this.calls++
  if(!this.locked)return true
  this.next=next;return false
 }}
 const app=setupSharing(pay)
 const attach=(type='video/mp4')=>app.attach(new Blob(['rendered'],{type}),
  {href:'blob:local-rendered',name:'RallyLens.'+(type==='video/mp4'?'mp4':'webm')},'单手反拍动作报告')
 return {app,pay,attach,nav,$,sent,copied}
}

test('a share from the payment return page carries only the public, canonical link',async()=>{
 const {attach,$,pay,sent,copied}=setup({url:home+'?pay=return&review=private#report-panel',locked:true})
 attach()
 $('share-page').onclick()
 assert.equal($('share-sheet').open,true)
 assert.equal($('save-clip').href,undefined)
 assert.equal($('clip-preview').hidden,true)
 $('to-moments').onclick()
 await $('copy-page').onclick();await $('system-share').onclick()
 assert.deepEqual(copied,['https://tennis.mistankite.com/'])
 assert.deepEqual(sent,[{title:'拍序 RallyLens · 网球动作分析',url:home}])
 assert.equal(pay.calls,0)
})
test('a locked clip waits for confirmation and a second explicit click to share',async()=>{
 const {attach,$,pay,sent}=setup({locked:true})
 attach()
 $('share-quick').onclick()
 assert.equal($('share-sheet').open,false)
 assert.equal($('save-clip').href,undefined)
 await $('system-share').onclick();assert.equal(sent.length,0)
 pay.locked=false;pay.next()
 assert.equal($('share-sheet').open,true)
 assert.equal($('save-clip').href,'blob:local-rendered')
 assert.equal($('link-tools').hidden,true)
 assert.equal(sent.length,0)
 $('to-moments').onclick()
 assert.match($('share-help').textContent,/朋友圈/)
 await $('system-share').onclick()
 assert.deepEqual(Object.keys(sent[0]),['files'])
 assert.equal(sent[0].files[0].type,'video/mp4')
 assert.equal(await sent[0].files[0].text(),'rendered')
 $('share-sheet').close()
 assert.equal($('save-clip').href,undefined)
 assert.equal($('save-clip').download,undefined)
})
test('a new result or a reset invalidates a pending sharing continuation',async()=>{
 const {app,attach,$,pay,sent}=setup({locked:true})
 attach();$('share').onclick()
 const callback=pay.next
 app.clear();attach();pay.locked=false;callback()
 assert.equal($('share-sheet').open,false)
 $('share').onclick();app.clear()
 assert.equal($('save-clip').href,undefined)
 await $('system-share').onclick()
 assert.deepEqual(sent,[])
})
test('WeChat menu targets stay distinct, while sessions with URL parameters use a clean copy',async()=>{
 for(const url of [home,home+'?review=xyz']){
  const {$,sent}=setup({userAgent:'iPhone MicroMessenger/8',url})
  $('share-site').onclick()
  assert.equal($('system-share').hidden,true)
  assert.match($('share-help').textContent,/发送给朋友/)
  $('to-moments').onclick()
  assert.match($('share-help').textContent,/分享到朋友圈/)
  assert.equal($('share-help').textContent.includes('复制首页链接'),url!==home)
  await $('system-share').onclick();assert.deepEqual(sent,[])
 }
})
test('warn about local video storage before starting only in mobile WeChat',()=>{
 for(const [agent,hidden] of [['iPhone MicroMessenger/8',false],['Android Mobile',true],['Android MicroMessenger wxwork',true],['Desktop',true]]){
  assert.equal(setup({userAgent:agent}).$('wechat-tip').hidden,hidden)
 }
})
test('WeChat without file support still offers a real download and album instructions',async()=>{
 const {$,attach,sent}=setup({userAgent:'Android MicroMessenger/8',capability:()=>false})
 attach();$('share').onclick();$('to-moments').onclick()
 assert.equal($('system-share').hidden,true)
 assert.equal($('save-clip').download,'RallyLens.mp4')
 assert.match($('share-help').textContent,/相册/)
 await $('system-share').onclick();assert.deepEqual(sent,[])
})
test('blocked clipboard leaves a selected, safe link, including on desktop',async()=>{
 const {$,nav}=setup({userAgent:'Desktop',url:home+'?pay=return'})
 nav.clipboard=undefined
 $('share-site').onclick();$('to-moments').onclick()
 assert.match($('share-help').textContent,/二维码/)
 await $('copy-page').onclick()
 assert.equal($('copy-manual').selected,true);assert.equal($('copy-manual').value,home)
})
test('unsupported web share and WebM never promise that the video posted',()=>{
 assert.equal(supportsShare({},{}),false)
 assert.equal(supportsShare({share(){}},{files:[]}),false)
 assert.equal(supportsShare({share(){},canShare(){throw Error()}},{files:[]}),false)
 assert.match(shareHelp({video:true,webm:true}),/转为 MP4/)
})
test('cancel is quiet. An OS rejection offers download without reporting a successful post',async()=>{
 for(const code of ['AbortError','NotAllowedError']){
  const {$,attach}=setup({fail:new DOMException('',code)})
  attach();$('share').onclick()
  await $('system-share').onclick()
  assert.equal($('share-status').hidden,code==='AbortError')
  assert.equal($('system-share').disabled,false)
  assert.equal($('share-sheet').open,true)
 }
})
test('poster and social metadata reference only the public site',()=>{
 const h=readFileSync('web/index.html','utf8')
 assert.ok(h.includes('property="og:url" content="'+home+'"'))
 assert.ok(h.includes('property="og:image" content="'+home+'rallylens-wechat.jpg"'))
 assert.equal(readFileSync('web/rallylens-wechat.jpg').readUInt16BE(0),0xffd8)
})
