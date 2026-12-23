// Produce one self-contained page. Fetch no resources at runtime.
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {checkCards,observations,cards,root} from './cards.mjs'
import {pin,checkImage} from './receiver.mjs'
import {lookup} from './prompts.mjs'
import {saved} from './receipts.mjs'
import {isolated} from './workspace.mjs'

const read=f=>readFileSync(join(root,f),'utf8')
checkCards()
checkImage()
const sources=await isolated(({run})=>Object.keys(lookup).map(id=>{
  const {raw,verify,cite,link}=saved(run,id)
  return {...link,raw,verify,cite,text:cards[id]}
}))
const payload=JSON.stringify({pin,sources,rows:observations.rows}).replaceAll('<','\\u003c')
const embed=f=>read(f).replace(/^export /gm,'')
const file=read('web/layout.html')
  .replace('/* style */',()=>read('web/theme.css'))
  .replace('/* engine */',()=>embed('scripts/ledger.mjs'))
  .replace('/* inputs */',()=>`const data=${payload}`)
  .replace('/* desk */',()=>read('web/desk.js'))
const dest=join(root,'docs/index.html')
if(process.argv[2]==='--emit'){
  mkdirSync(join(root,'docs'),{recursive:true})
  writeFileSync(dest,file)
}
assert.ok(read('docs/index.html')===file,'Stale offline app. Run node scripts/site.mjs --emit.')
console.log('Offline atlas agrees with all six receipt outputs and the measured layouts.')
