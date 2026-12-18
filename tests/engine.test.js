import test from 'node:test'
import assert from 'node:assert/strict'
import { demoProject, audit, fixIssue, forecast, recalc, money, toUpper } from '../src/engine.js'

const clean = () => forecast(demoProject()).result
const fields = p => audit(p).issues.map(x => x.field)
const row = props => ({id:'r',place:'北区',name:'灯',unit:'盏',qty:1,price:10,amount:'',...props})
const sheet = (...rows) => ({rows,prices:[],points:[],rate:6,expectedRate:6})

test('自拟样例：五个根因，原始填报与复算并存，采纳不覆盖原数据', () => {
  const p = demoProject(), saved = JSON.stringify(p), a = audit(p)
  assert.deepEqual(a.issues.map(x => x.field), ['amount','qty','price','missing','upper'])
  assert.equal(a.net, 4320)
  assert.equal(a.tax, 259.2)
  assert.equal(a.total, 4579.2)
  assert.equal(a.upper, '人民币肆仟伍佰柒拾玖元贰角')
  assert.equal(a.lines[1].amount, 480)
  assert.equal(p.rows[1].amount, 600)
  const f = forecast(p,a)
  assert.equal(f.count,5)
  assert.equal(f.a.net,4300)
  assert.equal(f.a.tax,258)
  assert.equal(f.a.total,4558)
  assert.equal(f.result.upper, '人民币肆仟伍佰伍拾捌元整')
  assert.equal(f.result.rows.length,5)
  assert.deepEqual(f.a.issues,[])
  assert.equal(JSON.stringify(p),saved)
  assert.deepEqual(forecast(f.result).count,0)
})

test('自由次序：全部 120 种修复顺序都联动总额及大写，无重复修复', () => {
  const p = demoProject(), issues = audit(p).issues
  let cases = 0
  function walk(q,remaining) {
    if (!remaining.length) {
      cases++
      assert.deepEqual(fields(q),[])
      assert.equal(q.total,4558)
      assert.equal(q.upper,toUpper(4558))
      return
    }
    remaining.forEach((issue,index) => {
      const next = fixIssue(q,issue)
      assert.equal(fixIssue(next,issue),next)
      walk(next,remaining.filter((_,i) => i!==index))
    })
  }
  walk(p,issues)
  assert.equal(cases,120)
})

test('导师现场另改五处：长度、单价、漏项、税率及大写，恢复干净样例', () => {
  const p = clean()
  p.rows[0].length = 9
  p.rows[2].price = 25
  p.rows.splice(3,1)
  p.rate = 13
  p.upper = '人民币壹拾元整'
  assert.deepEqual(fields(p),['length','price','missing','rate','upper'])
  const f = forecast(p)
  assert.equal(f.a.total,4558)
  assert.deepEqual(f.a.issues,[])
})

test('导师现场另改五处：数量、宽度、行金额、税额、总价，不能用错误报价反推标准', () => {
  const p = clean()
  p.rows[0].qty = 3
  p.rows[1].width = 4
  p.rows[2].amount = 810
  p.tax = 205
  p.total = 4505
  p.upper = toUpper(4505)
  assert.deepEqual(fields(p),['qty','width','amount','tax','total'])
  assert.deepEqual(forecast(p).a.issues,[])
  assert.equal(forecast(p).result.total,4558)
})

test('面积和延米：mm/cm/m、中文单位以及已给总面积三种口径', () => {
  const a = audit(sheet(
    row({id:'a',unit:'平方米',length:'2500mm',width:'80 厘米',qty:2,price:90}),
    row({id:'b',unit:'延米',length:'200cm',qty:5,price:2.5}),
    row({id:'c',unit:'m²',qty:'2.65',price:'3.9'}),
    row({id:'d',unit:'米',qty:7,price:2})
  ))
  assert.deepEqual(a.lines.map(x => x.quantity),[4,10,2.65,7])
  assert.deepEqual(a.lines.map(x => x.amount),[360,25,10.34,14])
  assert.equal(a.total,433.9)
  assert.deepEqual(a.issues,[])
  assert.deepEqual(a.unchecked,['单价未核验','漏项未核验'])
})

test('精确到分：逐行四舍五入、含税拆税、零税率、千分位', () => {
  const p = sheet(row({id:'a',price:'1.005'}),row({id:'b',price:'1.005'}))
  assert.equal(audit(p).net,2.02)
  const q = {...sheet(row({price:'¥ 1,060.00'})),inclusive:true}
  assert.equal(audit(q).net,1000)
  assert.equal(audit(q).tax,60)
  assert.equal(audit(q).total,1060)
  assert.equal(audit({...q,rate:0,expectedRate:0}).tax,0)
  assert.equal(money('15000600.675'),'15,000,600.68')
  assert.equal(money(null),'—')
})

