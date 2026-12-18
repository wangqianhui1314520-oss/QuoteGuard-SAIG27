import React,{useMemo,useState} from 'react'
import {ArrowLeft,FileSpreadsheet,Download,Check} from 'lucide-react'
import {Overlay} from './SheetUI'
import {audit,forecast,money} from './engine.js'
import {clientStatus,downloadWorkbook} from './sheets.js'
import './repair.css'

export default function StandardRepair({project,company,back,close,work}){
 const {before,plan}=useMemo(()=>{
   const before=audit(project)
   return {before,plan:forecast(project,before)}
 },[project])
 const {a:after,result}=plan
 const [checked,confirm]=useState(false),[error,alert]=useState(''),[busy,wait]=useState(false),[done,saved]=useState(false)
 const stop=clientStatus(result,after)
 const pending=[...(after.unchecked||[]),...after.issues.map(i=>i.title)]
 const fixes=before.issues.filter(i=>i.fixable)
 const rows=new Map(project.rows.map(r=>[r.id,r]))
 const points=new Map(project.points.map(r=>[r.id,r]))
 const amounts=new Map(result.rows.map((r,i)=>[r.id,after.lines[i].amount]))
 const corrected=x=>{
   if(x.field==='upper')return after.upper
   if(['net','tax','total'].includes(x.field))return '¥'+money(after[x.field])
   if(x.field==='amount'&&amounts.has(x.rowId))return '¥'+money(amounts.get(x.rowId))
   return x.after
 }
 const exportFile=async()=>{
   if(stop||busy||pending.length&&!checked)return
   wait(true);alert('')
   try{
     await downloadWorkbook(result,company,'client')
     saved(true)
   }catch(e){alert(e.message)}finally{wait(false)}
 }
 return <Overlay title="标准 Excel · 修订预览" icon={FileSpreadsheet} subtitle="复算后生成新的客户报价单，不覆盖原文件，不保留原表排版。" onClose={close}
 footer={<>
  <button className="qs-action qs-first" onClick={back}><ArrowLeft size={15}/>返回匹配</button>
  <button className="qs-action" onClick={work}>到工作台核验</button>
  <button className="qs-action qs-primary" onClick={exportFile} disabled={!!stop||busy||pending.length>0&&!checked}>
    <Download size={16}/>{busy?'生成中…':done?'重新下载':'确认导出新 Excel'}
  </button></>}>
   <div className="repair">
    <div className="rp-band">
     <div>报价明细<b>{project.rows.length} 条</b></div>
     <div>修订前含税<b>¥{money(before.total)}</b></div>
     <div>修订后含税<b>¥{money(after.total)}</b></div>
    </div>
    <div className="rp-title"><h3>修订依据</h3><span>{plan.count} 项可修订</span></div>
    {fixes.length>0?<div className="rp-table"><table><thead><tr><th>物料 / 来源</th><th>核验项</th><th>原值</th><th>建议值</th></tr></thead>
     <tbody>{fixes.map(x=>{
       const r=rows.get(x.rowId)||points.get(x.pointId)
       return <tr key={x.id}><td title={x.detail}>{r?.name||'汇总'}<small className="sm-origin">{r?.source}</small></td>
         <td title={x.detail}>{x.label}</td><td>{x.before}</td><td>{corrected(x)}</td></tr>
     })}</tbody></table></div>:<p className="original-hint">当前没有可自动修订的项目。</p>}
    <p className="rp-sum">未税 ¥{money(after.net)}　＋　税额（{result.rate}%）¥{money(after.tax)}　＝　¥{money(after.total)}<br/>{after.upper}</p>
    {stop?<div className="qs-note qs-bad" role="alert">{stop} {after.issues.slice(0,3).map(x=>x.title).join('；')}</div>:
      pending.length>0&&<label className="qs-ack"><input type="checkbox" checked={checked} onChange={e=>confirm(e.target.checked)}/>
       我已人工核对以下提示：{pending.join('；')}。</label>}
    <p className="rp-private">导出仅包含客户报价。若要逐项修改，请到工作台核验原始明细，保留修订记录。</p>
    {error&&<div role="alert" className="qs-note qs-bad">{error}</div>}
    {done&&<div className="qs-note" role="status"><Check size={15}/>已发起下载，原文件未修改。</div>}
   </div>
 </Overlay>
}
