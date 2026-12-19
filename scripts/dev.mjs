import './build.mjs'
import {spawn} from 'node:child_process'
const args=process.argv.slice(2).filter(arg=>arg!=='--strictPort').map(arg=>arg==='--host'?'--ip':arg)
const child=spawn(process.execPath,['node_modules/wrangler/bin/wrangler.js','dev','--config','dist/server/wrangler.json','--local','--persist-to','.wrangler/state','--inspector-port','0',...args],{stdio:'inherit'})
for(const sig of ['SIGTERM','SIGINT'])process.on(sig,()=>child.kill(sig))
child.on('exit',code=>{process.exitCode=code??1})
