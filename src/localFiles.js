import {readSheets} from './sheets.js'

// Never upload a workbook. Only the original XLSX format may enter the XML patcher.
const maxBytes=5*1024*1024, maxRows=2500, maxCols=120, maxChars=2048
const ole=[0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1]
const hasData=row=>row.some(v=>v!=null&&v!=='')
function bounds(r,c){
  if(r>=maxRows||c>=maxCols)throw Error('单表最多 2,500 行、120 列，请先拆分。')
}
function checkText(value){
  if(value.length>maxChars)throw Error('单元格内容过长，请缩短至 2048 字内。')
  return value.trim()
}
function decodeCSV(bytes){
  const [a,b,c]=bytes
  const codes=a===255&&b===254?['utf-16le']:a===254&&b===255?['utf-16be']:
    a===239&&b===187&&c===191?['utf-8']:['utf-8','gb18030']
  for(const code of codes){
    let text
    try{text=new TextDecoder(code,{fatal:true}).decode(bytes)}catch{continue}
    if(text.includes('\0'))break
    return text.replace(/\r\n?/g,'\n')
  }
  throw Error('CSV 编码无法识别，请用 Excel 另存为 CSV UTF-8。')
}

// Count real separators outside quoted text, ignoring punctuation in descriptions
// and the thousands separators often found in Chinese monetary values.
function delimiter(text){
  const candidates=[',','\t',';','|'], lines=[]
  let counts=[0,0,0,0], quoted=false
  for(let i=0;i<=text.length&&lines.length<40;i++){
    const ch=text[i]
    if(ch==='"')quoted=!quoted
    if(quoted)continue
    if(ch==='\n'||i===text.length){
      if(counts.some(Boolean))lines.push(counts)
      counts=[0,0,0,0]
    }else{
      const index=candidates.indexOf(ch)
      if(index!==-1)counts[index]++
    }
  }
  const score=candidates.map((_,i)=>{
    const hist=new Map()
    for(const line of lines)if(line[i])hist.set(line[i],(hist.get(line[i])||0)+1)
    return Math.max(0,...Array.from(hist,([n,count])=>count*1000+Math.min(n,120)))
  })
  return candidates[score.indexOf(Math.max(...score))]
}
function csvSheet(bytes,title){
  let text=decodeCSV(bytes)
  const directive=text.match(/^sep=([,\t;|])\n/i)
  if(directive)text=text.slice(directive[0].length)
  const sep=directive?.[1]||delimiter(text)
  const rows=[]
  let row=[], field='', quoted=false, closed=false
  // Deliberately treat formula-like text as plain text; no eval or network access.
  for(let i=0;i<text.length;i++){
    const ch=text[i]
    if(quoted){
      if(ch==='"'&&text[i+1]==='"'){field+='"';i++}
      else if(ch==='"'){quoted=false;closed=true}
      else field+=ch
    }else if(ch===sep||ch==='\n'){
      bounds(rows.length,row.length)
      row.push(checkText(field));field='';closed=false
      if(ch==='\n'){rows.push(row);row=[]}
    }else if(ch==='"'&&!field&&!closed)quoted=true
    else if(closed&&!/\s/.test(ch))throw Error('CSV 第 '+(rows.length+1)+' 条记录引号后有多余内容，请核对分隔符。')
    else field+=ch
    if(field.length>maxChars)checkText(field)
  }
  if(quoted)throw Error('CSV 中有未闭合的引号，请检查第 '+(rows.length+1)+' 条记录。')
  if(row.length||field||closed){
    bounds(rows.length,row.length)
    row.push(checkText(field));rows.push(row)
  }
  while(rows.length&&!hasData(rows.at(-1)))rows.pop()
  if(!rows.length)throw Error('CSV 文件中没有可读取的数据。')
  if(!rows.some(row=>row.length>1))throw Error('CSV 未识别到多列，请使用逗号、分号、制表符或竖线分隔。')
  return [{id:crypto.randomUUID(),name:title||'CSV',rows}]
}

