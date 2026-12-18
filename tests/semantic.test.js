import test from 'node:test'
import assert from 'node:assert/strict'
import {inferColumns} from '../src/semantic.js'

const pairs=list=>Object.fromEntries(list.map(({key,col})=>[key,col]))
test('中文非模板：没见过的组合用词可按相似列名和样本类型推断',()=>{
  const headers=['展台摆放区域','定制物料名称','本次采购数量','建议零售价','分项含税总金额','展会开票税率']
  const suggestions=inferColumns(headers,[['东厅','展板',2,100,'¥200','6%'],['西厅','灯箱',3,80,240,'6%']])
  assert.deepEqual(pairs(suggestions),{place:0,name:1,qty:2,price:3,amount:4,rate:5})
  for(const {score,reason} of suggestions){
    assert.ok(score>0&&score<=1)
    assert.match(reason,/近似.*样本/)
    assert.doesNotMatch(reason,/展板|灯箱|东厅|西厅|100|200|240/)
  }
})

test('英文：区分计量单位、数量、单价、行总额和税率',()=>{
  const headers=['Booth location','Material item description','Unit of measure','Required quantity','Unit rate CNY','Total line amount','Sales tax %']
  const sample=[['A','Poster','pcs',2,100,200,'6%']]
  assert.deepEqual(pairs(inferColumns(headers,sample)),{place:0,name:1,unit:2,qty:3,price:4,amount:5,rate:6})
})

test('样本不匹配、未知表头、不确定语义及成本列不填猜测',()=>{
  for(const field of ['进货价','采购单价','预付款','利润率','单价（成本）','税额','折后金额','付款金额','金额单位','单价*数量','单件面积','单位成本','序号','型号','客户名称','Item Code','Item No.','Unit Cost','Total cost','TAX amount','Rate','Unit Amount','AAA','','X42',null,42]){
    assert.deepEqual(inferColumns([field],[[80],[90]]),[],String(field))
  }
  assert.deepEqual(inferColumns(['对客单价','订制件数','计量口径','制作项目描述','发票税率','制作规格'],[['待定','入口','甲方',99,900,'磨砂'],['面议','大厅','乙方',98,800,'镂空']]),[])
})

test('仅补充确有依据的列：保留已确认映射和原表数据；不拿价格替代数量',()=>{
  const input=Object.freeze(['材料单位','材料单价','材料总价','订制件数','订制数量','活动道具','供应商名称'])
  const exact=Object.freeze({unit:0,price:1,name:3})
  const rows=Object.freeze([Object.freeze(['个',12,168,'3',14,'展板','测试'])])
  assert.deepEqual(pairs(inferColumns(input,rows,exact)),{amount:2,qty:4})
  assert.deepEqual(inferColumns(['对客单价','销售单价'],[[80,100]]),[])
  assert.deepEqual(inferColumns(['材料单位','材料单价','材料总价'],[['个',12,168]]).map(x=>x.key),['unit','price','amount'])
  assert.deepEqual(inferColumns(['金额','金额','数量','数量'],[[80,100,1,2]]),[])
})

test('规格尺寸按列区分，见到长宽组合不会把型号当尺寸',()=>{
  assert.deepEqual(pairs(inferColumns(['成品净长（mm）','成品净宽(cm)','制作规格'],[[1200,'90cm','1200×900']])),{length:0,width:1,spec:2})
  assert.deepEqual(inferColumns(['尺寸要求'],[['QG-2026']]),[])
})

test('防止词形相近的重量、税款和每单位数量被认成宽度、行金额或单价',()=>{
  for(const label of ['Net weight','VAT charge','Total VAT','Payment amount','Qty per unit','Tax incl','原价合计','供货单价']){
    assert.deepEqual(inferColumns([label],[[8],[10]]),[],label)
  }
  assert.deepEqual(inferColumns(['Unit price incl. VAT','Quoted unit price'],[[106,100]]),[])
})
