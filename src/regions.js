import {binding,groups,identify} from './sheets.js'

// A section is a *view* of the original cell grid. Never compact the coordinates:
// row 82 must still be reported as row 82, even in the second section of a sheet.
const text=v=>String(v??'').normalize('NFKC').trim()
const norm=v=>text(v).replace(/\s+/g,'').toLowerCase()
const present=v=>v!=null&&v!==''
const heading=v=>typeof v==='string'&&v.length<=90&&/[A-Za-z\u3400-\u9fff]/.test(v)&&!/^\s*[+-]?[¥￥]?\d/.test(v)
const hint=/名称|内容|物料|材料|品名|品项|数量|数目|件数|份数|套数|单价|价格|报价|费用|金额|总价|单位|点位|位置|区域|规格|尺寸|用量|税率|计量|单元|name|item|qty|price|unit|quantity|cost|amount/i
const column=n=>n<26?String.fromCharCode(65+n):column(Math.floor(n/26)-1)+String.fromCharCode(65+n%26)
const kindOf=f=>f.name==null?null:f.qty!=null&&f.price!=null?'rows':
  f.place!=null&&f.qty!=null?'points':f.unit!=null&&f.price!=null?'prices':null

function sliceColumns(row,left,right) {
  if(!row?.length||row.length<=left)return []
  return row.slice(0,right+1).fill('',0,left)
}

// Only inspect the neighbourhood of the header while considering adjacent tables.
// Keep the original index for merged parent cells and multi-line header bindings.
function bindRange(sheet,bind,i,left,right) {
  const rows=sheet.rows.slice(0,i+10)
  for(let j=Math.max(0,i-2);j<rows.length;j++)rows[j]=sliceColumns(rows[j],left,right)
  return bind({...sheet,rows},i)
}

function area(b,i,left,right) {
  if(!b)return
  const kind=kindOf(b.fields)
  if(!kind)return
  const row=b.headers||b.sheet.rows[i]
  const fields=groups[kind].required.map(k=>b.fields[k])
  // A column inferred solely from a numeric data cell cannot start a new region.
  if(new Set(fields).size!==fields.length||fields.some(j=>j<left||j>right||!heading(row[j])))return
  const mapped=Object.values(b.fields).filter(j=>j!=null&&j>=left&&j<=right&&heading(row[j]))
  let l=Math.min(...mapped),r=Math.max(...mapped)
  while(l>left&&heading(row[l-1]))l--
  while(r<right&&heading(row[r+1]))r++
  return {kind,fields:b.fields,left:l,right:r,index:i,start:b.headerStart??i}
}

// Blank columns are useful but not mandatory. For contiguous side-by-side
// tables, partition the header into complete sets of independent required
// fields. Repeated size/price columns alone do not imply a second table.
function partitions(headers,fields,cache,bind) {
  const known=new Map()
  for(const [role,j] of Object.entries(fields))if(heading(headers[j]))known.set(norm(headers[j]),role)
  const cells=[]
  headers.forEach((title,j)=>{
    if(!heading(title))return
    const key=norm(title)
    if(!known.has(key)&&!cache.has(key)&&cache.size<512){
      let role=identify(title)
      // A classifier can intentionally abstain when two columns of the same
      // kind compete. Probe that heading alone only to propose a split. Each
      // complete region will still be checked again with actual data samples.
      // The neutral second label satisfies the two-cell header gate; no
      // synthetic data or mappings are retained in the resulting section.
      if(!role&&bind!==binding)role=Object.entries(bind({rows:[[title,'备注']]},0)?.fields||{}).find(([,k])=>k===0)?.[0]
      cache.set(key,role)
    }
    cells.push({j,role:known.get(key)||cache.get(key)})
  })
  if(cells.filter(c=>c.role==='name').length<2)return []
  const best=[{score:0,breaks:[]}]
  for(let a=0;a<cells.length;a++){
    if(!best[a])continue
    const f=Object.create(null)
    let score=0
    for(let z=a;z<cells.length;z++){
      const {role,j}=cells[z]
      if(role){
        score+=f[role]==null?1:-1
        f[role]=j
      }
      const type=kindOf(f)
      if(!type)continue
      const first=cells[a]
      const gap=a&&first.j>cells[a-1].j+1?10:0
      const likelyStart=first.role==='place'?4:first.role==='name'?3:first.role==='amount'?-4:0
      const value=best[a].score+score+20+gap+likelyStart+(type==='rows'?3:0)
      if(!best[z+1]||value>best[z+1].score)best[z+1]={score:value,breaks:[...best[a].breaks,first.j]}
    }
  }
  return best[cells.length]?.breaks||[]
}

