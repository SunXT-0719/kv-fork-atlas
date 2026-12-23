const $=id=>document.getElementById(id)
const show=(id,text)=>{$(id).textContent=text}
let zh=false, guess=13
const lang=(en,cn)=>zh?cn:en
const unit=n=>n/MiB+' MiB'
const names={
  capacity:['Branch capacity','分支容量'],ragged:['Uneven growth','不同长度'],
  padding:['Page padding','页内空位'],ownership:['Tail ownership','尾页归属'],
  affine:['Affine overhead','量化开销'],limits:['Scope limits','适用边界']
}

function pageRow(label,oldCount,newCount,privateCopy=false){
  const block=document.createElement('div')
  block.className='page'
  const l=document.createElement('span')
  l.textContent=label
  const cells=document.createElement('div')
  cells.className='slots'
  cells.setAttribute('aria-hidden','true')
  for(let i=0;i<64;i++){
    const el=document.createElement('i')
    el.className=i<oldCount?(privateCopy?'copy':'old'):i<oldCount+newCount?'new':''
    cells.append(el)
  }
  block.append(l,cells)
  $('visual').append(block)
}

function draw(prefix,tokens,forkPages){
  const partial=prefix%64, taken=Math.min(64-partial,tokens)
  $('visual').replaceChildren()
  if(prefix>0)pageRow(lang('Parent tail','前缀尾页'),partial||64,0)
  pageRow(lang('Child · 1','子页 1'),partial,taken,true)
  if(forkPages>1)pageRow(lang('Child · 2','子页 2'),0,Math.min(tokens-taken,64))
  const extra=forkPages>2?lang(' Diagram shows the first two private pages.',' 仅画出前两张私有页。'):''
  const privateSize=forkPages+' private '+(forkPages===1?'page':'pages')
  const msg=partial?
    lang(`Copy the ${partial} green ${partial===1?'slot':'slots'}. The first page fits ${taken} new ${taken===1?'token':'tokens'} in orange. Each branch needs ${privateSize}.`,
    `先复制绿色的 ${partial} 个已用位置。橙色代表新词元，第一页可放入 ${taken} 个。每条续写需要 ${forkPages} 张私有页。`):
    lang(`No partial tail to copy. Each branch starts with a new page and needs ${privateSize}. Orange marks new tokens.`,
    `没有要复制的残页。每条续写从新页开始，共需 ${forkPages} 张私有页。橙色代表新词元。`)
  show('visualHint',msg+extra)
}

function update(){
  const f=$('format').value, p=$('prefix').valueAsNumber
  const t=$('tokens').valueAsNumber, m=$('budget').valueAsNumber
  const invalid=!Number.isInteger(t)||!Number.isInteger(m)||t<1||m<0||m>4096||t>4096
  $('answer').hidden=invalid
  $('invalid').hidden=!invalid
  document.querySelector('.explain').hidden=invalid
  show('prefixLabel',p)
  for(const [id,n] of [['left',1023],['right',1024]])$(id).setAttribute('aria-pressed',String(n===p))
  if(invalid){
    show('invalid',lang('Use whole MiB from 0 to 4096 and 1 to 4096 new tokens.','预算填 0 到 4096 的整数，每条新增词元数填 1 到 4096 的整数。'))
    return
  }
  const bytes=m*MiB, w=width(f).pageBytes
  const res=capacity(f,p,t,bytes)
  const {parentPages:base,pagesPerFork:k,maxForks:count}=res
  const over=count===null
  const ids=over?[]:[count,count+1].map((n,i)=>data.rows.find(r=>r.format===f&&r.prefix===p&&
    r.branches.length===n&&r.branches.every(br=>br.newTokens===t)&&r.tensorBytes===(i?res.oneMore:res.atLimit))?.case)
  const supported=ids.length===2&&ids.every(Boolean)
  const forParent=base*w, forChildren=over?0:res.atLimit-forParent
  show('badge',supported?lang('Both edges measured','边界两侧均有实测'):lang('Calculated projection','公式推算'))
  $('badge').classList.toggle('projected',!supported)
  show('formatInfo',f.toUpperCase()+' · '+unit(w)+lang(' / page',' / 页'))
  show('count',over?'—':count)
  $('count').nextElementSibling.textContent=lang(count===1?'branch':'branches','条续写')
  show('reason',over?lang('The parent alone exceeds this KV allowance.','前缀本身已超出 KV 预算。'):
    lang(`${base} parent + ${count} × ${k} private = ${base+count*k} ${base+count*k===1?'page':'pages'}`,
    `${base} 张前缀页 + ${count} × ${k} 张私有页，共 ${base+count*k} 页`))
  $('boundary').replaceChildren()
  for(const text of [
    over?lang('Parent ','前缀用量 ')+unit(forParent):lang('At limit ','上限用量 ')+unit(res.atLimit),
    over?lang('Short by ','缺少 ')+unit(forParent-bytes):lang('One more ','再加一条 ')+unit(res.oneMore)]){
    const tag=document.createElement('span')
    tag.textContent=text
    $('boundary').append(tag)
  }
  const full=Math.max(bytes,forParent,1)
  $('shared').style.width=100*forParent/full+'%'
  $('kids').style.width=100*forChildren/full+'%'
  show('k1',lang('Parent ','前缀 ')+unit(forParent))
  show('k2',lang('Children ','续写 ')+unit(forChildren))
  show('k3',lang('Unused ','剩余 ')+unit(over?0:bytes-res.atLimit))
  show('measured',supported?ids.join(' · '):lang('No matching pair of hardware rows','没有完全匹配的两组硬件记录'))
  draw(p,t,k)
}

