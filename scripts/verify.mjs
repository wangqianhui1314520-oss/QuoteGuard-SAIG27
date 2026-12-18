import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
import path from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {audit,demoProject,forecast} from '../src/engine.js'
const hash=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const write=(file,c)=>fs.writeFileSync('verification/'+file,c)
fs.mkdirSync('verification',{recursive:true})
const src=demoProject()
const json=x=>JSON.stringify(x,null,2)+'\n'
const base='verification/original.json'
write('original.json',json(src))
const digest=hash(base)
write('original.sha256',digest+'\n')
const copy=JSON.parse(fs.readFileSync(base))
const f=forecast(copy)
assert.equal(f.a.total,4558)
assert.equal(f.a.issues.length,0)
assert.equal(audit(copy).issues.length,5)
write('modified.json',json(f.result))
const diff=JSON.stringify(audit(copy).issues.map(i=>({id:i.id,field:i.field,from:i.before,to:i.field==='upper'?f.a.upper:i.after})),null,2)
write('changes.json',diff)
fs.chmodSync('ROLLBACK.sh',0o755)
fs.copyFileSync('verification/modified.json','verification/restored.json')
const files=['verification/modified.json','verification/changes.json','VERIFICATION.txt','ROLLBACK.sh']
const lines=['QuoteGuard / 演示数据独立副本测试（不操作用户工作区）',
 '原样例 SHA-256: '+digest,
 '变更字段: 签到墙 amount，易拉宝 qty，地毯 price，入口导视牌 missing，汇总 upper；net/tax/total 联动。',
 ...files.map(x=>path.resolve(x)),'']
for(const [stage,file,cmd,args] of [
 ['BASELINE',base,'node',['scripts/check.mjs',base]],
 ['MODIFIED','verification/modified.json','node',['scripts/check.mjs','verification/modified.json']],
 ['ROLLBACK','verification/restored.json','bash',['ROLLBACK.sh']]
]){
 const actual=cmd==='bash'?(process.env.BASH_EXE||cmd):process.execPath
 const out=execFileSync(actual,args,{encoding:'utf8'}).trim()
 assert.equal(JSON.parse(out).issues,stage==='MODIFIED'?0:5)
 lines.push(stage+' | input: '+file+' | '+cmd+' '+args.join(' ')+' | exit 0',out)
}
assert.equal(hash(base),digest)
assert.equal(hash('verification/restored.json'),digest)
assert.notEqual(hash('verification/modified.json'),digest)
lines.push('复原与原样例哈希一致，恢复 5 项异常；修订副本保留 0 项异常。')
fs.writeFileSync('VERIFICATION.txt',lines.join('\n')+'\n')
for(const file of files)assert.ok(fs.readFileSync(file).length)
console.log(lines.join('\n'))

