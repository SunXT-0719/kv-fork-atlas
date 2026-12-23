// Optional browser test. Supply a local playwright-core and Chromium installation.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {root} from '../scripts/cards.mjs'
const {chromium}=await import(process.env.PW_MODULE||'playwright-core')
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_BIN,headless:true,chromiumSandbox:true})
try{
  const ctx=await browser.newContext({offline:true})
  const page=await ctx.newPage()
  const failures=[]
  page.setDefaultTimeout(4000)
  page.on('pageerror',e=>failures.push(e.message))
  page.on('request',req=>{if(/^https?:/.test(req.url()))failures.push('Unexpected request')})
  const by=id=>page.locator('#'+id)
  const count=async n=>assert.equal(await by('count').innerText(),String(n))
  await page.goto(pathToFileURL(join(root,'docs/index.html')).href)
  assert.deepEqual(failures,[])
  await count(13)
  assert.equal(await page.locator('.slots .new').count(),2)
  assert.equal(await page.locator('.slots .copy').count(),63)
  for(const [format,n] of Object.entries({q4:30,bf16:4,q8:13})){
    await by('format').selectOption(format)
    await count(n)
    await by('right').click()
    await count(2*n)
    assert.equal(await page.locator('.slots .copy').count(),0)
    await by('left').click()
    await count(n)
    assert.match(await by('badge').innerText(),/measured/)
  }
  await by('tokens').fill('0')
  assert.ok(await by('invalid').isVisible())
  assert.ok(!await page.locator('.explain').isVisible())
  await by('tokens').fill('1')
  await count(26)
  assert.match(await by('badge').innerText(),/projection/)
  await by('budget').fill('20')
  await count('—')
  await by('budget').fill('36')
  await count(0)
  await by('reset').click()
  await count(13)
  const receipt=await by('fixedReceipt').innerText()
  await by('no').click()
  assert.match(await by('judgment').innerText(),/Rejected.*153 MiB/)
  assert.equal(receipt,await by('fixedReceipt').innerText())
  await by('yes').click()
  assert.match(await by('judgment').innerText(),/passes/)
  for(const id of ['capacity','ragged','ownership','affine','padding','limits']){
    await by('source').selectOption(id)
    assert.equal(await by('body').textContent(),await readFile(join(root,'cards',id+'.md'),'utf8'))
    const [download]=await Promise.all([page.waitForEvent('download'),by('receipt').click()])
    assert.equal(await readFile(await download.path(),'utf8'),await readFile(join(root,'proof',id+'.receipt.json'),'utf8'))
  }
  await by('source').selectOption('capacity')
  await by('raw').evaluate(el=>el.parentElement.open=true)
  await by('body').evaluate(el=>el.parentElement.open=true)
  for(const lang of ['en','zh']){
    assert.equal(await page.locator('html').getAttribute('lang'),lang)
    for(const width of [320,375,430,680,720,850,1024,1440]){
      await page.setViewportSize({width,height:960})
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow '+width+' '+lang)
      if(process.env.SHOTS&&[375,1440].includes(width)){
        await page.evaluate(()=>window.scrollTo(0,0))
        await page.screenshot({path:join(process.env.SHOTS,lang+width+'.png')})
      }
    }
    await by('lang').click()
  }
  assert.deepEqual(failures,[])
  console.log('Offline app OK. 8 widths × 2 languages, 6 receipt downloads, thresholds, negative control.')
}finally{await browser.close()}
