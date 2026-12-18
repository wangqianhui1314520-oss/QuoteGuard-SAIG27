import {audit,money} from './engine.js'
import Decimal from 'decimal.js'
import {formulaResult} from './formulaCheck.js'
import {isCostHeader} from './semantic.js'
// 工作簿只在本机解析；不调用网络、不求值公式、不沿用外部链接。
let excel
async function library() {
  excel ??= import('exceljs').then(mod => mod.default || mod)
  return excel
}

const text = v => String(v ?? '').trim()
const norm = v => text(v).normalize('NFKC').replace(/[\s:：*＊]/g,'').toLowerCase()
const nonempty = v => v != null && text(v) !== ''
const uid = () => crypto.randomUUID()
const LIMIT = 5 * 1024 * 1024

// 解压前检查 Excel 容器，排除超大文件、异常膨胀和损坏目录。
function inspectSize(bytes) {
  if (bytes.byteLength > LIMIT) throw Error('单个文件不能超过 5 MB，请删去图片或分拆工作表。')
  const view = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  const u16 = n => view.getUint16(n, true)
  const u32 = n => view.getUint32(n, true)
  for (let i=bytes.length-22; i>=Math.max(0,bytes.length-65557); i--) {
    if (u32(i)!==0x06054b50) continue
    let total=0, offset=u32(i+16)
    const count=u16(i+10)
    if(count>1800) throw Error('工作簿内容过多，请精简后再试。')
    for(let j=0;j<count;j++){
      if(offset+46>i||u32(offset)!==0x02014b50) throw Error('工作簿目录损坏，请重新另存为 .xlsx。')
      total+=u32(offset+24)
      if(total>32*1024*1024) throw Error('工作簿解压后超过 32 MB，请移除图片或删除空白格式。')
      offset+=46+u16(offset+28)+u16(offset+30)+u16(offset+32)
    }
    return
  }
  throw Error('不是有效的 .xlsx 工作簿，请先在 Excel 中另存为未加密的 .xlsx。')
}

export function pastedSheet(value, title='粘贴内容') {
  const source=value.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n')
  if(!source.trim()) throw Error('请先粘贴带表头的表格。')
  if(source.length>1000000) throw Error('粘贴内容过长，请分拆或改为导入 .xlsx。')
  const delim=source.includes('\t')?'\t':','
  const rows=[]
  let row=[], field='', quoted=false
  for(let i=0;i<source.length;i++){
    const ch=source[i]
    if(quoted){
      if(ch==='"'&&source[i+1]==='"'){field+='"';i++}
      else if(ch==='"') quoted=false
      else field+=ch
    }else if(ch==='"'&&!field) quoted=true
    else if(ch===delim||ch==='\n'){
      row.push(field.trim());field=''
      if(ch==='\n'){rows.push(row);row=[]}
    }else field+=ch
  }
  if(quoted) throw Error('表格中有未闭合的引号，请从 Excel 重新复制整个表格。')
  row.push(field.trim())
  if(row.some(nonempty)) rows.push(row)
  if(rows.length>2500||rows.some(r=>r.length>120)) throw Error('仅支持最多 2,500 行、120 列，请拆分数据。')
  return {id:uid(),name:title,rows}
}

export async function readSheets(data,options={}) {
  const bytes = data instanceof Uint8Array?data:new Uint8Array(data)
  inspectSize(bytes)
  const {Workbook}=await library()
  const book = new Workbook()
  try { await book.xlsx.load(bytes,{ignoreNodes:['drawing','picture','dataValidations','conditionalFormatting']}) }
  catch { throw Error('Excel 解析失败，请使用未加密的 .xlsx，或直接复制粘贴表格。') }
  const sheets=[]
  for(const ws of book.worksheets) {
    if(ws.state==='hidden'||ws.state==='veryHidden')continue
    // 坐标均对应原文件（行、列从 1 数），只保留在导入会话中。
    const rows=[], formulas={},percentCells={},headerParents={},mergedLines={}
    const cache=new Map(),visiting=new Set()
    const calc=(r,c)=>{
      if(r>2500||c>120||visiting.size>=25)throw Error('公式引用范围过大')
      const k=r+':'+c
      if(cache.has(k))return cache.get(k)
      if(visiting.has(k))throw Error('存在循环引用')
      const cell=ws.findRow(r)?.findCell(c)
      if(!cell)return ''
      if(cell.type!==6)return cell.value
      if(cell.result!=null)return cell.result
      visiting.add(k)
      const value=formulaResult(cell.formula,calc)
      visiting.delete(k)
      if(value==null)throw Error('无法独立核对依赖公式')
      cache.set(k,value)
      return value
    }
    ws.eachRow((row,n)=>{
      const out=[]
      row.eachCell((cell,k)=>{
        // 横向合并的标题不重复读取；纵向合并的点位沿用该组首行。
        if(cell.type===1){
          if(cell.master.col!==k){
            if(n<=2500&&k<=120)headerParents[n+':'+k]=cell.master.col
            if(k-cell.master.col>=2)mergedLines[n]=true
            return
          }
          cell=cell.master
        }
        if(cell.value==null)return
        if(n>2500||k>120) throw Error(ws.name+'：仅支持最多 2,500 行、120 列。')
        let v=cell.value
        if(cell.type===6) {
          if(cell.row===n&&cell.col===k)formulas[n+':'+k]=text(cell.formula).replace(/^=/,'')
          v=cell.result
          if(v==null&&options.simpleFormulas)try{v=calc(cell.row,cell.col)}catch{}
          if(v===undefined||v===null) throw Error(ws.name+'!'+cell.address+' 的公式没有缓存结果，请在 Excel 中重算后保存，或粘贴为值。')
        }
        if(v?.error) throw Error(ws.name+'!'+cell.address+' 存在 Excel 错误 '+v.error+'，请先修复。')
        if(v?.richText)v=v.richText.map(t=>t.text).join('')
        else if(v?.text!=null)v=v.text
        else if(v instanceof Date)v=v.toISOString().slice(0,10)
        if(typeof v==='number'&&cell.numFmt?.includes('%')) {
          percentCells[n+':'+k]=true
          v=+(v*100).toFixed(8)+'%'
        }
        if(text(v).length>2048) throw Error(ws.name+'!'+cell.address+' 内容过长，请缩短至 2048 字内。')
        out[k-1]=typeof v==='number'?v:text(v)
      })
      if(out.some(nonempty))rows[n-1]=out
    })
    if(rows.length) sheets.push({id:uid(),name:ws.name,rows:Array.from(rows,r=>r||[]),formulas,percentCells,headerParents,mergedLines})
  }
  if(!sheets.length)throw Error('工作簿内没有可见数据。')
  return sheets
}

