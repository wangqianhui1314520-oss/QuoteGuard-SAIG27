import React,{useMemo,useState,useEffect} from 'react'
import {Download,FileSpreadsheet,CheckCircle2,ArrowLeft,LockKeyhole} from 'lucide-react'
import {Overlay} from './SheetUI.jsx'
import {repairPlan,writeRepair} from './repair.js'
import {money} from './engine.js'
import './repair.css'

export function RepairPreview({project,binding,onBack,close,onStandard,onDownloaded}){
 const [allow,setAllow]=useState(false),[ready,save]=useState(null),[error,fail]=useState(''),[done,finish]=useState(false)
 const {sheet}=binding
 const {plan,problem}=useMemo(()=>{
   try{return {plan:repairPlan(project,binding)}}catch(e){return {problem:e.message}}
 },[project,binding])
 const blocked=problem||plan?.blockers.join('；')
 useEffect(()=>{
  let alive=true
  save(null);fail('');finish(false)
  if(!blocked&&(allow||!plan.conflicts.length))
   writeRepair(sheet.bytes,binding,plan,allow).then(file=>{if(alive)save(file)}).catch(e=>{if(alive)fail(e.message)})
  return ()=>{alive=false}
 },[allow,plan,blocked,sheet])
 function download(){
   if(!ready)return
   const a=document.createElement('a')
   a.href=URL.createObjectURL(new Blob([ready.bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}))
   a.download=sheet.file.replace(/\.xlsx$/i,'')+'_整改副本.xlsx'
   document.body.append(a);a.click();a.remove();finish(true);onDownloaded?.()
   setTimeout(()=>URL.revokeObjectURL(a.href),30000)
 }
 const conflict=!!plan?.conflicts.length
 return <Overlay title="原表整改 · 确认修订" subtitle={sheet.file+'　/　'+sheet.name+'　·　保留原文件'} icon={FileSpreadsheet} onClose={close}
 footer={<>
   <button className="qs-action qs-first" onClick={onBack}><ArrowLeft size={15}/>返回匹配</button>
   <button className="qs-action" onClick={onStandard}>转标准导入</button>
   <button data-coach="download" className="qs-action qs-primary" onClick={download} disabled={!ready||conflict&&!allow}><Download size={16}/>{done?'重新下载':'确认导出整改副本'}</button>
 </>}>
 {plan&&<div className="repair">
  <div className="rp-band">
    <div>原表待核对<b>{plan.before.issues.length} 项</b></div>
    <div>原单含税金额<b>¥{money(plan.before.total)}</b></div>
    <div>预计修订后<b>¥{money(plan.after.total)}</b></div>
  </div>
  <div className="rp-title"><h3>原表位置与修订建议</h3><span>{ready?<><CheckCircle2 size={15}/>副本回读通过</>:blocked||error?'待人工核对':conflict&&!allow?'待确认公式':'本机回读中…'}</span></div>
  <div className="rp-table"><table><thead><tr><th>原位置</th><th>核验对象</th><th>问题</th><th>当前值</th><th>建议值</th></tr></thead>
   <tbody>{plan.changes.map((e,i)=><tr key={i}><td>{e.where}</td><td title={e.title}>{e.name}</td><td><em>{e.label}</em></td><td>{e.before}</td><td>{e.after}</td></tr>)}</tbody>
  </table></div>
  {!plan.changes.length&&<p className="original-hint">在提供的核验资料中未发现待修订项。</p>}
  <p className="rp-sum">未税 ¥{money(plan.after.net)}　＋　税额 ¥{money(plan.after.tax)}　＝　¥{money(plan.after.total)}<br/>{plan.after.upper}</p>
  <details><summary>查看 {plan.edits.length} 个写入位置（含公式缓存与汇总）</summary>
   <div className="rp-table"><table><thead><tr><th>位置</th><th>列</th><th>原值</th><th>写入值</th><th>操作</th></tr></thead>
   <tbody>{plan.edits.map(e=><tr key={e.address}><td>{e.address}</td><td>{e.label}</td><td>{e.old??'—'}</td><td>{e.value}{e.percent&&typeof e.value==='number'?'%':''}</td><td>{e.replaceFormula?'转定值':e.originalFormula?'保留公式':e.formula?'补入公式':'写入值'}</td></tr>)}</tbody></table></div>
  </details>
  {[...plan.notes,...ready?.warnings||[]].map((x,i)=><p className="rp-note" key={i}>{x}</p>)}
  {conflict&&<label className="qs-ack"><input type="checkbox" checked={allow} onChange={e=>setAllow(e.target.checked)}/>同意将上述冲突公式改为核准值，仅影响下载副本。</label>}
  <p className="rp-private"><LockKeyhole size={15}/>原表副本包含其他工作表及原始记录，仅供内部复核。对外发送请使用客户版。</p>
 </div>}
 {(blocked||error)&&<div role="alert" className="qs-note qs-bad">{blocked||error} 可返回匹配或转为标准导入后处理。</div>}
 {done&&<div className="qs-note" role="status">已发起下载，请在下载目录查看整改副本。原文件未被覆盖。</div>}
 </Overlay>
}
