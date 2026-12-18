import {test} from 'node:test'
import assert from 'node:assert/strict'
import ExcelJS from 'exceljs'
import JSZip from 'jszip'
import {patchXlsx} from '../src/patchXlsx.js'

const target='市集 & 试用'
const main='xl/worksheets/sheet2.xml'
async function source(){
  const book=new ExcelJS.Workbook()
  book.addWorksheet('索引').getCell('A1').value='开幕式'
  const sheet=book.addWorksheet(target)
  sheet.getColumn(1).width=22
  sheet.views=[{state:'frozen',ySplit:2}]
  sheet.mergeCells('A1:D1')
  sheet.getCell('A1').value='标题'
  sheet.getRow(2).values=['名称','数量','单价','行金额','税率','税额']
  sheet.getRow(3).values=['折页',2,30,{formula:'B3*C3',result:60},0.13,{formula:'D3*E3',result:7.8}]
  sheet.getRow(3).height=28
  sheet.getCell('A3').font={bold:true,color:{argb:'FF154039'}}
  sheet.getCell('D3').numFmt='0.00'
  sheet.getCell('E3').numFmt='0.00%'
  sheet.getCell('A4').value='原备注'
  sheet.getCell('E4').value='非改动列'
  sheet.getRow(5).height=9
  sheet.getCell('A7').value='合计'
  sheet.getCell('D7').value={formula:'SUM(D3:D6)',result:60}
  book.addWorksheet('保留', {state:'veryHidden'}).getCell('B2').value='未动'
  const pic=book.addImage({base64:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',extension:'png'})
  sheet.addImage(pic,'G2:G3')
  return book.xlsx.writeBuffer()
}
async function reopen(bytes){
  const book=new ExcelJS.Workbook()
  await book.xlsx.load(bytes)
  return book.getWorksheet(target)
}
async function transform(bytes,file,fn){
  const zip=await JSZip.loadAsync(bytes)
  zip.file(file,fn(await zip.file(file).async('string')))
  return zip.generateAsync({type:'uint8array'})
}
test('原表整改：保留单据样式、合并、图片、冻结列、隐藏表、公式，刷新缓存和百分比',async()=>{
  const original=await source(),snapshot=Buffer.from(original)
  const {bytes,formulas,warnings}=await patchXlsx(original,target,[
    {row:1,col:1,value:'春日 & 市集 <副本> 🙂'},
    {row:3,col:2,value:3},
    {row:3,col:4,value:90},
    {row:3,col:5,value:6,percent:true},
    {row:3,col:6,value:5.4},
    {row:7,col:4,value:90}
  ])
  assert.equal(formulas,3)
  assert.match(warnings.join(''),/重算/)
  assert.deepEqual(original,snapshot)
  const oldZip=await JSZip.loadAsync(original),newZip=await JSZip.loadAsync(bytes)
  for(const [path,entry] of Object.entries(oldZip.files)){
    if(entry.dir||[main,'xl/workbook.xml'].includes(path))continue
    assert.deepEqual(await newZip.file(path).async('uint8array'),await entry.async('uint8array'),path)
  }
  assert.match(await newZip.file('xl/workbook.xml').async('string'),/fullCalcOnLoad="1"/)
  const ws=await reopen(bytes)
  assert.equal(ws.getCell('C1').value,'春日 & 市集 <副本> 🙂')
  assert.equal(ws.getColumn(1).width,22)
  assert.equal(ws.views[0].state,'frozen')
  assert.equal(ws.getImages().length,1)
  assert.equal(ws.getCell('D3').numFmt,'0.00')
  assert.equal(ws.getCell('E3').value,0.06)
  assert.equal(ws.getCell('E3').numFmt,'0.00%')
  assert.deepEqual(ws.getCell('D3').value,{formula:'B3*C3',result:90})
  assert.deepEqual(ws.getCell('D7').value,{formula:'SUM(D3:D6)',result:90})
  assert.equal(ws.workbook.getWorksheet('保留').state,'veryHidden')
})
test('原表整改：跨过空白行，新建单元格继承样式，不移动汇总、行号或右侧备注',async()=>{
  const edits=[{row:4,col:3,value:120},{row:4,col:2,value:2},{row:4,col:4,value:240,formula:'B4*C4',styleRow:3}]
  for(const row of [5,6,9])edits.push(
    {row,col:4,value:9,formula:'B'+row+'*C'+row,styleRow:3},
    {row,col:3,value:3},{row,col:2,value:3},{row,col:1,value:'=保留为文本',styleRow:3}
  )
  const result=await patchXlsx(await source(),target,edits)
  const ws=await reopen(result.bytes)
  assert.equal(ws.getCell('E4').value,'非改动列')
  assert.equal(ws.getCell('A7').value,'合计')
  assert.equal(ws.getCell('B4').value,2)
  for(const row of [5,6,9]){
    assert.equal(ws.getCell('A'+row).value,'=保留为文本')
    assert.equal(ws.getCell('A'+row).font.bold,true)
    assert.equal(ws.getCell('D'+row).numFmt,'0.00')
    assert.equal(ws.getRow(row).height,28)
    assert.equal(ws.getCell('D'+row).result,9)
  }
})
test('原表整改：经明确确认后将冲突公式替换为值，保留其他原公式',async()=>{
  const {bytes,warnings}=await patchXlsx(await source(),target,[{row:3,col:4,value:50,replaceFormula:true}])
  const ws=await reopen(bytes)
  assert.equal(ws.getCell('D3').value,50)
  assert.equal(ws.getCell('D7').formula,'SUM(D3:D6)')
  assert.match(warnings.join(''),/替换/)
})
test('原表整改：空白工作表、非默认目标路径、无计算设置时插入计算属性',async()=>{
  let bytes=await source()
  const z=await JSZip.loadAsync(bytes)
  const ren='xl/worksheets/data.xml'
  const old=await z.file(main).async('string')
  z.file(ren,old.replace(/<sheetData>.*?<\/sheetData>/s,'<sheetData/>'))
  z.remove(main)
  const rel='xl/_rels/workbook.xml.rels'
  z.file(rel,(await z.file(rel).async('string')).replace('worksheets/sheet2.xml','/'+ren))
  const wb='xl/workbook.xml'
  z.file(wb,(await z.file(wb).async('string')).replace(/<calcPr[^>]+\/>/,''))
  bytes=await z.generateAsync({type:'uint8array'})
  const result=await patchXlsx(bytes,target,[{row:12,col:2,value:1000}])
  const fixed=await JSZip.loadAsync(result.bytes)
  assert.match(await fixed.file(ren).async('string'),/<row r="12"><c r="B12"><v>1000<\/v>/)
  assert.match(await fixed.file(wb).async('string'),/fullCalcOnLoad="1"/)
})
test('原表整改：列冲突、隐藏目标、非主合并格、共享公式区、受保护单据和外部链接均不写回',async()=>{
  const bytes=await source()
  const edit={row:3,col:2,value:2}
  await assert.rejects(patchXlsx(bytes,target,[edit,edit]),/多个不同字段/)
  await assert.rejects(patchXlsx(bytes,'保留',[edit]),/隐藏/)
  await assert.rejects(patchXlsx(bytes,target,[{row:1,col:2,value:'金额'}]),/合并/)
  const locked=await transform(bytes,main,s=>s.replace('</sheetData>','</sheetData><sheetProtection sheet="1"/>'))
  await assert.rejects(patchXlsx(locked,target,[edit]),/保护/)
  const shared=await transform(bytes,main,s=>s.replace('<f>B3*C3','<f t="shared" ref="D3:D6" si="0">B3*C3'))
  await assert.rejects(patchXlsx(shared,target,[{row:4,col:4,value:1}]),/公式组/)
  const rel=await transform(bytes,'xl/_rels/workbook.xml.rels',s=>s.replace('Id="rId1"','Id="rId1" TargetMode="External"'))
  await assert.rejects(patchXlsx(rel,target,[edit]),/外部连接/)
  await assert.rejects(patchXlsx(bytes,target,[{...edit,formula:'WEBSERVICE("test")'}]),/外部/)
})
