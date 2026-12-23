// Check the answer against the original request, never just against its own input.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {capacity,ledger,MiB,profile,width} from './ledger.mjs'
import {evidence,observations} from './cards.mjs'
import {pin} from './receiver.mjs'
import {citations} from './receipts.mjs'
import {pretty} from './workspace.mjs'

const help=`Usage:
  node scripts/plan.mjs max FORMAT PREFIX NEW_TOKENS KV_MiB [--check PLAN.json]
  node scripts/plan.mjs batch FORMAT PREFIX T1,T2,... KV_MiB [--check PLAN.json]
Formats: q4 q8 bf16. All inputs are whole numbers. No flags uses max q8 1023 2 96.
Max requires a positive horizon. Batch allows idle children. The parent stays live.`

function integer(value,max){
  if(typeof value!=='string'||!/^(0|[1-9]\d*)$/.test(value)||Number(value)>max)
    throw Error('Expected integer between 0 and '+max)
  return Number(value)
}

export function parse(argv){
  const [mode,format,p,t,b]=argv
  if(argv.length!==5||!['max','batch'].includes(mode))throw Error(help)
  width(format)
  const base={mode,format,prefix:integer(p,1e7),budgetBytes:integer(b,1e6)*MiB}
  if(mode==='max'){
    const tokens=integer(t,1e7)
    if(!tokens)throw Error('Max requires positive growth')
    return {...base,tokens}
  }
  const parts=t.split(',')
  if(parts.length>4096)throw Error('Limit is 4096 children')
  return {...base,additions:parts.map(x=>integer(x,1e7))}
}

export function evaluate(request){
  const {format,prefix,mode,budgetBytes,tokens,additions}=request
  const w=width(format)
  const rows=observations.rows.filter(r=>r.format===format&&r.prefix===prefix)
  let result,sources=[],intent
  if(mode==='max'){
    result=capacity(format,prefix,tokens,budgetBytes)
    intent=['capacity','affine','limits']
    if(result.status==='BOUNDED'){
      // Report both edges only when the exact lengths and measured totals occur.
      const edges=[result.maxForks,result.maxForks+1].map((n,i)=>rows.find(r=>
        r.branches.length===n&&r.branches.every(br=>br.newTokens===tokens)&&
        r.tensorBytes===(i?result.oneMore:result.atLimit)))
      if(edges.every(Boolean))sources=edges.map(r=>r.case)
    }
  }else if(mode==='batch'){
    result=ledger(format,prefix,additions,budgetBytes)
    intent=['ragged','ownership','affine','limits']
    sources=rows.filter(r=>r.branches.length===additions.length &&
      r.branches.every((b,i)=>b.newTokens===additions[i])&&r.tensorBytes===result.bytes).map(r=>r.case)
    if(prefix===0&&format==='q8'&&additions.length===1){
      result.compactBF16=additions[0]*width('bf16').pageBytes/profile.page
      result.differenceFromCompact=result.bytes-result.compactBF16
      intent=['padding','affine','limits']
    }
  }else throw Error('Expected max or batch')
  return {request,profile,accounting:'Live parent, private partial tails on write, unique KV tensor bytes only',
    caveat:'No guarantee of available memory, quality, latency or throughput.',page:w,result,
    backing:{kind:sources.length?'MATCHED_TENSOR_ROWS':'PROJECTION',rows:sources,
      trace:'bench/observed.json',traceSha256:evidence},intent}
}

export async function plan(argv){
  const {intent,...answer}=evaluate(parse(argv))
  return {schema:'kv-fork-plan-v1',...answer,
    retrieval:{sha256:pin.sha256,stateRoot:pin.stateRoot,links:await citations(intent)}}
}

export function compare(candidate,expected){
  try{assert.deepEqual(candidate,expected)}
  catch{throw Error('Plan rejected. Input, arithmetic, qualification or citations differ from replay.')}
}

if(process.argv[1] && fileURLToPath(import.meta.url)===resolve(process.argv[1])){
  try{
    const args=process.argv.slice(2)
    if(args.length===1&&args[0]==='--help')console.log(help)
    else{
      const check=args.length===7 && args[5]==='--check'
      const input=check?args.slice(0,5):args
      const result=await plan(input.length?input:['max','q8','1023','2','96'])
      if(check){
        compare(JSON.parse(readFileSync(args[6],'utf8')),result)
        console.log('Exact replay of this request, plan, tensor evidence and verified receipt links.')
      }else process.stdout.write(pretty(result))
    }
  }catch(e){console.error(e.message);process.exitCode=1}
}