async function legacySheets(bytes){
  if(bytes.length<512||!ole.every((v,i)=>bytes[i]===v))throw Error('不是有效的 Excel 97–2003 工作簿，请在 Excel 中另存为 .xlsx。')
  const {read,utils,SSF}=await import('xlsx')
  let book
  try{
    // Use stored results only. Do not import executable formula text, HTML or VBA.
    book=read(bytes,{type:'array',dense:true,cellNF:true,cellText:false,cellHTML:false,
      cellFormula:false,bookVBA:false,bookFiles:false,bookDeps:false})
  }catch{
    throw Error('无法读取 .xls，请确认未加密且文件完整，或在 Excel 中另存为 .xlsx。')
  }
  const sheets=[]
  let filled=0
  for(const [index,name] of book.SheetNames.entries()){
    const ws=book.Sheets[name]
    if(book.Workbook?.Sheets?.[index]?.Hidden||!ws||ws['!type'])continue
    const cells=ws['!data']||[],rows=[],percentCells={},headerParents={},mergedLines={}
    for(let r=0;r<cells.length;r++){
      if(!cells[r])continue
      const row=[]
      for(let c=0;c<cells[r].length;c++){
        const cell=cells[r][c]
        if(!cell||cell.t==='z')continue
        if(cell.t==='e')throw Error(name+'!'+utils.encode_cell({r,c})+' 是 Excel 错误值，请先修复。')
        if(cell.v==null||cell.v==='')continue
        bounds(r,c)
        if(++filled>600000)throw Error('工作簿有效单元格过多，请拆分导入。')
        let value=cell.v
        if(cell.t==='n'&&cell.z?.includes('%')){
          percentCells[(r+1)+':'+(c+1)]=true
          value=+(value*100).toFixed(8)+'%'
        }else if(cell.t==='n'&&cell.z&&SSF.is_date(cell.z)){
          value=SSF.format('yyyy-mm-dd',value,{date1904:!!book.Workbook?.WBProps?.date1904})
        }
        row[c]=typeof value==='number'?value:checkText(String(value))
      }
      if(hasData(row))rows[r]=row
    }
    if(!rows.length)continue
    // Mirror readSheets: carry a vertically merged label; keep group headers
    // horizontal only as parent pointers, never as repeated numeric values.
    for(const {s,e} of ws['!merges']||[]){
      const value=rows[s.r]?.[s.c]
      if(value==null)continue
      bounds(e.r,e.c)
      if(e.c-s.c>=2)mergedLines[s.r+1]=true
      for(let c=s.c+1;c<=e.c;c++)headerParents[(s.r+1)+':'+(c+1)]=s.c+1
      for(let r=s.r+1;r<=e.r;r++)if(rows[r])rows[r][s.c]??=value
    }
    sheets.push({id:crypto.randomUUID(),name,rows:Array.from(rows,r=>r||[]),percentCells,headerParents,mergedLines})
  }
  if(!sheets.length)throw Error('工作簿内没有可见的工作表数据。')
  return sheets
}

export async function readLocalFile(file,{simpleFormulas=true}={}){
  const format=file.name.match(/\.(xlsx|xls|csv)$/i)?.[1]?.toLowerCase()
  if(!format)throw Error('请选择 .xlsx、.xls 或 .csv 表格。')
  if(file.size>maxBytes)throw Error(file.name+' 超过 5 MB，请先移除图片或拆分文件。')
  if(file.size===0)throw Error(file.name+' 是空文件。')
  const bytes=await file.arrayBuffer()
  const sheets=format==='xlsx'?await readSheets(bytes,{simpleFormulas}):
    format==='xls'?await legacySheets(new Uint8Array(bytes)):csvSheet(new Uint8Array(bytes),file.name.slice(0,-4))
  return sheets.map(sheet=>({...sheet,file:file.name,format,...(format==='xlsx'?{bytes}:{})}))
}