function scan(sheet,bind) {
  const found=[],cache=new Map()
  sheet.rows.forEach((row,i)=>{
    if(found.length>320)throw Error('表头重复次数过多，请将不同项目拆分后再导入。')
    if(row.length<2||i===sheet.rows.length-1)return
    const words=row.filter(heading)
    if(words.length<2||(!words.some(v=>hint.test(v))&&row.some(v=>present(v)&&!heading(v))))return
    const b=bind(sheet,i)
    if(!b)return
    const headers=b.headers||row
    const right=headers.length-1
    if(right>=5&&headers.filter(heading).length>=6){
      let cuts=partitions(headers,b.fields,cache,bind)
      if(cuts.length<2){
        // The enhanced matcher may recognise a regional synonym only when
        // looking at its own column neighbourhood, not the whole row.
        const runs=[]
        headers.forEach((v,j)=>{
          if(!heading(v))return
          const run=runs.at(-1)
          if(run&&run.end===j-1)run.end=j
          else runs.push({start:j,end:j})
        })
        cuts=runs.filter(run=>run.end-run.start>=2).map(run=>run.start)
      }
      if(cuts.length>1){
        const areas=cuts.map((l,k)=>{
          const r=(cuts[k+1]??headers.length)-1
          return area(bindRange(sheet,bind,i,l,r),i,l,r)
        })
        if(areas.every(Boolean)){found.push(...areas);return}
      }
    }
    const single=area(b,i,0,right)
    if(single)found.push(single)
  })
  return found
}

const summary=/^(?:(?:全表|本页|本组|报价|项目|本单|费用|金额|总价|价税|人民币|本次|税后|税前|不含税|含税|未税|综合|累计|分项|分区|分类|阶段)*(?:合计|小计|总计|总额|总价|总金额|金额|合价|税额|税金|税费|增值税|净额|小写|大写|人民币大写|金额大写|金额小写)|大写金额|小写金额|合计金额|税金合计|税额合计|合计税额|应缴税额|销项税额|增值税额|tax|nettotal|grandtotal|subtotal|total)(?:\(.*\)|含税|不含税|未税|元|人民币|[:：].*)?$/
const title=/报价(?:表|明细|单|清单)?$|价目表|单价表|价格表|参考价|需求清单|点位清单|分区|会场|^[【\[].+[】\]]$|[区组厅场馆]$|^表[一二三四五六七八九十百\d]+$|^(?:[一二三四五六七八九十百\d]+[、.．]|第.+部分)/
const note=/^(备注|说明|制表|签字|小计|收款|联系人|审批|联系电话|地址|数量汇总|已核验|核验说明|报价方|客户确认|制单|审核人|有效期|温馨提示|付款方式|报价说明|补充说明|注意事项|签章|经办人|填表人)/
const info=/^(?:项目名称|活动名称|项目名|订单名称|活动主题|工程名称|报价编号|项目编号|单号|报价单号|订单编号|日期|报价日期|制表日期|出单日期|客户名称|客户|委托方|客户单位|委托单位|税率|税点|报价税率|增值税率|增值税税率|开票税率|适用税率|taxrate|vatrate|约定税率|基准税率|预期税率|合同税率|标准税率|计价口径|单价口径|是否含税|价格口径)(?:$|:)/
// Totals and uppercase on a composite worksheet usually describe the entire
// order. They must not silently become the totals of whichever block is last.
function pairs(row) {
  const entries=[]
  row.forEach((v,j)=>{if(present(v))entries.push({v,j,key:norm(v)})})
  const out=[]
  for(let k=0;k<entries.length;k++){
    const {key}=entries[k]
    if(!info.test(key))continue
    const cells=[entries[k]]
    const next=entries[k+1]
    if(!/:./.test(key)&&next&&!info.test(next.key)&&!summary.test(next.key)){cells.push(next);k++}
    const label=key.split(':')[0]
    const field=/^(约定|基准|预期|合同|标准)税率/.test(label)?'expected':
      /税率|税点|taxrate|vatrate/.test(label)?'rate':/计价口径|单价口径|是否含税/.test(label)?'basis':null
    out.push({cells,field,value:cells[1]?.key??key.split(':')[1]})
  }
  return out
}
function cellsOf(pairs){
  const row=[]
  for(const p of pairs)for(const {j,v} of p.cells)row[j]=v
  return row
}
const metadata=row=>cellsOf(pairs(row))

