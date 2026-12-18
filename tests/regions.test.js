import test from 'node:test'
import assert from 'node:assert/strict'
import ExcelJS from 'exceljs'
import {assemble,binding,readSheets,records} from '../src/sheets.js'
import {splitRegions} from '../src/regions.js'
import {analyzeSheets,prepare,needsReview} from '../src/smartImport.js'

const source=rows=>({id:'s1',name:'现场业务',file:'示例.xlsx',format:'xlsx',bytes:new ArrayBuffer(1),rows})
const link=s=>binding(s,s.region.headerIndex)
const details=s=>records(s.region.kind,link(s))

test('纵向多段报价：继承项目及税率，保留源行号，不把全表合计和大写误算为分区金额',()=>{
  const sheet=source([
    ['项目名称：夏季展览','税率：3%','客户','甲方'],
    ['展厅报价'],
    ['点位','物料名称','数量','单价','金额'],
    ['中厅','宣传栏',2,50,100],
    ['本组小计',100],[],
    ['分会场'],
    ['品名','规格尺寸','件数','计量单位','价格','合价'],
    ['海报','3×2',2,'平方米',20,240],
    ['未税合计',340,'税额',10.2,'价税合计',350.2],
    ['人民币大写：人民币叁佰伍拾元贰角']
  ])
  const original=structuredClone(sheet)
  const regions=splitRegions(sheet)
  assert.deepEqual(sheet,original)
  assert.deepEqual(regions.map(s=>s.region.label),['A3:E4','A8:F9'])
  assert.equal(new Set(regions.map(s=>s.id)).size,2)
  for(const s of regions){
    assert.equal(s.region.sourceId,'s1')
    assert.equal(s.region.sourceName,'现场业务')
    assert.equal(s.file,sheet.file)
    assert.equal('bytes' in s,false)
    const p=assemble({rows:link(s)})
    assert.deepEqual([p.name,p.client,p.rate],['夏季展览','甲方',3])
    assert.deepEqual([p.net,p.tax,p.total,p.upper],['','','',''])
    assert.equal(p.rows.length,1)
    assert.deepEqual(splitRegions(s),[s])
  }
  assert.equal(details(regions[0])[0].name,'宣传栏')
  const r=details(regions[1])[0]
  assert.deepEqual([r.name,r.qty,r.length,r.width,r.amount],['海报',2,3,2,240])
  assert.match(r.source,/第 9 行/)
})

test('同页并排报价、点位、参考价：有无分隔列都不串表',()=>{
  for(const gap of [0,1,2]){
    const space=Array(gap).fill('')
    const sheet=source([
      ['点位','名称','数量','单价','金额',...space,'点位','物料','件数','单位',...space,'品名','单位','参考价'],
      ['入口','灯笼',1,35,35,...space,'入口','灯笼',2,'个',...space,'灯笼','个',30],
      [...Array(5+gap).fill(''),'入口','对联',1,'副',...space,'对联','副',12]
    ])
    const regions=splitRegions(sheet)
    assert.deepEqual(regions.map(s=>s.region.kind),['rows','points','prices'])
    const p=assemble(Object.fromEntries(regions.map(s=>[s.region.kind,link(s)])))
    assert.deepEqual(p.rows.map(r=>[r.name,r.qty,r.price,r.amount]),[['灯笼',1,35,35]])
    assert.deepEqual(p.points.map(r=>[r.name,r.qty]),[['灯笼',2],['对联',1]])
    assert.deepEqual(p.prices.map(r=>[r.name,r.price]),[['灯笼',30],['对联',12]])
    assert.equal(link(regions[2]).fields.name,9+gap*2)
    assert.equal(regions[2].rows[1][0],'')
  }
})

test('横向错层表头：另一块从较低行开始，左侧长明细仍然完整',()=>{
  const sheet=source([
    ['品名','单价','数量'],
    ['背板',50,3,'','物料名称','数量','价格'],
    ['展架',100,5,'','画面',3,77],
    ['立柱',35,1],
    ['灯',2,20]
  ])
  const regions=splitRegions(sheet)
  assert.deepEqual(regions.map(s=>s.region.label),['A1:C5','E2:G3'])
  assert.deepEqual(details(regions[0]).map(r=>r.name),['背板','展架','立柱','灯'])
  assert.equal(details(regions[1])[0].name,'画面')
})

test('同表重复打印表头，内部分组无新表头不打断；远处表头不受首次搜索范围影响',()=>{
  const head=['位置','名称','数量','单位','单价']
  const sheet=source([head,['入口','立牌',1,'座',32],['一、内场'],['中厅','海报',3,'张',12],...Array.from({length:60},()=>[]),
    head,['舞台','电脑',2,'台',380],['总计',828.92]])
  const regions=splitRegions(sheet)
  assert.equal(regions[1].region.headerIndex,64)
  assert.deepEqual(regions.flatMap(details).map(r=>r.name),['立牌','海报','电脑'])
  assert.equal(assemble({rows:link(regions[1])}).total,'')
})

