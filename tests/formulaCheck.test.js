import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import ExcelJS from 'exceljs'
import {formulaResult} from '../src/formulaCheck.js'

test('公式复核：四则、百分数、括号、绝对引用、正负取整',()=>{
  const values=[[1,2,3],['  ','6%',5],['0.125']]
  const check=s=>formulaResult(s,(r,c)=>values[r-1]?.[c-1])
  assert.equal(check('=ROUND( (A1 + $B1 * c$1) * (1+$B$2), 2 )'),7.42)
  assert.equal(check('SUM($A$1:B2, C1:C2, 2*3)'),17.06)
  assert.equal(check('round(-1.005,2)'),-1.01)
  assert.equal(check('ROUND(-125,-1)'),-130)
  assert.equal(check('A3 / 2 - 6%'),0.0025)
  assert.equal(check('SUM(C2:A1)'),11.06)
  assert.equal(formulaResult('$Aa$10',(r,c)=>r+c),37)
})
test('公式复核：跨表、非法输入、过大区域、除零和未知函数均返回 null',()=>{
  for(const s of ['',' ','SUM()','SUM(A1:A100000)','INDIRECT(A1)','A1/0','A1  B1','ROUND(1)','SUM(A1:)','A1+','1;2','Sheet2!A1','A1:B1','A0','XFE2','A1048577','('.repeat(50)+'1'+')'.repeat(50)]){
    assert.equal(formulaResult(s,()=>1),null,s)
  }
  assert.equal(formulaResult('A1',()=>'标题'),null)
  assert.equal(formulaResult('A1',()=>{throw Error('missing')}),null)
})
test('07 原表整改：八个公式逐一回算与原缓存相符，修改输入后按最新值复核合计',async()=>{
  const b=new ExcelJS.Workbook()
  await b.xlsx.load(await readFile(new URL('../交付资料/07-复杂表头-原表整改演示.xlsx',import.meta.url)))
  const ws=b.getWorksheet('报价单')
  const edited=new Map()
  function calculate(row){
    return formulaResult(ws.getCell(row,8).formula,(r,c)=>edited.get(r+':'+c)??ws.getCell(r,c).value)
  }
  const rows=[6,7,8,9,10,12,13,14]
  for(const row of rows){
    const value=calculate(row)
    assert.equal(value,ws.getCell(row,8).result)
    edited.set(row+':8',value)
  }
  edited.set('6:3',6);edited.set('7:6',10);edited.set('8:7',32);edited.set('11:8',380)
  for(const row of rows)edited.set(row+':8',calculate(row))
  assert.equal(edited.get('12:8'),3648)
  assert.equal(edited.get('13:8'),218.88)
  assert.equal(edited.get('14:8'),3866.88)
})
