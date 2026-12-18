import assert from 'node:assert/strict'
import test from 'node:test'
import ExcelJS from 'exceljs'
import {demoProject,audit,fixIssue,recalc} from '../src/engine.js'
import {assemble,assignSources,binding,buildWorkbook,pastedSheet,readSheets,clientStatus,companyLogo} from '../src/sheets.js'

function corrected(){
  let p=demoProject()
  for(let i=0;i<5;i++)p=fixIssue(p,audit(p).issues[0])
  return p
}
const load=async data=>assemble(assignSources(await readSheets(data)))

test('内部四表原样回读，保留五处真实异常、工程信息和源行',async()=>{
  const source=demoProject()
  const bytes=await buildWorkbook(source)
  const parsed=await load(bytes)
  assert.equal(parsed.demo,false)
  assert.notEqual(parsed.id,source.id)
  for(const key of ['name','code','client','date','rate','expectedRate','inclusive','net','tax','total','upper'])assert.equal(parsed[key],source[key],key)
  assert.equal(parsed.rows[0].source,'报价单 第 8 行')
  assert.equal(parsed.rows[1].amount,600)
  assert.equal(parsed.points.length,5)
  assert.equal(parsed.prices.length,5)
  const a=audit(parsed)
  assert.equal(a.total,4579.2)
  assert.deepEqual(a.issues.map(i=>i.field),['amount','qty','price','missing','upper'])
  assert.deepEqual(a.issues.map(i=>i.title),audit(source).issues.map(i=>i.title))
})

test('禁止发出有错误的客户单，正确客户版仅含单表和对外字段',async()=>{
  await assert.rejects(buildWorkbook(demoProject(),{},'client'),/修复/)
  const p=corrected()
  p.prices.push({name:'不应展示的内部物料',unit:'个',price:9999})
  const data=await buildWorkbook(p,{name:'样例活动',note:'有效期 15 天'},'client')
  const sheets=await readSheets(data)
  assert.equal(sheets.length,1)
  assert.doesNotMatch(JSON.stringify(sheets),/不应展示的内部物料|约定税率|核验报告/)
  const r=assemble(assignSources(sheets))
  assert.equal(r.total,4558)
  assert.equal(r.tax,258)
  assert.equal(r.upper,'人民币肆仟伍佰伍拾捌元整')
  assert.equal(r.prices.length,0)
  assert.equal(r.points.length,0)
  assert.deepEqual(audit(r).issues,[])
})

test('粘贴 CSV 与制表符文本；识别列、单位、千分位金额和尺寸',()=>{
  const q=pastedSheet('订单名称：示例\n位置,物料,规格,数量,单位,单价,金额\n主场,主背板,8000×3000mm,1,平方米,80,"1,920.00"\n税率,6%\n税额,115.20\n含税合计,"2,035.20"')
  const p=pastedSheet('点位名称\t材料名称\t长(cm)\t宽(mm)\t单位\t件数\n主场\t主背板\t800\t3000\t㎡\t1','点位清单')
  const l=pastedSheet('物料名称\t单位\t参考价\n主背板\t平方米\t80','价格表')
  const parsed=assemble(assignSources([q,p,l]))
  assert.deepEqual([parsed.rows[0].length,parsed.points[0].length,parsed.points[0].width,parsed.rows[0].amount],[8,8,3,1920])
  assert.equal(audit(parsed).total,2035.2)
  assert.deepEqual(audit(parsed).issues,[])
})

test('只导入价格表保留项目、清除演示标记；列错配有提示',()=>{
  const prices=pastedSheet('物料名称\t单位\t参考价\n主背板\t平方米\t80','价格表')
  const parsed=assemble(assignSources([prices]),demoProject())
  assert.equal(parsed.prices.length,1)
  assert.equal(parsed.rows.length,4)
  assert.equal(parsed.demo,false)
  const b=binding(prices)
  assert.throws(()=>assemble({rows:b}),/数量/)
  b.fields.qty=b.fields.price
  assert.throws(()=>assemble({rows:b}),/重复/)
  assert.throws(()=>assemble({rows:binding(pastedSheet('名称\t数量\t单价\n牌子\t2块\t11'))}),/第 2 行/)
})