export const groups = {
  rows:{name:'报价明细',fields:['place','name','unit','length','width','spec','qty','price','amount','rate'],required:['name','qty','price']},
  points:{name:'点位清单',fields:['place','name','unit','length','width','spec','qty'],required:['place','name','qty']},
  prices:{name:'价格表',fields:['name','unit','price'],required:['name','unit','price']}
}
const labels = {
  place:'点位|位置|点位编号|点位名称|位置名称|区域|地点|活动区域|分区|区域名称|安装位置|所在区域|布置区域|设置位置|制作位置|布展区域|场地|区域点位|投放位置|点位位置|安装点位|布置点位|布置位置|摆放位置|安装地点|放置区域|场地位置|place|area|zone|location|site|position',
  name:'物料名称|物料|名称|项目内容|品名|材料|项目名称|品项|货品名称|项目|材料名称|产品|产品名称|商品名称|设备名称|物品名称|品类|项目明细|报价项目|明细|物料品名|品项名称|物资名称|货物名称|活动物料|物料内容|制作内容|项目品名|服务项目|执行内容|物料明细|品名规格|报价内容|布置内容|品种名称|name|item|material|product|itemname|productname|description|itemdescription|materialname',
  unit:'单位|计价单位|计量单位|数量单位|计费单位|报价单位|计量|规格单位|unit|uom',
  length:'长|长度|长边|横向尺寸|length|l',
  width:'宽|宽度|高度|高|纵向尺寸|width|height|w|h',
  spec:'尺寸|规格|规格尺寸|长×宽|长x宽|长宽|宽×高|长×高|规格型号|成品尺寸|画面尺寸|制作尺寸|单件尺寸|size|spec|dimensions',
  qty:'数量|件数|计价量|件数/数量|需求数量|数量/件数|个数|应有数量|需求量|计划数量|面数|总面积|面积|总数量|应报数量|套数|合计数量|计量数量|计价数量|制作数量|实际数量|所需数量|报价数量|需求件数|需求数|所需件数|数目|总件数|张数|份数|合计面积|计费面积|qty|count|quantity|unitsrequired|quantityrequired',
  price:'单价|参考单价|参考价|标准单价|标准价|含税单价|未税单价|不含税单价|税前单价|报价单价|价格|报价|销售单价|单价/元|未税价格|单价含税|单价未税|单价不含税|计价单价|税后单价|综合单价|单项价格|基准价|参考价格|标准价格|基准单价|执行单价|协议单价|价格标准|标价|price|unitprice|referenceprice',
  amount:'金额|小计|合计|行金额|总金额|行小计|行合计|小计金额|报价金额|总价|含税金额|未税金额|单项金额|金额小计|合计金额|合价|报价合计|含税合价|不含税金额|不含税合价|未税合价|费用小计|项目金额|amount|subtotal|total|lineamount|linetotal|totalprice',
  rate:'税率|税点|税率%|税点%|增值税率|增值税税率|报价税率|适用税率|税率百分比|taxrate|vat|vatrate'
}
export const titleOf = key => labels[key].split('|')[0]
const head = value => norm(value).replace(/\([^)]*\)|【[^】]*】|〔[^〕]*〕|\[[^\]]*\]/g,'')
  .replace(/(?:[￥¥]|\/?元(?:\/.+)?$|\/?(?:cny|rmb)(?:\/.+)?$)/g,'')
