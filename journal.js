import {strokeName,handName,strokes} from './strokes.js?v=28'

const DB_NAME='rallylens-journal',STORE='entries',MAX_ENTRIES=100

// Pure progress summary comparing current shot against prior sessions of same stroke.
export function summarizeProgress(entries,current){
 const kind=current?.kind||'forehand'
 const prior=(entries||[]).filter(e=>e.kind===kind&&e.id!==current.id&&Number.isFinite(e.score))
  .sort((a,b)=>b.created-a.created)
 if(!prior.length)return null
 const prev=prior[0]
 const bestBefore=Math.max(...prior.map(e=>e.score))
 const allScores=[current.score,...prior.map(e=>e.score)]
 const avgScore=Math.round(allScores.reduce((s,n)=>s+n,0)/allScores.length)
 const sectionDeltas={}
 for(const s of current.sections||[]){
  const old=prev.sections?.find(o=>o.n===s.n)
  if(Number.isFinite(s.score)&&Number.isFinite(old?.score))sectionDeltas[s.n]=s.score-old.score
 }
 return {
  count:prior.length+1,
  previousScore:prev.score,
  delta:current.score-prev.score,
  bestBefore,
  isNewBest:current.score>bestBefore,
  avgScore,
  sectionDeltas
 }
}

// Compute SVG sparkline coordinates for chronological score trend visualization.
export function trendPoints(entries,kind='all',width=320,height=92){
 const list=(entries||[])
  .filter(e=>Number.isFinite(e.score)&&(kind==='all'||e.kind===kind))
  .sort((a,b)=>a.created-b.created)
  .slice(-16)
 if(!list.length)return {count:0,avg:0,best:0,latest:0,points:[],polyline:''}
 const scores=list.map(e=>e.score)
 const avg=Math.round(scores.reduce((s,n)=>s+n,0)/scores.length)
 const best=Math.max(...scores),latest=scores.at(-1)
 const lo=Math.max(0,Math.min(...scores)-8),hi=Math.min(100,Math.max(...scores)+6)
 const span=Math.max(12,hi-lo)
 const padX=16,padY=14,usableW=width-2*padX,usableH=height-2*padY
 const points=list.map((e,i)=>({
  id:e.id,score:e.score,kind:e.kind,created:e.created,
  x:list.length===1?width/2:Math.round((padX+(i/(list.length-1))*usableW)*10)/10,
  y:Math.round((padY+(1-(e.score-lo)/span)*usableH)*10)/10
 }))
 return {count:list.length,avg,best,latest,points,polyline:points.map(p=>p.x+','+p.y).join(' ')}
}

export function buildEntry({report,hand,stamp,thumb=null}){
 const kind=report.kind||'forehand'
 return {
  id:globalThis.crypto?.randomUUID?crypto.randomUUID():String(Date.now())+'-'+Math.random().toString(16).slice(2,8),
  created:Date.now(),kind,hand,stamp,
  score:report.score,valid:report.valid,badge:report.badge,highlight:report.highlight,
  top:{n:report.top.n,title:report.top.title,issue:report.top.issue,tip:report.top.tip,drill:report.top.drill},
  sections:report.sections.map(s=>({n:s.n,title:s.title,score:s.score,rank:s.rank,measure:s.measure})),
  metrics:(report.metrics||[]).map(m=>({key:m.key,label:m.label,value:m.value,tone:m.tone})),
  thumb
 }
}

async function openDb(){
 if(typeof indexedDB==='undefined')return null
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open(DB_NAME,1)
  req.onupgradeneeded=()=>{
   if(!req.result.objectStoreNames.contains(STORE))req.result.createObjectStore(STORE,{keyPath:'id'})
  }
  req.onsuccess=()=>resolve(req.result)
  req.onerror=req.onblocked=()=>reject(Error('journal-storage'))
 })
}

export async function listEntries(){
 try{
  const db=await openDb()
  if(!db)return []
  try{
   const rows=await new Promise((resolve,reject)=>{
    const tx=db.transaction(STORE,'readonly')
    const q=tx.objectStore(STORE).getAll()
    tx.oncomplete=()=>resolve(q.result||[])
    tx.onerror=tx.onabort=()=>reject(Error('journal-read'))
   })
   return rows.sort((a,b)=>b.created-a.created)
  }finally{db.close()}
 }catch{return []}
}

export async function saveEntry(entry){
 try{
  const db=await openDb()
  if(!db)return false
  try{
   await new Promise((resolve,reject)=>{
    const tx=db.transaction(STORE,'readwrite')
    const store=tx.objectStore(STORE)
    store.put(entry)
    const allReq=store.getAll()
    allReq.onsuccess=()=>{
     const all=(allReq.result||[]).sort((a,b)=>b.created-a.created)
     for(const old of all.slice(MAX_ENTRIES))store.delete(old.id)
    }
    tx.oncomplete=resolve
    tx.onerror=tx.onabort=()=>reject(Error('journal-write'))
   })
   return true
  }finally{db.close()}
 }catch{return false}
}

