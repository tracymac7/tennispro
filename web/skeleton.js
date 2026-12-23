// A synthetic, right-handed teaching rig in metres (+Y up, +Z towards net).
// Motion is intentionally retimed for reading the sequence, never used for scoring.
export const lessonSeconds=8, contact=.625
const rad=Math.PI/180, up=[0,1,0]
const add=(a,b)=>a.map((x,i)=>x+b[i]), mul=(a,s)=>a.map(x=>x*s)
const sub=(a,b)=>add(a,mul(b,-1)), dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0)
const unit=a=>mul(a,1/(Math.hypot(...a)||1))
const along=(p,u,d)=>add(p,mul(u,d))
const side=a=>[Math.cos(a*rad),0,-Math.sin(a*rad)]
const ahead=a=>[Math.sin(a*rad),0,Math.cos(a*rad)]
function ease(t,a,b){
 const x=Math.max(0,Math.min(1,(t-a)/(b-a)))
 return x*x*(3-2*x)
}
// Shape-preserving cubic interpolation. Shared slopes keep the wrist moving
// continuously between preparation, the forward swing and the finish.
function path(keys){
 const slope=(i,k)=>(keys[i+1][k]-keys[i][k])/(keys[i+1][0]-keys[i][0])
 const tangent=(i,k)=>{
  if(!i||i===keys.length-1)return 0
  const a=slope(i-1,k),b=slope(i,k)
  return a*b>0?2*a*b/(a+b):0
 }
 return t=>{
  let i=0
  while(i<keys.length-2&&t>keys[i+1][0])i++
  const a=keys[i],b=keys[i+1],h=b[0]-a[0],x=(t-a[0])/h
  return a.map((v,k)=>v+(b[k]-v)*x*x*(3-2*x)+h*x*(1-x)*((1-x)*tangent(i,k)-x*tangent(i+1,k))).slice(1)
 }
}
function limb(root,target,pole,upper,lower){
 const v=sub(target,root),u=unit(v)
 const d=Math.min(upper+lower-.001,Math.max(Math.abs(upper-lower)+.001,Math.hypot(...v)))
 const length=(upper*upper-lower*lower+d*d)/(2*d)
 const bend=unit(along(pole,u,-dot(pole,u)))
 const joint=along(along(root,u,length),bend,Math.sqrt(Math.max(0,upper*upper-length*length)))
 return [root,joint,along(root,u,d)]
}
// t, wrist xyz, racket heading and elevation, non-dominant wrist xyz
const ready=[.105,1.05,.405,112,48,-.04,1.19,.53]
const hands=path([
 [0,...ready],[.16,.39,1.18,.16,48,68,.30,1.32,.39],
 [.30,.45,1.26,-.31,-55,54,.34,1.29,.65],
 [.40,.46,1.095,-.39,-66,20,.31,1.26,.65],
 [.49,.53,.92,-.225,-64,-14,.13,1.24,.57],
 [.555,.51,.947,.08,-45,-13,-.15,1.25,.47],
 [contact,.415,1.075,.435,0,1,-.37,1.22,.33],
 [.70,.11,1.335,.56,71,32,-.45,1.31,.24],
 [.78,-.31,1.54,.315,151,30,-.47,1.42,.255],
 [.83,-.37,1.54,.21,185,18,-.49,1.48,.195],
 [.92,-.17,1.32,.365,136,53,-.265,1.36,.455],[1,...ready]
])
const shift=path([[0,0,.851,0],[.31,.105,.755,-.051],[.4,.095,.758,-.042],
 [.625,-.018,.895,.035],[.78,-.078,.89,.092],[.9,-.059,.832,.049],[1,0,.851,0]])