const lookup = new Map(Object.entries(labels).flatMap(([field,aliases])=>aliases.split('|').map(label=>[head(label),field])))
const headerUnit=/^[(\[]?(?:m|mm|cm|m2|m²|平方米|平米|厘米|毫米|米|元(?:\/\S+)?|人民币|cny|rmb|%|件|套|张|个|块|组|台)[)\]]?$/
// 计价模型中 length、width 分别代表第一边、第二边。宽高组合与长宽组合
// 不能共用「宽」的单列优先级；仅在两条轴各有且仅有一列时调整映射。
function axis(value){
  const key=head(value).replace(/[/_-]?(?:mm|cm|m|毫米|厘米|米)$/,'')
    .replace(/^(?:画面|成品|制作|物料)(?:净)?/,'')
  if(/^(?:宽度?|width|w)$/.test(key))return 'w'
  if(/^(?:高度?|height|h)$/.test(key))return 'h'
}
export function identify(value) {
  if(isCostHeader(value))return
  const key=head(value).replace(/[_.。]+$/,'')
  const exact=lookup.get(key)
  if(exact)return exact
  const unqualified=key.replace(/^(?:不含税|未含税|未税|含税|税前|税后)|(?:不含税|未含税|未税|含税|税前|税后)$/,'')
  if(unqualified!==key&&['price','amount'].includes(lookup.get(unqualified)))return lookup.get(unqualified)
  if(axis(value))return 'width'
  if(/^(?:规格|尺寸|规格尺寸)?(?:宽[×x✕✖]?高|长[×x✕✖]?[宽高]|w[×x✕✖]?h|l[×x✕✖]?[wh])(?:[/_-]?(?:mm|cm|m|毫米|厘米|米))?$/.test(key))return 'spec'
  const short=key.replace(/^(长|长度|高|高度|宽|宽度|length|width|height|规格尺寸|规格|尺寸|面积|总面积)[/_-]?(?:m2?|mm|cm|厘米|毫米|米|平方米)$/,'$1')
  if(lookup.has(short))return lookup.get(short)
  const parts=key.split(/[\/、|]/).map(k=>lookup.get(k)).filter(Boolean)
  if(parts.length&&parts.every(x=>x===parts[0]))return parts[0]
}
function headerFields(headers) {
  const fields={},scores={},sides=[]
  headers.forEach((value,j)=>{
    const f=identify(value)
    if(!f)return
    if(f==='width')sides.push(j)
    const key=head(value)
    const priority=f==='qty'&&/^(计价量|面积|总面积|合计面积|计费面积)$/.test(key)?0:
      key===titleOf(f)?3:f==='name'&&/^(项目|项目名称|品类|明细)$/.test(key)?1:2
    if(fields[f]==null||priority>scores[f]){fields[f]=j;scores[f]=priority}
  })
  if(fields.length==null&&sides.length===2){
    const w=sides.find(j=>axis(headers[j])==='w'),h=sides.find(j=>axis(headers[j])==='h')
    if(w!=null&&h!=null){fields.length=w;fields.width=h}
  }
  return fields
}
const grouping=/^(规格|成品|计量|尺寸|规格尺寸|物料|物料信息|项目|项目资料|基本信息|费用|金额|报价|报价信息|价格|报价明细|单价|含税|未税|不含税|计价|尺寸信息|成本|采购|销售|对客|税前|税后)$/
function headerLike(row){
  const values=row.filter(nonempty)
  if(!values.length||values.some(v=>typeof v==='number'||/^[¥￥]?\d+([.,]\d+)*%?$/.test(norm(v))))return false
  const recognized=values.filter(v=>identify(v)||grouping.test(head(v))||headerUnit.test(norm(v)))
  return recognized.length>=2&&recognized.length*2>=values.length
}
// 多级表头仅组合标题，不移动或重排明细，源行号保持可回写。
function composeHeader(sheet,i) {
  let headers=Array.from(sheet.rows[i],text), start=i
  if(headerLike(headers)){
    for(let k=i-1;k>=0&&k>=i-2;k--){
      const parent=sheet.rows[k]
      if(!headerLike(parent))break
      const next=Array.from({length:Math.max(parent.length,headers.length)},(_,j)=>{
        const owner=sheet.headerParents?.[(k+1)+':'+(j+1)]
        const up=text(parent[(owner||j+1)-1]), down=headers[j]||''
        if(!up||down===up)return down
        if(!down)return owner?'':up
        if(headerUnit.test(norm(down))&&identify(up))return up+' ('+down.replace(/^[（(]|[)）]$/g,'')+')'
        if(identify(up+down)&&!identify(down))return up+down
        if(['length','width','spec'].includes(identify(down))){
          const unit=norm(up).match(/(?:mm|cm|毫米|厘米)(?=[)\]]?$)/)?.[0]
          if(unit&&!/(mm|cm|m|米)/.test(norm(down)))return down+' ('+unit+')'
        }
        if(['price','amount'].includes(identify(down))){
          if(isCostHeader(up+down))return up+down
          if(/^(不含税|含税|未税|税前|税后)$/.test(head(up)))return up+down
        }
        return down
      })
      headers=next;start=k
    }
  }
  const fields=headerFields(headers)
  const score=Object.keys(fields).length+(fields.name!=null?3:0)+(fields.qty!=null?1:0)+(fields.price!=null?1:0)
  return {sheet,index:i,headerStart:start,headers,fields,score}
}
export function binding(sheet, index) {
  if(Number.isInteger(index)&&sheet.rows[index])return composeHeader(sheet,index)
  const entries=sheet.rows.slice(0,50).map((_,i)=>composeHeader(sheet,i))
  // 同分保留最早的完整表头；紧接的单位层也要占用真实的行号。
  return entries.reduce((best,b)=>!best||b.score>best.score||
    (b.score===best.score&&b.headerStart< b.index&&b.headerStart<=best.index&&
      b.sheet.rows[b.index].some(x=>headerUnit.test(norm(x))))?b:best,undefined)
}

