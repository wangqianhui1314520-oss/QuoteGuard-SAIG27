import test from 'node:test'
import assert from 'node:assert/strict'
import {utils,write} from 'xlsx'
import {readLocalFile} from '../src/localFiles.js'
import {assignSources,assemble} from '../src/sheets.js'
import {audit} from '../src/engine.js'

const load=(data,name='明细.csv')=>readLocalFile(new File([data],name))
function xls(data,modify=()=>{}){
  const book=utils.book_new(), sheet=utils.aoa_to_sheet(data)
  utils.book_append_sheet(book,sheet,'报价单')
  modify(book,sheet)
  return write(book,{type:'buffer',bookType:'biff8'})
}

test('XLS 实际 BIFF8 数据：保留税率、纵向合并点位、隐藏表跳过，原件不交回写接口',async()=>{
  const buf=xls([
    ['税率',.06],['点位','物料名称','单位','数量','单价','金额'],
    ['主舞台','展架','个',2,40,60],[null,'地贴','张',2,10,20]
  ],(book,sheet)=>{
    sheet.B1.z='0.00%'
    sheet['!merges']=[utils.decode_range('A3:A4')]
    utils.book_append_sheet(book,utils.aoa_to_sheet([['不读取的工作表']]),'内部')
    utils.book_set_sheet_visibility(book,1,1)
  })
  assert.equal(buf.toString('hex',0,8),'d0cf11e0a1b11ae1')
  const sheets=await load(buf,'测试.XLS')
  assert.equal(sheets.length,1)
  assert.equal(sheets[0].format,'xls')
  assert.equal(sheets[0].file,'测试.XLS')
  assert.equal(sheets[0].bytes,undefined)
  assert.equal(sheets[0].rows[0][1],'6%')
  const p=assemble(assignSources(sheets))
  assert.equal(p.rows[1].place,'主舞台')
  assert.equal(p.rate,6)
  assert.deepEqual(audit(p).issues.map(x=>x.field),['amount'])
})
test('CSV 解析引号内换行、逗号、双引号、千位分隔符；公式样文本不执行',async()=>{
  const [sheet]=await load('\uFEFF物料名称,数量,单价,金额\r\n"舞台,\r\n""A""",2,"1,250.15","2,500.30"\r\n"=1+2",1,3,3\r\n','quote.CSV')
  assert.equal(sheet.rows[1][0],'舞台,\n"A"')
  assert.equal(sheet.rows[2][0],'=1+2')
  assert.equal(sheet.bytes,undefined)
  const p=assemble(assignSources([sheet]))
  assert.equal(p.rows[0].price,1250.15)
  assert.equal(p.rows[0].amount,2500.30)
  assert.equal(audit(p).issues.length,0)
})
test('CSV 本地自动辨别 GBK、UTF-16 和三种其它分隔符',async()=>{
  // 物料名称;数量;单价；中文 GBK 字节序列
  const [gbk]=await load(Buffer.from('ceeFC1CFc3fbb3c63bcafdc1bf3bb5a5bcdb0a413b323b3330','hex'))
  assert.deepEqual(gbk.rows[0],['物料名称','数量','单价'])
  for(const sep of [';','\t','|']){
    const text='\uFEFF'+['物料名称','数量','单价'].join(sep)+'\n'+['幕布',2,80].join(sep)
    const [sheet]=await load(Buffer.from(text,'utf16le'))
    assert.equal(sheet.rows[1][2],'80')
  }
  const [sheet]=await load('sep=;\r\nItem;Qty;Price\r\n门头;1;100')
  assert.equal(sheet.rows[0][1],'Qty')
})
test('XLSX 工作簿保留原始字节供原表整改',async()=>{
  const book=utils.book_new()
  utils.book_append_sheet(book,utils.aoa_to_sheet([['名称','数量','单价'],['桌牌',2,100]]),'报价')
  const bytes=write(book,{bookType:'xlsx',type:'buffer'})
  const [sheet]=await load(bytes,'待核验.xlsx')
  assert.equal(sheet.format,'xlsx')
  assert.deepEqual(Buffer.from(sheet.bytes),bytes)
  assert.equal(sheet.rows[1][0],'桌牌')
})
test('拦截伪装格式、空文件、乱码、截断引号和超限内容',async()=>{
  await assert.rejects(load('abc','不支持.xlsm'),/请选择/)
  await assert.rejects(load('abc','伪装.xls'),/97–2003/)
  await assert.rejects(load(''),/空文件/)
  await assert.rejects(load('a,\0b'),/编码/)
  await assert.rejects(load('a,b\n"a,1'),/未闭合/)
  await assert.rejects(load('a,b\n"A"B,2'),/引号后/)
  await assert.rejects(load('a,b\n'+('a'.repeat(2050))+',1'),/2048/)
  await assert.rejects(load('物料,数量,单价\n'+'A,3,4\n'.repeat(2500)),/2,500/)
  await assert.rejects(load('物料,'.repeat(120)+'单价'),/120/)
  await assert.rejects(load(xls([Array.from({length:121},()=>1)]),'过宽.xls'),/120/)
  await assert.rejects(load(new Uint8Array(5*1024*1024+1)),/5 MB/)
})
