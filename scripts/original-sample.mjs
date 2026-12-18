// Synthetic integration fixture for original-workbook repair. No workspace files are read.
// node scripts/original-sample.mjs [--force]
import assert from 'node:assert/strict'
import {mkdir, readFile, writeFile} from 'node:fs/promises'
import ExcelJS from 'exceljs'
import {assemble, assignSources, readSheets} from '../src/sheets.js'
import {audit, forecast} from '../src/engine.js'

const output=new URL('../交付资料/07-复杂表头-原表整改演示.xlsx',import.meta.url)
const book=new ExcelJS.Workbook()
book.creator='报价卫士 QuoteGuard'
book.title='江畔书展 · 阅读花园｜物料报价与现场需求（虚构样例）'
book.calcProperties.fullCalcOnLoad=true
const font='微软雅黑'
const ink='173841', forest='075F55', sea='0F7767', pale='E4F3ED', sky='EFF5F6'
const white='FFFFFF', slate='4F676E', input='13548A', alt='F6F9FA', divider='D5E5E4'
const cash='#,##0.00;[Red](#,##0.00);0.00'
const color=hex=>({argb:'FF'+hex})

function sheet(name,widths,accent,split,area){
  const ws=book.addWorksheet(name,{
    properties:{tabColor:color(accent),defaultRowHeight:27},
    views:[{showGridLines:false,state:'frozen',ySplit:split}],
    pageSetup:{paperSize:9,orientation:'landscape',fitToPage:true,fitToWidth:1,fitToHeight:1,
      horizontalCentered:true,printArea:area,
      margins:{left:.38,right:.38,top:.4,bottom:.48,header:.16,footer:.2}},
    headerFooter:{oddFooter:'&L江畔书展 · 阅读花园    /    虚构演示数据&R报价卫士    &P / &N'}
  })
  ws.columns=widths.map(width=>({width}))
  return ws
}
function put(ws,range,value,{fg=ink,bg=white,bold=false,size=10,format,align='left',rule=false}={}){
  if(range.includes(':'))ws.mergeCells(range)
  const c=ws.getCell(range.split(':')[0])
  c.value=value
  c.font={name:font,size,bold,color:color(fg)}
  c.fill={type:'pattern',pattern:'solid',fgColor:color(bg)}
  c.alignment={horizontal:align,vertical:'middle',indent:align==='center'?0:1}
  if(format)c.numFmt=format
  if(rule)c.border={bottom:{style:'thin',color:color(divider)}}
  return c
}
function title(ws,range,text,tagRange,tag){
  ws.getRow(1).height=41
  put(ws,range,text,{fg:white,bg:ink,bold:true,size:15})
  put(ws,tagRange,tag,{fg:white,bg:forest,align:'center',bold:true})
}
function headings(ws,r,labels){
  ws.getRow(r).height=30
  labels.forEach((label,i)=>put(ws,'ABCDEFGH'[i]+r,label,{fg:forest,bg:pale,bold:true,align:'center'}))
}
function body(ws,r,values,{start=0,center=[],currency=[],dimensions=[],computed=[],moneyInput=[]}={}){
  ws.getRow(r).height=29
  values.forEach((v,i)=>{
    const c=i+start
    const number=currency.includes(c)||dimensions.includes(c)||moneyInput.includes(c)
    const format=currency.includes(c)?cash:dimensions.includes(c)?'0.00':moneyInput.includes(c)?'0':undefined
    put(ws,'ABCDEFGH'[c]+r,v,{fg:computed.includes(c)?forest:number?input:ink,
      bg:r%2?alt:white,bold:c===1||computed.includes(c),rule:true,format,
      align:center.includes(c)?'center':number?'right':'left'})
  })
}
function note(ws,range,text){
  put(ws,range,'备注：'+text,{fg:slate,bg:alt,size:10})
}

const q=sheet('报价单',[17,26,14,14,14,13,21,23],sea,5,'A1:H16')
title(q,'A1:F1','江畔书展    /    活动物料报价单','G1:H1','01     报价明细   ·   虚构样例')
const label={bg:sky,fg:slate,bold:true,align:'center'}
put(q,'A2','项目名称',label)
put(q,'B2:D2','江畔书展 · 阅读花园',{bold:true})
put(q,'E2','报价编号',label)
put(q,'F2:H2','Q-JB-2026-012')
put(q,'A3','报价税率',label)
put(q,'B3',.06,{format:'0%',fg:input,align:'center',bold:true})
put(q,'C3','约定税率',label)
put(q,'D3',.06,{format:'0%',fg:input,align:'center',bold:true})
put(q,'E3','计价口径',label)
put(q,'F3:H3','未税单价')
for(const [address,value] of [['A4:B4','布置位置与物料'],['C4:D4','成品规格'],['E4:F4','计量方式'],['G4:H4','费用明细 · 人民币']]){
  put(q,address,value,{bg:address[0]==='A'||address[0]==='E'?forest:sea,fg:white,bold:true,align:'center'})
}
headings(q,5,['点位','物料名称','长 (m)','宽 (m)','单位','数量','未税单价 (元)','行金额 (元)'])
const original=[
  ['主舞台','书页造型背板',7,2.5,'㎡',1,80],
  ['阅读区','折叠书架',null,null,'组',8,85],
  ['市集区','摊位桌牌',null,null,'块',24,38],
  ['导览区','展区地图',null,null,'张',3,80],
  ['服务台','亚克力立牌',null,null,'个',6,35]
]
const amountStyles={center:[4],dimensions:[2,3],moneyInput:[5],currency:[6,7],computed:[7]}
original.forEach((line,i)=>{
  const r=6+i,[,,l,w,,qty,price]=line
  const formula=l==null?'ROUND(F'+r+'*G'+r+',2)':'ROUND(C'+r+'*D'+r+'*F'+r+'*G'+r+',2)'
  body(q,r,[...line,{formula,result:(l??1)*(w??1)*qty*price}],amountStyles)
})
// A fully styled, completely blank line inside the SUM range tests safe row insertion.
body(q,11,Array(8).fill(null),amountStyles)
for(const [r,key,formula,result] of [
  [12,'未税合计','SUM(H6:H11)',3442],
  [13,'税额','ROUND(H12*$B$3,2)',206.52],
  [14,'价税合计','SUM(H12:H13)',3648.52]
]){
  const total=r===14
  const style={bg:total?forest:sky,fg:total?white:ink,bold:true,align:'right',size:total?13:10}
  q.getRow(r).height=total?34:26
  put(q,'A'+r+':G'+r,key,style)
  put(q,'H'+r,{formula,result},{...style,format:cash})
}
put(q,'A15:B15','人民币大写',{...label,bg:pale,fg:forest})
put(q,'C15:H15','人民币叁仟陆佰肆拾捌元伍角',{fg:forest,bg:pale,bold:true,size:11})
q.getRow(15).height=33
note(q,'A16:H16','尺寸以米计。按面积计价的物料按长 × 宽 × 数量核算，其余按数量核算。单价、行金额均不含税。')

