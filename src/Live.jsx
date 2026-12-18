import React,{useState,useRef} from 'react'
import { ArrowRight, CircleHelp, Loader2, RefreshCw, Send, X, Sparkles } from 'lucide-react'
import { yuan,has } from './shared.jsx'
import {useLiveGuide} from './Models.jsx'
import preset from './kimi-guide.json'

// A reviewed ten-topic response to the fixed Kimi guide prompt; no project is included.
export function DraftTip({models,a,issue}){
 const {kind,guide}=useLiveGuide(models,issue,a)
 return <p className="qe-method"><strong>{guide?'Kimi 在线指引':'Kimi 预置指引'} · </strong>{(guide||preset)[kind]}</p>
}
export function ModelTip({a,issue,models,open,judge}){
 const {model,refresh,kind,guide,pending,error}=useLiveGuide(models,issue,a)
 return <section className="model-tip" aria-label="Kimi 复核指引">
   <div className="spread">
    <b><Sparkles size={14}/>{guide?'Kimi · 在线指引':'Kimi · 预置指引'}</b>
    {model?<button title="向 Kimi 请求通用核验指引，不发送单据或问题。可能计费。" disabled={pending} onClick={refresh}>
     {pending?<Loader2 className="gm-spin" size={13}/>:<RefreshCw size={12}/>}{pending?'获取中…':'在线更新'}</button>:
     <button onClick={()=>open(judge?'tour':'assist')}>{judge?'演示步骤说明':'连接模型'}<ArrowRight size={13}/></button>}
   </div>
   <p aria-live="polite">{(guide||preset)[kind]}</p>
   {pending&&<small>仅请求通用方法，不发送报价，可继续操作。</small>}
   {error&&<small role="alert">{error} 继续使用现有指引。</small>}
 </section>
}
const intents=[
 [/漏|缺|少报/,'missing'],[/大写|小写|中文/,'upper'],[/税/,'tax'],[/价差|报价偏|单价|议价|价格/,'price'],
 [/合计|总|金额|多少钱|差额/,'total'],[/数量|几件|个数/,'qty'],[/面积|宽|长|尺寸|规格/,'area'],
 [/导出|交付|发给|预览/,'export'],[/评委|演示|怎么用|帮助/,'demo'],[/为什么|原因|依据|建议|哪里错/,'why'],
 [/错|异常|问题|几处|修订|核验|剩|还有/,'overview']
]
function respond(kind,p,a,f,issue){
 const n=a.issues.length,miss=a.issues.filter(x=>x.field==='missing')
 const target=(...fields)=>a.issues.filter(x=>fields.includes(x.field))
 const warn=a.complete?'':'资料未齐，以下为暂计。'
 const line=(hits,label,missing)=>({
   hit:hits[0],text:missing?'缺少'+missing+'，请先补充。':hits.length?label+'相关 '+hits.length+' 项。'+hits.slice(0,3).map(x=>x.title).join('；')+(hits.length>3?'…':''):'当前没有发现'+label+'相关问题。'
 })
 switch(kind){
  case 'missing':return line(miss,'漏项',!p.points.length&&'点位清单')
  case 'tax':return {hit:target('rate','expectedRate','tax')[0],text:!a.complete?'请先补齐报价明细及有效税率，再确认税额。':(p.inclusive?
   '含税 '+yuan(a.total)+' ÷ (1 + '+p.rate+'%)，未税 '+yuan(a.net)+'，差额即税额 '+yuan(a.tax)+'。':
   '未税 '+yuan(a.net)+' × '+p.rate+'% = 税额 '+yuan(a.tax)+'，含税共 '+yuan(a.total)+'。')+(has(p.expectedRate)?'约定税率 '+p.expectedRate+'%。':'未填写约定税率。')}
  case 'upper':return {hit:target('upper')[0],text:warn+'当前 '+yuan(a.total)+'，大写为'+a.upper+'。'+(f.count&&a.upper!==f.a.upper?'建议修订后为'+f.a.upper+'。':'')}
  case 'total':return {hit:target('amount','net','total')[0],text:warn+'按当前填报逐行汇总：未税 '+yuan(a.net)+' + 税额 '+yuan(a.tax)+' = '+yuan(a.total)+'。'+(f.count?'修订后预计 '+yuan(f.a.total)+'。':'')}
  case 'price':return line(target('price'),'单价',!p.prices.length&&'价格表')
  case 'qty':return line(target('qty'),'数量',!p.points.length&&'点位清单')
  case 'area':return {text:'面积计价量 = 长（米）× 宽（米）× 件数。'+line(target('length','width','unit'),'尺寸',!p.points.length&&'点位清单').text,hit:target('length','width','unit')[0]}
  case 'export':return {text:n?'建议先处理待核对项。点「客户预览」查看对外内容，导出 Excel 或打印为 PDF。':'点「客户预览」导出 Excel 或打印为 PDF，客户版不带内部参考价。'}
  case 'demo':return {text:'在评委体验中，点「干净样例」→「快速编辑」，改数或删行后观察提示，再保存、核对并修订。'}
  case 'why':return {text:issue?issue.detail:'没有待处理项。'+a.unchecked.join('，')}
  case 'overview':return {text:'待核对 '+n+' 项，含漏项 '+miss.length+' 项。'+(f.count?'可预览 '+f.count+' 项修订。':'')+a.unchecked.join('，')}
  default:return {text:'试试问「还差几处」「为什么」「怎么计税」「单价偏差」或「如何导出」。这里只在本机查询。'}
 }
}
export function LiveSidebar({p,a,f,issue,choose}){
 const [kind,select]=useState(''),[question,type]=useState('')
 const form=useRef(null)
 const {text,hit}=respond(kind,p,a,f,issue)
 const click=k=>{select(k===kind?'':k);if(k==='ask')requestAnimationFrame(()=>form.current?.focus())}
 const submit=e=>{e.preventDefault();const q=question.trim();if(!q)return;select(intents.find(([re])=>re.test(q))?.[1]||'ask');type('')}
 return <div className="quick-answers">
  <div className="quick-top">
   {[['missing','查漏项'],['tax','算税额'],['upper','核大写'],['ask','问一问']].map(([k,label])=><button key={k} aria-pressed={kind===k} onClick={()=>click(k)}>{k==='ask'&&<CircleHelp size={14}/>}{label}</button>)}
  </div>
  {kind&&<section className="quick-answer" aria-live="polite">
   <button className="icon" aria-label="收起问答" onClick={()=>select('')}><X size={15}/></button>
   <p>{text}</p>
   {hit&&<button className="text-btn" onClick={()=>{choose(hit);select('')}}>定位问题<ArrowRight size={14}/></button>}
   <form onSubmit={submit}>
    <input ref={form} autoComplete="off" value={question} onChange={e=>type(e.target.value)} maxLength={120} placeholder="本机查询，如：还差几处？" aria-label="本机查询"/>
    <button disabled={!question.trim()} aria-label="查询"><Send size={15}/></button>
   </form>
  </section>}
 </div>
}
