// Isolate each publisher and recipient. Never read or edit an existing Knolo setup.
import {execFileSync} from 'node:child_process'
import {mkdtempSync,realpathSync,readFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {root} from './cards.mjs'

const cli = name=>join(root,'node_modules','@knolo',name,'bin',name==='cli'?'knolo.mjs':'knolo-'+name+'.mjs')
export const json = name=>JSON.parse(readFileSync(name,'utf8'))
export const pretty = value=>JSON.stringify(value,null,2)+'\n'

export async function isolated(action){
  const home=mkdtempSync(join(realpathSync(tmpdir()),'kv-fork-'))
  const env={HOME:home,USERPROFILE:home,LANG:'en_US.UTF-8',PATH:process.env.PATH}
  for(const key of ['SystemRoot','WINDIR','TEMP','TMP','TMPDIR']){
    if(process.env[key])env[key]=process.env[key]
  }
  const opts={env,cwd:home}
  const run=(name,...args)=>execFileSync(process.execPath,[cli(name),...args],
    {...opts,encoding:'utf8',timeout:30000,maxBuffer:4<<20,stdio:['ignore','pipe','pipe']})
  try{return await action({home,run,opts,cli})}
  finally{rmSync(home,{recursive:true,force:true})}
}
