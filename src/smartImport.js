import {assignSources,assemble,basisConflict,binding,groups,identify,parseMeta,metaPositions,records,titleOf} from './sheets.js'
import {inferColumns} from './semantic.js'
import {splitRegions} from './regions.js'

const present=v=>v!=null&&String(v).trim()!==''
const numeric=/^[¥￥]?[+-]?[\d.,]+(?:%|元|m|cm|mm|米|毫米|厘米)?$/i
const looksLikeTitle=row=>{
 const values=row.filter(present)
 return values.length>=2 && !values.some(v=>typeof v==='number'||numeric.test(String(v).trim())) &&
   values.some(v=>String(v).length<=65)
}
function score(fields){
 return Object.keys(fields).length+(fields.name!=null?3:0)+(fields.qty!=null?1:0)+(fields.price!=null?1:0)
}
function enrich(b){
 if(!b)return b
 const {sheet,index,headers}=b
 const fields={...b.fields}
 const sample=[]
 for(const row of sheet.rows.slice(index+1,index+10)){
   if(!row.some(present)){if(sample.length)break;continue}
   if(looksLikeTitle(row)&&row.filter(present).length>=3)break
   if(row.some(x=>/^(?:[含未]税合计|税额|总计|大写|价税合计|小计|合计)/.test(String(x))))break
   sample.push(row)
 }
 const suggestions=looksLikeTitle(headers)?inferColumns(headers,sample,fields):[]
 for(const {key,col} of suggestions)fields[key]=col
 const alerts={}
 for(const {key,reason} of suggestions)alerts[key]=reason
 // If a precise price and a second likely sale price coexist, ask instead of
 // quietly preferring whichever happened to have a dictionary entry.
 if(fields.price!=null&&b.fields.price!=null&&looksLikeTitle(headers)){
   const candidates=headers.map((v,j)=>j===fields.price?'':v)
   const remaining={...fields}
   delete remaining.price
   if(inferColumns(candidates,sample,remaining).some(x=>x.key==='price'))alerts.price='另有可能的单价列，请核对售价和含税口径'
 }
 for(const f of Object.keys(fields)){
   const choices=headers.filter(v=>identify(v)===f)
   if(choices.length>1){
     // A physical area next to a separately supplied count is not a second count.
     if(f==='qty'&&choices.filter(v=>!/面积|计价量/.test(v)).length===1)continue
     if(f==='width'&&choices.length===2&&identify(headers[fields.length])==='width')continue
     alerts[f]='发现多个候选列，确认采用哪一列'
   }
 }
 return {...b,fields,alerts,score:score(fields)}
}