export function poseAt(t){
 const pelvis=shift(t)
 const hip=40*ease(t,0,.26)-67*ease(t,.313,.64)+27*ease(t,.79,1)
 const shoulder=73*ease(t,0,.31)-133*ease(t,.392,.795)+60*ease(t,.827,1)
 const turn=ease(t,.39,.64)-ease(t,.79,1)
 const spine=unit([.055*Math.sin(shoulder*rad),1,.18-.08*turn])
 const chest=along(pelvis,spine,.504)
 const head=along(chest,unit([.10,1,.18]),.215)
 const [x,y,z,yaw,pitch,fx,fy,fz]=hands(t)
 const limbs=[1,-1].map(s=>{
  const hit=s===1
  const toeAngle=hit?31-56*turn:-12
  const toe=hit?[.424,0,.017]:[-.361,0,.255]
  const ankle=add(along(toe,ahead(toeAngle),-.148+(hit ? .02*turn:0)),[0,.081+(hit ? .084*turn:0),0])
  const leg=limb(along(pelvis,side(hip),s*.147),ankle,ahead(toeAngle),.447,.432)
  const arm=limb(along(chest,side(shoulder),s*.202),hit?[x,y,z]:[fx,fy,fz],[s*.43,-1,-.48],.316,.289)
  return {arm,leg,toe}
 })
 const axis=add(mul(side(-yaw),Math.cos(pitch*rad)),mul(up,Math.sin(pitch*rad)))
 const cross=add(mul(side(-yaw),-Math.sin(pitch*rad)),mul(up,Math.cos(pitch*rad)))
 const sweet=along(limbs[0].arm[2],axis,.458)
 return {pelvis,hip,chest,shoulder,head,limbs,axis,cross,sweet}
}
// Cache the short trail only. Sample the actual racket and ball at the exact
// animation time, including every seek and the impact instant.
const trail=[]
function trailAt(t){
 const i=Math.round(t*500)
 return trail[i]??=poseAt(i/500).sweet
}
const strike=poseAt(contact).sweet
export function ballAt(t){
 const d=t-contact
 return add(strike,[d*-.87,d<0?-2.2*d-3*d*d:3.3*d-7*d*d,Math.abs(d)*(d<0?9:12)])
}

const lessons={
 15:[[0,.31,'屈膝蓄力','来球时屈髋屈膝，先把重心降下来。'],[.4,.55,'蹬地前挥','前挥时腿逐渐伸展，带动身体向前上方走。'],[.65,.88,'回到准备','收拍后膝盖放松，准备下一次移动。']],
 22:[[0,.30,'侧身引拍','非持拍手向前伸，带着肩膀一起侧转。'],[.32,.465,'转髋带肩','看蓝线先转回，橙线紧跟着转向来球。'],[.565,contact,'送拍随挥','胸口继续转动，让手臂顺势向前送拍。']],
 27:[[0,.44,'留出空间','提前站好，让挥拍一侧留出空间。'],[.525,contact,'身前触球','看橙色持拍臂，肘部自然弯曲，手腕远离腰侧。'],[.68,.715,'向前延伸','让拍头穿过触球位置，再顺势收拍。']],
 39:[[0,.54,'稳定支撑','双脚分开，前挥时让重心平稳转移。'],[.64,.785,'随挥收拍','手臂自然收向另一侧，非持拍手迎向拍颈。'],[.842,.97,'平衡回位','双手回到身前，膝盖放松，准备移动。']]
}
// Each finding points to a specific moment in the same reference motion.
const emphasis={
 high:[0,'看蓝色髋线下降，双膝弯曲，躯干保持稳定。'],
 flat:[1,'对照蓝线的高度，送拍时让膝盖逐渐展开。'],
 early:[1,'髋部开始转回时膝盖仍弯曲，随后再伸展。'],
 late:[1,'球到拍面前，橙色肩线已经跟着髋部转回。'],
 small:[1,'蓝色髋线先转回，橙色肩线跟上，带动手臂。'],
 pause:[2,'从转体到触球，橙色肩线持续转动。'],
 crowded:[1,'看手肘和腰之间的空隙，让手臂从身侧通过。'],
 short:[1,'手向身前迎球，肩到手腕拉开，肘部不锁死。'],
 low:[1,'看蓝色手腕抬起，主动迎向拍颈。'],
 off:[2,'双脚接住重心，上身回到两脚之间。'],
 tilt:[2,'看肩部回到髋部上方，保持上身稳定。']
}
export function lessonFor(s){
 const steps=lessons[s.n]
 if(!steps)return null
 const [focus=1,tip]=emphasis[s.lessonKey]||[]
 const legend={15:['双膝','髋部'],22:['肩线','髋线'],27:['持拍臂','腰侧'],39:['双脚','非持拍手']}
 return {focus,legend:legend[s.n],steps:steps.map(([start,at,name,hint],i)=>({start,at,name,hint:i===focus&&tip?tip:hint}))}
}
export function stepAt(lesson,t){
 return t>=lesson.steps[2].start?2:t>=lesson.steps[1].start?1:0
}

