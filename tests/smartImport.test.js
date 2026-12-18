import test from 'node:test'
import assert from 'node:assert/strict'
import {audit,forecast} from '../src/engine.js'
import {
  analyzeSheets,smartBinding,mappingAlerts,needsReview,prepare,
  example,sourceLabel,columnLabel,withField
} from '../src/smartImport.js'

// Deliberately use the reader's plain cell grids. No file, user workspace or model needed.
const grid=(name,rows)=>({id:crypto.randomUUID(),name,rows})
const setField=(entry,key,col)=>({...entry,b:withField(entry.b,key,col)})
const sheet=(label,price=100)=>grid(label,[
  ['税率','6%'],['物料名称','数量','单价','金额'],['灯箱',1,price,price],
  ['未税合计',price,'税额',price*0.06,'价税合计',price*1.06]
])

test('内置双区练习：候选需复核、保留物料行号、可查错和自动复算',()=>{
  const input=example(),original=structuredClone(input),entries=analyzeSheets([input])
  assert.deepEqual(entries.map(e=>e.role),['rows','rows'])
  assert.deepEqual(entries.map(e=>e.b.index),[2,6])
  assert.equal(needsReview(entries),true)
  assert.deepEqual(mappingAlerts(entries[0]).map(w=>w.key),['place','name','unit','qty','price','amount'])
  assert.deepEqual(mappingAlerts(entries[1]),[])
  assert.match(sourceLabel(entries[0].b),/湖畔市集.*A3:F5/)
  const p=prepare(entries),a=audit(p)
  assert.deepEqual(p.rows.map(r=>r.name),['导视立牌','签到台','背景布','灯架'])
  assert.match(p.rows[2].source,/第 8 行/)
  assert.deepEqual(a.issues.map(i=>i.field),['amount'])
  assert.equal(a.total,1091.8)
  assert.equal(audit(forecast(p).result).total,1060)
  assert.deepEqual(input,original)
  assert.notEqual(example().id,input.id)
})

test('规则模板：重复识别不触发语义确认，项目、尺寸、税额、大写及点位和参考价一致',()=>{
  const inputs=[
    grid('报价单',[
      ['项目名称','展览现场','计价口径','未税'],['税率','6%'],
      ['点位','物料名称','规格（米）','数量','单位','单价','金额'],
      ['主舞台','海报','3×2',2,'平方米',30,360],
      ['未税合计',360,'税额',21.6,'价税合计',381.6],['人民币大写','人民币叁佰捌拾壹元陆角']
    ]),
    grid('价格表',[['物料名称','单位','参考单价'],['海报','平方米',30]]),
    grid('点位清单',[['点位','物料名称','单位','数量','规格（米）'],['主舞台','海报','平方米',2,'3×2']])
  ]
  const entries=analyzeSheets(inputs)
  assert.deepEqual(entries.map(e=>e.role),['rows','prices','points'])
  assert.equal(needsReview(entries),false)
  const p=prepare(entries),a=audit(p)
  assert.equal(p.name,'展览现场')
  assert.deepEqual([p.rows[0].length,p.rows[0].width,p.rows[0].unit],[3,2,'㎡'])
  assert.deepEqual([p.prices.length,p.points.length],[1,1])
  assert.deepEqual([a.net,a.tax,a.total,a.upper],[360,21.6,381.6,'人民币叁佰捌拾壹元陆角'])
  assert.deepEqual(a.issues,[])
})

test('不规则表头位于第 66 行：用户逐列确认、原匹配不改变、不持久化推断信息',()=>{
  const input=grid('现场报价',[...Array.from({length:65},()=>[]),
    ['展台摆放区域','定制物料名称','本次采购数量','建议零售价','分项含税总金额','展会开票税率'],
    ['东厅','展板',2,100,'¥200','6%']
  ])
  const [entry]=analyzeSheets([input])
  assert.equal(entry.b.index,65)
  assert.equal(smartBinding(input,65).fields.price,3)
  const alerts=mappingAlerts(entry)
  assert.ok(alerts.length>0)
  const confirmed=alerts.reduce((e,w)=>setField(e,w.key,String(w.col)),entry)
  assert.equal(needsReview([entry]),true)
  assert.equal(needsReview([confirmed]),false)
  assert.deepEqual(mappingAlerts(entry),alerts)
  const p=prepare([confirmed])
  assert.match(p.rows[0].source,/第 67 行/)
  assert.deepEqual([p.rows[0].name,p.rows[0].price,p.rows[0].amount],['展板',100,200])
  assert.doesNotMatch(JSON.stringify(p),/近似「|样本为|suggestions|alerts/)
  assert.deepEqual([0,25,26,51,52,119].map(columnLabel),['A','Z','AA','AZ','BA','DP'])
})

