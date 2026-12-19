import {referenceFor} from './players.js?v=18'
const $=id=>document.getElementById(id)
function line(node,label,text){
 const b=document.createElement('b')
 b.textContent=label
 node.replaceChildren(b,text)
}
export function showReport(report,hand,stamp,demo){
 const pro=referenceFor(report.player,hand),top=report.top
 const issue=top.rank>1
 const source=demo?(pro.key==='rola'?'示例 · 莎拉波娃':'示例 · 罗拉'):'个人分析'
 $('who').textContent=source+'  /  '+(hand==='right'?'右手':'左手')+'正手  ·  '+stamp.toFixed(2)+' 秒'
 const moment=({15:'触球前 0.40 秒',22:'触球前 0.17 秒',27:'触球附近',39:'触球后 0.40 秒'})[top.n]
 $('priority').textContent=issue?'优先检查 · '+top.title+' · '+moment:'可见环节未发现明显问题'
 $('focus').textContent=issue?(top.issue||top.tip):'继续保持 · '+top.title
 $('evidence').textContent=top.measure
 $('impact').textContent=issue?(top.effect||''): '可以把这一拍作为基准，再看连续几球是否同样稳定。'
 $('impact').hidden=!$('impact').textContent
 $('cue').previousElementSibling.textContent=issue?'下一球这样改':'下一球继续做'
 $('cue').textContent=top.tip
 $('ref-player').textContent='职业对照 · '+pro.label
 $('contrast').textContent=top.reference
 $('drill').textContent=top.drill
 $('verify').hidden=!top.check
 if(top.check)line($('verify'),'练完自查',top.check)
 const basis=report.screen==='court'?'本次依据场地线和挥拍筛查，未明确识别到球拍。':report.screen==='racket'?'本次检测到球拍和挥拍动作。':''
 $('basis').textContent=basis+'以你选定的触球帧为准。角度与距离来自二维画面，机位和遮挡会影响读数，不能测出真实力量。'
 $('breakdown').replaceChildren()
 for(const s of report.sections){
  const detail=document.createElement('details'),summary=document.createElement('summary'),tag=document.createElement('small')
  tag.textContent=s.rank===0?'看不清':s.rank===1?'保持':s.n===top.n?'优先检查':'留意'
  tag.className=s.rank>1?'warn':s.rank?'':'unknown'
  summary.append(s.title,tag)
  detail.append(summary)
  const rows=[['画面',s.measure],['对照',s.reference],[s.rank?'建议':'重拍',s.tip]]
  if(s.rank>1&&s.issue)rows.splice(1,0,['留意',s.issue])
  for(const [label,text] of rows){
   const p=document.createElement('p')
   line(p,label,text);detail.append(p)
  }
  $('breakdown').append(detail)
 }
}