export async function deleteEntry(id){
 try{
  const db=await openDb()
  if(!db)return false
  try{
   await new Promise((resolve,reject)=>{
    const tx=db.transaction(STORE,'readwrite')
    tx.objectStore(STORE).delete(id)
    tx.oncomplete=resolve
    tx.onerror=tx.onabort=()=>reject(Error('journal-delete'))
   })
   return true
  }finally{db.close()}
 }catch{return false}
}

export async function makeThumb(frame){
 if(!frame)return null
 try{
  const c=document.createElement('canvas')
  const scale=Math.min(1,220/Math.max(frame.width,frame.height))
  c.width=Math.max(1,Math.round(frame.width*scale))
  c.height=Math.max(1,Math.round(frame.height*scale))
  c.getContext('2d',{alpha:false}).drawImage(frame,0,0,c.width,c.height)
  const blob=await new Promise(resolve=>c.toBlob(resolve,'image/jpeg',.76))
  c.width=0
  return blob
 }catch{return null}
}

let thumbUrls=[]
export function renderJournalSection(entries,{filter='all',onFilter,onOpen,onDelete}={}){
 const $=id=>document.getElementById(id)
 const section=$('journal'),tabs=$('journal-tabs'),chart=$('journal-chart'),stats=$('journal-stats'),list=$('journal-list')
 if(!section)return
 for(const u of thumbUrls)URL.revokeObjectURL(u)
 thumbUrls=[]
 if(!entries.length){section.hidden=true;return}
 section.hidden=false
 const presentKinds=['all',...Object.keys(strokes).filter(k=>entries.some(e=>e.kind===k))]
 const active=presentKinds.includes(filter)?filter:'all'
 tabs.replaceChildren()
 for(const k of presentKinds){
  const b=document.createElement('button')
  b.type='button'
  b.textContent=k==='all'?'全部':strokeName(k)
  b.setAttribute('aria-pressed',String(k===active))
  b.onclick=()=>onFilter?.(k)
  tabs.append(b)
 }
 const filtered=active==='all'?entries:entries.filter(e=>e.kind===active)
 const trend=trendPoints(entries,active,460,104)
 stats.replaceChildren()
 for(const [label,val] of [['已记录',trend.count+' 拍'],['平均分',trend.avg+' 分'],['最高分',trend.best+' 分']]){
  const item=document.createElement('div')
  const s=document.createElement('small'),b=document.createElement('strong')
  s.textContent=label;b.textContent=val
  item.append(s,b);stats.append(item)
 }
 chart.replaceChildren()
 if(trend.points.length>=2){
  const ns='http://www.w3.org/2000/svg'
  const svg=document.createElementNS(ns,'svg')
  svg.setAttribute('viewBox','0 0 460 104')
  svg.setAttribute('aria-label','评分变化趋势图')
  const area=document.createElementNS(ns,'polygon')
  const first=trend.points[0],last=trend.points.at(-1)
  area.setAttribute('points',trend.polyline+' '+last.x+',96 '+first.x+',96')
  area.setAttribute('fill','rgba(10,86,61,.11)')
  const line=document.createElementNS(ns,'polyline')
  line.setAttribute('points',trend.polyline)
  line.setAttribute('fill','none');line.setAttribute('stroke','#0a563d');line.setAttribute('stroke-width','3');line.setAttribute('stroke-linecap','round');line.setAttribute('stroke-linejoin','round')
  svg.append(area,line)
  for(const pt of trend.points){
   const dot=document.createElementNS(ns,'circle')
   dot.setAttribute('cx',String(pt.x));dot.setAttribute('cy',String(pt.y));dot.setAttribute('r','4.5')
   dot.setAttribute('fill',pt.score===trend.best?'#d4fb53':'#0a563d')
   dot.setAttribute('stroke','#081f19');dot.setAttribute('stroke-width','1.5')
   svg.append(dot)
  }
  chart.append(svg)
  chart.hidden=false
 }else chart.hidden=true

 list.replaceChildren()
 for(const item of filtered.slice(0,8)){
  const row=document.createElement('div'),main=document.createElement('button'),del=document.createElement('button')
  row.className='journal-row'
  main.type='button';main.className='journal-open'
  if(item.thumb instanceof Blob){
   const img=new Image(),u=URL.createObjectURL(item.thumb)
   thumbUrls.push(u);img.src=u;img.alt=''
   main.append(img)
  }
  const meta=document.createElement('div')
  const title=document.createElement('strong')
  title.textContent=handName(item.hand,item.kind)+' · '+item.score+' 分'
  const sub=document.createElement('small')
  const when=new Date(item.created).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})
  sub.textContent=when+' · '+item.badge+' · 练：'+item.top.title
  meta.append(title,sub)
  main.append(meta)
  main.onclick=()=>onOpen?.(item)
  del.type='button';del.className='journal-del';del.textContent='删除'
  del.onclick=()=>onDelete?.(item.id)
  row.append(main,del)
  list.append(row)
 }
}