export function assignSources(sources,base={},bind=binding) {
  const next={...base},scores={}
  for(const sheet of sources){
    if(/核验报告|核验记录|导入说明|操作说明|异常清单|修订记录|整改记录|调整记录/.test(sheet.name))continue
    const b=bind(sheet)
    if(!b||sheet.rows.length<=b.index+1)continue
    const f=b.fields
    const prices=/价格表|物料库|基准价|单价表|价目表|标准价格|价格库|参考价|标准价|报价库|单价库|价格清单|price.?list|catalog/i.test(sheet.name)
    const points=/点位|需求|清单对照|布置清单|布点|场地清单|requirements?|locations?/i.test(sheet.name)
    const quote=/报价|明细|费用清单|预算|结算|quotation|quote|estimate/i.test(sheet.name)
    const type=sheet.region?.kind|| (prices?'prices':points&&!quote?'points':quote?'rows':
      f.qty==null&&f.price!=null?'prices':f.qty!=null&&f.price==null&&f.amount==null?'points':'rows')
    if(base[type]||Object.keys(f).length<2)continue
    const hits=groups[type].required.filter(key=>f[key]!=null).length
    // 不能让无关封面、通讯录、明细汇总抢占真实工作表；始终可通过下拉框手选。
    if(hits<2||(!prices&&!points&&!quote&&f.name==null))continue
    const score=hits*100+(prices||points||quote?20:0)+b.score
    if(!next[type]||score>scores[type]){next[type]=b;scores[type]=score}
  }
  return next
}

const metaLookup={
  name:'项目名称|活动名称|项目名|订单名称|活动主题|工程名称',code:'报价编号|项目编号|单号|报价单号|订单编号',date:'日期|报价日期|制表日期|出单日期',
  client:'客户名称|客户|委托方|客户单位|委托单位',rate:'税率|税点|报价税率|增值税率|增值税税率|开票税率|适用税率|taxrate|vatrate',expectedRate:'约定税率|基准税率|预期税率|合同税率|标准税率',
  inclusive:'计价口径|单价口径|是否含税|价格口径',
  net:'未税合计|未税金额|不含税金额|不含税合计|不含税总价|税前合计|未税总价|税前金额|税前小计|不含税总计|未税总计|税前总计|合计不含税|不含税总金额|未税总金额|净额|nettotal',
  tax:'税额|税费|增值税|税金|税金合计|税额合计|合计税额|税费合计|增值税额|应缴税额|销项税额|tax',
  total:'含税合计|含税总金额|报价合计|含税金额|价税合计|含税总价|合计含税|小写金额|金额小写|总计|总金额|合计|合计金额|总价|总价小写|含税总计|税后总计|税后合计|含税总额|人民币小写|价税总计|价税总额|含税价税合计|grandtotal',
  upper:'金额大写|人民币大写|价税合计大写|合计大写|大写金额|大写|大写合计|人民币大写金额'
}
const metaColumns=new Map(Object.entries(metaLookup).flatMap(([key,values])=>values.split('|').map(v=>[head(v),key])))
function metaKey(value){
  const label=norm(value)
  if(label.includes('大写')&&label.length<24)return 'upper'
  if(/^(合计|总价|总计|金额|总金额|报价)\((?:不含税|未税|税前)\)$/.test(label))return 'net'
  if(/^(合计|总价|总计|金额|总金额|报价)\((?:含税|税后|小写)\)$/.test(label))return 'total'
  return metaColumns.get(head(value))
}
function numeric(v,where){
  if(!nonempty(v))return ''
  if(typeof v==='number')return v
  const s=text(v).normalize('NFKC').replace(/^(?:人民币|¥)\s*|\s*元$/g,'')
  if(!/^[+-]?(?:\d{1,3}(?:,\d{3})+|\d+|\d*\.\d+)(?:\.\d+)?$/.test(s)
    ||!Number.isFinite(Number(s.replaceAll(',',''))))throw Error(where+' 的「'+text(v).slice(0,30)+'」不是纯数值，请检查单位、空格和小数点。')
  return Number(s.replaceAll(',',''))
}
function parseRate(v,where){
  const s=norm(v)
  return numeric(s.replace(/%$/,''),where)
}
function labelOf(v){return text(v).split(/[:：]/)[0].trim()}
function rowKind(b,i){
  if(i<(b.headerStart??b.index))return 'meta'
  if(i<=b.index)return 'title'
  const row=b.sheet.rows[i],f=b.fields,cells=row.filter(nonempty)
  if(!cells.length)return 'empty'
  const name=row[f.name],qty=row[f.qty],price=row[f.price]
  if(identify(name)==='name'&&(identify(qty)==='qty'||identify(price)==='price'))return 'title'
  const label=labelOf(cells[0])
  const meta=metaKey(label)
  if(meta && (meta!=='name'||!nonempty(qty)) &&
      (cells.length<=3||metaKey(labelOf(cells[2]))||text(cells[0]).includes('：')))return 'meta'
  if(/^(备注|说明|制表|签字|小计|收款|联系人|审批|联系电话|地址|数量汇总|已核验|核验说明|报价方|客户确认|制单|审核人|有效期|温馨提示|付款方式|报价说明|补充说明|注意事项|签章|经办人|填表人|本页合计|本组小计|阶段小计|分类小计|分项小计|分区小计)/.test(label)
    && (cells.length<=3||(!nonempty(qty)&&!nonempty(price))))return 'note'
  if(cells.length===1){
    if(/^(?:[一二三四五六七八九十百\d]+[、.．]|第.+部分|【.+】|注[:：])/.test(text(cells[0])))return 'section'
    if(b.sheet.mergedLines?.[i+1]||(!nonempty(name)&&nonempty(row[f.place])))return 'section'
  }
  if(cells.length<=3 && /(?:区|组|类|项|费|分项)(?:小计|合计)$/.test(label))return 'section'
  return 'detail'
}