test('人民币大小写：零、整、角分、万亿进位和合法异体', () => {
  for (const [n,words] of [
    ['0','零元整'],['0.05','零元伍分'],['1.05','壹元零伍分'],['103.5','壹佰零叁元伍角'],
    ['10010','壹万零壹拾元整'],['105000','壹拾万伍仟元整'],['100000001.01','壹亿零壹元零壹分'],
    ['100001001.05','壹亿零壹仟零壹元零伍分'],['9999.999','壹万元整'],['1000000000000','壹万亿元整']
  ]) assert.equal(toUpper(n),'人民币'+words)
  const p = clean()
  p.upper = '肆仟伍佰伍拾捌圆正'
  assert.deepEqual(fields(p),[])
  p.upper = '肆仟伍佰伍拾捌圆零壹分'
  assert.deepEqual(fields(p),['upper'])
})

test('缺失、无效值不误报通过；明确零单价有效；空金额自动计算', () => {
  for (const price of ['',null,-1,'200元垃圾','NaN','1,00','1e3000000']) {
    const a = audit(sheet(row({price})))
    assert.ok(a.issues.some(x=>x.field==='price' && x.severity==='error'))
    assert.equal(a.lines[0].valid,false)
  }
  assert.deepEqual(fields(sheet(row({price:0}))),[])
  assert.deepEqual(fields(sheet(row({qty:0}))),['qty'])
  assert.deepEqual(fields(sheet(row({unit:'㎡',length:3,width:''}))),['width'])
  assert.deepEqual(fields(sheet(row({amount:'abc'}))),['amount'])
  assert.deepEqual(fields(sheet()),['rows'])
  assert.equal(audit(sheet(row())).total,10.6)
})

test('同点位拆行按总数校验；跨点位同名不抵消；重复行必须核实', () => {
  const p = clean()
  const r = p.rows[2]
  p.rows[2] = {...r,qty:4,amount:320}
  p.rows.push({...r,id:'split',qty:6,amount:480})
  assert.deepEqual(fields(p),[])
  p.rows.push({...r,id:'extra',qty:1,amount:80})
  const duplicate = audit(recalc(p)).issues.find(x=>x.field==='qty')
  assert.equal(duplicate.label,'疑似重复')
  assert.equal(duplicate.fixable,false)
  p.rows.at(-1).place='别处'
  assert.deepEqual(fields(recalc(p)),['place'])
})

test('按总量与按长宽数量可交叉核验，有尺寸时发现等面积的不同规格', () => {
  const p = clean()
  Object.assign(p.rows[0],{qty:24,length:'',width:''})
  assert.deepEqual(fields(p),[])
  Object.assign(p.rows[0],{qty:1,length:6,width:4})
  assert.deepEqual(fields(p),['length','width'])
  assert.deepEqual(forecast(p).a.issues,[])
})

test('议价只豁免相同名称、单位、价格、参考价且原因非空的单价提示', () => {
  const p = demoProject()
  const r = p.rows[3]
  const reference = audit(p).issues.find(x=>x.field==='price').after
  const agreed = {name:r.name,unit:r.unit,price:String(r.price),reference,reason:'客户同意加急价'}
  r.agreement = agreed
  assert.ok(!fields(p).includes('price'))
  assert.ok(fields(p).includes('missing'))
  for (const field of ['name','unit','price','reference','reason']) {
    r.agreement = {...agreed,[field]:''}
    assert.ok(fields(p).includes('price'))
  }
  r.agreement = agreed
  p.prices[3].price = 16
  assert.ok(fields(p).includes('price'))
  r.price = ''
  r.agreement.price = ''
  assert.ok(audit(p).issues.some(x=>x.field==='price'&&x.severity==='error'))
})

test('不同价格档位不自行选价，缺价漏项不静默补零', () => {
  const p = demoProject()
  p.prices.push({...p.prices[4],id:'p2',price:20})
  const missing = audit(p).issues.find(x=>x.field==='missing')
  assert.equal(missing.fixable,false)
  assert.equal(forecast(p).a.issues[0].field,'missing')
})

test('单个税率、行小计、漏报错误不派生为多个错误；大写错误保留到主动修复', () => {
  let p = clean()
  p.rate=9
  assert.deepEqual(fields(p),['rate'])
  p=clean()
  p.rows[0].amount=1912
  assert.deepEqual(fields(p),['amount'])
  p=clean()
  p.rows.pop()
  assert.deepEqual(fields(p),['missing'])
  p=demoProject()
  const oldUpper=p.upper
  p=fixIssue(p,audit(p).issues[0])
  assert.equal(p.upper,oldUpper)
  assert.equal(p.total,4452)
})

test('旧建议值不可覆盖最新价目，修复只信任当前核验生成的补丁', () => {
  const p=demoProject()
  const stale=audit(p).issues.find(x=>x.field==='price')
  p.prices[3].price=17
  stale.patch={price:1}
  assert.equal(fixIssue(p,stale).rows[3].price,17)
})

test('大批量修订不截断：500 个独立点位、全量补报，二次核验零异常', () => {
  const points=Array.from({length:500},(_,i)=>({id:'p'+i,place:'展区'+i,name:'旗杆',unit:'根',qty:2}))
  const p={...sheet(),points,prices:[{id:'m1',name:'旗杆',unit:'根',price:5.01}]}
  const f=forecast(p)
  assert.equal(f.count,500)
  assert.equal(f.result.rows.length,500)
  assert.equal(f.a.total,5310.6)
  assert.deepEqual(f.a.issues,[])
})