export const orange='#ffab57',blue='#52e2fa',lime='#d6fa59'
const bone='#e7f5ee',shade='#a5c9be',dark='#092a26'
const mean=(a,b)=>mul(add(a,b),.5)
// Orthographic view. Only the court and rig are mirrored, never the legend.
export function drawSwing(c,n,hand,t,overhead=false){
 const {limbs:[r,l],chest,pelvis,head,axis,cross,sweet,hip,shoulder}=poseAt(t)
 const yaw=(overhead?-28:n===27?22:n===39?12:n===15?45:-12)*rad
 const pitch=(overhead?54:n===22?21:n===15?12:14)*rad
 const scale=overhead?235:240
 const project=([x,y,z])=>{
  const d=x*Math.sin(yaw)-z*Math.cos(yaw)
  return [444+scale*(x*Math.cos(yaw)+z*Math.sin(yaw)),312+scale*((.914-y)*Math.cos(pitch)+d*Math.sin(pitch)),d*Math.cos(pitch)+y*Math.sin(pitch)]
 }
 c.save()
 c.beginPath();c.rect(0,0,900,600);c.clip()
 const bg=c.createLinearGradient(0,0,0,600)
 bg.addColorStop(0,'#082725');bg.addColorStop(1,'#155744')
 c.fillStyle=bg;c.fillRect(0,0,900,600)
 c.lineCap=c.lineJoin='round'
 if(hand==='left'){c.translate(900,0);c.scale(-1,1)}
 function line(a,b,width,color){
  c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(a[0],a[1]);c.lineTo(b[0],b[1]);c.stroke()
 }
 function dotAt(a,r,color){
  c.fillStyle=color;c.beginPath();c.arc(a[0],a[1],r,0,Math.PI*2);c.fill()
 }
 function oval(a,x,y,color){
  c.fillStyle=color;c.beginPath();c.ellipse(a[0],a[1],x,y,0,0,Math.PI*2);c.fill()
 }
 const rail=(a,b,w=2,col='#c2ffda17')=>line(project(a),project(b),w,col)
 for(let i=-12;i<=12;i++){
  rail([i,0,-10],[i,0,10])
  rail([-10,0,i],[10,0,i])
 }
 rail([-10,0,-.65],[10,0,-.65],5,'#c2ffda47')
 rail([-1.31,0,-.65],[-1.31,0,12],5,'#c2ffda47')
 const ground=project([pelvis[0],0,pelvis[2]])
 oval(ground,143,overhead?60:21,'#001c1845')
 if(n===39){
  c.setLineDash([8,9]);line(project(chest),ground,3,lime);c.setLineDash([])
  rail(r.toe,l.toe,4,'#ffab5780')
 }
 if(n===15){
  const p=project(pelvis)
  c.setLineDash([9,9]);line([169,p[1]],[687,p[1]],3,'#52e2fa96');c.setLineDash([])
 }
 const queue=[]
 function rod(a,b,width,color,above=0){
  const A=project(a),B=project(b)
  queue.push([(A[2]+B[2])/2+above,()=>{
   line(A,B,width+5,dark);line(A,B,width,color)
   line([A[0]-2,A[1]-2],[B[0]-2,B[1]-2],width*.29,'#ffffff50')
  }])
 }
 function joint(p,color,radius=10,above=.035){
  const a=project(p)
  queue.push([a[2]+above,()=>{
   dotAt(a,radius+3,dark);dotAt(a,radius,color)
   dotAt([a[0]-2,a[1]-2],radius*.55,'#ffffff80')
  }])
 }
 // Split long segments so the nearer arm can pass in front of the chest.
 function chain([a,b,d],color,accent){
  rod(a,b,15,color);rod(b,d,12,color)
  joint(b,accent,12,.085);joint(d,color)
 }
 for(const part of [r,l]){
  const {leg,arm,toe}=part
  const far=part===l
  const foot=leg[2],shoe=n===39?orange:bone
  const shadow=project(toe)
  oval(shadow,33,overhead?16:8,'#00161280')
  rod(along(foot,up,-.038),along(toe,up,.03),19,shoe)
  rod(foot,along(foot,up,-.038),13,shoe)
  const legColor=far?shade:bone
  chain(leg,legColor,legColor)
  const armColor=n===27&&!far?orange:n===39&&far?blue:far?shade:bone
  chain(arm,armColor,armColor)
 }
 const hipColor=n===39?shade:blue,shoulderColor=n===22?orange:bone
 const mid=mean(chest,pelvis)
 rod(pelvis,mid,15,shade);rod(mid,chest,18,bone)
 for(const s of [1,-1]){
  rod(along(pelvis,side(hip),s*.107),along(mid,side((hip+shoulder)/2),s*.095),5,'#86b9ab')
  rod(along(mid,side((hip+shoulder)/2),s*.095),along(chest,side(shoulder),s*.17),6,'#86b9ab')
 }
 rod(r.leg[0],l.leg[0],17,hipColor,.075);rod(r.arm[0],l.arm[0],17,shoulderColor,.075)
 for(const {leg,arm} of [r,l]){
  joint(leg[0],hipColor,12,.13);joint(arm[0],shoulderColor,12,.13)
 }
 rod(chest,head,14,shade)
 const skull=project(head)
 queue.push([skull[2]+.04,()=>{
  oval(skull,27,31,dark);oval(skull,24,28,bone)
  const face=project(along(head,ahead(26*(ease(t,0,.26)-ease(t,.69,1))),.118))
  line([skull[0],skull[1]-4],[face[0],face[1]-4],8,'#83b6a3')
 }])
 // The ball and the racket use the same contact point. Fade a short history
 // of the sweet spot to show the swing path without obscuring the joints.
 if(t>.37&&t<.87){
  let prev=null
  for(let i=0;i<=19;i++){
   const time=t-(19-i)*.008
   const point=project(i===19?sweet:trailAt(time))
   if(prev&&time>.37)line(prev,point,3+i*.27,'rgba(212,251,83,'+(i/26*(1-ease(t,.75,.87)))+')')
   prev=point
  }
 }
 const grip=r.arm[2]
 rod(grip,along(grip,axis,.168),12,'#91baa9')
 const bed=(a,b)=>project(along(along(sweet,axis,.17*a),cross,.126*b))
 queue.push([project(sweet)[2]+.021,()=>{
  for(const s of [-1,1])line(project(along(grip,axis,.15)),bed(-.86,.51*s),6,lime)
  c.beginPath()
  for(let i=0;i<=40;i++){
   const a=i*Math.PI/20,p=bed(Math.cos(a),Math.sin(a))
   if(i)c.lineTo(p[0],p[1]);else c.moveTo(p[0],p[1])
  }
  c.closePath();c.fillStyle='#0a392fcb';c.fill();c.lineWidth=7;c.strokeStyle=lime;c.stroke()
  for(let j=-3;j<=3;j++){
   const a=j/4,b=Math.sqrt(1-a*a)
   line(bed(a,b),bed(a,-b),1.4,'#d4fb5390')
   line(bed(b,a),bed(-b,a),1.4,'#d4fb5390')
  }
 }])
 queue.sort((a,b)=>a[0]-b[0]).forEach(([,paint])=>paint())
 // Draw the two highlighted knee centres above their connected bones.
 if(n===15)for(const {leg} of [l,r]){
  const knee=project(leg[1])
  dotAt(knee,16,dark);dotAt(knee,12,orange);dotAt(knee,5,'#ffe3bd')
 }
 if(n===39)for(const {toe} of [l,r]){
  const foot=project(along(toe,up,.03))
  oval(foot,16,9,orange)
 }
 const ball=project(ballAt(t))
 const flash=1-Math.min(1,Math.abs(t-contact)/.055)
 if(flash){
  c.strokeStyle='rgba(230,255,130,'+flash+')';c.lineWidth=4
  c.beginPath();c.arc(ball[0],ball[1],21+(1-flash)*22,0,Math.PI*2);c.stroke()
 }
 dotAt(ball,14,dark);dotAt(ball,11,lime);dotAt([ball[0]-3,ball[1]-3],4,'#fff9bc')
 c.restore()
}