function judge(){
  const c=capacity('q8',1023,2,96*MiB)
  const cost=ledger('q8',1023,Array(guess).fill(2),96*MiB)
  const ok=guess===c.maxForks
  $('yes').setAttribute('aria-pressed',String(guess===13))
  $('no').setAttribute('aria-pressed',String(guess===26))
  show('fixedReceipt',lang('Stored retrieval · OK · ','检索回执通过 · ')+JSON.parse(data.sources[0].verify).receiptId)
  show('judgment',ok?lang('Recalculation passes · ','复算通过 · ')+unit(cost.bytes):
    lang('Rejected · ','复算拒绝 · ')+unit(cost.bytes)+' > 96 MiB')
  $('judgment').classList.toggle('bad',!ok)
}

function source(){
  const info=data.sources[$('source').selectedIndex]
  show('body',info.text)
  show('query',info.query)
  show('raw',info.verify+'\n'+info.cite)
  show('cmd',['npm ci --ignore-scripts --no-audit --no-fund','npm test','npm run verify',
    ...['verify','cite'].map(op=>'npx --no-install knolo receipt '+op+' '+info.file+' --pack pack/files.v5')].join('\n'))
}
$('receipt').onclick=()=>{
  const info=data.sources[$('source').selectedIndex]
  const link=document.createElement('a')
  link.download=info.card+'.receipt.json'
  link.href=URL.createObjectURL(new Blob([info.raw],{type:'application/json'}))
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}
$('source').onchange=source
function refresh(){
  document.documentElement.lang=zh?'zh':'en'
  show('lang',zh?'English':'中文')
  const current=$('source').selectedIndex
  $('source').replaceChildren(...data.sources.map(s=>new Option(lang(...names[s.card]),s.card)))
  $('source').selectedIndex=Math.max(0,current)
  for(const item of document.querySelectorAll('[data-en]'))item.textContent=lang(item.dataset.en,item.dataset.zh)
  update()
  judge()
  source()
}
$('lang').onclick=()=>{zh=!zh;refresh()}
for(const key of ['budget','tokens','format','prefix'])$(key).oninput=update
$('yes').onclick=()=>{guess=13;judge()}
$('no').onclick=()=>{guess=26;judge()}
$('left').onclick=()=>{$('prefix').value=1023;update()}
$('right').onclick=()=>{$('prefix').value=1024;update()}
$('reset').onclick=()=>{
  $('format').value='q8'
  $('prefix').value=1023
  $('tokens').value=2
  $('budget').value=96
  update()
}
zh=location.hash==='#zh'
refresh()
