import test from 'node:test'
import assert from 'node:assert/strict'
import {audit} from '../src/engine.js'
import {analyzeSheets,mappingAlerts,prepare,withField} from '../src/smartImport.js'

const quote=(...rows)=>analyzeSheets([{name:'报价',id:'q',rows}])[0]
const select=(e,k,j)=>({...e,b:withField(e.b,k,j)})

test('宽高按轴名而非列序映射，和宽×高点位一致，源坐标不偏移',()=>{
  for(const [a,b,x,y,col] of [
    ['宽(mm)','高(cm)',3200,150,2],
    ['高（厘米）','宽（毫米）',150,3200,3],
    ['Height(cm)','Width(mm)',150,3200,3]
  ]){
    const rows=[['点位','名称',a,b,'数量','单价'],['门厅','展板',x,y,2,10]]
    const entries=analyzeSheets([{name:'报价',id:'q',rows},{name:'点位',id:'p',rows:[
      ['点位','名称','宽×高（mm）','数量'],['门厅','展板','3200×1500',2]
    ]}])
    const {fields}=entries[0].b
    assert.deepEqual([fields.length,fields.width],[col,5-col])
    assert.deepEqual(mappingAlerts(entries[0]),[])
    const project=prepare(entries),[row]=project.rows
    assert.deepEqual([row.length,row.width,row.unit,row.source],[3.2,1.5,'㎡','报价 第 2 行'])
    assert.equal(audit(project).net,96)
    assert.deepEqual(audit(project).issues,[])
  }
  const ambiguous=quote(['名称','长','宽','高','数量','单价'],['箱子',2,3,4,1,5])
  assert.deepEqual(mappingAlerts(ambiguous).map(w=>w.key),['width'])
})

test('组合规格区分两边单位，支持统一后缀、全角字符及分轴标注',()=>{
  for(const [header,spec] of [
    ['宽*高（毫米）','3200×1500'],['宽X高(cm)','320*150'],
    ['W×H(mm)','W3200×H1500'],['规格(mm)','320 × 150 cm'],
    ['宽(mm)×高(cm)','3200×150'],['尺寸','宽：320厘米 × 高：1.5米'],
    ['规格 (mm)','3,200 × 1,500']
  ]){
    const entry=quote(['名称',header,'数量','单价'],['展板',spec,2,10])
    const p=prepare([entry]),[row]=p.rows
    assert.deepEqual([row.length,row.width,row.unit,audit(p).net],[3.2,1.5,'㎡',96],header)
  }
})

test('单价与行金额税价口径冲突会阻止混算；重新选列或停用金额后立即恢复',()=>{
  for(const [price,amount] of [['未税单价','含税金额'],['单价（不含税）','金额(含税)'],['税前单价','税后金额']]){
    const entry=quote(['名称','数量',price,amount,'未税金额'],['展板',2,100,212,200])
    assert.ok(mappingAlerts(entry).some(w=>w.key==='amount'&&/含税口径/.test(w.reason)))
    assert.throws(()=>prepare([entry]),/单价与金额的含税口径不一致/)
    const fixed=select(entry,'amount',4)
    assert.deepEqual(mappingAlerts(fixed),[])
    assert.equal(audit(prepare([fixed])).total,212)
    assert.equal(prepare([select(entry,'amount','')]).rows[0].amount,'')
    assert.throws(()=>prepare([select(fixed,'amount',3)]),/含税口径/)
  }
  const grouped=quote(['名称','数量','含税','未税'],['','','单价','金额'],['展板',2,106,200])
  assert.throws(()=>prepare([grouped]),/含税口径/)
  assert.throws(()=>prepare([quote(['单价口径','含税'],['名称','数量','未税单价'],['展板',1,100])]),/声明的含税口径/)
})

test('采购、内部及供货价不经括号、分组表头或近似词回填到售价',()=>{
  for(const label of ['单价（采购）','供货价/单价','内部单价','进货单价','单价（供应）','Price (purchase)','Vendor unit price']){
    const entry=quote(['名称','数量',label],['海报',2,8])
    assert.equal(entry.b.fields.price,undefined,label)
    assert.throws(()=>prepare([entry]),/单价/)
  }
  const entry=quote(['名称','数量','成本','销售'],['','','单价','单价'],['海报',2,8,12])
  assert.equal(prepare([entry]).rows[0].price,12)
})
