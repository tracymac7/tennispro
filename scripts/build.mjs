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
await cp('web','dist/client',{recursive:true})
await cp('drizzle','dist/.openai/drizzle',{recursive:true})
await copyFile('.openai/hosting.json','dist/.openai/hosting.json')
await copyFile('node_modules/uqr/dist/index.mjs','dist/client/pay-qr.mjs')
await copyFile('node_modules/uqr/LICENSE','dist/client/pay-qr-license.txt')
await writeFile('dist/server/index.js',worker.replace('/*INDEX_HTML*/ null',()=>JSON.stringify(html)))
await writeFile('dist/server/wrangler.json',JSON.stringify({
 name:'rallylens',main:'index.js',compatibility_date:'2026-05-15',
 assets:{directory:'../client',binding:'ASSETS'},
 d1_databases:[{binding:'DB',database_name:'rallylens-orders',database_id:'00000000-0000-4000-8000-000000000000'}]
},null,2))