test('缓存值按数值读取，无缓存公式及无效容器明确拦截',async()=>{
  const book=new ExcelJS.Workbook(),ws=book.addWorksheet('报价')
  ws.addRow(['名称','数量','单价','金额'])
  ws.addRow(['画框',2,18,{formula:'B2*C2',result:36}])
  ws.addRow(['税率',.06]);ws.getCell('B3').numFmt='0%'
  const parsed=await load(await book.xlsx.writeBuffer())
  assert.equal(parsed.rows[0].amount,36)
  assert.equal(parsed.rate,6)
  ws.getCell('D2').value={formula:'B2*C2'}
  await assert.rejects(readSheets(await book.xlsx.writeBuffer()),/D2/)
  await assert.rejects(readSheets(new Uint8Array([1,2,3])),/xlsx/)
})

test('现场手改原表五处后重新导入，非模板答案亦能定位',async()=>{
  const file=await buildWorkbook(corrected())
  const book=new ExcelJS.Workbook()
  await book.xlsx.load(file)
  const ws=book.getWorksheet('报价单')
  ws.getCell('E5').value='9%'
  ws.getCell('I8').value=1000
  ws.getCell('F9').value=2
  ws.getCell('H10').value=77
  ws.getCell('C17').value='人民币贰元整'
  const errors=audit(await load(await book.xlsx.writeBuffer())).issues.map(i=>i.field)
  for(const field of ['rate','amount','qty','price','upper'])assert.ok(errors.includes(field),field)
})

test('含税、无客户、无参考表的项目仍可往返；模板保留手填区域',async()=>{
  const p=recalc({...corrected(),client:'',points:[],prices:[],inclusive:true})
  const rt=await load(await buildWorkbook(p))
  assert.equal(rt.inclusive,true)
  assert.equal(rt.client,'')
  assert.equal(rt.total,p.total)
  const t=await load(await buildWorkbook(p,{},'template'))
  assert.equal(t.rows[0].amount,'')
  assert.equal(t.total,'')
})

test('同组纵向合并点位按明细继承；明细税点与混合税率处理',async()=>{
  const book=new ExcelJS.Workbook(),ws=book.addWorksheet('报价')
  ws.addRow(['点位','物料名称','单位','数量','未税单价','税点'])
  ws.addRow(['展厅','画框','个',2,18,'3%'])
  ws.addRow(['','桌布','张',1,100,'3%'])
  ws.mergeCells('A2:A3')
  const parsed=await load(await book.xlsx.writeBuffer())
  assert.equal(parsed.rows[1].place,'展厅')
  assert.equal(parsed.rate,3)
  assert.equal(audit(parsed).total,140.08)
  ws.getCell('F3').value='9%'
  await assert.rejects(load(await book.xlsx.writeBuffer()),/多种税率/)
})

test('客户版将本地 PNG 等比内嵌；拒绝链接、伪造类型和超大输入',async()=>{
  const logo='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAACCAYAAAB/qH1jAAAAEklEQVR4AWLiqMn+j4yZGNAAAAAA//8AxWjSAAAABklEQVQDAL+0B73LtTqYAAAAAElFTkSuQmCC'
  assert.equal(companyLogo(logo).width,4)
  for(const invalid of ['https://example.org/image.png',logo.replace('png','jpeg'),logo.replace('png','svg+xml'),logo.repeat(6000)])assert.equal(companyLogo(invalid),null)
  const bytes=await buildWorkbook(corrected(),{logo,name:'企业名称'},'client')
  const book=new ExcelJS.Workbook()
  await book.xlsx.load(bytes)
  const sheet=book.getWorksheet('报价单')
  assert.equal(sheet.getImages().length,1)
  assert.equal(book.model.media[0].extension,'png')
  assert.equal(sheet.getCell('B1').text,'企业名称    /    物料报价单')
  const {width,height}=sheet.getImages()[0].range.ext
  assert.equal(width/height,2)
  const rt=await load(bytes)
  assert.equal(rt.total,4558)
})

test('即使只有 warn 也要独立拦截填报行和汇总不一致，含税口径同样核验',async()=>{
  for(const inclusive of [false,true]){
    const p=recalc({...corrected(),inclusive})
    p.rows[0].price=81
    const a=audit(p)
    a.issues=a.issues.map(x=>({...x,severity:'warn'}))
    assert.match(clientStatus(p,a),/填报金额与复算值/)
    await assert.rejects(buildWorkbook(p,{},'client'),/填报金额与复算值/)
    const revised=recalc(p),pass=audit(revised)
    assert.equal(clientStatus(revised,pass),'')
    assert.equal((await load(await buildWorkbook(revised,{},'client'))).total,pass.total)
    assert.match(clientStatus(revised,{...pass,total:pass.total+1}),/合计无法核平/)
  }
})