// 解析和回写共用同一张坐标表，保留键值同格的原标点；不从空值臆测目标格。
function metaEntries(b){
  const entries=[]
  b.sheet.rows.forEach((row,i)=>{
    const where=b.sheet.name+' 第 '+(i+1)+' 行'
    const kind=rowKind(b,i)
    if(kind==='detail'){
      const j=b.fields.rate
      if(j!=null&&nonempty(row[j])&&nonempty(row[b.fields.name])){
        entries.push({field:'rate',row:i+1,col:j+1,prefix:'',value:row[j],where,line:true})
      }
      return
    }
    if(kind!=='meta')return
    const cells=[]
    row.forEach((v,j)=>{if(nonempty(v))cells.push({v,j})})
    for(let k=0;k<cells.length;k++){
      const {v,j}=cells[k],label=labelOf(v)
      const field=metaKey(label)
      if(!field||i>b.index&&!['tax','total','upper','net','rate','expectedRate'].includes(field))continue
      const inline=text(v).match(/^([^:：]+[:：]\s*)(.+)$/s)
      if(inline){
        entries.push({field,row:i+1,col:j+1,prefix:inline[1],value:inline[2],where})
      }else{
        const other=cells[k+1]
        if(!other||metaKey(labelOf(other.v)))continue
        entries.push({field,row:i+1,col:other.j+1,prefix:'',value:other.v,where})
        k++
      }
    }
  })
  return entries
}
export function metaPositions(b){
  const positions={rate:[],upper:[],net:[],tax:[],total:[]}
  for(const {field,row,col,prefix} of metaEntries(b)){
    if(positions[field])positions[field].push({row,col,prefix})
  }
  return positions
}
function taxBasis(value){
  const label=norm(value)
  if(/未税|税前|不含税|未含税|除税|excl(?:uding)?\.?(?:vat|tax)/.test(label))return false
  if(/含税|税后|价税合一|incl(?:uding)?\.?(?:vat|tax)/.test(label))return true
}
export function basisConflict(b){
  const headers=b.headers??b.sheet.rows[b.index]
  const price=taxBasis(headers[b.fields.price]),amount=taxBasis(headers[b.fields.amount])
  if(price!=null&&amount!=null&&price!==amount)
    return '单价与金额的含税口径不一致，请选择同一口径的列，或将金额设为「不使用」后复算。'
}
export function parseMeta(b){
  const result={}
  const rates=new Set()
  for(const {field,value:raw,where:at,line} of metaEntries(b)){
    if(line)rates.add(parseRate(raw,at))
    else if(field==='inclusive')result.inclusive=taxBasis(raw)??/^(是|true|1)/i.test(text(raw))
    else if(['rate','expectedRate'].includes(field))result[field]=parseRate(raw,at)
    else if(['net','tax','total'].includes(field))result[field]=numeric(raw,at)
    else if(field==='date'){
      const date=text(raw).replaceAll('/','-')
      if(/^\d{4}-\d{2}-\d{2}$/.test(date))result.date=date
    }else result[field]=text(raw)
  }
  if(rates.size>1)throw Error('明细包含多种税率，请按税率分开导入。')
  if(rates.size&&result.rate!=null&&!rates.has(result.rate))throw Error('明细税率与报价汇总税率不一致，请核实后导入。')
  if(rates.size)result.rate=[...rates][0]
  const conflict=basisConflict(b)
  if(conflict)throw Error(b.sheet.name+'：'+conflict)
  const headers=b.headers??b.sheet.rows[b.index]
  const basis=taxBasis(headers[b.fields.price])??taxBasis(headers[b.fields.amount])
  if(basis!=null&&result.inclusive!=null&&result.inclusive!==basis)
    throw Error(b.sheet.name+'：单价或金额列与表内声明的含税口径不一致，请核对列和原表声明。')
  if(basis!=null)result.inclusive=basis
  return result
}

const scale = str => /mm|毫米/.test(str)?1000:/cm|厘米/.test(str)?100:1
const units = {平方米:'㎡',平米:'㎡',平方:'㎡',平:'㎡',m2:'㎡','m^2':'㎡',m:'米',延米:'米'}
function dimension(value,header,where){
  if(!nonempty(value))return ''
  const s=norm(value)
  const m=s.match(/(mm|cm|m|毫米|厘米|米)$/)
  const x=numeric(m?s.slice(0,-m[0].length):value,where)
  return x/scale(m?m[0]:norm(header))
}