// A rate above a second header should not become the footer of the first
// area. Distinguish repeated preambles from repeated footers using the first
// area's layout. If the layout is ambiguous, flag both for human review.
function preambles(sheet,hits){
  const first=hits[0].start
  const top=sheet.rows.slice(0,first).map(pairs)
  const common=top.flat().filter(p=>p.field&&p.value)
  const seen=new Map()
  const counts=new Map()
  let uncertain=false
  function track(p){
    const prior=seen.get(p.field)
    if(prior!=null&&prior!==p.value)uncertain=true
    seen.set(p.field,p.value)
  }
  for(const p of common){
    counts.set(p.field,(counts.get(p.field)||0)+1)
    track(p)
  }
  for(const hit of hits){
    hit.begin=hit.start
    const intro=[]
    let separated=false
    for(let i=hit.start-1;i>=first;i--){
      const row=sliceColumns(sheet.rows[i],hit.left,hit.right)
      const values=row.filter(present)
      if(!values.length){if(intro.length)separated=true;continue}
      const label=norm(values[0])
      if(values.length===1&&(title.test(label)||sheet.mergedLines?.[i+1])){
        if(intro.length)separated=true
        continue
      }
      if(!info.test(label)||values.some(v=>summary.test(norm(v))))break
      const items=pairs(row)
      if(!items.length||items.some(p=>!p.value)||items.reduce((n,p)=>n+p.cells.length,0)!==values.length)break
      intro.push({i,items})
    }
    const local=intro.flatMap(e=>e.items).filter(p=>p.field)
    if(local.length&&!common.length&&!separated){
      // No rate precedes the first block: this may be the previous footer.
      // Never move it to the next section as an unquestioned shared default.
      uncertain=true
      intro.length=0
    }
    if(intro.length)hit.begin=intro.at(-1).i
    hit.intro=intro
    local.forEach(track)
  }
  for(const hit of hits){
    const own=new Set(hit.intro.flatMap(e=>e.items).map(p=>p.field))
    hit.common=top.map(items=>cellsOf(items.filter(p=>{
      if(!p.field)return true
      if(own.has(p.field))return false
      if((counts.get(p.field)||0)<2)return true
      return p.cells[0].j>=hit.left&&p.cells[0].j<=hit.right
    })))
    for(const {i,items} of hit.intro)hit.common[i]=cellsOf(items)
    if(uncertain&&hit.kind==='rows')hit.rateWarning='同表含不同或位置不明的税率信息，请对照本区域确认原税率、约定税率和计价口径。'
  }
}

function materialize(sheet,region,end,common) {
  const {left,right,index,start,fields:f}=region
  const rows=Array.from({length:end+1},(_,i)=>i<start?common[i]||[]:[])
  for(let i=start;i<=index;i++)rows[i]=sliceColumns(sheet.rows[i],left,right)
  let last=-1
  for(let i=index+1;i<=end;i++){
    const row=sliceColumns(sheet.rows[i],left,right)
    const values=row.filter(present)
    if(!values.length)continue
    const label=norm(values[0])
    if(summary.test(label)||label.includes('大写')&&values.length<=2||info.test(label)&&(values.length<=2||values.slice(1).some(v=>info.test(norm(v))))){
      rows[i]=metadata(row)
      continue
    }
    if(values.length===1&&(title.test(label)||sheet.mergedLines?.[i+1]))continue
    rows[i]=row
    // Keep incomplete data visible to the importer instead of silently cutting
    // off a group that needs the user to fix a missing name, quantity or price.
    if(!note.test(label)&&(present(row[f.name])||present(row[f.qty])||present(row[f.price])))last=i
  }
  if(last<0)return
  while(rows.length>last+1&&!rows.at(-1).some(present))rows.pop()
  return {...region,rows}
}

/**
 * Return the unchanged input for a single region (including original XLSX bytes).
 * Disjoint sections are standard-import-only; no sheet can patch another section.
 * headerIndex is zero based. Row/column display coordinates are one based.
 */
export function splitRegions(sheet,bind=binding) {
  if(sheet.region||sheet.rows.length<2)return [sheet]
  const hits=scan(sheet,bind)
  if(hits.length<2)return [sheet]
  preambles(sheet,hits)
  const blocks=[]
  // Find the next header occupying any of the same columns, not just the
  // next header row: adjacent tables may start and end at different heights.
  const next=[]
  for(let k=hits.length-1;k>=0;k--){
    const hit=hits[k]
    let end=sheet.rows.length-1
    for(let j=hit.left;j<=hit.right;j++)end=Math.min(end,next[j]??end)
    for(let j=hit.left;j<=hit.right;j++)next[j]=hit.begin-1
    if(end<=hit.index)continue
    const block=materialize(sheet,hit,end,hit.common)
    if(block)blocks.push(block)
    if(blocks.length>80)throw Error('工作表包含超过 80 个区域，请将不同项目拆分后再导入。')
  }
  if(blocks.length<2)return [sheet]
  const sourceId=sheet.id||crypto.randomUUID()
  return blocks.reverse().map((block,pos)=>{
    const {start,index,left,right,kind,rows}=block
    const label=column(left)+(start+1)+':'+column(right)+rows.length
    const view={...sheet,id:sourceId+':region:'+pos,name:groups[kind].name+' '+(pos+1)+' · '+label,rows,
      region:{sourceId,sourceName:sheet.name,label,kind,headerIndex:index,firstRow:start+1,lastRow:rows.length,firstCol:left+1,lastCol:right+1}}
    delete view.bytes
    if(block.rateWarning)view.region.rateWarning=block.rateWarning
    // Auxiliary coordinate maps belong to this section only.
    for(const key of ['formulas','percentCells','headerParents']){
      if(!sheet[key])continue
      view[key]={}
      for(let i=start;i<rows.length;i++){
        if(!rows[i].length)continue
        for(let j=left;j<=right;j++){
          const at=(i+1)+':'+(j+1)
          if(sheet[key][at]!=null)view[key][at]=sheet[key][at]
        }
      }
    }
    return view
  })
}