test('含税、未税两列均匹配时提示，手选含税后按相同口径核算',()=>{
  const [entry]=analyzeSheets([grid('报价单',[['物料名称','数量','未税单价','含税单价'],['布景',2,100,106]])])
  assert.deepEqual(mappingAlerts(entry).map(w=>w.key),['price'])
  const selected=setField(entry,'price','3')
  assert.equal(mappingAlerts(selected).length,0)
  const p=prepare([selected]),a=audit(p)
  assert.deepEqual([p.inclusive,p.rows[0].price,a.net,a.tax,a.total],[true,106,200,12,212])
  assert.throws(()=>prepare([setField(selected,'price','')]),/单价/)
  assert.throws(()=>prepare([setField(selected,'price','1')]),/重复/)
})

test('拒绝把成本当售价；缺少必填列时允许改选而不猜值',()=>{
  for(const cost of ['成本单价','单价（成本）','Unit Cost']){
    const [bad]=analyzeSheets([grid('供应商报价',[['物料名称','数量',cost],['展架',2,50]])])
    assert.equal(bad.b.fields.price,undefined)
    assert.throws(()=>prepare([bad]),/单价/)
  }
  const [ok]=analyzeSheets([grid('报价单',[['物料名称','购买件数','成本单价','对客单价','分项总价'],['展架',2,50,80,160]])])
  assert.equal(prepare([ok]).rows[0].price,80)
  const [blank]=analyzeSheets([grid('原表',[['甲','乙','丙'],['布景',2,30]])])
  assert.throws(()=>prepare([blank]),/物料名称/)
  const manual=['name','qty','price'].reduce((e,key,j)=>setField(e,key,String(j)),blank)
  assert.equal(audit(prepare([manual])).net,60)
})

test('并排报价、点位、价格独立定位，忽略区域不参与复核或合并',()=>{
  const input=grid('工作簿1',[
    ['点位','物料名称','数量','单价','金额','','点位','物料名称','需求数量','单位','','物料名称','单位','标准单价'],
    ['展区','海报',2,30,60,'','展区','海报',2,'个','','海报','个',30]
  ])
  const entries=analyzeSheets([input])
  assert.deepEqual(entries.map(e=>e.role),['rows','points','prices'])
  assert.deepEqual(entries.map(e=>e.b.fields.name),[1,7,11])
  assert.equal(needsReview(entries),true)
  const p=prepare(entries)
  assert.deepEqual([p.rows.length,p.points.length,p.prices.length],[1,1,1])
  assert.deepEqual(audit(p).issues,[])
  const ignored={...entries[2],role:''}
  assert.deepEqual(mappingAlerts(ignored),[])
  assert.equal(prepare([...entries.slice(0,2),ignored]).prices.length,0)
})

test('多个独立报价默认只勾选一张；显式合并后不沿用任意分表的原始合计',()=>{
  const first=sheet('甲报价'),second=sheet('乙报价',200)
  const entries=analyzeSheets([first,second])
  assert.equal(entries.filter(e=>e.role==='rows').length,1)
  assert.equal(needsReview(entries),true)
  assert.equal(prepare(entries).rows.length,1)
  const extra=analyzeSheets([second],analyzeSheets([first]))
  assert.equal(extra[0].role,'')
  const both=entries.map(e=>({...e,role:'rows'}))
  const p=prepare(both)
  assert.deepEqual([p.net,p.tax,p.total,p.upper],['','','',''])
  assert.equal(audit(p).total,318)
  assert.throws(()=>prepare([both[0],both[0]]),/同一区域/)
  assert.throws(()=>prepare([]),/请选择/)
})

test('多报价声明冲突必须拆开，不静默混算税率、税价口径、约定税率',()=>{
  for(const [key,x,y,pattern] of [
    ['税率','6%','13%',/税率/],['约定税率','6%','3%',/约定税率/],['计价口径','含税','未税',/含税口径/]
  ]){
    const inputs=[x,y].map((value,i)=>grid('报价'+i,[[key,value],['物料名称','数量','单价'],['展架',2,80]]))
    const both=analyzeSheets(inputs).map(e=>({...e,role:'rows'}))
    assert.throws(()=>prepare(both),pattern)
  }
})

test('仅导入点位时须明确当前项目，不能把点位表当新报价；限制工作表数量',()=>{
  const entries=analyzeSheets([grid('点位清单',[['点位','物料名称','数量'],['门口','海报',2]])])
  assert.equal(needsReview(entries),true)
  assert.throws(()=>prepare(entries),/报价项目/)
  const current=prepare(analyzeSheets([sheet('报价单')]))
  const updated=prepare(entries,current)
  assert.equal(updated.id,current.id)
  assert.deepEqual(updated.rows,current.rows)
  assert.equal(updated.points[0].place,'门口')
  assert.equal(current.points.length,0)
  assert.throws(()=>analyzeSheets([sheet('超限报价')],Array.from({length:100},()=>({role:''}))),/100/)
})