function specDimensions(value,header){
  const parts=text(value).normalize('NFKC').toLowerCase().replace(/\s+/g,'').split(/[×*x✕✖]/)
  if(parts.length!==2)return
  const side=/^((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)(mm|cm|m|毫米|厘米|米)?$/
  const first=parts[0].replace(/^[长宽lw]:?/,'').match(side)
  const second=parts[1].replace(/^[宽高wh]:?/,'').match(side)
  if(!first||!second)return
  // 单元格末尾的单位适用于整组；分轴标注如「宽(mm)×高(cm)」需分别换算。
  const sides=text(header).normalize('NFKC').toLowerCase().split(/[×*x✕✖]/)
  const separate=sides.length===2&&sides.every(s=>/(?:mm|cm|m|米)/.test(s))
  const shared=second[2]||first[2]||norm(header)
  return [first,second].map(([,value,unit],i)=>
    Number(value.replaceAll(',',''))/scale(unit||(separate?sides[i]:shared)))
}

export function records(type,b){
  const {sheet,index,fields}=b, header=b.headers??sheet.rows[index],g=groups[type]
  const required=g.required.filter(f=>fields[f]==null)
  if(required.length)throw Error(g.name+'：请选择「'+required.map(titleOf).join('、')+'」对应列。')
  const selected=g.fields.map(k=>fields[k]).filter(v=>v!=null)
  if(new Set(selected).size!==selected.length)throw Error(g.name+'：同一列重复匹配，请调整。')
  const out=[]
  for(let i=index+1;i<sheet.rows.length;i++){
    const row=sheet.rows[i]
    const cell=k=>fields[k]!=null?row[fields[k]]:''
    if(rowKind(b,i)!=='detail')continue
    if(!selected.some(j=>nonempty(row[j])))continue
    const at=sheet.name+' 第 '+(i+1)+' 行'
    if(!nonempty(cell('name')))throw Error(at+' 缺少物料名称，请补齐或移除无关行。')
    const outRow={id:uid(),name:text(cell('name')),unit:units[norm(cell('unit'))]||text(cell('unit')),source:at}
    if(type!=='prices'){
      outRow.place=text(cell('place'))
      outRow.length=dimension(cell('length'),header[fields.length],at+' 长度')
      outRow.width=dimension(cell('width'),header[fields.width],at+' 宽度')
      if(outRow.length===''&&outRow.width===''&&cell('spec')){
        const dims=specDimensions(cell('spec'),header[fields.spec])
        if(dims)[outRow.length,outRow.width]=dims
      }
      const qtyHead=head(header[fields.qty])
      outRow.qty=numeric(cell('qty'),at+' 数量')
      if(['面积','总面积','计价量','合计面积','计费面积'].includes(qtyHead)){
        if(qtyHead.includes('面积'))outRow.unit='㎡'
        outRow.length='';outRow.width=''
      }
      outRow.unit ||= outRow.length?(outRow.width?'㎡':'米'):'个'
    }
    if(type!=='points')outRow.price=numeric(cell('price'),at+' 单价')
    if(type==='rows')outRow.amount=numeric(cell('amount'),at+' 金额')
    out.push(outRow)
  }
  if(!out.length)throw Error(g.name+'：未找到明细行，请核对表头行号。')
  return out
}

export function assemble(sources,current={},options={}){
  const base=sources.rows?parseMeta(sources.rows):{}
  const updates={}
  for(const [k,b] of Object.entries(sources))if(b)updates[k]=records(k,b)
  if(!Object.keys(updates).length)throw Error('请至少选择一张工作表。')
  if(!sources.rows){
    if(!current.id)throw Error('请先选择报价项目。')
    return {...current,...updates,demo:false}
  }
  const d=new Date()
  const date=new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10)
  const expected=base.expectedRate??current.expectedRate??6
  const id=uid()
  return {id,demo:false,name:'导入报价',code:'Q-'+date.replaceAll('-','')+'-'+id.slice(0,4).toUpperCase(),client:'',date,rate:expected,expectedRate:expected,inclusive:current.defaultInclusive??false,points:[],prices:[],net:'',tax:'',total:'',upper:'',...base,...updates,...options}
}

