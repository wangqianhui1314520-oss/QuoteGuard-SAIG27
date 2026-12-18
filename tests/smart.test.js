import test from 'node:test'
import assert from 'node:assert/strict'
import ExcelJS from 'exceljs'
import {readSheets,assignSources,assemble,metaPositions,binding,pastedSheet} from '../src/sheets.js'
import {audit} from '../src/engine.js'

test('合并表头、分节、公式、同行汇总的原始坐标相互独立',async()=>{
  const book=new ExcelJS.Workbook()
  const cover=book.addWorksheet('首页')
  cover.addRows([['名称','联系电话'],['图文中心','000000']])
  const ws=book.addWorksheet('舞台预算')
  ws.addRows([
    ['本次活动布置'],
    ['项目名称：湖畔剧场','客户单位','示例单位'],
    ['约定税率','6%','报价税率：6%'],
    ['布置区域','制作内容','规格尺寸（mm）',null,'计量单位','报价数量','费用',null,null],
    [null,null,'长','高',null,null,'单价（未税）','合价','税点'],
    ['一、入口物料'],
    ['入口','灯箱',2000,1500,'平米',2,30,{formula:'C7*D7/1000000*F7*G7',result:180},0.06],
    [null,'易拉宝',null,null,'个',2,30,60,'6%'],
    ['本组小计',240],
    ['布置区域','制作内容','长','高','计量单位','报价数量','单价（未税）','合价','税点'],
    ['未税合计',240,'增值税额',14.4,'价税合计',254.4],
    ['人民币大写：人民币贰佰伍拾肆元肆角'],
    ['备注：仅用于测试，不作交易依据。']
  ])
  for(const area of ['A1:I1','A4:A5','B4:B5','C4:D4','E4:E5','F4:F5','G4:I4','A6:I6','A7:A8','A12:I12'])ws.mergeCells(area)
  ws.getCell('I7').numFmt='0%'
  const sheets=await readSheets(await book.xlsx.writeBuffer())
  const links=assignSources(sheets)
  const b=links.rows
  assert.equal(b.sheet.name,'舞台预算')
  assert.equal(b.headerStart,3)
  assert.equal(b.index,4)
  assert.equal(b.fields.amount,7)
  assert.equal(b.fields.price,6)
  assert.equal(b.fields.width,3)
  assert.equal(b.sheet.formulas['7:8'],'C7*D7/1000000*F7*G7')
  assert.equal(b.sheet.percentCells['7:9'],true)
  assert.deepEqual(metaPositions(b),{
    rate:[{row:3,col:3,prefix:'报价税率：'},{row:7,col:9,prefix:''},{row:8,col:9,prefix:''}],
    upper:[{row:12,col:1,prefix:'人民币大写：'}],net:[{row:11,col:2,prefix:''}],
    tax:[{row:11,col:4,prefix:''}],total:[{row:11,col:6,prefix:''}]
  })
  const p=assemble(links)
  assert.equal(p.name,'湖畔剧场')
  assert.equal(p.client,'示例单位')
  assert.equal(p.rows.length,2)
  assert.equal(p.rows[1].source,'舞台预算 第 8 行')
  assert.equal(p.rows[1].place,'入口')
  assert.deepEqual([p.rows[0].length,p.rows[0].width],[2,1.5])
  assert.equal(p.inclusive,false)
  assert.equal(p.total,254.4)
  assert.deepEqual(audit(p).issues,[])
})

test('不指定表名：跨表选择、尺寸星号、手选表头、无关工作表不占位',()=>{
  const notRelevant=pastedSheet('项目名称\t电话\n录制\t12345','订单')
  assert.deepEqual(assignSources([notRelevant]),{})
  const q=pastedSheet('样品报价\n产品名称\t计量单位\t规格\t数量\t单价（含税）\t总价\n展板\t平方米\t300cm * 100cm\t2\t53\t318\n税率：6%\n总价：318\n金额大写\t人民币叁佰壹拾捌元整','Sheet 01')
  const p=pastedSheet('Place\tItem Name\tUnit\tQuantity\n入口\t展板\t平方米\t2','Sheet 02')
  const r=pastedSheet('Unit\tMaterial Name\tReference Price\n平方米\t展板\t53','Sheet 03')
  const links=assignSources([notRelevant,r,q,p])
  assert.equal(links.rows.sheet,q)
  assert.equal(links.points.sheet,p)
  assert.equal(links.prices.sheet,r)
  assert.equal(binding(q,1).index,1)
  const project=assemble(links)
  assert.equal(project.inclusive,true)
  assert.deepEqual([project.rows[0].length,project.rows[0].width],[3,1])
  const a=audit(project)
  assert.equal(a.total,318)
  assert.equal(a.tax,18)
})

test('两段式列名与连续单位层不吞掉正文，首行数据可准确定位',()=>{
  const q=pastedSheet('区域\t物料名称\t尺寸\t\t件数\t单价\t金额\n\t\t长度\t宽度\t\t\t\n\t\t厘米\t毫米\t件\t元\t元\n南门\t横幅\t300\t2000\t2\t20\t240')
  const links=assignSources([q])
  assert.equal(links.rows.index,2)
  const p=assemble(links)
  assert.equal(p.rows[0].source,'粘贴内容 第 4 行')
  assert.deepEqual([p.rows[0].length,p.rows[0].width],[3,2])
  assert.deepEqual(audit(p).issues,[])
})
