// Both grids are 7 x 7 real frames, aligned on the closest visible contact at index 27.
export const players={
 rola:{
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
 const key=id==='sharapova'?'sharapova':'rola',pro=players[key]
 const mirror=pro.hand!==hand
 return {key,...pro,mirror,label:pro.name+' · '+(mirror?'镜像':'实拍')+(hand==='right'?'右手':'左手')}
}
