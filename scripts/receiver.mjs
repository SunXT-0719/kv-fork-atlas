// A single request at a time over the real local MCP stdio transport.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {createInterface} from 'node:readline'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {cards,digest} from './cards.mjs'
import {expectedPolicy,pack} from './build.mjs'
import {isolated,json} from './workspace.mjs'

export const image=join(pack,'files.v5')
export const policy=join(pack,'policy.json')
export const pin=json(join(pack,'pin.json'))

export function checkImage(){
  const blob=readFileSync(image)
  assert.equal(digest(blob),pin.sha256)
  assert.equal(blob.length,pin.bytes)
  assert.deepEqual(json(policy),expectedPolicy)
}

async function serve({cli,opts},config,task){
  const child=spawn(process.execPath,[cli('mcp'),'--config',config],opts)
  const ended=once(child,'close')
  let err='',id=0
  child.stderr.setEncoding('utf8').on('data',t=>{err=(err+t).slice(-2000)})
  const lines=createInterface({input:child.stdout,crlfDelay:Infinity})
  const stream=lines[Symbol.asyncIterator]()
  const send=obj=>child.stdin.write(JSON.stringify({jsonrpc:'2.0',...obj})+'\n')
  async function rpc(method,params={}){
    send({id:++id,method,params})
    const timer=setTimeout(()=>child.kill('SIGKILL'),15000)
    try{
      while(true){
        const {value,done}=await stream.next()
        if(done)throw Error('MCP ended early '+err)
        const msg=JSON.parse(value)
        if(msg.id===undefined)continue
        assert.equal(msg.id,id)
        if(msg.error)throw Error(JSON.stringify(msg.error))
        if(msg.result.isError)throw Error(JSON.stringify(msg.result.content))
        return msg.result
      }
    }finally{clearTimeout(timer)}
  }
  try{
    const protocolVersion='2025-11-25'
    const init=await rpc('initialize',{protocolVersion,capabilities:{},clientInfo:{name:'kv-fork-atlas',version:'1.0.0'}})
    assert.equal(init.protocolVersion,protocolVersion)
    send({method:'notifications/initialized'})
    const names=(await rpc('tools/list')).tools.map(t=>t.name).sort()
    assert.deepEqual(names,['knolo_get','knolo_search','knolo_status','knolo_verify'])
    const call=async(name,args={})=>(await rpc('tools/call',{name,arguments:args})).structuredContent
    const {mounts}=await call('knolo_status')
    assert.equal(mounts.length,1)
    assert.equal(mounts[0].stateRoot,pin.stateRoot)
    const {results}=await call('knolo_verify',{imageId:'files'})
    assert.equal(results[0].valid,true)
    assert.equal(results[0].stateRoot,pin.stateRoot)
    return await task(call)
  }finally{
    lines.close()
    child.stdin.end()
    const timer=setTimeout(()=>child.kill('SIGKILL'),2500)
    try{await ended}finally{clearTimeout(timer)}
  }
}

export function receive(task){
  checkImage()
  return isolated(ctx=>{
    const {home,run}=ctx
    const config=join(home,'knolo-mcp.json')
    run('cli','mount','add','sha256:'+pin.sha256,'--path',image,'--policy',policy,'--config',config,
      '--id','files','--agent','receiver','--audit-dir',join(home,'audit'))
    const {mounts}=json(config)
    assert.equal(mounts.length,1)
    const mount=mounts[0]
    assert.equal(mount.id,'files')
    assert.equal(mount.principal,'box:reader')
    assert.equal(mount.sha256,pin.sha256)
    assert.equal(mount.stateRoot,pin.stateRoot)
    return serve(ctx,config,async call=>{
      const search=query=>call('knolo_search',{query,imageIds:['files']})
      async function read({imageId,objectId,stateRoot}){
        assert.equal(imageId,'files')
        assert.equal(stateRoot,pin.stateRoot)
        const {content}=await call('knolo_get',{imageId,objectId,stateRoot})
        const [source,locator,gap,...body]=content.split('\n')
        const id=source.match(/^source: files\/([a-z]+)\.md$/)?.[1]
        assert.ok(Object.hasOwn(cards,id),'Unknown source '+source)
        assert.match(locator,/^locator: lines 1-\d+$/)
        assert.equal(gap,'')
        assert.equal(body.join('\n').trimEnd(),cards[id].trimEnd(),id+' content drift')
        return id
      }
      return task({home,run,config,search,read})
    })
  })
}
