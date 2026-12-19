// Single-person MoveNet fallback for devices without a WebGL texture context.
const base=new URL('./engine/move/',import.meta.url).href
const script=src=>new Promise((ok,fail)=>{
 const tag=document.createElement('script')
 tag.src=base+src;tag.onload=ok;tag.onerror=fail;document.head.appendChild(tag)
})
export async function cpuEngine(){
 if(!window.tf)await script('tf.min.js')
 const tf=window.tf
 try{
  if(!tf.wasm)await script('tf-backend-wasm.min.js')
  tf.wasm.setWasmPaths(base)
  tf.env().set('WASM_HAS_MULTITHREAD_SUPPORT',false)
  if(!(await tf.setBackend('wasm')))await tf.setBackend('cpu')
 }catch{await tf.setBackend('cpu')}
 await tf.ready()
 const graph=await tf.loadGraphModel(base+'model.json')
 const frame=document.createElement('canvas')
 frame.width=frame.height=192
 const ctx=frame.getContext('2d',{willReadFrequently:true,alpha:false})
 function detect(c,x,y,s){
  const dx=x-s/2,dy=y-s/2
  ctx.fillStyle='black';ctx.fillRect(0,0,192,192)
  ctx.drawImage(c,-dx*192/s,-dy*192/s,c.width*192/s,c.height*192/s)
  const res=tf.tidy(()=>graph.execute(tf.browser.fromPixels(frame).expandDims(0)).dataSync())
  const p=Array.from({length:33},()=>[0,0,0])
  const ids=[0,2,5,7,8,11,12,13,14,15,16,23,24,25,26,27,28]
  for(let j=0;j<17;j++){
   const score=res[j*3+2]
   p[ids[j]]=[dx+res[j*3+1]*s,dy+res[j*3]*s+0,score>.29?Math.max(.5,score):score]
  }
  return p
 }
 return {single:true,infer(c,point){
  let p
  if(point)p=detect(c,point[0]*c.width,point[1]*c.height,c.height*1.14)
  else p=detect(c,c.width/2,c.height/2,Math.max(c.width,c.height))
  if([11,12,23,24].filter(k=>p[k][2]>.25).length>=3){
   const x=(p[11][0]+p[12][0]+p[23][0]+p[24][0])/4
   const y=(p[11][1]+p[12][1]+p[23][1]+p[24][1])/4
   const size=Math.max((p[23][1]+p[24][1]-p[11][1]-p[12][1])*.5,c.height*.065)
   const q=detect(c,x,y+size*.37,6.1*size)
   if([11,12,23,24].every(k=>q[k][2]>.47))p=q
  }
  return [p]
 }}
}
