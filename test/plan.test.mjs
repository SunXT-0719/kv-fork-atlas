import test from 'node:test'
import assert from 'node:assert/strict'
import {compare,evaluate,parse,plan} from '../scripts/plan.mjs'
import {inspect,proof} from '../scripts/receipts.mjs'
import {isolated} from '../scripts/workspace.mjs'
import {join} from 'node:path'

const calc=input=>evaluate(parse(input.split(' ')))

test('shows matched evidence only when the materialized layouts correspond',()=>{
  assert.deepEqual(calc('max q4 1023 2 96').backing.rows,['edge-4-1023-30','edge-4-1023-31'])
  assert.deepEqual(calc('batch q8 1023 0,0,1,2,65,66 96').backing.rows,['empty-forks'])
  assert.equal(calc('max q8 1000 2 96').backing.kind,'PROJECTION')
  assert.equal(calc('max q8 1024 2 0').result.status,'PARENT_OVER')
  assert.equal(calc('batch q8 0 34 96').backing.kind,'PROJECTION')
  assert.equal(calc('batch q8 0 33 96').result.differenceFromCompact,196608)
  assert.equal(calc('batch q8 0 36 96').result.differenceFromCompact,0)
  assert.ok(calc('batch q8 0 37 96').result.differenceFromCompact<0)
  assert.ok(calc('batch q8 0 65 96').result.differenceFromCompact>0)
})

test('CLI validates its bounded input vocabulary',()=>{
  for(const invalid of ['max q8 0 0 1','batch q8 1 4, 7','max q8 +1 4 8','max bf16 0 1 96.5',
    'max q8 0 999999999 1','x q8 0 1 2','batch q12 0 2 8','max q8 0 1 2 garbage']){
    assert.throws(()=>calc(invalid))
  }
  assert.throws(()=>calc('batch q8 0 '+Array(4097).fill(1).join(',')+' 1'))
})

test('literal valid receipts cannot certify a wrong number or missing caveat',async()=>{
  const answer=await plan(['max','q8','1023','2','96'])
  compare(JSON.parse(JSON.stringify(answer)),answer)
  assert.equal(answer.retrieval.links.length,3)
  for(const edit of [
    p=>p.result.maxForks=26, p=>p.request.prefix++, p=>delete p.caveat,
    p=>p.backing.rows.pop(),p=>p.retrieval.links.reverse(),p=>p.guaranteesFit=true
  ]){
    const altered=structuredClone(answer)
    edit(altered)
    assert.throws(()=>compare(altered,answer),/rejected/)
  }
})

test('a different genuine receipt cannot replace the requested one',async()=>{
  await isolated(({run})=>{
    const file=join(proof,'padding.receipt.json')
    assert.equal(inspect(run,'padding',file).link.card,'padding')
    assert.throws(()=>inspect(run,'capacity',file))
  })
})
