import {audit,forecast} from './engine.js'
import {assemble,readSheets,metaPositions,titleOf} from './sheets.js'
import {patchXlsx} from './patchXlsx.js'
import {formulaResult} from './formulaCheck.js'
import Decimal from 'decimal.js'

const has=x=>x!=null&&String(x).trim()!==''
const scale=x=>/mm|毫米/i.test(x)?1000:/cm|厘米/i.test(x)?100:1
function address(r,c){
 let label=''
 for(;c;c=Math.floor((c-1)/26))label=String.fromCharCode(65+(c-1)%26)+label
 return label+r
}
const loc=r=>Number(r?.source?.match(/ 第 (\d+) 行$/)?.[1])
function dimension(v,old,head){
 const suffix=String(old??'').trim().match(/(?:mm|cm|m|毫米|厘米|米)$/i)?.[0]
 const value=new Decimal(v).times(scale(suffix||head)).toNumber()
 return suffix?value+suffix:value
}
const captions={net:'未税合计',tax:'税额',total:'价税合计',upper:'人民币大写',rate:'报价税率',quantity:'计价量'}
const pointKey=r=>[r.place,r.name,r.unit,r.length,r.width,r.qty,r.price].join('\x1f')
export function repairPlan(project,b){
 const {sheet,fields}=b,heads=b.headers||sheet.rows[b.index]
 const before=audit(project),f=forecast(project,before),after=f.a,next=f.result
 const edits=[],changes=[],notes=[],blockers=[],conflicts=[],byKey=new Map()
 const raw=(r,c)=>sheet.rows[r-1]?.[c-1]
 const positions=metaPositions(b)
 const original=new Map(project.rows.map(x=>[x.id,x]))
 const last=Math.max(b.index+1,...project.rows.map(loc))
 if(!Number.isFinite(last))throw Error('无法确认原始行号。请重新选择报价表。')
 let empty=last+1,end=sheet.rows.length
 const calcIndex=heads.findIndex((s,i)=>!Object.values(fields).includes(i)&&/^(计价量|计价数量|总面积|面积)(\s*[\(（].*)?$/.test(String(s).trim()))
 if(after.issues.length)blockers.push(...after.issues.slice(0,3).map(x=>'需人工确认：'+x.title))
 if(!after.complete)blockers.push('资料不完整，请核对数量、单价及税率。')
 function put(row,col,value,key,extra={}){
   if(!col||!has(value))return
   const slot=row+':'+col,old=raw(row,col),formula=sheet.formulas?.[slot]
   if(!formula&&(String(old??'')===String(value)||(key==='rate'&&sheet.percentCells?.[slot]&&String(old)===value+'%')))return
   if(byKey.has(slot))throw Error(address(row,col)+' 对应多个字段，请重新匹配列。')
   const entry={row,col,value,address:address(row,col),old,key,label:captions[key]||titleOf(key),originalFormula:formula,...extra}
   edits.push(entry);byKey.set(slot,entry)
 }
 next.rows.forEach((r,i)=>{
   const old=original.get(r.id),added=!old
   let row=loc(old)
   if(added){
    if(empty<=sheet.rows.length&&!sheet.rows[empty-1].some(has)&&!sheet.mergedLines?.[empty])row=empty++
    else{row=++end;notes.push('原表明细区无连续空行，'+r.name+' 追加在第 '+row+' 行，打印前请确认打印范围。')}
    if(fields.place==null)blockers.push('原表没有点位列，无法无损补入 '+r.name)
   }
   if(row>2500)blockers.push('原表没有可用的明细行。')
   const attrs=added?{styleRow:last}:{}
   const changed=k=>has(r[k])&&String(old?.[k]??'')!==String(r[k])
   const set=(k,v)=>put(row,fields[k]+1,v,k,attrs)
   for(const k of ['place','name','unit','qty','price']){
     if(changed(k)){
       if(fields[k]==null&&!added)blockers.push('原表缺少 '+titleOf(k)+' 列，请先确认表头。')
       set(k,r[k])
     }
   }
   if(changed('length')||changed('width')){
    if(fields.spec!=null&&fields.length==null&&fields.width==null){
     const prev=String(raw(row,fields.spec+1)||'').split(/[×xX*✕✖]/)
     const values=[r.length,r.width].filter(has).map((v,j)=>dimension(v,prev[j],prev[1]||heads[fields.spec]))
     if(values.length!==2)blockers.push('无法确认组合规格，请分为长、宽两列。')
     set('spec',values.join('×'))
    }else for(const k of ['length','width'])if(changed(k)){
     if(fields[k]==null)blockers.push('明细缺少尺寸列：'+r.name)
     else set(k,dimension(r[k],raw(row,fields[k]+1),heads[fields[k]]))
    }
   }
   if(calcIndex>=0)put(row,calcIndex+1,after.lines[i].quantity,'quantity',attrs)
   if(added&&fields.rate!=null)put(row,fields.rate+1,+next.rate,'rate',{...attrs,percent:true})
   if(fields.amount!=null){
     const cell={...attrs}
     if(added&&fields.qty!=null&&fields.price!=null&&sheet.formulas?.[last+':'+(fields.amount+1)]){
       const use=['length','width','qty','price'].filter(k=>has(r[k]))
       if(!has(r.length)&&!has(r.width)&&use.every(k=>fields[k]!=null))
        cell.formula='ROUND('+use.map(k=>address(row,fields[k]+1)).join('*')+',2)'
     }
     put(row,fields.amount+1,after.lines[i].amount,'amount',cell)
   }
   if(added)changes.push({where:'第 '+row+' 行',name:r.name,field:'missing',label:'补入漏项',before:'未报价',after:r.place+' · '+r.qty+r.unit})
 })
 for(const [field,list] of Object.entries(positions)){
   for(const {row,col,prefix} of list){
     let value=field==='rate'?+next.rate:after[field]
     if(field==='rate'&&/[%％]/.test(String(raw(row,col)))&&(!sheet.percentCells?.[row+':'+col]||prefix))value+='%'
     put(row,col,prefix?prefix+value:value,field,{percent:field==='rate'})
   }
 }
 for(const x of before.issues){
   if(x.field==='missing')continue
   const r=original.get(x.rowId),col=fields[x.field]??(/^(length|width)$/.test(x.field)?fields.spec:null)
   const at=r&&col!=null?address(loc(r),col+1):positions[x.field]?.map(z=>address(z.row,z.col)).join('、')
   changes.push({...x,where:at||'需确认',name:r?.name||captions[x.field]||x.title})
 }
 if(!positions.upper.length)notes.push('原表没有可定位的大写值格，本次只在预览中生成大写。')
 if(!positions.total.length)notes.push('未识别独立总计值格，不在原表中新增汇总栏。')
 if(!positions.rate.length&&+project.rate!==+next.rate)blockers.push('未定位原税率单元格，请确认约定税率。')
 if(before.unchecked.length)notes.push(before.unchecked.join('、')+'：仅核对已提供的资料。')
 const valueAt=(r,c)=>{
   const k=r+':'+c,e=byKey.get(k),v=e?.value??raw(r,c)
   if(sheet.percentCells?.[k])return Number(String(v).replace('%',''))/100
   return v??''
 }
 for(const e of edits){
   const formula=e.originalFormula||e.formula
   if(!formula)continue
   const v=formulaResult(formula,valueAt)
   if(v==null||typeof e.value!=='number'||Math.abs(v-valueAt(e.row,e.col))>0.000001){
     if(e.formula)delete e.formula
     else{e.replaceFormula=true;conflicts.push(e.address)}
   }
 }
 if(conflicts.length)notes.push('以下公式与新值不符或不支持本机复算：'+conflicts.slice(0,12).join('、')+'。勾选后仅这些格会改为定值。')
 return {before,after,edits,changes,notes,blockers,conflicts,next}
}

// Validate the actual saved bytes by importing them, never just the expected model.
export async function writeRepair(bytes,b,plan,allowValues=false){
 if(plan.blockers.length)throw Error(plan.blockers[0])
 if(plan.conflicts.length&&!allowValues)throw Error('请确认冲突公式的处理方式。')
 const file=await patchXlsx(bytes,b.sheet.name,plan.edits)
 const sheets=await readSheets(file.bytes,{simpleFormulas:true}),sheet=sheets.find(s=>s.name===b.sheet.name)
 if(!sheet)throw Error('导出回读未找到原报价表。')
 const reopened=assemble({rows:{...b,sheet}},{expectedRate:plan.next.expectedRate,defaultInclusive:plan.next.inclusive})
 const result=audit({...reopened,points:plan.next.points,prices:plan.next.prices})
 if(result.issues.length||!result.complete||result.total!==plan.after.total||result.upper!==plan.after.upper||
   reopened.rows.length!==plan.next.rows.length||reopened.rows.some((r,i)=>pointKey(r)!==pointKey(plan.next.rows[i]))){
   throw Error('回读复核未通过：'+(result.issues[0]?.title||'明细、汇总或列映射不一致')+'。请核对表头与原表数据，或使用标准导出。')
 }
 return {...file,result}
}
