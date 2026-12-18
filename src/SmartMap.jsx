import React,{useState,useRef,useEffect} from 'react'
import {ChevronDown,Check,Layers3,Sparkles,AlertCircle,SlidersHorizontal} from 'lucide-react'
import {groups,titleOf} from './sheets.js'
import {declaredFor,columnLabel,sourceLabel,mappingAlerts,smartBinding,withField} from './smartImport.js'

const roles=Object.keys(groups)
const count=(entries,k)=>entries.filter(e=>e.role===k).length
const short=s=>s.region?s.region.sourceName+' · '+s.region.label:s.name

export function Sources({inspect,entries,selected,select,change,rateWarning}){
 const multiple=roles.some(k=>count(entries,k)>1||entries.filter(e=>e.kind===k).length>1)
 const split=entries.some(e=>e.b.sheet.region)
 const need=split||multiple||!entries.some(e=>e.role)
 const [expand,toggle]=useState(null)
 const open=expand??need
 const declared=declaredFor(entries)
 const notices=[...new Set(entries.filter(e=>e.role==='rows').map(e=>e.b.sheet.region?.rateWarning).filter(Boolean))]
 const pending=entries.filter(e=>mappingAlerts(e).length)
 const n=entries.filter(e=>e.role).length
 const summary=roles.filter(k=>count(entries,k)).map(k=>groups[k].name+' '+count(entries,k)).join('　')
 return <section className="sm-sources">
  <div className="sm-head">
    <div><Layers3 size={17}/><strong>{split?'已识别 '+entries.length+' 个区域':'已选 '+n+' / '+entries.length+' 个来源'}</strong>
      <span>{summary||'请指定用途'}</span></div>
    <button type="button" onClick={()=>toggle(!open)} aria-expanded={open}><SlidersHorizontal size={14}/>{open?'收起来源':'管理来源'}</button>
  </div>
  {open&&<div className="sm-list">
    {entries.map((e,i)=>{
     const {sheet:s}=e.b
     const warn=mappingAlerts(e).length
     return <div className={'sm-source'+(selected===e?' picked':'')} key={s.id}>
       <button type="button" disabled={!e.role} onClick={()=>select(e)} title={sourceLabel(e.b)}>
        <span className="sm-no">{i+1}</span><span className="sm-name"><b>{short(s)}</b><small>{s.file||'粘贴内容'} · 第 {e.b.index+1} 行表头</small></span>
        {e.role&&(warn?<em>{warn} 列待核</em>:<Check size={15}/>)}
       </button>
       <select aria-label={'来源 '+(i+1)+' 用途'} value={e.role} onChange={ev=>change(e,{...e,role:ev.target.value})}>
         <option value="">不导入</option>{roles.map(k=><option key={k} value={k}>{groups[k].name}</option>)}
       </select>
     </div>
    })}
  </div>}
  {(split||multiple)&&<p>点击来源查看明细。选为同一用途的区域将合并；不同项目请分开导入。{declared?'已提取表尾汇总，核验时将与全部报价明细对照。':split||count(entries,'rows')>1?'将重新计算总计和大写，不沿用分区小计。请核对税率和计价口径。':''}</p>}
  {rateWarning&&<p className="sm-absent">{rateWarning}</p>}
  {notices.map(line=><p key={line} className="sm-absent">{line}</p>)}
  {pending.length>0&&<div className="sm-alerts">
    <b><Sparkles size={15}/>请核对以下列，点击可调整</b>
    {pending.map(e=><div key={e.b.sheet.id} className="sm-alert-row">
      {entries.length>1&&<strong>{short(e.b.sheet)}：</strong>}
      {mappingAlerts(e).map(w=><button key={w.key} type="button" title={w.reason}
        onClick={()=>{select(e);inspect({sheet:e.b.sheet.id,key:w.key})}}>
        <span>{e.b.headers[w.col]} → {titleOf(w.key)}</span>
      </button>)}
    </div>)}
  </div>}
 </section>
}

