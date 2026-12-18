import test from 'node:test'
import assert from 'node:assert/strict'
import {catalogMatches,demoProject,forecast} from '../src/engine.js'

test('企业参考价：导入自带价格表时优先使用原表；无报价时不引用物料库',()=>{
  const demo=demoProject()
  assert.deepEqual(catalogMatches(demo,demo.prices),[])
  assert.deepEqual(catalogMatches({...demo,prices:[]},null),[])
  assert.deepEqual(catalogMatches({...demo,rows:[],prices:[]},demo.prices),[])
})

test('只取同名同单位且价格唯一的物料，隔离供应商备注与内部 ID',()=>{
  const p={rows:[{name:'地毯',unit:'平米'}]}
  const row={name:' 地毯 ',unit:'㎡',price:15,id:'internal',notes:'private',supplier:'example'}
  const catalog=[row,{...row,unit:'米',price:20},{...row,name:'背景板'}]
  const matches=catalogMatches(p,[...catalog,{...row,price:'15.00'}])
  assert.equal(matches.length,1)
  assert.notEqual(matches[0].id,row.id)
  assert.deepEqual(Object.keys(matches[0]).sort(),['id','name','price','source','unit'])
  assert.equal(matches[0].source,'企业物料库')
  assert.equal(matches[0].price,15)
  assert.deepEqual(catalogMatches(p,[...catalog,{...row,price:19}]),[])
  matches[0].price=42
  assert.equal(row.price,15)
})

test('点位缺项也匹配企业参考价，原报价保持不变，五处差错可核准',()=>{
  const demo=demoProject()
  const p={...demo,prices:[]}
  const prices=catalogMatches(p,demo.prices)
  assert.equal(prices.length,5)
  assert.ok(prices.some(x=>x.name==='导视牌'))
  const {a}=forecast({...p,prices})
  assert.equal(a.total,4558)
  assert.equal(a.issues.length,0)
  assert.deepEqual(p.prices,[])
  assert.equal(p.total,4579.2)
})