const points=sheet('点位清单',[18,27,15,15,14,18],ink,3,'A1:F10')
title(points,'A1:D1','江畔书展    /    现场点位清单','E1:F1','02     执行需求')
put(points,'A2:F2','阅读花园    ·    现场执行组确认的安装位置与制作规格',{fg:slate,bg:sky})
headings(points,3,['点位','物料名称','长 (m)','宽 (m)','单位','需求数量'])
const plan=[
  ['主舞台','书页造型背板',6,2.5,'㎡',1],
  ['阅读区','折叠书架',null,null,'组',10],
  ['市集区','摊位桌牌',null,null,'块',24],
  ['导览区','展区地图',null,null,'张',3],
  ['服务台','亚克力立牌',null,null,'个',6],
  ['门厅','楼层指引牌',null,null,'块',4]
]
plan.forEach((line,i)=>body(points,i+4,line,{center:[4],dimensions:[2,3],moneyInput:[5]}))
note(points,'A10:F10','按点位逐项核对。书页造型背板的需求数量为成品件数，计价面积另按规格换算。')

const refs=sheet('价格表',[29,17,24,38],slate,3,'A1:D10')
title(refs,'A1:C1','江畔书展    /    物料价格表','D1','03     采购参考')
put(refs,'A2:D2','阅读花园    ·    参考价均为人民币未税单价，仅供样例核对',{fg:slate,bg:sky})
headings(refs,3,['物料名称','计价单位','参考单价 (元)','制作及供货说明'])
const prices=[
  ['书页造型背板','㎡',80,'木框绷布，含画面与安装'],
  ['折叠书架','组',85,'四层书架，含单日租赁'],
  ['摊位桌牌','块',32,'双面印刷，含桌面支架'],
  ['展区地图','张',80,'哑膜写真，含背胶'],
  ['亚克力立牌','个',35,'透明插页，含底座'],
  ['楼层指引牌','块',95,'轻质板覆膜，含落地支撑']
]
prices.forEach((line,i)=>body(refs,i+4,line,{center:[1],currency:[2]}))
note(refs,'A10:D10','按物料名称与计价单位匹配单价。数量和尺寸以点位清单为准。')

// Reopen through exactly the same parser and audit engine used by the product.
async function verify(bytes){
  const copy=new ExcelJS.Workbook()
  await copy.xlsx.load(bytes)
  const quote=copy.getWorksheet('报价单')
  for(const c of 'ABCDEFGH'){
    const cell=quote.getCell(c+'11')
    assert.equal(cell.value,null)
    assert.ok(cell.fill)
  }
  assert.equal(quote.getCell('H12').formula,'SUM(H6:H11)')
  const bindings=assignSources(await readSheets(bytes))
  assert.equal(bindings.rows.index,4)
  const p=assemble(bindings),auditStart=audit(p),f=forecast(p,auditStart)
  assert.deepEqual(auditStart.issues.map(x=>x.field),['length','qty','price','missing','upper'])
  assert.deepEqual([p.rate,p.expectedRate,p.net,p.tax,p.total],[6,6,3442,206.52,3648.52])
  assert.deepEqual([f.a.net,f.a.tax,f.a.total,f.a.upper],[3648,218.88,3866.88,'人民币叁仟捌佰陆拾陆元捌角捌分'])
  assert.equal(f.a.issues.length,0)
  assert.deepEqual(f.result.rows.map(r=>r.amount),[1200,850,768,240,210,380])
}
const bytes=await book.xlsx.writeBuffer()
await verify(bytes)
await mkdir(new URL('.',output),{recursive:true})
await writeFile(output,bytes,{flag:process.argv.includes('--force')?'w':'wx'})
await verify(await readFile(output))
console.log('原表整改样例：3648.52 → 3866.88 元，5 项错漏 → 0 项；回读与预留行验证通过。')