const accent='FF087C6B', light='FFE9F6F2', navy='FF16363E', gray='FF576E73', white='FFFFFFFF'
const cash='#,##0.00;[Red](#,##0.00);0.00'
function fill(color){return {type:'pattern',pattern:'solid',fgColor:{argb:color}}}
// 最终交付和预览共用同一品牌资源白名单，不解析路径或 URL。
export function companyLogo(src){
  if(typeof src!=='string'||src.length>700000)return null
  const match=/^data:image\/(png|jpeg);base64,([a-zA-Z0-9+/]+={0,2})$/.exec(src)
  if(!match||match[2].length%4)return null
  let bytes
  try{bytes=Uint8Array.from(atob(match[2]),v=>v.charCodeAt(0))}catch{return null}
  if(bytes.length>512*1024||bytes.length<36)return null
  const view=new DataView(bytes.buffer)
  let width,height
  if(match[1]==='png'){
    if(view.getUint32(0)!==0x89504e47||view.getUint32(4)!==0x0d0a1a0a||
      view.getUint32(8)!==13||view.getUint32(12)!==0x49484452||
      view.getUint32(bytes.length-8)!==0x49454e44)return null
    width=view.getUint32(16);height=view.getUint32(20)
  }else{
    if(view.getUint16(0)!==0xffd8||view.getUint16(bytes.length-2)!==0xffd9)return null
    // 读取 JPEG SOF；跳过 APP、量化表等可变长度段。
    let i=2
    while(i+9<bytes.length&&bytes[i]===0xff){
      while(bytes[i]===0xff)i++
      if(i+8>=bytes.length)break
      const marker=bytes[i++],size=view.getUint16(i)
      if(marker===0xda||size<2||i+size>bytes.length)break
      if([0xc0,0xc1,0xc2].includes(marker)&&size>=8){
        height=view.getUint16(i+3);width=view.getUint16(i+5);break
      }
      i+=size
    }
  }
  if(!width||!height||width>4096||height>4096)return null
  return {src,width,height,extension:match[1]}
}
function format(c,{bg=white,ink=navy,bold=false,size=10,align='left',numFmt}={}){
  c.fill=fill(bg)
  c.font={name:'Microsoft YaHei',size,color:{argb:ink},bold}
  c.alignment={horizontal:align,vertical:'middle',indent:align==='center'?0:1,wrapText:true}
  if(numFmt)c.numFmt=numFmt
  c.border={bottom:{style:'thin',color:{argb:'FFE3EDEB'}}}
}
const asNumber = v => {
  if(!nonempty(v))return null
  const s=text(v)
  if(/^[-+]?\d+(\.\d+)?$/.test(s)&&Number.isFinite(+s))return +s
  return s
}
function setup(workbook,name,widths,header,brand,client=false){
  const ws=workbook.addWorksheet(name,{
    properties:{tabColor:{argb:brand},defaultRowHeight:25},
    views:[{showGridLines:false,state:'frozen',ySplit:header,xSplit:0}],
    pageSetup:{paperSize:9,orientation:widths.length>7?'landscape':'portrait',fitToPage:true,fitToHeight:0,fitToWidth:1,
      horizontalCentered:true,printTitlesRow:header+':'+header,
      margins:{top:.42,bottom:.51,left:.35,right:.35,header:.2,footer:.25}},
    headerFooter:{oddFooter:'&L'+(client?'物料报价单':'仅供内部核验')+'&R第 &P 页 / 共 &N 页'}
  })
  ws.columns=widths.map(width=>({width}))
  function block(row,from,to,value,sty={}){
    if(from<to)ws.mergeCells(row,from,row,to)
    const c=ws.getCell(row,from)
    c.value=value
    format(c,sty)
    return c
  }
  function line(row,values,headRow=false,formats={}){
    let lines=1
    values.forEach((v,i)=>{
      const f=formats[i]||''
      const c=ws.getCell(row,i+1)
      c.value=v??null
      if(!headRow&&f==='text'&&nonempty(v))c.value=String(v)
      const numeric=f==='money'||f==='number'
      format(c,headRow?{ink:white,bg:brand,bold:true,align:'center'}:
        {bg:(row-header)%2?'FFFFFFFF':'FFF4F8F8',align:numeric?'right':f==='center'?'center':'left',numFmt:f==='money'?cash:undefined})
      lines=Math.max(lines,Math.ceil(text(v).replace(/[^\x00-\xff]/g,'AA').length/(widths[i]-2)))
    })
    ws.getRow(row).height=headRow?29:Math.min(360,Math.max(28,lines*16+8))
  }
  return {ws,block,line,heading:(a,b,logo)=>{
    block(1,logo?2:1,widths.length,a,{size:17,bg:navy,ink:white,bold:true})
    block(2,logo?2:1,widths.length,b,{size:10,bg:light,ink:accent})
    ws.getRow(1).height=41
    ws.getRow(2).height=30
    if(logo){
      ws.mergeCells('A1:A2')
      format(ws.getCell('A1'))
      const ratio=Math.min(106/logo.width,70/logo.height)
      const width=logo.width*ratio,height=logo.height*ratio
      const image=workbook.addImage({base64:logo.src,extension:logo.extension})
      // 保留原图像素，绘图锚点按每像素 9525 EMU 计算，避免拉伸。
      ws.addImage(image,{tl:{nativeCol:0,nativeRow:0,nativeColOff:Math.round((126-width)*9525/2),
        nativeRowOff:Math.round((71*4/3-height)*9525/2)},ext:{width,height},editAs:'oneCell'})
    }
  }}
}
const valueOr=(v,fallback)=>nonempty(v)?v:fallback
export function clientStatus(project,analysis=audit(project)){
  if(!project.rows.length)return '请先添加报价明细。'
  // 不依赖提示级别；议价可以人工确认，行金额或汇总不平绝不可放行。
  let sum=new Decimal(0)
  for(const [i,row] of project.rows.entries()){
    const line=analysis.lines[i]
    const location='第 '+(i+1)+' 项「'+(row.name||'未命名物料')+'」'
    if(!line?.valid)return '请先修复'+location+'的数量、尺寸或单价，当前无法准确计价。'
    if(nonempty(row.amount)){
      const s=text(row.amount).normalize('NFKC').replace(/^(?:人民币|¥)\s*|\s*元$/g,'').replaceAll(',','')
      if(!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(s)||!new Decimal(s).eq(line.amount)){
        return '请先修复'+location+'：填报金额与复算值 ¥'+money(line.amount)+' 不符。'
      }
    }
    sum=sum.plus(line.amount)
  }
  if(!sum.eq(project.inclusive?analysis.total:analysis.net)||!new Decimal(analysis.net).plus(analysis.tax).eq(analysis.total)){
    return '行金额、税额和合计无法核平，请先复核计价口径并修复差异。'
  }
  if(analysis.issues.some(x=>x.severity==='error'))return '请先在工作台修复所有错误，再出具客户版。'
  return ''
}

