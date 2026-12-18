import test from 'node:test'
import assert from 'node:assert/strict'
import {analyzeSheets,prepare,declaredFor,example,mappingAlerts} from '../src/smartImport.js'
import {audit,forecast} from '../src/engine.js'
test('整单汇总只在本张表全部报价区都入选时参与核验，错大写与金额要分别检出',()=>{
 const input=example()
 input.rows.push(['未税合计',1030,'税额',61.8,'价税合计',1091.8],['人民币大写','人民币壹元整'])
 const all=analyzeSheets([input])
 assert.deepEqual(declaredFor(all),{net:1030,tax:61.8,total:1091.8,upper:'人民币壹元整'})
 const p=prepare(all)
 assert.deepEqual(audit(p).issues.map(i=>i.field),['amount','upper'])
 assert.equal(forecast(p).a.upper,'人民币壹仟零陆拾元整')
 const one=prepare(all.slice(1))
 assert.equal(one.total,'')
 assert.equal(one.upper,'')
})
test('分区各有独立汇总时不擅自拿最后一个覆盖整单',()=>{
 const input=example()
 input.rows.splice(5,0,['价税合计',455.8])
 input.rows.push(['价税合计',636])
 const all=analyzeSheets([input])
 assert.equal(declaredFor(all),null)
 assert.equal(prepare(all).total,'')
})
test('一列单价与另一列语义接近售价并存时需要人工确认',()=>{
 const input={id:'1',name:'冬日报价',rows:[['品名','件数','单价','建议零售价'],['展架',2,20,45]]}
 const [b]=analyzeSheets([input])
 assert.deepEqual(mappingAlerts(b).map(x=>x.key),['price'])
})
