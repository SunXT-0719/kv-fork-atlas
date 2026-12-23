import assert from 'node:assert/strict'
import {join} from 'node:path'
import {readFileSync,writeFileSync} from 'node:fs'
import {lookup,probes} from './prompts.mjs'
import {rebuild} from './build.mjs'
import {image,receive} from './receiver.mjs'
import {fresh,proof} from './receipts.mjs'
import {pretty} from './workspace.mjs'

const emit=process.argv[2]==='--emit'
const pin=await rebuild()
console.log('Rebuilt byte-identical image',pin.sha256)

await receive(async ctx=>{
  for(const id of Object.keys(lookup)){
    const {objectId}=await fresh(ctx,id,emit)
    console.log(id.padEnd(10),objectId.slice(0,19),'full text + live and saved verify/cite OK')
  }
  const rows=[]
  for(const [expected,query] of probes){
    const {hits,receipts}=await ctx.search(query)
    const top=hits.length?await ctx.read(hits[0]):null
    const match=receipts[0].match
    const selected=match==='all' && hits.length===1 ? top : null
    rows.push({query,expected,top,match,hits:hits.length,selected})
  }
  const path=join(proof,'probes.json')
  if(emit)writeFileSync(path,pretty(rows),{flag:'wx'})
  assert.equal(pretty(rows),readFileSync(path,'utf8'))
  const relevant=rows.filter(r=>r.expected)
  const blocked=rows.filter(r=>!r.expected)
  const correct=relevant.filter(r=>r.expected===r.top).length
  const gated=rows.filter(r=>r.selected)
  const missed=blocked.filter(r=>r.top).length
  console.log('Free-text top hit on in-scope prompts',correct+'/'+relevant.length)
  console.log('Out-of-scope prompts with any hit',missed+'/'+blocked.length)
  console.log('Unique all-term hits',gated.length+'/'+rows.length,
    'including',gated.filter(r=>r.selected!==r.expected).length,'wrong on this small public set')

  // Negative control. A single damaged byte must stop both official commands.
  const damaged=readFileSync(image)
  damaged[damaged.length-1]^=1
  const other=join(ctx.home,'damaged.v5')
  writeFileSync(other,damaged)
  for(const op of ['verify','cite']){
    assert.throws(()=>ctx.run('cli','receipt',op,join(proof,'capacity.receipt.json'),'--pack',other),
      e=>e.status>0 && /digest|checksum|mismatch|invalid|byte|sha256|corrupt/i.test(e.stderr+e.stdout))
  }
  console.log('Damaged copy rejected by verify and cite.')
})
