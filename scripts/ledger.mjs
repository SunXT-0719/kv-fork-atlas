// Static KV tensor payload only. No process memory, attention workspace or allocator safety claim.
export const profile = Object.freeze({layers:32,heads:4,headDim:128,page:64,group:32})
export const MiB = 1048576
const formats = new Map([['q4',4],['q8',8],['bf16',16]])
const natural = (x,k,max=Number.MAX_SAFE_INTEGER)=>{
  if (!Number.isSafeInteger(x) || x < 0 || x>max) throw new RangeError(k+' must be an integer in [0,'+max+']')
  return x
}
const roundUp = n=>Math.ceil(n/profile.page)
export function width(format) {
  if(!formats.has(format)) throw new TypeError('Expected bf16, q8 or q4')
  const {layers,heads,headDim,page,group}=profile
  const scalars = layers*2*heads*headDim*page
  const data = scalars*formats.get(format)/8
  const aux = format==='bf16'?0:scalars/group*2
  return {data,scale:aux,bias:aux,pageBytes:data+2*aux}
}

export function additional(prefix, tokens) {
  natural(prefix,'prefix')
  natural(tokens,'tokens')
  if(tokens===0) return 0
  return roundUp(natural(tokens+(prefix%profile.page),'tail + tokens'))
}

export function ledger(format, prefix, additions, budgetBytes) {
  const block=width(format)
  const parentPages=roundUp(natural(prefix,'prefix'))
  natural(budgetBytes,'budget')
  if(!Array.isArray(additions)||!additions.length) throw new TypeError('Provide nonempty new token counts')
  const privatePages=Array.from(additions,t=>additional(prefix,t))
  const pages=privatePages.reduce((n,x)=>natural(n+x,'page count'),parentPages)
  const bytes=natural(pages*block.pageBytes,'bytes')
  return {parentPages,privatePages,pages,bytes,balance:budgetBytes-bytes,fits:bytes<=budgetBytes}
}

export function capacity(format, prefix, tokens, budgetBytes) {
  const {pageBytes}=width(format)
  const parentPages=roundUp(natural(prefix,'prefix'))
  const pagesPerFork=additional(prefix,tokens)
  if(!pagesPerFork) throw new RangeError('Idle forks incur no pages. Use a positive horizon for capacity.')
  const possiblePages=Math.floor(natural(budgetBytes,'budget')/pageBytes)
  if(parentPages>possiblePages) return {status:'PARENT_OVER',parentPages,pagesPerFork,maxForks:null}
  const maxForks=Math.floor((possiblePages-parentPages)/pagesPerFork)
  const atLimit=natural((parentPages+maxForks*pagesPerFork)*pageBytes,'at limit')
  return {status:'BOUNDED',parentPages,pagesPerFork,maxForks,atLimit,
          oneMore:natural(atLimit+pagesPerFork*pageBytes,'one more')}
}

// Inspect the public raw traces instead of trusting a table produced by this planner.
export function audit(observed) {
  if(observed.gpu!=='Apple M2 Pro'||observed.mlx!=='0.32.4'||observed.seed!==678||
      observed.scope!=='unique evaluated tensor payload')throw Error('Incorrect capture provenance')
  for(const [k,v] of Object.entries(profile)) if(observed[k]!==v)throw Error('Profile mismatch '+k)
  if(observed.components.join()!=='K,V')throw Error('Expected both K and V')
  const seen=new Set()
  const check=(ok,k)=>{if(!ok)throw Error(k)}
  for(const row of observed.rows){
    const key=row.case
    check(!seen.has(key),'Repeated case '+key)
    seen.add(key)
    const w=width(row.format)
    const proof=ledger(row.format,row.prefix,row.branches.map(b=>b.newTokens),96*MiB)
    const layout=row.componentLayout
    const bits=formats.get(row.format)
    const sizes=bits===16?[w.data]:[w.data,w.scale,w.bias]
    check(layout.length===sizes.length,key+' count of components')
    layout.forEach((v,i)=>{
      const expectedDim=bits===16?128:i?4:(128*bits/32)
      const dtype=bits<16&&!i?'uint32':'bfloat16'
      check(v.shape.join()===[32,2,4,64,expectedDim].join()&&v.dtype===dtype&&v.bytes===sizes[i],key+' payload')
    })
    check(proof.bytes===row.tensorBytes&&proof.pages===row.physicalPages,key+' bytes/pages')
    check(row.parent.length===proof.parentPages&&row.parentBytes===row.parent.length*w.pageBytes,key+' parent')
    const ids=row.parent.slice()
    let tails=0
    row.branches.forEach((b,i)=>{
      const copy=b.newTokens>0&&row.prefix%profile.page!==0
      if(copy)tails++
      check(b.shared===row.parent.length-Number(copy),key+' shared prefix')
      check(b.private.length===proof.privatePages[i],key+' private pages')
      ids.push(...b.private)
    })
    check(ids.length===proof.pages&&ids.every((id,i)=>i===id),key+' distinct allocation IDs')
    check(tails===row.copiedTails,key+' copied tails')
    const counts=row.branches.map(b=>b.newTokens)
    if(key.startsWith('edge-')){
      check(key===['edge',bits,row.prefix,counts.length].join('-'),key+' label')
      const result=capacity(row.format,row.prefix,2,96*MiB)
      check(row.branches.every(b=>b.newTokens===2)&&
        row.branches.length===result.maxForks+Number(!proof.fits),key+' boundary')
    }else if(key.startsWith('padding-')){
      check(row.format==='q8'&&row.prefix===0&&counts.length===1&&key==='padding-'+counts[0],key+' padding')
    }else{
      const fixture={
        'mixed-fits':[...Array(10).fill(1),...Array(8).fill(2)],
        'mixed-over':[...Array(9).fill(1),...Array(9).fill(2)],
        'empty-forks':[0,0,1,2,65,66]
      }[key]
      check(row.format==='q8'&&row.prefix===1023&&fixture&&counts.join()===fixture.join(),key+' fixture')
    }
  }
  for(const n of [33,36,37,64,65]){
    check(observed.compactBF16[n]===n*width('bf16').pageBytes/profile.page,'Compact baseline '+n)
    check(seen.has('padding-'+n),'Missing padded comparison '+n)
  }
  for(const name of ['mixed-fits','mixed-over','empty-forks']) check(seen.has(name),'Missing '+name)
  for(const bits of [4,8,16]){
    for(const prefix of [1023,1024]){
      const {maxForks}=capacity(bits===16?'bf16':'q'+bits,prefix,2,96*MiB)
      for(const count of [maxForks,maxForks+1]) check(seen.has(['edge',bits,prefix,count].join('-')),'Missing edge')
    }
  }
  check(seen.size===20,'Unexpected case count')
  return seen.size
}
