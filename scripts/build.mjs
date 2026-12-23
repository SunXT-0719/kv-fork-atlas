import assert from 'node:assert/strict'
import {copyFileSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {cards,checkCards,digest,root} from './cards.mjs'
import {isolated,json,pretty} from './workspace.mjs'

export const pack=join(root,'pack')
export const expectedPolicy={
  version:1,default:'deny',
  rules:['query','read'].map(action=>({effect:'allow',action,principal:'box:reader',kind:'chunk'}))
}

export async function rebuild(emit=false){
  checkCards()
  return isolated(({home,run})=>{
    const conf=join(home,'box.json'), files=join(home,'files'), out=join(home,'export')
    const blank=join(home,'empty'), managed=join(home,'managed')
    for(const dir of [files,blank,managed])mkdirSync(dir)
    for(const id of Object.keys(cards))copyFileSync(join(root,'cards',id+'.md'),join(files,id+'.md'))
    run('box','init','--config',conf,'--files',files,'--skills',blank,'--managed-skills',managed,'--agent','kvfork')
    const cfg=json(conf)
    assert.deepEqual(cfg.scopes,{
      files:{roots:[files]},skills:{roots:[blank,managed]},memory:{roots:[]},transcripts:{roots:[]}
    })
    run('box','build','--config',conf)
    const built=json(join(cfg.output,'pins.json'))
    assert.deepEqual(Object.keys(built.scopes),['files'])
    const report=JSON.parse(run('box','export','--config',conf,'--scope','files','--out',out,'--license','Apache-2.0'))
    assert.equal(report.ok,true)
    assert.equal(report.license,'Apache-2.0')
    for(const k of ['findings','confirmations','overrides'])assert.deepEqual(report[k],[])
    assert.equal(report.images.length,1)
    const {sha256,stateRoot,bytes,chunks,scope}=report.images[0]
    const pin={scope,sha256,stateRoot,bytes,chunks,license:report.license}
    assert.equal(scope,'files')
    assert.equal(chunks,6)
    assert.equal(built.scopes.files.sha256,sha256)
    assert.equal(built.scopes.files.stateRoot,stateRoot)
    const blob=readFileSync(join(out,'files.v5'))
    assert.equal(blob.length,bytes)
    assert.equal(digest(blob),sha256)
    assert.ok(!blob.includes(home)&&!blob.includes(root),'Local path in image')
    const policy=json(join(cfg.output,'policy.json'))
    assert.deepEqual(policy,expectedPolicy)
    if(emit)mkdirSync(pack,{recursive:true})
    for(const [name,value] of Object.entries({'files.v5':blob,'pin.json':pretty(pin),'policy.json':pretty(policy)})){
      const dest=join(pack,name)
      if(emit)writeFileSync(dest,value,{flag:'wx'})
      assert.ok(readFileSync(dest).equals(Buffer.from(value)),name+' changed in clean rebuild')
    }
    return pin
  })
}
if(process.argv[1] && fileURLToPath(import.meta.url)===resolve(process.argv[1])){
  console.log(pretty(await rebuild(process.argv[2]==='--emit')))
}
