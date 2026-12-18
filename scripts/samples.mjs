// 从实际产品组件生成示例，不读取企业数据。运行：node scripts/samples.mjs
import assert from 'node:assert/strict'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import ExcelJS from 'exceljs'
import {audit,demoProject,forecast} from '../src/engine.js'
import {assemble,assignSources,buildWorkbook,readSheets} from '../src/sheets.js'

const out=new URL('../交付资料/',import.meta.url)
await mkdir(out,{recursive:true})
const source=demoProject(),corrected=forecast(source).result
const company={name:'蜂鸟创意',note:'以上报价自出具之日起 15 日内有效。'}
const verify=async bytes=>assemble(assignSources(await readSheets(bytes)))
const reopen=async bytes=>{
  const book=new ExcelJS.Workbook()
  await book.xlsx.load(bytes)
  return book
}

async function blankTemplate(){
  const blank=()=>Array.from({length:15},(_,i)=>({id:'empty-'+i,place:'',name:'',unit:'',length:'',width:'',qty:'',price:'',amount:''}))
  const project={id:'empty',name:'',client:'',date:'',code:'',rate:'',expectedRate:'',inclusive:false,
    rows:blank(),points:blank(),prices:blank(),net:'',tax:'',total:'',upper:''}
  const bytes=await buildWorkbook(project,{},'template')
  const book=await reopen(bytes)
  const q=book.getWorksheet('报价单')
  q.getCell('A1').value='物料报价单'
  q.getCell('A2').value='第 8 行起填入物料、单位、数量和单价；计价量由系统复算。行金额及汇总留空时自动核算，已填时独立核对。'
  q.getCell('B5').dataValidation={type:'list',allowBlank:false,formulae:['"未税单价,含税单价"']}
  q.getCell('H7').value='单价'
  for(const col of ['E5','G5']){
    const c=q.getCell(col)
    c.value=null
    c.numFmt='0.00%'
    c.dataValidation={type:'decimal',operator:'between',formulae:[0,1],allowBlank:true,showErrorMessage:true,
      errorTitle:'请填入百分比',error:'例如 6%，允许 0% 至 100%。'}
  }
  for(let i=8;i<=22;i++){
    q.getCell('G'+i).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFE9F6F2'}}
  }
  return book.xlsx.writeBuffer()
}

const files=[
  ['02-江城创意节-待核验.xlsx',await buildWorkbook(source,company)],
  ['03-江城创意节-已核准.xlsx',await buildWorkbook(corrected,company)],
  ['04-江城创意节-客户版.xlsx',await buildWorkbook(corrected,company,'client')],
  ['05-空白三表模板.xlsx',await blankTemplate()]
]
for(const [i,[name,bytes]] of files.entries()){
  const target=new URL(name,out)
  await writeFile(target,bytes,{flag:process.argv.includes('--force')?'w':'wx'})
  const copy=await readFile(target)
  const book=await reopen(copy)
  assert.equal(book.worksheets.length,[4,4,1,3][i])
  if(i===3){
    const q=book.getWorksheet('报价单')
    assert.equal(q.getCell('B8').text,'')
    q.getCell('E5').value=.06
    q.getCell('G5').value=.06
    const place=['舞台','展板','㎡',4,2,1]
    q.getRow(8).values=[...place,null,60]
    book.getWorksheet('点位清单').getRow(4).values=place
    book.getWorksheet('标准价格表').getRow(4).values=['展板','㎡',60]
    const test=audit(await verify(await book.xlsx.writeBuffer()))
    assert.deepEqual(test.issues,[])
    assert.equal(test.total,508.8)
    console.log(name,'空白三表 · 填写样本后复算 508.80，0 项差错')
  }else{
    const p=await verify(copy)
    const a=audit(p)
    assert.equal(a.total,i===0?4579.2:4558)
    assert.equal(a.issues.length,i===0?5:0)
    if(i===2)assert.equal(p.prices.length+p.points.length,0)
    if(i===1){
      const q=book.getWorksheet('报价单')
      for(const [address,value] of Object.entries({E5:'9%',I8:1000,F9:2,H10:77,C17:'人民币贰元整'}))q.getCell(address).value=value
      const checks=audit(await verify(await book.xlsx.writeBuffer())).issues.map(x=>x.field)
      for(const f of ['rate','amount','qty','price','upper'])assert.ok(checks.includes(f))
      console.log('已核准副本人工改动 5 处 → 5/5 命中；不修改交付文件')
    }
    console.log(name,book.worksheets.length+' 张表',a.total.toFixed(2)+' 元，'+a.issues.length+' 个问题')
  }
}
console.log(fileURLToPath(out))
