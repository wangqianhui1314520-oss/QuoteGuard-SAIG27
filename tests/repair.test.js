import assert from 'node:assert/strict'
import test from 'node:test'
import {readFile} from 'node:fs/promises'
import ExcelJS from 'exceljs'
import {assemble,assignSources,readSheets} from '../src/sheets.js'
import {repairPlan,writeRepair} from '../src/repair.js'
import {audit} from '../src/engine.js'
for(const [name,total] of [['07-复杂表头-原表整改演示',3866.88],['02-江城创意节-待核验',4558]]){
 test('原表回写与实际回读：'+name,async()=>{
  const bytes=await readFile(new URL('../交付资料/'+name+'.xlsx',import.meta.url))
  const copy=Buffer.from(bytes)
  const b=assignSources(await readSheets(bytes)),p=assemble(b)
  const plan=repairPlan(p,b.rows)
  assert.equal(plan.before.issues.length,5);assert.equal(plan.conflicts.length,0)
  const out=await writeRepair(bytes,b.rows,plan)
  assert.deepEqual(copy,bytes)
  const reopened=assemble(assignSources(await readSheets(out.bytes)))
  assert.equal(audit(reopened).issues.length,0)
  assert.equal(reopened.total,total)
  assert.equal(reopened.upper,plan.after.upper)
  if(name.startsWith('07'))assert.equal(out.formulas,9)
 })
}
test('无缓存的简单公式在原表模式可独立核对，错误公式必须二次确认',async()=>{
 const book=new ExcelJS.Workbook()
 const ws=book.addWorksheet('报价单')
 ws.addRows([['物料名称','数量','单价','行金额'],['门牌',3,10,{formula:'B2*C2+10'}]])
 const bytes=await book.xlsx.writeBuffer()
 const b=assignSources(await readSheets(bytes,{simpleFormulas:true}))
 const p=assemble(b),plan=repairPlan(p,b.rows)
 assert.equal(p.rows[0].amount,40)
 assert.deepEqual(plan.conflicts,['D2'])
 await assert.rejects(writeRepair(bytes,b.rows,plan),/冲突公式/)
 const out=await writeRepair(bytes,b.rows,plan,true)
 assert.equal(out.result.net,30)
})