export async function buildWorkbook(project,company={},mode='internal'){
  const {Workbook}=await library()
  const result=audit(project),client=mode==='client',template=mode==='template'
  const blocked=client&&clientStatus(project,result)
  if(blocked)throw Error(blocked)
  const book=new Workbook()
  book.creator=company.name||'报价卫士'
  const brand=company.name||'物料报价'
  const {ws,block,line,heading}=setup(book,'报价单',[18,22,11,12,12,12,14,16,18],7,accent,client)
  heading(brand+'    /    物料报价单', client?
    [company.contact,company.phone,company.address].filter(Boolean).join('    ·    ')||'活动物料报价':
    template?'填列示例   /   清除示例行后录入；金额与汇总可留空，系统将自动复算。':'内部复核   /   当前工作副本 · 行金额及汇总保留填报值，复算差异请查阅「核验报告」。',
    client?companyLogo(company.logo):null)
  function pair(r,a,z,label,val){
    block(r,a,a,label,{ink:gray,bold:true,bg:'FFF4F8F8'})
    block(r,a+1,z,val)
  }
  pair(3,1,5,'项目名称',project.name)
  pair(3,6,9,'报价编号',project.code)
  pair(4,1,5,'客户名称',project.client||'')
  pair(4,6,9,'报价日期',project.date)
  pair(5,1,3,'单价口径',project.inclusive?'含税单价':'未税单价')
  pair(5,4,5,'税率',text(project.rate)+'%')
  if(!client)pair(5,6,9,'约定税率',text(project.expectedRate)+'%')
  else block(5,6,9,'人民币  /  CNY',{ink:gray,align:'right'})
  ws.getRow(6).height=8
  line(7,['点位','物料名称','单位','长 (m)','宽 (m)','数量','计价量',project.inclusive?'含税单价':'未税单价','金额'],true)
  project.rows.forEach((r,i)=>{
    const computed=result.lines[i]
    line(8+i,[r.place,r.name,r.unit,asNumber(r.length),asNumber(r.width),asNumber(r.qty),template?null:computed.quantity,asNumber(r.price),
      template?null:asNumber(client?computed.amount:valueOr(r.amount,computed.valid?computed.amount:''))],false,
      ['text','text','center','number','number','number','number','number','money'])
  })
  let cursor=8+project.rows.length
  if(!client)ws.autoFilter='A7:I'+Math.max(cursor-1,7)
  ws.getRow(cursor++).height=8
  const vals=(k)=>template?'':client?result[k]:valueOr(project[k],result.complete?result[k]:'')
  for(const [key,label] of [['net','未税合计'],['tax','税额'],['total','价税合计']]){
    const total=key==='total'
    const sty={bg:total?accent:'FFF5F8FA',ink:total?white:navy,bold:total,size:total?13:10,align:'right'}
    block(cursor,1,7,label,sty)
    block(cursor,8,9,asNumber(vals(key)),{...sty,numFmt:cash})
    ws.getRow(cursor++).height=total?32:25
  }
  block(cursor,1,2,'金额大写',{ink:accent,bg:light,bold:true})
  block(cursor,3,9,vals('upper'),{bg:light,ink:navy,bold:true})
  ws.getRow(cursor++).height=30
  if(client){
    if(company.note){
      block(cursor,1,9,'备注：'+company.note,{ink:gray})
      ws.getRow(cursor++).height=Math.min(340,Math.max(35,Math.ceil(company.note.length/58)*17+14))
    }
    block(cursor,1,5,'报价方：'+brand,{ink:gray})
    block(cursor,6,9,'客户确认：',{ink:gray})
    ws.getRow(cursor).height=55
  }else{
    for(const type of ['points','prices']){
      const points=type==='points'
      const {ws:tab,heading:title,line:write}=setup(book,points?'点位清单':'标准价格表',points?[23,29,14,15,15,16]:[37,23,29],3,'FF376673')
      title(points?'点位清单':'标准价格表',points?'按「点位 + 物料 + 规格」对照，尺寸单位为米。':'按「物料名称 + 单位」匹配，参考价不对外展示。')
      write(3,points?['点位','物料名称','单位','长 (m)','宽 (m)','数量']:['物料名称','单位','参考单价'],true)
      project[type].forEach((r,i)=>write(i+4,points?
        [r.place,r.name,r.unit,asNumber(r.length),asNumber(r.width),asNumber(r.qty)]:
        [r.name,r.unit,asNumber(r.price)],false,
        points?['text','text','center','number','number','number']:['text','center','number']))
      tab.autoFilter='A3:'+(points?'F':'C')+(project[type].length+3)
    }
    if(!template){
      const report=setup(book,'核验报告',[12,23,15,35,22,22,54],3,'FF966014')
      report.heading('核验报告   /   '+project.name,
        '待核对 '+result.issues.length+' 项  ·  '+(project.points.length?'已对照点位':'缺点位，漏项未核验')+'  ·  '+
        (project.prices.length?'已核对单价':'缺价格表，单价未核验')+'  ·  核算含税金额 '+result.total+' 元')
      report.line(3,['级别','位置','类型','问题','原值','建议值','依据与处理'],true)
      result.issues.forEach((issue,i)=>{
        const ri=project.rows.findIndex(r=>r.id===issue.rowId)
        report.line(4+i,[issue.severity==='error'?'错误':'待确认',ri>=0?'报价单 · '+(ri+8)+' 行':issue.field==='missing'?'点位清单':'项目核验',
          issue.label,issue.title,issue.before,issue.after,issue.detail])
      })
    }
  }
  return book.xlsx.writeBuffer()
}

export async function downloadWorkbook(project,company,mode){
  const buffer=await buildWorkbook(project,company,mode)
  const blob=new Blob([buffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})
  const anchor=document.createElement('a')
  anchor.href=URL.createObjectURL(blob)
  anchor.download=((project.name||'物料')+'_'+({internal:'内部核验',client:'报价单',template:'三表模板'})[mode]).replace(/[\\/:*?"<>|]/g,'_').slice(0,128)+'.xlsx'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(()=>URL.revokeObjectURL(anchor.href),30000)
}
export const downloadInternal=(project,company)=>downloadWorkbook(project,company,'internal')