export function SourceMap({inspection,type,entries,selected,select,change,practice}){
 const g=groups[type],b=selected?.b
 const menu=entries.filter(e=>!e.role||e.role===type)
 const [show,expand]=useState(false)
 const panel=useRef()
 const [pending,aim]=useState(null)
 const sample=b?.sheet.rows.slice(b.index+1).filter(r=>b.fields.name!=null?r[b.fields.name]:r.some(v=>v!=null&&v!=='')).slice(0,3)||[]
 const active=g.fields.filter(k=>b?.fields[k]!=null)
 const missing=g.required.filter(f=>b?.fields[f]==null)
 const warnings=selected?mappingAlerts(selected):[]
 const auto=!!(b&&missing.length)
 useEffect(()=>{expand(false)},[b?.sheet.id,type])
 const update=next=>change(selected,{...selected,b:next})
 const cols=b?Array.from({length:Math.max(b.headers.length,...sample.map(s=>s.length),0)},(_,i)=>i)
  .filter(i=>!b.sheet.region||(i>=b.sheet.region.firstCol-1&&i<b.sheet.region.lastCol)):[]
 const inspect=k=>{
   expand(true)
   aim({sheet:b.sheet.id,key:k})
 }
 useEffect(()=>{
   if(inspection&&b?.sheet.id===inspection.sheet)inspect(inspection.key)
 },[inspection])
 useEffect(()=>{
   if(!show||!pending||pending.sheet!==b?.sheet.id)return
   const field=panel.current?.querySelector('[data-field="'+pending.key+'"]')
   field?.focus({preventScroll:true})
   field?.scrollIntoView({block:'center',inline:'nearest'})
   aim(null)
 },[show,pending,b?.sheet.id])
 return <div className="qs-source">
   <div className="qs-source-head">
    <label>对应工作表{entries.filter(e=>e.role===type).length>1?' · 切换预览，已选区域一并导入':''}
      <select aria-label={g.name+'来源'} value={b?.sheet.id||''} onChange={ev=>{
        const target=menu.find(e=>e.b.sheet.id===ev.target.value)
        if(!target&&selected)change(selected,{...selected,role:''})
        else if(target?.role)select(target)
        else if(target)change(target,{...target,role:type},selected)
      }}>
      <option value="">不导入此表</option>
      {menu.map(e=><option key={e.b.sheet.id} value={e.b.sheet.id}>{sourceLabel(e.b)}</option>)}
      </select>
    </label>
    {b&&<label>表头行<select aria-label="表头行" value={b.index} onChange={ev=>update(smartBinding(b.sheet,Number(ev.target.value)))}>
      {b.sheet.rows.map((r,i)=>r.some(v=>v!==''&&v!=null)&&<option key={i} value={i}>第 {i+1} 行</option>)}
    </select></label>}
   </div>
   {b?<>{active.length>0&&<div className="qs-sample"><table>
    <thead><tr>{active.map(k=>{
       const warn=warnings.find(w=>w.key===k)
       return <th className={warn?'sm-mark':''} key={k}>
        {!practice&&<small>{columnLabel(b.fields[k])} · {b.headers[b.fields[k]]||'无标题'}</small>}
        {warn?<button type="button" title={warn.reason+' · 点击校正'} onClick={()=>inspect(k)}><AlertCircle size={13}/>{titleOf(k)}</button>:titleOf(k)}
       </th>
    })}</tr></thead>
    <tbody>{sample.map((r,i)=><tr key={i}>{active.map(k=><td className={warnings.some(w=>w.key===k)?'sm-cell':''} key={k}>{r[b.fields[k]]??'—'}</td>)}</tr>)}</tbody>
    </table></div>}
    <details key={b.sheet.id+type} ref={panel} open={show||auto} onToggle={e=>expand(e.currentTarget.open)}>
     <summary>调整列对应关系 <ChevronDown size={15}/></summary>
     <div className="qs-grid">{g.fields.map(key=>{
       const warn=warnings.find(w=>w.key===key)
       return <label key={key} className={warn||missing.includes(key)?'sm-field':''}>
         {titleOf(key)}{g.required.includes(key)&&<b> *</b>}
         <select aria-label={titleOf(key)+'对应列'} data-field={key} value={b.fields[key]??''} onChange={ev=>update(withField(b,key,ev.target.value))}>
          <option value="">不使用</option>
          {cols.map(j=><option key={j} value={j}>{columnLabel(j)} · {b.headers[j]||'无标题'}{sample[0]?.[j]!=null?'　例：'+String(sample[0][j]).slice(0,20):''}</option>)}
         </select>
         {warn&&<small>{warn.reason}</small>}
       </label>
     })}</div>
    </details>
   </>:<p className="qs-hint">选择一张工作表，或继续添加文件。也可以在「管理来源」中更改用途。</p>}
 </div>
}