// Top-down inset keeps transverse rotation legible when either axis is foreshortened.
export function rotationInset(c,t,hand){
 const {shoulder,hip}=poseAt(t)
 c.save()
 c.translate(hand==='left'?766:134,310)
 c.fillStyle='#082823db'
 c.beginPath();c.arc(0,0,102,0,Math.PI*2);c.fill()
 c.strokeStyle='#77ac99';c.lineWidth=2;c.stroke()
 c.strokeStyle='#365f54';c.setLineDash([6,6])
 c.beginPath();c.moveTo(-90,0);c.lineTo(90,0);c.moveTo(0,-90);c.lineTo(0,90);c.stroke()
 c.setLineDash([]);c.lineCap='round'
 for(const [deg,size,color] of [[shoulder,78,orange],[hip,49,blue]]){
  c.save();c.rotate((hand==='left'?-1:1)*deg*rad)
  c.strokeStyle=color;c.lineWidth=12;c.beginPath();c.moveTo(-size,0);c.lineTo(size,0);c.stroke()
  for(const k of [-size,size]){
   c.fillStyle=color;c.beginPath();c.arc(k,0,10,0,Math.PI*2);c.fill()
  }
  c.restore()
 }
 c.fillStyle='#deeee9';c.font='500 29px "PingFang SC","Microsoft Yahei",sans-serif'
 c.textAlign='center';c.textBaseline='middle';c.fillText('髋肩俯视',0,134)
 c.restore()
}
