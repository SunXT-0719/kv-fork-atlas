import test from 'node:test'
import assert from 'node:assert/strict'
import {additional,audit,capacity,ledger,MiB,width} from '../scripts/ledger.mjs'
import {cards,checkCards,observations} from '../scripts/cards.mjs'

// A token-at-a-time allocator has no ceiling or remainder arithmetic. Old pages
// remain reachable through the parent. The first store to a shared tail copies it.
function simulate(prefix,children){
  let pages=0
  function write(stack,count){
    for(let i=0;i<count;i++){
      const last=stack.at(-1)
      if(!last||last.used===64){
        stack.push({used:1,pinned:false})
        pages++
      }else if(last.pinned){
        stack.pop()
        stack.push({used:last.used+1,pinned:false})
        pages++
      }else last.used++
    }
  }
  const parent=[]
  write(parent,prefix)
  for(const p of parent)p.pinned=true
  for(const n of children)write([...parent],n)
  return pages
}

test('token-by-token allocator checks every tail position on both sides of two boundaries',()=>{
  for(let p=0;p<=129;p++){
    for(let n=0;n<=130;n++){
      const lengths=[n,0,130-n,1]
      const pages=simulate(p,lengths)
      const actual=ledger('q8',p,lengths,0)
      assert.equal(actual.pages,pages)
      assert.equal(actual.bytes,pages*2359296)
      assert.equal(actual.privatePages[0],additional(p,n))
    }
  }
})

test('inverse capacity is maximal at exact boundaries and ±1 byte',()=>{
  for(const [f,size] of [['bf16',4194304],['q8',2359296],['q4',1310720]]){
    assert.equal(width(f).pageBytes,size)
    for(const prefix of [0,1,62,63,64,65,127,128,129]){
      for(const n of [1,2,63,64,65,127,128,129]){
        for(let units=1;units<=13;units++){
          for(const d of [-1,0,1]){
            const budget=units*size+d
            const c=capacity(f,prefix,n,budget)
            if(c.maxForks===null){
              assert.equal(c.status,'PARENT_OVER')
              assert.ok(simulate(prefix,[])*size>budget)
              continue
            }
            const list=Array(c.maxForks).fill(n)
            assert.equal(simulate(prefix,list)*size,c.atLimit)
            assert.equal(simulate(prefix,[...list,n])*size,c.oneMore)
            assert.ok(c.atLimit<=budget&&c.oneMore>budget)
          }
        }
      }
    }
  }
})

test('Q8 aligned tail and ragged batch flip admission at a single token',()=>{
  assert.equal(capacity('q8',1023,2,96*MiB).maxForks,13)
  assert.equal(capacity('q8',1024,2,96*MiB).maxForks,26)
  const batch=[...Array(10).fill(1),...Array(8).fill(2)]
  assert.equal(ledger('q8',1023,batch,96*MiB).balance,1.5*MiB)
  batch[9]++
  assert.equal(ledger('q8',1023,batch,96*MiB).balance,-0.75*MiB)
})

test('idle children share even the tail and positive growth can have zero capacity',()=>{
  assert.deepEqual(ledger('bf16',1,[0,0],4*MiB).privatePages,[0,0])
  assert.equal(capacity('bf16',1,1,4*MiB).maxForks,0)
  assert.equal(capacity('bf16',1,1,4*MiB-1).maxForks,null)
  assert.equal(ledger('q4',0,[0],0).fits,true)
  assert.throws(()=>capacity('q4',0,0,0))
})

test('rejects invalid counts, sparse arrays, unknown formats and unsafe totals',()=>{
  for(const bad of [NaN,Infinity,-1,0.5,'1',undefined,null,2**53]){
    assert.throws(()=>additional(0,bad))
    assert.throws(()=>capacity('q8',bad,1,0))
    assert.throws(()=>ledger('q8',0,[1],bad))
  }
  for(const list of [[],[1,,2],{},null])assert.throws(()=>ledger('q8',1,list,0))
  assert.throws(()=>width('q3'))
  assert.throws(()=>ledger('q8',Number.MAX_SAFE_INTEGER,[0],0))
})

test('source integrity and default MCP excerpt headroom',()=>{
  checkCards()
  for(const [id,body] of Object.entries(cards)){
    assert.ok(Buffer.byteLength(body)+64<=1600,id+' might be truncated')
  }
  assert.equal(audit(observations),20)
})

test('corrupt shape, duplicate allocation, omitted tail, mislabeled row or wrong compact size stops replay',()=>{
  for(const change of [
    o=>o.rows[0].componentLayout[0].shape[3]--,
    o=>o.rows[1].branches[0].private[0]=0,
    o=>o.rows[0].copiedTails--,
    o=>o.rows[0].tensorBytes++,
    o=>o.rows[12].branches.reverse(),
    o=>o.rows[15].branches[0].newTokens++,
    o=>o.compactBF16['33']--,
    o=>o.rows.pop(),
    o=>o.rows.push(o.rows[0])
  ]){
    const altered=structuredClone(observations)
    change(altered)
    assert.throws(()=>audit(altered))
  }
})
