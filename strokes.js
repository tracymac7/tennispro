// Shared labels for the report, teaching animation, history and export.
export const strokes={
 forehand:{name:'正手',weights:[25,35,20,20],why:'持拍手在同侧展开，随后向身体内侧挥过。'},
 double:{name:'双手反拍',weights:[20,30,35,15],why:'两腕在连续画面中靠近，并从反拍侧一起挥出。'},
 single:{name:'单手反拍',weights:[20,20,35,25],why:'一只手从身体另一侧挥出，两臂在随挥时分开。'},
 slice:{name:'反手切削',weights:[20,25,35,20],why:'反拍侧高位准备，手腕下降后向外延伸。'},
 foreSlice:{name:'正手切削',weights:[20,25,35,20],why:'正拍侧高位准备，手腕下降后向内延伸。'},
 serve:{name:'发球',weights:[25,25,30,20],why:'一侧手臂先举起再回收，另一侧随后向头顶上方伸展。'}
}
export const isSlice=kind=>kind==='slice'||kind==='foreSlice'
export const strokeName=kind=>strokes[kind??'forehand'].name
export const handName=(hand,kind)=>(hand==='right'?'右手':'左手')+(kind==='double'?'主导':'持拍')+' · '+strokeName(kind)
