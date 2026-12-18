// Edit a local OOXML copy, not a round-trip through an object-model serializer.
// Saxes supplies offsets in the source string. Only the touched cell, row shell,
// used range and recalculation flags change; other ZIP members stay intact.
import Decimal from 'decimal.js'

const MAX = 32 * 1024 * 1024
const local = n => n.slice(n.indexOf(':') + 1)
const esc = v => String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const xmlAttr = v => esc(v).replaceAll('"','&quot;')
const enabled = v => /^(true|1|on)$/i.test(v)
const valid = (n, limit) => Number.isSafeInteger(n) && n >= 1 && n <= limit
function ref(row,col) {
  let s=''
  for (; col; col=Math.floor((col-1)/26)) s=String.fromCharCode(65+(col-1)%26)+s
  return s+row
}
function coords(address){
  const m = /^\$?([A-Z]{1,3})\$?([1-9]\d*)$/i.exec(address||'')
  if(!m) throw Error('无法识别原表坐标：'+address)
  const col=[...m[1].toUpperCase()].reduce((v,k)=>v*26+k.charCodeAt(0)-64,0)
  if(!valid(+m[2],1048576)||!valid(col,16384)) throw Error('单元格位置超出 Excel 限制')
  return [+m[2],col]
}
function bounds(range) {
  const [a,b=a] = range.split(':')
  const [r,c]=coords(a),[end,last]=coords(b)
  return {r,c,end,last}
}
function attr(tag,key,value) {
  // Match only an actual attribute (a quoted value may contain e.g. " t=").
  let found=false
  tag=tag.replace(/\s+([\w.:-]+)\s*=\s*(?:"[^"]*"|'[^']*')/g,(old,name)=>{
    if(name!==key)return old
    found=true
    return value==null?'':' '+key+'="'+xmlAttr(value)+'"'
  })
  return found||value==null ? tag : tag.replace(/(\/?>)$/,' '+key+'="'+xmlAttr(value)+'"$1')
}
function splice(text, patches) {
  let cursor=0,out=''
  for(const [from,to,replacement] of patches.sort((a,b)=>a[0]-b[0]||a[1]-b[1])){
    if(from<cursor||to<from)throw Error('原表回写位置重叠，请检查列映射。')
    out+=text.slice(cursor,from)+replacement
    cursor=to
  }
  return out+text.slice(cursor)
}
function xmlReader(SaxesParser){
  return (xml,open,close,text)=>{
    const p=new SaxesParser()
    const stack=[]
    p.on('doctype',()=>{throw Error('不支持带 DTD 的 Excel 文件。')})
    p.on('opentag',tag=>{
      if(stack.length>128)throw Error('工作表结构过于复杂。')
      const end=p.position
      const node={name:tag.name,key:local(tag.name),a:tag.attributes,empty:tag.isSelfClosing,
        prefix:tag.name.slice(0,tag.name.indexOf(':')+1),start:xml.lastIndexOf('<',end-1),body:end}
      open(node,stack.at(-1),stack)
      stack.push(node)
    })
    p.on('closetag',()=>{
      const n=stack.pop()
      n.end=p.position
      n.tail=n.empty?n.body:xml.lastIndexOf('<',p.position-1)
      close?.(n,stack.at(-1))
    })
    if(text){
      const take=s=>text(s,stack.at(-1))
      p.on('text',take);p.on('cdata',take)
    }
    p.write(xml).close()
  }
}
function inspectFormula(expr){
  if(/(?:\b(?:WEBSERVICE|RTD|DDE|HYPERLINK|IMAGE|CALL|REGISTER\.ID)\s*\(|\[[^\]]*\.(?:xlsx?|xlsm|xlsb|csv)\]|\[\d+\][^!]*!|\|[^!]*!)/i.test(expr))
    throw Error('文件含外部引用或外部调用公式，请先移除外部连接或粘贴为值。')
}
function normalize(edits){
  const rows=new Map(),wanted=new Set()
  for(const x of edits){
    if(!valid(x.row,1048576)||!valid(x.col,16384)||x.styleRow!=null&&!valid(x.styleRow,1048576))throw Error('无效的原表位置。')
    const address=ref(x.row,x.col)
    if(typeof x.value==='string'){
      if(x.value.length>32767||/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(x.value))throw Error(address+' 文本超过 Excel 限制或含无效字符。')
    }else if(!Number.isFinite(x.value))throw Error(address+' 只支持有限数值或文本。')
    if(x.formula!=null){
      if(x.replaceFormula||typeof x.formula!=='string'||!x.formula.trim()||x.formula.startsWith('=')||x.formula.length>8192)throw Error(address+' 公式无效。')
      inspectFormula(x.formula)
    }
    if(!rows.has(x.row))rows.set(x.row,new Map())
    if(rows.get(x.row).has(x.col))throw Error(address+' 接收了多个不同字段，请检查列对应关系。')
    rows.get(x.row).set(x.col,x);wanted.add(x.row)
    if(x.styleRow)wanted.add(x.styleRow)
  }
  return {rows,wanted}
}
function percentFormats(parse,xml){
  const formats=new Set([9,10]),ids=[]
  if(xml)parse(xml,(n,parent)=>{
    if(n.key==='numFmt'&&/%/.test((n.a.formatCode||'').replace(/"[^"]*"|\\./g,'')))formats.add(+n.a.numFmtId)
    if(n.key==='xf'&&parent?.key==='cellXfs')ids.push(+n.a.numFmtId)
  })
  return ids.map(id=>formats.has(id))
}
function indexSheet(parse,xml,wanted){
  let data,dimension,prevRow=0,formulas=0
  const rows=new Map(),ranges=[]
  parse(xml,(n,parent)=>{
    if(parent?.key==='worksheet'){
      if(n.key==='sheetData')data=n
      if(n.key==='dimension')dimension=n
      if(n.key==='sheetProtection'&&enabled(n.a.sheet))throw Error('工作表已受保护，请先在 Excel 中确认权限并解除保护。')
    }
    if(n.key==='mergeCell')ranges.push({...bounds(n.a.ref),type:'合并'})
    if(n.key==='row'&&parent?.key==='sheetData'){
      n.row=n.a.r==null?prevRow+1:+n.a.r
      if(!valid(n.row,1048576)||n.row<=prevRow)throw Error('原工作表行号无效或重复。')
      prevRow=n.row;n.prevCol=0
      rows.set(n.row,n)
      if(wanted.has(n.row))n.cells=new Map()
    }
    if(n.key==='c'&&parent?.cells){
      const [r,col]=n.a.r?coords(n.a.r):[parent.row,parent.prevCol+1]
      if(parent.row!==r||col<=parent.prevCol)throw Error('原工作表单元格地址不规范，建议在 Excel 中另存后重试。')
      parent.prevCol=col
      parent.cells.set(col,n)
    }
    if(parent?.key==='c'&&['f','extLst'].includes(n.key))parent[n.key]=n
    if(n.key==='extLst'&&parent?.key==='row')parent.extra=n.start
    if(n.key==='f'&&parent?.key==='c'){
      n.expr='';formulas++
      if(n.a.ref&&['array','shared','dataTable'].includes(n.a.t))ranges.push({...bounds(n.a.ref),type:'公式组'})
    }
  },n=>{if(n.expr!=null)inspectFormula(n.expr)},(s,n)=>{if(n?.expr!=null)n.expr+=s})
  if(!data)throw Error('未找到原表数据区。')
  return {rows,data,dimension,ranges,formulas}
}
function preserveRanges(ranges,requested){
  // A merge may be written only at its top-left. Shared/array formulas are
  // intentionally not split: writing only part of the group corrupts the file.
  const rowList=[...requested.keys()].sort((a,b)=>a-b)
  for(const {r,c,end,last,type} of ranges){
    let lo=0,hi=rowList.length
    while(lo<hi){const mid=(lo+hi)>>1;if(rowList[mid]<r)lo=mid+1;else hi=mid}
    for(let k=lo;k<rowList.length&&rowList[k]<=end;k++){
      const row=rowList[k]
      for(const col of requested.get(row).keys()){
        if(col<c||col>last)continue
        if(type==='合并'&&row===r&&col===c)continue
        throw Error(ref(row,col)+' 位于'+type+'区域中，不能单独回写。请核对合并区域或将公式组转为普通公式。')
      }
    }
  }
}
function makeCell(xml,entry,old,template,ns,percent,stats){
  const {row,col,value,formula,replaceFormula}=entry
  const where=ref(row,col)
  const style=old?.a.s??template?.a.s
  const prefix=old?.prefix??ns
  let tag=old?xml.slice(old.start,old.body).replace(/\/>$/,'>'):'<'+prefix+'c r="'+where+'">'
  if(old?.a.s==null&&style!=null)tag=attr(tag,'s',style)
  if(old?.a.cm||old?.a.vm||old?.f&&old.f.a.t&&old.f.a.t!=='normal')throw Error(where+' 含特殊数据类型或公式组，请先在 Excel 中复核。')
  let f=''
  if(formula!=null)f='<'+prefix+'f>'+esc(formula)+'</'+prefix+'f>'
  else if(old?.f&&!replaceFormula)f=xml.slice(old.f.start,old.f.end)
  if(f)stats.formulas++
  if(old?.f&&!f)stats.replaced++
  const number=typeof value==='number'
  const v=number&&entry.percent&&percent[style]?new Decimal(value).div(100).toString():value
  tag=attr(tag,'t',number?null:f?'str':'inlineStr')
  const body=number||f?'<'+prefix+'v>'+esc(v)+'</'+prefix+'v>':
    '<'+prefix+'is><'+prefix+'t xml:space="preserve">'+esc(v)+'</'+prefix+'t></'+prefix+'is>'
  const extra=old?.extLst?xml.slice(old.extLst.start,old.extLst.end):''
  return tag+f+body+extra+'</'+prefix+'c>'
}
function updateSheet(xml,index,requested,percent,stats){
  const {rows,data,dimension,ranges}=index
  preserveRanges(ranges,requested)
  const patches=[],sourceRows=[...rows.keys()]
  let extent=dimension?.a.ref?bounds(dimension.a.ref):null
  let insertAt=0,emptyBody=''
  for(const r of [...requested.keys()].sort((a,b)=>a-b)){
    const old=rows.get(r),entries=requested.get(r)
    const cols=old?[...old.cells.keys()]:[]
    const ns=old?.prefix??data.prefix
    const fresh=!old||old.empty
    let newCells='',j=0,styleRow
    for(const c of [...entries.keys()].sort((a,b)=>a-b)){
      const edit=entries.get(c)
      const source=rows.get(edit.styleRow)
      styleRow??=source
      const orig=old?.cells.get(c)
      const cell=makeCell(xml,edit,orig,source?.cells.get(c),ns,percent,stats)
      if(fresh)newCells+=cell
      else if(orig)patches.push([orig.start,orig.end,cell])
      else{
        while(j<cols.length&&cols[j]<c)j++
        const pos=old.cells.get(cols[j])?.start??old.extra??old.tail
        patches.push([pos,pos,cell])
      }
      if(extent){
        extent.r=Math.min(extent.r,r);extent.c=Math.min(extent.c,c)
        extent.end=Math.max(extent.end,r);extent.last=Math.max(extent.last,c)
      }
    }
    let shell=old?xml.slice(old.start,old.body):'<'+ns+'row r="'+r+'">'
    const original=shell
    if(old?.a.spans)shell=attr(shell,'spans',null)
    if(styleRow?.a.ht&&(!old||old.empty&&+old.a.ht<+styleRow.a.ht)){
      shell=attr(attr(shell,'ht',styleRow.a.ht),'customHeight','1')
    }
    if(fresh){
      const row=shell.replace(/\/>$/,'>')+newCells+'</'+ns+'row>'
      if(!old){
        while(insertAt<sourceRows.length&&sourceRows[insertAt]<r)insertAt++
        const pos=rows.get(sourceRows[insertAt])?.start??data.tail
        if(data.empty)emptyBody+=row
        else patches.push([pos,pos,row])
      }else patches.push([old.start,old.end,row])
    }else if(shell!==original)patches.push([old.start,old.body,shell])
  }
  if(emptyBody)patches.push([data.start,data.end,xml.slice(data.start,data.body).replace(/\/>$/,'>')+emptyBody+'</'+data.name+'>'])
  if(extent){
    const range=ref(extent.r,extent.c)+':'+ref(extent.end,extent.last)
    patches.push([dimension.start,dimension.body,attr(xml.slice(dimension.start,dimension.body),'ref',range)])
  }
  return splice(xml,patches)
}
function bookInfo(parse,xml,sheetName){
  let rid,root,calc,insertBefore
  const afterCalc=new Set(['oleSize','customWorkbookViews','pivotCaches','smartTagPr','smartTagTypes','webPublishing','fileRecoveryPr','webPublishObjects','extLst'])
  parse(xml,(n,parent)=>{
    if(n.key==='workbook')root=n
    if(parent?.key==='workbook'){
      if(n.key==='calcPr')calc=n
      if(afterCalc.has(n.key))insertBefore??=n.start
      if(n.key==='workbookProtection'&&(enabled(n.a.lockStructure)||enabled(n.a.lockWindows)))throw Error('工作簿已保护，请先确认权限。')
    }
    if(n.key==='sheet'&&parent?.key==='sheets'&&n.a.name===sheetName){
      if(n.a.state&&n.a.state!=='visible')throw Error('不支持写入隐藏工作表。')
      rid=Object.entries(n.a).find(([k])=>k.endsWith(':id'))?.[1]
    }
  })
  if(!rid||!root)throw Error('未找到原工作表：'+sheetName)
  let recalc
  if(calc){
    let tag=xml.slice(calc.start,calc.body)
    for(const [key,value] of [['fullCalcOnLoad',1],['forceFullCalc',1],['calcMode','auto']])tag=attr(tag,key,value)
    recalc=splice(xml,[[calc.start,calc.body,tag]])
  }else{
    const pos=insertBefore??root.tail
    recalc=splice(xml,[[pos,pos,'<'+root.prefix+'calcPr calcMode="auto" fullCalcOnLoad="1" forceFullCalc="1"/>']])
  }
  return {rid,recalc}
}
function fileTarget(path){
  if(/[\\?#]|(^|\/)\.\.(\/|$)|^[a-z]+:/i.test(path))throw Error('工作簿含异常的工作表路径。')
  return (path.startsWith('/')?path.slice(1):'xl/'+path).replace(/\/\.\//g,'/')
}
export async function patchXlsx(bytes,sheetName,edits,options={}){
  const {rows,wanted}=normalize(edits)
  const input=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes)
  if(input.byteLength>5*1024*1024)throw Error('单个原表不能超过 5 MB。')
  const [jszip,sax]=await Promise.all([import('jszip'),import('saxes')])
  const parse=xmlReader(sax.SaxesParser||sax.default.SaxesParser)
  const zip=await (jszip.default||jszip).loadAsync(input)
  const files=Object.values(zip.files).filter(m=>!m.dir)
  if(files.length>1800||files.reduce((sum,m)=>sum+(m._data?.uncompressedSize||0),0)>MAX)throw Error('工作簿解压后过大。')
  for(const f of files){
    if(f.unsafeOriginalName&&f.name!==f.unsafeOriginalName)throw Error('工作簿内部路径异常。')
    if(/^(?:_xmlsignatures|xl\/(?:externalLinks|activeX|embeddings|queryTables|macrosheets))\/|(?:^|\/)(?:vbaProject\.bin|connections\.xml)$/i.test(f.name))
      throw Error('原表包含外部链接、签名或嵌入对象，请处理后重新导入。')
  }
  async function get(name){
    const member=zip.file(name)
    if(!member)throw Error('Excel 文件缺少 '+name)
    const text=await member.async('string')
    if(text.length>MAX||text.includes('\u0000'))throw Error('不支持此 XML 大小或文本编码。')
    return text
  }
  const workbook='xl/workbook.xml'
  const book=bookInfo(parse,await get(workbook),sheetName)
  let path,styles
  const warn=new Set()
  for(const file of files){
    if(!/\.rels$/i.test(file.name))continue
    parse(await get(file.name),n=>{
      if(n.key!=='Relationship')return
      const {Target,Type,TargetMode,Id}=n.a
      if(TargetMode==='External'){
        if(!Type.endsWith('/hyperlink'))throw Error('原表存在外部连接，已停止原样回写。')
        warn.add('原工作簿中的超链接被保留，请核对链接来源。')
      }
      if(file.name!=='xl/_rels/workbook.xml.rels')return
      if(Id===book.rid&&Type.endsWith('/worksheet'))path=fileTarget(Target)
      if(Type.endsWith('/styles'))styles=fileTarget(Target)
    })
  }
  if(!path)throw Error('找不到工作表对应的 XML 文件。')
  const xml=await get(path),index=indexSheet(parse,xml,wanted)
  const percent=percentFormats(parse,styles?await get(styles):'')
  const stats={formulas:0,replaced:0}
  const next=updateSheet(xml,index,rows,percent,stats)
  if(!rows.size)return {bytes:input.slice(),warnings:[...warn],formulas:0}
  if(index.formulas||stats.formulas)warn.add('原表包含公式，已设置打开时重算。请在 Excel 中复核公式与合计范围。')
  if(stats.replaced)warn.add('已将 '+stats.replaced+' 处经确认的公式替换为修订值。')
  zip.file(path,next,{createFolders:false})
  zip.file(workbook,book.recalc,{createFolders:false})
  const output=await zip.generateAsync({type:'uint8array',compression:'DEFLATE',compressionOptions:{level:6}})
  return {bytes:output,warnings:[...warn],formulas:stats.formulas}
}
