// Only the server-served HTML opts in. Loading dist/ from a static host never sends videos.
export const enabled=document.documentElement.dataset.coach==='enabled'
const $=id=>document.getElementById(id)

export function setup(){
  if(!enabled)return
  $('coach').hidden=false
  $('privacy-text').content.querySelector('h2').textContent='两种分析方式'
  $('privacy-text').content.querySelector('p').textContent='本机分析在浏览器里完成。选择 Codex 复盘并确认后，原片会传到运行此站的服务端。服务端只将选手裁剪画面、职业参照和动作数据发给 OpenAI。请确认有权处理视频中的人物。'
  $('privacy-text').content.querySelectorAll('p')[1].textContent='服务端在处理结束时清除原片。成片取回后立即请求清除，未取回的成片约十分钟后清理。正在处理的任务会在当前步骤完成后响应取消，已发生的模型调用可能计入额度。模型服务的数据处理另受所用账户设置约束。'
  $('privacy-note').textContent='默认本机处理，可另选服务端复盘'
  $('coach-choice').onchange=()=>{
    const use=$('coach-choice').checked
    $('coach-detail').hidden=!use
    $('consent').checked=false
    $('make').textContent=use?'生成 Codex 复盘':'生成分析视频'
    $('spec').textContent=use?'50 秒 · MP4 · 服务端合成':'约 40 秒 · 竖屏静音 · 原片仅在本机处理'
  }
}

export function resetCoach(){
  if(!enabled)return
  $('coach-choice').checked=false
  $('coach-choice').onchange()
}

async function request(path,options){
  const res=await fetch(path,{cache:'no-store',...options})
  if(!res.ok){
    const err=await res.json().catch(()=>({}))
    throw Error(typeof err.detail==='string'?err.detail:'服务端暂时不可用，可切回本机分析。')
  }
  return res
}

export async function serverMovie({file,demo,hand,time,point,signal,announce,check}){
  if(!$('consent').checked)throw Error('请先确认将视频发给服务端，或取消勾选 Codex 复盘，使用本机分析。')
  if(!demo&&(!file||file.size>100*1024**2))throw Error('服务端仅支持 100 MB 以内的短视频。')
  const query=new URLSearchParams({contact:String(time),hand,demo:String(demo)})
  if(point){query.set('x',String(point[0]));query.set('y',String(point[1]))}
  announce(demo?'正在准备示例':'正在上传视频',2,'请保持网页打开。')
  const {job}=await (await request('/api/reviews?'+query,{
    method:'POST',signal,body:demo?null:file,
    headers:{'Content-Type':'application/octet-stream','X-Rally-Consent':'send-frames-v1'}
  })).json()
  if(typeof job!=='string'||!job)throw Error('服务端没有返回有效任务。')
  const headers={'X-Job':job}
  try{
    const stop=Date.now()+600000
    while(Date.now()<stop){
      check()
      const state=await (await request('/api/review',{headers,signal})).json()
      if(state.status==='failed')throw Error(state.message)
      if(state.status==='ready'){
        const movie=await request('/api/review/movie',{headers,signal})
        if(!movie.headers.get('content-type')?.startsWith('video/mp4'))throw Error('成片格式异常。')
        return {blob:await movie.blob(),report:state.report}
      }
      announce(state.message,Math.max(4,state.percent),'服务端正在处理，请保持网页打开。')
      await new Promise(resolve=>setTimeout(resolve,1200))
    }
    throw Error('处理超时，请稍后重试。')
  }finally{
    fetch('/api/review',{method:'DELETE',headers,keepalive:true}).catch(()=>{})
  }
}
