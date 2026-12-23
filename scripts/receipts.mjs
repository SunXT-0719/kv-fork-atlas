import assert from 'node:assert/strict'
import {join} from 'node:path'
import {readFileSync,writeFileSync} from 'node:fs'
import {checkCards,digest,root} from './cards.mjs'
import {expectedPolicy} from './build.mjs'
import {checkImage,image,pin} from './receiver.mjs'
import {lookup} from './prompts.mjs'
import {isolated} from './workspace.mjs'

const label='sunxt-0719/kv-fork-atlas@1.0.0'
export const proof=join(root,'proof')
const get=(id,type)=>join(proof,id+'.'+type+'.json')
const read=file=>readFileSync(file,'utf8')

// The CLI replays a specific query. Also bind it to the intended single source
// before attaching the citation to an answer.
export function inspect(run,id,file=get(id,'receipt')){
  assert.ok(Object.hasOwn(lookup,id))
  const raw=read(file)
  const {pack,policy,receipt,principal}=JSON.parse(raw)
  assert.deepEqual(pack,{byteSha256:pin.sha256,stateRoot:pin.stateRoot,reference:label})
  assert.deepEqual(policy,expectedPolicy)
  assert.equal(principal,'box:reader')
  assert.deepEqual(receipt.caller,{agentId:'receiver',sessionId:'kv-fork-atlas'})
  assert.equal(receipt.imageId,'files')
  assert.equal(receipt.query,lookup[id])
  assert.equal(receipt.match,'all')
  assert.equal(receipt.hitCount,1)
  assert.equal(receipt.returned.length,1)
  const verify=run('cli','receipt','verify',file,'--pack',image)
  const cite=run('cli','receipt','cite',file,'--pack',image)
  const v=JSON.parse(verify), c=JSON.parse(cite)
  assert.equal(v.ok,true)
  assert.equal(v.receiptId,receipt.receiptId)
  assert.equal(v.byteSha256,pin.sha256)
  assert.equal(v.stateRoot,pin.stateRoot)
  assert.equal(v.integrity,'record-and-replay')
  assert.equal(v.decision,'allow')
  assert.equal(c.version,'knolo-verified-answer-v1')
  assert.equal(c.bundleSha256,'sha256-'+digest(raw))
  assert.deepEqual(c.pack,pack)
  return {raw,verify,cite,receipt,link:{
    card:id,query:lookup[id],objectId:receipt.returned[0].objectId,
    file:'proof/'+id+'.receipt.json',bundleSha256:c.bundleSha256
  }}
}

export function saved(run,id){
  const result=inspect(run,id)
  assert.equal(result.verify,read(get(id,'verify')))
  assert.equal(result.cite,read(get(id,'cite')))
  return result
}

export function citations(ids){
  checkCards()
  checkImage()
  return isolated(({run})=>ids.map(id=>saved(run,id).link))
}

export async function fresh(ctx,id,emit){
  const {home,config,search,read,run}=ctx
  const {hits,receipts}=await search(lookup[id])
  assert.equal(hits.length,1)
  assert.equal(receipts.length,1)
  const event=receipts[0]
  assert.equal(event.match,'all')
  assert.equal(await read(hits[0]),id)
  assert.match(event.receiptId,/^qr_/)
  const file=join(home,id+'.receipt.json')
  run('cli','receipt','export',event.receiptId,'--config',config,'--pack-ref',label,'--out',file)
  const live=inspect(run,id,file)
  assert.equal(live.receipt.receiptId,event.receiptId)
  assert.equal(live.link.objectId,hits[0].objectId)
  if(emit){
    for(const [kind,text] of [['receipt',live.raw],['verify',live.verify],['cite',live.cite]]){
      assert.ok(!text.includes(root)&&!text.includes(home),'Refuse to share a local path')
      writeFileSync(get(id,kind),text,{flag:'wx'})
    }
  }
  const old=saved(run,id)
  // IDs, timestamps, elapsed time and record/bundle digests legitimately vary.
  assert.deepEqual(old.receipt.queryResult,live.receipt.queryResult)
  assert.deepEqual(old.receipt.returned,live.receipt.returned)
  return old.link
}
