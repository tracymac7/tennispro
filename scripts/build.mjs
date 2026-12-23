import {build} from 'esbuild'
import { mkdir, cp, copyFile, readFile, writeFile, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
process.chdir(fileURLToPath(new URL('..',import.meta.url)))
const hosting=JSON.parse(await readFile('.openai/hosting.json','utf8'))
if(hosting.static || hosting.d1 !== 'DB') throw Error('Expected the DB-backed Worker manifest')
const html=await readFile('web/index.html','utf8')
const worker=await readFile('worker/index.js','utf8')
await rm('dist',{recursive:true,force:true})
await mkdir('dist/server',{recursive:true})
await mkdir('dist/.openai',{recursive:true})
await cp('web','dist/client',{recursive:true,
 filter:path=>!path.endsWith('/players.js')&&(!path.includes('/assets/')||/\/(cover\.webp|demo\.(mp4|webm))$/.test(path))
})
await cp('drizzle','dist/.openai/drizzle',{recursive:true})
await copyFile('.openai/hosting.json','dist/.openai/hosting.json')
await copyFile('node_modules/uqr/dist/index.mjs','dist/client/pay-qr.mjs')
await copyFile('node_modules/uqr/LICENSE','dist/client/pay-qr-license.txt')
// opcpay 0.3.5 ships a Node-only CLI in the ESM entry point. Keep its SDK
// code on the server, excluding the CLI and tree-shaking the unused webhook.
const {outputFiles}=await build({
  stdin:{contents:worker.replace('/*INDEX_HTML*/ null',()=>JSON.stringify(html)),
    resolveDir:fileURLToPath(new URL('../worker/',import.meta.url)),sourcefile:'index.js'},
  bundle:true,platform:'neutral',target:'es2022',format:'esm',write:false,treeShaking:true,
  define:{'process.env.opcpay_api_key':'undefined'},
  plugins:[{name:'opcpay-worker',setup(b){
    b.onLoad({filter:/[/\\]opcpay[/\\]index\.mjs$/},async ({path})=>{
      const src=await readFile(path,'utf8')
      const boundary=src.indexOf('// Read-only executable example:')
      if(boundary<1)throw Error('Review opcpay entry point before bundling')
      // workerd rejects redirect:error. Use manual so a redirect never forwards
      // credentials and is rejected by the SDK's response.ok guard.
      const sdk=src.slice(0,boundary)
      if(!sdk.includes("redirect:'error'") || !sdk.includes('if(!response.ok)'))throw Error('Recheck SDK redirect handling')
      return {contents:sdk.replace("redirect:'error'","redirect:'manual'"),loader:'js'}
    })
    b.onResolve({filter:/^node:(fs|url|crypto)$/},({path})=>({path,external:true,sideEffects:false}))
  }}]
})
const esm=outputFiles[0].text
if(/process\.(env|argv)|from ["']node:|console\./.test(esm))throw Error('Unexpected Node dependency in Worker')
await writeFile('dist/server/index.js',esm)
await writeFile('dist/server/wrangler.json',JSON.stringify({
 name:'rallylens',main:'index.js',compatibility_date:'2026-05-15',
 assets:{directory:'../client',binding:'ASSETS'},
 d1_databases:[{binding:'DB',database_name:'rallylens-orders',database_id:'00000000-0000-4000-8000-000000000000'}]
},null,2))