test('真实 Excel 多层合并表头：保留尺寸单位与后续分区的原始行号',async()=>{
  const book=new ExcelJS.Workbook(),ws=book.addWorksheet('同页')
  ws.addRows([
    ['位置','物料','规格尺寸(mm)',null,'数量','价格','合价'],
    [null,null,'长','宽',null,null,null],
    ['入口','喷画',3000,2000,2,30,360],
    ['表二'],
    ['品名','单价','数量'],
    ['音响',120,4]
  ])
  for(const r of ['A1:A2','B1:B2','C1:D1','E1:E2','F1:F2','G1:G2','A4:G4'])ws.mergeCells(r)
  const [sheet]=await readSheets(await book.xlsx.writeBuffer())
  const parts=splitRegions(sheet)
  assert.equal(parts.length,2)
  assert.equal(parts[0].region.headerIndex,1)
  const r=details(parts[0])[0]
  assert.deepEqual([r.length,r.width,r.price],[3,2,30])
  assert.match(details(parts[1])[0].source,/第 6 行/)
})

test('单表多分组、重复面积和计数列、无数据的重复表头均走原表路径',()=>{
  const head=['位置','物料名称','件数','面积','单位','单价','金额']
  for(const data of [
    [head,['一、入口物料'],['外场','木板',1,2,'块',20,20],['本组小计',20],['二、中庭'],['内场','立柱',1,3,'根',30,30]],
    [head,['外场','木板',1,2,'块',20,20],head,['人民币大写','人民币贰拾元整']],
    [['未命名文档'],[],['客户','本地示例']]
  ]){
    const s=source(data)
    const sections=splitRegions(s)
    assert.equal(sections.length,1)
    assert.equal(sections[0],s)
    assert.equal(sections[0].bytes,s.bytes)
  }
})

test('相邻两组同义表头：局部重新识别并保留待核对提示，不能只导入第一组',()=>{
  const head=['制作项目描述','订制件数','对客单价']
  const s=source([[...head,...head],['饮水机',3,10,'白板',2,5]])
  s.formulas={'2:3':'5*2','2:6':'20/4'}
  const entries=analyzeSheets([s])
  assert.equal(entries.length,2)
  assert.ok(needsReview(entries))
  assert.deepEqual(entries.map(e=>e.b.sheet.formulas),[{'2:3':'5*2'},{'2:6':'20/4'}])
  assert.deepEqual(prepare(entries).rows.map(r=>[r.name,r.qty,r.price]),[['饮水机',3,10],['白板',2,5]])
})

test('同一张表上的多份独立报价若税率不同，不静默合并',()=>{
  const head=['名称','数量','单价','税率']
  const sheet=source([head,['立牌',1,50,'3%'],['合计金额',51.5],head,['桌布',2,15,'6%'],['税金合计',1.8]])
  const parts=splitRegions(sheet)
  assert.equal(parts.length,2)
  const projects=parts.map(s=>assemble({rows:link(s)}))
  assert.deepEqual(projects.map(p=>[p.rate,p.total,p.tax]),[[3,'',''],[6,'','']])
  assert.throws(()=>prepare(analyzeSheets([sheet])),/税率/)
})

test('独立区前置税率紧贴表头：只选第二块应取 13% 而非第一块的 6%',()=>{
  const head=['名称','数量','单价']
  for(const rows of [
    [['税率','6%'],head,['画框',1,20],['税率','13%'],head,['桌布',2,30]],
    [['报价税率：6%'],head,['画框',1,20],[],['二、场外'],['报价税率：13%'],head,['桌布',2,30]],
    [['税率','6%','','','税率','13%'],[...head,'',...head],['画框',1,20,'','桌布',2,30]],
    [head,['画框',1,20],['税率','6%'],head,['桌布',2,30],['税率','13%']]
  ]){
    const entries=analyzeSheets([source(rows)])
    assert.equal(entries.length,2)
    assert.deepEqual(entries.map(e=>prepare([e],{expectedRate:9}).rate),[6,13])
    for(const e of entries)assert.match(e.b.sheet.region.rateWarning,/税率/)
    assert.throws(()=>prepare(entries),/税率/)
  }
})
test('分区独立读取原税率、合同税率和计价口径，公共客户字段保留',()=>{
  const head=['名称','数量','单价']
  const input=source([
    ['客户','甲方'],
    ['合同税率','6%'],['报价税率','6%'],['计价口径','未税'],
    head,['灯牌',3,50],
    ['合同税率','9%'],['报价税率','13%'],['计价口径','含税'],
    head,['桌布',2,15]
  ])
  const entries=analyzeSheets([input])
  const output=entries.map(e=>prepare([e]))
  assert.deepEqual(output.map(p=>[p.rate,p.expectedRate,p.inclusive,p.client]),[[6,6,false,'甲方'],[13,9,true,'甲方']])
})
