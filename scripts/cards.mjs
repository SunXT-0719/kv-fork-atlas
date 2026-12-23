import {createHash} from 'node:crypto'
import {readFileSync, readdirSync, writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {audit,MiB,width} from './ledger.mjs'
import assert from 'node:assert/strict'

export const root = resolve(import.meta.dirname,'..')
export const digest = b=>createHash('sha256').update(b).digest('hex')
const file = readFileSync(join(root,'bench/observed.json'))
export const observations = JSON.parse(file)
export const evidence = digest(file)
audit(observations)
const names = ['capacity','ragged','padding','ownership','affine','limits']
export const questions = {
  capacity:'Why does prefix alignment double branch capacity at 96 MiB?',
  ragged:'Which uneven continuation exhausts the ragged batch budget?',
  padding:'Can page padding make Q8 larger than compact BF16?',
  ownership:'Do idle siblings allocate a private copy on write tail?',
  affine:'How much scale and bias metadata lives in an affine page?',
  limits:'Can tensor bytes guarantee avoiding out of memory or swapping?'
}
const select = id => observations.rows.find(r=>r.case===id)
const suffix = `Measured on M2 Pro, MLX 0.32.4, synthetic arrays. One profile only. 32 layers, K and V, 4 KV heads, D128, 64 tokens per page, BF16 scales and biases per 32 values in affine formats. Keep the parent live. Count unique tensor bytes, excluding metadata outside tensors, workspaces, model weights and allocator overhead. No runtime capacity guarantee.`
const intro = (id,body) => `# ${questions[id]}

${body.trim()}

${suffix}

Source data · bench/observed.json · SHA256 ${evidence}
`
const edgeTable = observations.rows.filter(r=>r.case.startsWith('edge-')).map(r=>
  `|${r.format}|${r.prefix}|${r.branches.length}|${r.physicalPages}|${r.tensorBytes/MiB}|${r.tensorBytes<=96*MiB?'fits':'over'}|`
).join('\n')
const mixed = ['mixed-fits','mixed-over'].map(id=>{
  const r=select(id)
  const n=r.branches.filter(b=>b.newTokens===1).length
  return `- ${id} has ${n} one-token and ${r.branches.length-n} two-token children. ${r.physicalPages} pages, ${r.tensorBytes/MiB} MiB.`
}).join('\n')
const crossover=[33,36,37,64,65].map(n=>{
  const q=select('padding-'+n).tensorBytes,b=observations.compactBF16[n]
  return `| ${n} | ${q} | ${b} | ${q===b?'tie':q>b?'larger':'smaller'} |`
}).join('\n')
const cost=['q4','q8','bf16'].map(f=>{
  const w=width(f)
  return `| ${f} | ${w.data} | ${w.scale} | ${w.bias} | ${w.pageBytes} |`
}).join('\n')
const idle=select('empty-forks')

export const cards={
  capacity:intro('capacity',`For two new tokens, 96 MiB holds 13 or 26 Q8 children. At P=1023, copy the tail with one free slot, then open a second page. P=1024 shares all 16 pages, costing one new page per fork. Never insert a token to force alignment.

Reserve ceil(P/64) parent pages. For each T>0 add ceil(((P mod 64)+T)/64). Use whole pages only. First check the parent fits.

| Format | P | Children | Pages | MiB | At 96 MiB |
|---|---:|---:|---:|---:|---|
${edgeTable}

Twelve edge rows. Over means above budget, no OOM.`),
  ragged:intro('ragged',`At prefix 1023 the retained parent costs 16 pages. The Q8 tail has one free token. An uneven batch of 18 continuations can miss a 96 MiB tensor budget when just one continuation grows by one token.

${mixed}

Compute an exact sum over the actual lengths. For each positive length T add ceil((63+T)/64). For an idle child add zero. Do not round the batch mean or multiply an average per-token estimate. Ten short leaves and eight long leaves consume 16+10+16 pages. Promoting one short request to two tokens adds a full 2.25 MiB page. The spare 1.5 MiB cannot pay for it.

If the lengths are uncertain, reserve explicit upper bounds. The user must decide whether to reduce concurrency or adjust token limits.`),
  padding:intro('padding',`Yes. A Q8 page stores 36 dense BF16 tokens worth of payload after affine overhead. With no prefix and a single 33-token request the quantized page is larger. Equality occurs at 36. Compact BF16 here means exactly the occupied slots in contiguous arrays. The comparison changes both format and layout.

| Tokens | Paged Q8 bytes | Compact BF16 bytes | Q8 |
|---:|---:|---:|---|
${crossover}

Compare 2359296 × ceil(T/64) to 65536 × T. The crossover repeats just after 64 because the second fixed page was opened. See padding rows and compactBF16. An allocator that also rounds its dense cache to a page has a different baseline. These measurements do not compare latency or accuracy.`),
  ownership:intro('ownership',`Two idle siblings consume no additional tensor pages until their first write. The parent of length ${idle.prefix} retains ${idle.parent.length} pages. Each child shares all full pages. A writer must copy the occupied partial tail into a private page. Never charge for that tail twice inside one child.

In empty-forks the additions [${idle.branches.map(b=>b.newTokens).join(', ')}] required [${idle.branches.map(b=>b.private.length).join(', ')}] private pages in order. ${idle.copiedTails} partial tails copied. ${idle.physicalPages} unique pages, ${idle.tensorBytes/MiB} MiB in Q8. Page IDs are in the raw evidence. The probe checks the copied packed prefix and that the next slot changes.

This policy models copy on write with a pinned parent. An engine that gives the original tail to its last writer, drops the parent, preallocates slots or deduplicates continuations needs a different ledger.`),
  affine:intro('affine',`A page covers every layer and both K and V. It has 2,097,152 scalar slots. Each group in a quantized page adds a two-byte scale and a two-byte bias. Both arrays count towards the allowance. Q8 uses 56.25% of a BF16 page and Q4 uses 31.25%.

| Format | Data bytes | Scale bytes | Bias bytes | Total bytes |
|---|---:|---:|---:|---:|
${cost}

The probe materializes MLX tensors with affine groups, records the actual shapes, types and nbytes, and keeps the unique pages alive. In a Q8 page, 65,536 groups cost 262,144 metadata bytes. A 96 MiB allowance fits 42 Q8 pages. Dividing by 2 MiB would claim 48 pages. Check componentLayout in any edge row.

Recalculate if the group size, trailing dimensions, quantization scheme or scale types differ.`),
  limits:intro('limits',`No. This estimator counts live K/V arrays under a specified sharing rule. It cannot certify GPU free memory, process residency, swap, OOM safety, context limits, model quality, latency or throughput. A successful allocation in the synthetic probe does not establish that the real model will run.

Before using a projection, confirm the KV head count rather than the number of query heads. Ask whether the source prefix stays resident. Check page size, affine layout, child lengths and concurrent residency. Use a separate KV-only allowance. If these conditions are unknown, report insufficient evidence.

A portable Knolo receipt verifies a query against a pinned knowledge image. The benchmark file, component checks, allocation identities and arithmetic tests are separate evidence. A valid citation cannot fix an unsupported claim.`)
}

export function checkCards(){
  const path=join(root,'cards')
  assert.deepEqual(readdirSync(path).sort(),names.map(k=>k+'.md').sort())
  for(const name of names) assert.equal(readFileSync(join(path,name+'.md'),'utf8'),cards[name],name+' source drift')
}
if(process.argv[1] && fileURLToPath(import.meta.url)===resolve(process.argv[1])){
  if(process.argv[2]==='--emit')for(const [name,body] of Object.entries(cards))writeFileSync(join(root,'cards',name+'.md'),body,{flag:'wx'})
  checkCards()
  console.log('Six cards agree with the 20 measured layouts and compact baselines.')
}
