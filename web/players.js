// Videos have 7 × 7 real frames with the nearest visible contact at index 27.
// Photos have four independent shots in a 2 × 2 grid, one per report section.
export const phaseFrames=[15,22,27,39]
export const roster=['djokovic','alcaraz','sharapova','federer','nadal','sinner','lina','serena','rola']
export const players={
 djokovic:{
  name:'德约科维奇',hand:'right',atlas:'assets/djokovic.webp',
  video:{file:'assets/djokovic',contact:31,fps:30},credit:'2012 US Open Djokovic point · JC · CC BY-SA 2.0',
  notes:{
   15:[[[168,241],[184,275],[171,294]]],
   22:[[[135,158],[195,153]],[[154,210],[183,209]]],
   27:[[[178,142],[197,160],[220,170]]],
   39:[[[128,132],[134,185]],[[88,262],[154,259]]]
  },
  reference:[
   '德约科维奇分开双脚，屈膝接住重心，挥拍时身体逐渐升高。',
   '德约科维奇用非持拍臂指向来球，胸口转向前方时拍头还在身后。',
   '德约科维奇把球拍送到身体侧前方，持拍肘和腰之间留着空隙。',
   '德约科维奇挥拍后抬起一条腿，随后落脚，双脚重新分开。'
  ]
 },
 alcaraz:{
  name:'阿尔卡拉斯',hand:'right',atlas:'assets/alcaraz.webp',
  video:{file:'assets/alcaraz',contact:31,fps:30},credit:'Alcaraz vs. Wu · US Open 2026 #55 · Oleg Yunakov · CC BY-SA 4.0',
  notes:{
   15:[[[241,210],[210,242],[232,280]]],
   22:[[[214,150],[232,146]],[[223,205],[248,204]]],
   27:[[[192,149],[168,156],[126,143]]],
   39:[[[209,184],[211,237]],[[174,298],[274,300]]]
  },
  reference:[
   '阿尔卡拉斯在裁判椅旁移出后仍保持屈膝，注意前挥前的最后一步。',
   '阿尔卡拉斯先把肩转向侧面，前挥时非持拍臂向胸前收拢。',
   '阿尔卡拉斯在身体外侧迎球，持拍臂有向前伸展的空间。',
   '阿尔卡拉斯把拍子带到肩侧，跨步支撑身体，接着向场内移动。'
  ]
 },
 federer:{
  name:'费德勒',hand:'right',atlas:'assets/federer.webp',
  photos:['Schulerst · CC BY-SA 4.0','Christian Mesiano · CC BY-SA 2.0','Carine06 · CC BY-SA 2.0','Alexisrael · CC BY-SA 3.0'],
  reference:[
   '费德勒准备时双脚比肩宽，膝盖微屈，双手把拍子放在身前。',
   '费德勒侧身时伸出非持拍臂。对照你的肩线，看引拍时胸口是否也转向侧面。',
   '费德勒跑动中把球拍伸向来球。看手腕和躯干之间留了多少空间，手肘不必刻意打直。',
   '看费德勒准备下一拍的姿势，身体直立、膝盖放松，球拍回到身前。'
  ]
 },
 nadal:{
  name:'纳达尔',hand:'left',atlas:'assets/nadal.webp',
  photos:['Christian Mesiano · CC BY-SA 2.0','Yann Caradec · CC BY-SA 2.0','Su--May · CC BY 2.0','Carine06 · CC BY-SA 2.0'],
  reference:[
   '纳达尔双脚分开，屈膝并让上身略向前倾。看重心是否落在两脚之间。',
   '纳达尔把肩转向侧方，拍头高于手腕。对照你的肩线和骨盆朝向。',
   '纳达尔的持拍手伸到身前，手臂与胸口之间有距离。看自己是否把肘挤在腰边。',
   '纳达尔收拍时手臂绕过胸前，双脚依然分开。留意自己的落脚空间。'
  ]
 },
 sinner:{
  name:'辛纳',hand:'right',atlas:'assets/sinner.webp',
  photos:['Like tears in rain · CC BY-SA 4.0','Hameltion · CC BY-SA 4.0','Samhosu · CC BY-SA 4.0','Like tears in rain · CC BY-SA 4.0'],
  reference:[
   '辛纳移动接球时屈膝，迈开步幅。看你到位时膝盖是否还留有弯曲余量。',
   '辛纳侧身举拍，非持拍手留在身前。对照肩膀和腰带的朝向。',
   '从背面看，辛纳迎球前的持拍手在髋部外侧，非持拍臂伸向来球方向。',
   '辛纳收拍时身体由前脚支撑，后脚跟抬起。看看你能否顺势迈出下一步。'
  ]
 },
 lina:{
  name:'李娜',hand:'right',atlas:'assets/lina.webp',
  photos:['NAPARAZZI · CC BY-SA 2.0','Mike McCune · CC BY 2.0','Charlie Cowins · CC BY 2.0','Charlie Cowins · CC BY 2.0'],
  reference:[
   '李娜屈膝准备，髋部下沉，上身略微前倾。看你的双腿是否也在分担重心。',
   '李娜侧身时球拍留在身体后侧。对照胸口的朝向，看看肩膀是否参与引拍。',
   '李娜迎球时非持拍手打开，持拍手在身体外侧。对比手腕和腰部的间距。',
   '李娜向前跨步，收拍到肩上方。留意支撑腿如何在大步幅下保持平衡。'
  ]
 },
 serena:{
  name:'小威廉姆斯',hand:'right',atlas:'assets/serena.webp',
  photos:['Александр Осипов · CC BY-SA 2.0','ataelw · CC BY 2.0','Charlie Cowins · CC BY 2.0','Carine06 · CC BY-SA 2.0'],
  reference:[
   '小威廉姆斯准备接球时髋部降低，上身前倾。对比你的膝盖弯曲和躯干位置。',
   '小威廉姆斯引拍时两臂打开，肩线转向侧面。看你的非持拍臂是否也在帮助转身。',
   '小威廉姆斯在身体外侧展开持拍臂，另一只手抬起保持平衡。对照你的肘和腰之间的空隙。',
   '看小威廉姆斯准备下一拍的姿势，双膝微屈，双手将球拍放回身前。'
  ]
 },
 rola:{
  video:{file:'assets/rola-demo',contact:55,fps:29.97},
  name:'罗拉',hand:'left',atlas:'assets/rola.webp',credit:'Blaž Rola NCAAs 2013 · ZooTennis.com · CC BY 3.0',
  reference:[
   '罗拉先屈膝降低身体，前挥时再逐渐伸展双腿。',
   '罗拉转回胸口时，球拍仍在身后，随后手臂向前挥出。',
   '罗拉在身体侧前方展开持拍臂，肘部和躯干之间留有空隙。',
   '罗拉随挥后分开双脚，把球拍带回身前。'
  ],
  notes:{
   15:[[[192,227],[237,251],[207,290]]],
   22:[[[151,131],[179,136]],[[150,194],[176,198]]],
   27:[[[170,105],[200,117],[228,116]]],
   39:[[[148,132],[162,199]],[[105,300],[232,300]]]
  }
 },
 sharapova:{
  video:{file:'assets/demo',contact:71,fps:29.97},
  name:'莎拉波娃',hand:'right',atlas:'assets/sharapova.webp',credit:'Maria Sharapova on Amelia Island · Jack Kennard · CC BY 2.0',
  reference:[
   '莎拉波娃用调整步接近来球，落地时屈膝，把双脚分开。',
   '莎拉波娃打开非持拍臂保持平衡，再随转体把手臂收回。',
   '莎拉波娃跨步迎球，拍面从身体侧面加速挥向身前。',
   '莎拉波娃把球拍收至肩侧，用小步找回平衡，准备再启动。'
  ],
  notes:{
   15:[[[172,209],[182,238],[190,269]]],
   22:[[[143,139],[178,139]],[[145,201],[182,202]]],
   // The striking arm passes behind her body. Mark the ball and stance, not a hidden elbow.
   27:[[[127,185]],[[141,276],[254,266]]],
   39:[[[204,124],[200,198]],[[191,265],[222,256]]]
  }
 }
}
export function referenceFor(id,hand){
 const key=roster.includes(id)?id:'rola',pro=players[key]
 const mirror=pro.hand!==hand
 return {key,...pro,mirror,label:pro.name+' · '+(mirror?'镜像':'实拍')+(hand==='right'?'右手':'左手')}
}
export function exampleFor(id){
 return id==='sharapova'?players.rola:players.sharapova
}