// A single explicit index never launches another full-sheet search. Cell data is
// used locally as type evidence, not serialized into the project as model input.
export function smartBinding(sheet,index){
 if(index==null&&sheet.region)index=sheet.region.headerIndex
 if(Number.isInteger(index)){
   const b=binding(sheet,index)
   return enrich(b)
 }
 const best=binding(sheet)
 let found=enrich(best)
 const rank=b=>b.score-(Object.keys(b.alerts).length*0.06)
 for(let i=0;i<sheet.rows.length-1;i++){
   if(!looksLikeTitle(sheet.rows[i])||i===best?.index)continue
   const b=enrich(binding(sheet,i))
   if(!found||rank(b)>rank(found))found=b
 }
 if(!found)return null
 if(!found.score){
   const idx=sheet.rows.findIndex(row=>row.filter(present).length>=3)
   if(idx>=0)return enrich(binding(sheet,idx))
 }
 return found
}
// Whole-order declarations only apply when every quotation block of that
// sheet is selected. Never apply the last local subtotal to unrelated blocks.
function endTotals(sheet,parts){
 const related=parts.filter(p=>p.region?.kind==='rows')
 if(!related.length)return null
 const end=Math.max(...related.map(p=>p.region.lastRow))
 const start=Math.min(...related.map(p=>p.region.firstRow))
 const lines=sheet.rows.map((r,i)=>{
   if(i<start)return []
   const first=String(r.find(present)??'').normalize('NFKC').trim()
   return /^(?:合计|总计|总金额|价税|税金|税额|增值税额|[未含]税合计|不含税合计|大写|金额大写|人民币大写|小写金额|金额小写|税前合计|税后合计|grand\s*total|net\s*total)/i.test(first)?r:[]
 })
 const asBinding=rows=>({sheet:{name:sheet.name,rows:[[],...rows]},fields:{},headerStart:0,index:0,headers:[]})
 const prior=metaPositions(asBinding(lines.slice(0,end)))
 const tail=asBinding(lines.slice(end)),pos=metaPositions(tail)
 if(['net','tax','total','upper'].some(k=>prior[k].length||pos[k].length>1))return null
 if(!pos.total.length&&!pos.upper.length&&!pos.net.length&&!pos.tax.length)return null
 // Require at least one explicit whole-order label for multiple quotations.
 if(related.length>1&&!lines.slice(end).some(r=>r.some(v=>/价税合计|含税总计|人民币大写|金额大写|总计/.test(v))))return null
 let data
 try{data=parseMeta(tail)}catch{return null}
 const values=Object.fromEntries(['net','tax','total','upper'].filter(k=>data[k]!=null&&data[k]!=='').map(k=>[k,data[k]]))
 return {ids:related.map(p=>p.id),values}
}
export function declaredFor(entries){
 const rows=entries.filter(e=>e.role==='rows')
 const group=rows[0]?.declaration
 if(!group||rows.length!==group.ids.length||rows.some(e=>!group.ids.includes(e.b.sheet.id)))return null
 return group.values
}
export function analyzeSheets(sheets,existing=[]){
 const result=[]
 const used=new Set(existing.map(x=>x.role))
 const declarations=new Map()
 const parts=sheets.flatMap(sheet=>{
   const blocks=splitRegions(sheet,smartBinding)
   if(blocks.length>1){
     const d=endTotals(sheet,blocks)
     if(d)for(const id of d.ids)declarations.set(id,d)
   }
   return blocks
 })
 if(existing.length+parts.length>100)throw Error('识别到超过 100 个工作表或区域，请分文件处理。')
 const bindings=new Map(parts.map(s=>[s,smartBinding(s)]))
 const initial=assignSources(parts,{},s=>bindings.get(s))
 const chosen=new Set(Object.values(initial).filter(b=>b.sheet.region).map(b=>b.sheet.region.sourceId))
 for(const s of parts){
   const b=bindings.get(s)
   if(!b)continue
   let kind=Object.keys(assignSources([s],{},()=>b))[0]||''
   if(s.region)kind=s.region.kind
   const selected=kind&&!used.has(kind)&&(initial[kind]===b||
     (s.region&&chosen.has(s.region.sourceId)&&initial[kind]?.sheet.region?.sourceId===s.region.sourceId))
   let role=selected?kind:''
   if(!role&&!kind&&parts.length===1&&!existing.length)role='rows'
   result.push({b,role,kind,declaration:declarations.get(s.id)})
 }
 return result
}
export function mappingAlerts(entry){
 const {b,role}=entry
 if(!role)return []
 const warnings=[]
 const conflict=role==='rows'&&basisConflict(b)
 for(const key of groups[role].fields){
   const j=b.fields[key]
   if(j==null)continue
   const reason=key==='amount'&&conflict||b.alerts?.[key]
   if(reason)warnings.push({key,col:j,reason})
 }
 return warnings
}
export function rateHint(entries){
 const quotes=entries.filter(e=>e.role==='rows')
 if(!quotes.length)return ''
 let rates
 try{rates=quotes.map(e=>parseMeta(e.b).rate)}catch{return ''}
 if(rates.some(v=>v==null||v===''))return '有报价区域未注明税率。请核对下方预填税率与约定税率，免税请填 0。'
 if(rates.some(v=>v>0&&v<1))return '检测到小于 1% 的原税率。下方单位是百分比：如需 6%，请填 6 而不是 0.06。'
 return ''
}
export function needsReview(entries){
 const selected=entries.filter(e=>e.role)
 return selected.some(e=>mappingAlerts(e).length||e.b.sheet.region)||
   selected.length>new Set(selected.map(e=>e.role)).size||
   entries.some(e=>!e.role&&e.kind==='rows')||!selected.some(e=>e.role==='rows')
}
export function prepare(entries,current={}){
 const byType=Object.fromEntries(Object.keys(groups).map(k=>[k,entries.filter(e=>e.role===k).map(e=>e.b)]))
 const sources=Object.fromEntries(Object.entries(byType).filter(([,v])=>v.length).map(([k,v])=>[k,v[0]]))
 const ids=entries.filter(e=>e.role).map(e=>e.b.sheet.id)
 if(new Set(ids).size!==ids.length)throw Error('同一区域只能导入一次。')
 if(!ids.length)throw Error('请选择至少一个报价区域或核验依据。')
 for(const [type,bs] of Object.entries(byType))for(const b of bs){
   const missing=groups[type].required.filter(k=>b.fields[k]==null)
   if(missing.length)throw Error(b.sheet.name+' · '+groups[type].name+'：请指定「'+missing.map(titleOf).join('、')+'」对应列。')
 }
 const project=assemble(sources,current)
 for(const [type,bs] of Object.entries(byType)){
   if(!bs.length)continue
   for(const b of bs.slice(1))project[type].push(...records(type,b))
   if(project[type].length>2500)throw Error(groups[type].name+'合并后超过 2,500 条，请分批导入。')
 }
 if(byType.rows.length>1){
   const meta=byType.rows.map(b=>parseMeta(b))
   for(const [key,name] of [['rate','税率'],['inclusive','含税口径'],['expectedRate','约定税率']]){
     const values=new Set(meta.map(m=>m[key]).filter(v=>v!=null&&v!==''))
     if(values.size>1)throw Error('选中报价的'+name+'不一致，请取消不属于本项目的区域，分开导入。')
     if(values.size)project[key]=[...values][0]
   }
   // Per-block totals are not a whole-project declaration.
   Object.assign(project,{net:'',tax:'',total:'',upper:''})
 }
 const declared=declaredFor(entries)
 if(declared)Object.assign(project,declared)
 return project
}
export const columnLabel=idx=>{
 let result=''
 for(let i=idx+1;i>0;i=Math.floor((i-1)/26))result=String.fromCharCode(65+(i-1)%26)+result
 return result
}
export function withField(b,key,col){
 const fields={...b.fields},alerts={...b.alerts}
 if(col==='')delete fields[key]
 else fields[key]=Number(col)
 delete alerts[key]
 return {...b,fields,alerts}
}
export function sourceLabel(b){
 const s=b.sheet
 return [s.file,s.region?.sourceName||s.name,s.region?.label].filter(Boolean).join(' / ')
}
export function example(){
 return {id:crypto.randomUUID(),name:'湖畔市集',file:'虚拟练习 · 双区报价',format:'sample',rows:[
  ['项目名称','湖畔市集 · 周末快闪'],['报价税率','6%'],
  ['陈列区位','制作项目描述','计量口径','订制件数','对客单价','分项总价'],
  ['入口','导视立牌','块',2,80,190],['入口','签到台','套',1,240,240],[],
  ['点位','物料名称','规格（米）','单位','数量','单价','金额'],
  ['舞台','背景布','4×2','㎡',1,60,480],['舞台','灯架','','个',2,60,120]
 ]}
}
