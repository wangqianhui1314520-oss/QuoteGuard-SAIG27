import React, {useMemo, useState} from 'react'
import { Bot, Check, CheckCircle2, Cloud, Copy, Cpu, FileCheck2, Loader2, Pencil, Plug, Plus, Settings2, ShieldCheck, Sparkles, Trash2, X } from 'lucide-react'
import { api } from './shared.jsx'
import { audit, money } from './engine.js'
import './models.css'

const providers={
  ollama:['Ollama 本机','http://127.0.0.1:11434','本机已安装的模型名'],
  openai:['OpenAI 兼容','https://api.openai.com/v1','服务商提供的模型 ID'],
  anthropic:['Anthropic','https://api.anthropic.com','Claude 模型 ID'],
  gemini:['Gemini','https://generativelanguage.googleapis.com','Gemini 模型 ID（不含 models/）'],
}
const change=(path,data)=>api(path,{method:'POST',body:JSON.stringify(data)})
const local=m=>{try{return ['localhost','127.0.0.1'].includes(new URL(m.url).hostname)}catch{return false}}
const kimiPreset={name:'Kimi K3.1 Pro',model:'kimi-k3.1-pro',url:'https://llm.markyin.com/v1',protocol:'openai',key:''}
const isKimi=m=>m.model===kimiPreset.model&&m.url===kimiPreset.url&&m.protocol==='openai'
const newModel=()=>({name:'',protocol:'ollama',url:providers.ollama[1],model:'',key:''})
const friendly=e=>e?.status?e.message:'无法连接本机工作台，请确认程序已启动。'
// Only status and generic method cards live in memory; never persist keys, questions or project data.
const checks=new Map()
const methods=new Map()
const topic=field=>({length:'area',width:'area',unit:'area',qty:'qty',price:'price',amount:'amount',point:'missing',place:'missing',missing:'missing',rate:'tax',expectedRate:'tax',tax:'tax',total:'total',net:'total',upper:'upper'})[field]||'other'
function matchGuide(guide,report) {
  const items=report.issues.map(issue=>({title:issue.title,text:guide[topic(issue.field)]}))
  if(!items.length)items.push({title:report.unchecked?.length?'仍有未核验项':'出单前再确认',text:guide[report.unchecked?.length?'other':'ok']})
  return items
}
const fingerprint=m=>JSON.stringify([m.id,m.url,m.protocol,m.model,m.hasKey])
const pendingGuides=new Set(),guideErrors=new Map()
const changed=()=>window.dispatchEvent(new Event('quoteguard-guide'))
function storeMethods(model,guide){
  const key=fingerprint(model)
  methods.set(key,guide);guideErrors.delete(key);changed()
}
export function useLiveGuide(models,issue,report){
  const [,update]=useState(0)
  React.useEffect(()=>{const refresh=()=>update(n=>n+1);window.addEventListener('quoteguard-guide',refresh);return()=>window.removeEventListener('quoteguard-guide',refresh)},[])
  const model=models.find(m=>isKimi(m)&&m.hasKey)
  const key=model&&fingerprint(model)
  const kind=issue?topic(issue.field):report.unchecked.length?'other':'ok'
  const refresh=async()=>{
    if(!model||pendingGuides.has(key))return
    pendingGuides.add(key);guideErrors.delete(key);changed()
    try{
      const result=await change('ask',{id:model.id,task:'guide'})
      storeMethods(model,result.guide)
    }catch(e){guideErrors.set(key,friendly(e))}
    finally{pendingGuides.delete(key);changed()}
  }
  return {model,refresh,kind,guide:methods.get(key),pending:pendingGuides.has(key),error:guideErrors.get(key)}
}
function useChecks() {
  const [,draw]=useState(0)
  const get=m=>checks.get(fingerprint(m))
  const put=(m,item)=>{checks.set(fingerprint(m),item);draw(n=>n+1)}
  const test=async m=>{
    if(get(m)?.waiting)return
    put(m,{waiting:true})
    try {
      await change('ask',{id:m.id,task:'test'})
      put(m,{ok:true})
    } catch(e) {put(m,{error:friendly(e)})}
  }
  return {get,test,connected:m=>put(m,{ok:true})}
}
function Test({model,checks:state}) {
  const status=state.get(model)
  return <button type="button" className={'btn gm-test'+(status?.ok?' gm-ok':'')}
    disabled={!!status?.waiting} onClick={()=>state.test(model)}>
    {status?.waiting?<Loader2 className="gm-spin"/>:status?.ok?<CheckCircle2/>:<Plug/>}
    {status?.waiting?'连接中':status?.ok?'已连通 · 重试':status?.error?'重试连接':'测试连接'}
  </button>
}
function Descriptor({model:m}){
  return <div className="gm-name">
    <b>{m.name}</b>
    <small>{local(m)?'本机':'云端'} · {m.model} · {new URL(m.url).host}</small>
  </div>
}
function Alert({msg}){return msg?<div role="alert" className="gm-error">{msg}</div>:null}

export function ModelSettings({models=[],setModels,notify}) {
  const [edit,setEdit]=useState(null),[remove,setRemove]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('')
  const state=useChecks()
  const enter=(m=null)=>{setEdit(m?{...m,key:''}:null);setRemove('');setError('')}
  const write=k=>({value:edit[k],onChange:e=>setEdit({...edit,[k]:e.target.value})})
  const current=models.find(m=>m.id===edit?.id)
  const changedService=current&&(current.protocol!==edit.protocol||current.url!==edit.url.trim().replace(/\/+$/,''))
  async function submit(e) {
    e.preventDefault()
    setBusy(true);setError('')
    try {
      const {models:next}=await change('models',{...edit,key:edit.key.trim()})
      if(current){checks.delete(fingerprint(current));methods.delete(fingerprint(current))}
      setModels(next);enter();notify('模型已保存，请测试连接')
    } catch(err){setError(friendly(err))} finally {setBusy(false)}
  }
  async function discard(m) {
    setBusy(true);setError('')
    try {
      const next=await api('models/'+encodeURIComponent(m.id),{method:'DELETE'})
      checks.delete(fingerprint(m));methods.delete(fingerprint(m));setModels(next.models);enter();notify('模型及凭据已移除')
    } catch(err){setError(friendly(err))} finally {setBusy(false)}
  }
  if(edit) return <form className="gm gm-form" onSubmit={submit} autoComplete="off">
    <div className="gm-bar"><b>{current?'编辑模型':'添加模型'}</b><button type="button" className="btn" onClick={()=>enter()} disabled={busy}><X/>取消</button></div>
    <div className="gm-grid">
      <label className="field"><span>服务协议</span>
        <select value={edit.protocol} onChange={e=>{const p=e.target.value;setEdit({...edit,protocol:p,url:providers[p][1],model:'',key:''})}}>
          {Object.entries(providers).map(([p,[name]])=><option key={p} value={p}>{name}</option>)}
        </select>
      </label>
      <label className="field"><span>显示名称</span><input required maxLength={120} placeholder="例如：报价复核助手" {...write('name')}/></label>
    </div>
    <label className="field"><span>服务基础地址</span>
      <input required type="url" maxLength={600} {...write('url')} onChange={e=>setEdit({...edit,url:e.target.value,key:''})}/>
      <small>{edit.protocol==='openai'?'可接入 DeepSeek、通义千问等兼容服务，填写截止到版本号的地址，不含 /chat/completions。':'填写服务根地址，不含密钥与请求参数。'}</small>
    </label>
    <div className="gm-grid">
      <label className="field"><span>模型 ID</span><input required maxLength={220} placeholder={providers[edit.protocol][2]} {...write('model')}/></label>
      <label className="field"><span>API 密钥</span><input type="password" autoComplete="new-password" maxLength={8192} placeholder={current?.hasKey&&!changedService?'已加密保存，留空沿用':'按服务要求填写'} {...write('key')}/></label>
    </div>
    {current?.hasKey&&!changedService&&!edit.key&&<label className="gm-check"><input type="checkbox" checked={!!edit.clearKey} onChange={e=>setEdit({...edit,clearKey:e.target.checked})}/>移除已保存的密钥</label>}
    {changedService&&current?.hasKey&&<div className="gm-error">服务已变更，原密钥将移除。如需鉴权请重新填写。</div>}
    <div className="gm-note"><ShieldCheck/><span>{local(edit)?'本机服务可处理报价信息。请仅使用确定在本机推理、不会转发请求的服务。':'云端仅接收预设的测试、通用指引请求或虚构样例，不接收项目内容。'} 密钥在后端加密保存。</span></div>
    <Alert msg={error}/>
    <div className="gm-bar gm-right"><button className="btn primary" type="submit" disabled={busy}><Check/>{busy?'保存中…':'保存模型'}</button></div>
  </form>
  return <section className="gm">
    <div className="gm-bar">
      <div className="gm-name"><b>模型服务 · {models.length}</b><small>可配置多家服务，在 AI 助手中勾选对照。</small></div>
      <div className="gm-row">{!models.some(isKimi)&&<button type="button" className="btn" onClick={()=>enter(kimiPreset)}><Sparkles/>接入 Kimi K3.1 Pro</button>}<button type="button" className="btn primary" onClick={()=>enter(newModel())}><Plus/>添加模型</button></div>
    </div>
    {models.length===0&&<div className="gm-empty"><span className="gm-symbol"><Bot/></span><b>当前使用本机规则核验</b><p>接入模型后，可解释异常、起草物料清单。<br/>支持 Ollama、OpenAI 兼容服务、Claude 与 Gemini。</p></div>}
    {models.map(m=><div className="gm-card" key={m.id}>
      <div className="gm-bar">
        <div className="gm-row"><span className="gm-symbol">{local(m)?<Cpu/>:<Cloud/>}</span><Descriptor model={m}/></div>
        {remove===m.id?<div className="gm-row"><span>移除模型和凭据？</span><button className="btn" onClick={()=>setRemove('')} disabled={busy}>取消</button><button className="btn danger" onClick={()=>discard(m)} disabled={busy}>确认移除</button></div>
        :<div className="gm-row">
          <Test model={m} checks={state}/><button className="btn" aria-label={'编辑 '+m.name} onClick={()=>enter(m)}><Pencil/>编辑</button>
          <button className="btn" aria-label={'移除 '+m.name} onClick={()=>setRemove(m.id)}><Trash2/></button>
        </div>}
      </div>
      <Alert msg={state.get(m)?.error}/>
    </div>)}
    <Alert msg={error}/>
    <div className="gm-note"><ShieldCheck/><span>本机核算始终可用。云端只接收固定测试、通用方法或虚构样例，不接收项目内容。点击测试或发起分析可能产生费用。</span></div>
  </section>
}

const tasks={audit:'本单复核',example:'样例独立复算',draft:'本机提问与起草'}
function RuleSummary({report,project}) {
  const missing=[]
  if(!project.points?.length) missing.push('点位缺漏未核验')
  if(!project.prices?.length) missing.push('单价未核验')
  const n=report.issues.length
  return <div className="gm-card">
    <div className="gm-bar">
      <div className="gm-row"><FileCheck2/><b>本机规则 · {n?n+' 项待核对':'未发现异常'}</b></div>
      <span>复算含税额　<b>{report.total!=null?'¥'+money(report.total):'待补充'}</b></span>
    </div>
    {missing.length>0&&<p>{missing.join('；')}</p>}
    {report.issues.slice(0,2).map(item=><div key={item.id} className="gm-explain"><b>{item.title}</b><p>{item.detail}</p></div>)}
    {n>2&&<small>另有 {n-2} 项，请回核验工作台逐项处理。</small>}
  </div>
}
function AssistantInner({models,onSettings,notify,project}) {
  const report=useMemo(()=>audit(project),[project])
  const [task,setTask]=useState('audit'),[question,setQuestion]=useState('')
  const preferred=models.find(m=>isKimi(m)&&m.hasKey)
  const initialChoice=()=>preferred?[preferred.id]:[]
  const [ids,choose]=useState(initialChoice),[answers,setAnswers]=useState([]),[running,spin]=useState(false)
  const answerArea=React.useRef(null)
  const [seconds,tick]=useState(0)
  React.useEffect(()=>{if(!running)return;const tid=setInterval(()=>tick(t=>t+1),1000);return()=>clearInterval(tid)},[running])
  const state=useChecks()
  const example=task==='example',asking=task==='draft'
  const available=models.filter(m=>!asking||local(m))
  const selected=available.filter(m=>ids.includes(m.id))
  const cached=task==='audit'?selected.filter(m=>!local(m)&&methods.has(fingerprint(m))&&!answers.some(a=>a.id===m.id)).map(m=>({name:m.name,id:m.id,guide:methods.get(fingerprint(m)),cached:true})):[]
  const displayed=[...answers,...cached]
  const hasCloud=selected.some(m=>!local(m))
  const hasLocal=selected.some(local)
  const safeSummary=useMemo(()=>JSON.stringify({
    税率百分数:project.rate,单价含税:project.inclusive,
    核验结果:report.issues.slice(0,50).map(({title,detail,before,after})=>({title,detail,before,after})),
    复算含税金额:report.total,金额大写:report.upper,
    备注:'仅解释给出的规则结果和依据，不得编造缺失数据，最多列出 6 条。'
  }),[report,project])
  function switchTo(next) {if(!running&&task!==next){setTask(next);choose(next==='draft'?[]:initialChoice());setAnswers([])}}
  async function ask() {
    if(!selected.length||running)return
    spin(true);tick(0)
    setAnswers(selected.map(m=>({id:m.id,name:m.name,loading:true})))
    requestAnimationFrame(()=>answerArea.current?.scrollIntoView({block:'nearest'}))
    await Promise.all(selected.map(async m=>{
      const args=example?{task:'audit'}:!local(m)?{task:'guide'}:{task,prompt:asking?question.trim():safeSummary}
      let item
      try{
        item=await change('ask',{...args,id:m.id})
        if(item.guide)storeMethods(m,item.guide)
        if(item.text&&example)item.text=item.text.replaceAll('**','')
        state.connected(m)
      }catch(e){item={error:friendly(e)}}
      setAnswers(prev=>prev.map(row=>row.id===m.id?{...row,loading:false,...item}:row))
    }))
    spin(false)
    requestAnimationFrame(()=>answerArea.current?.scrollIntoView({block:'start',behavior:'smooth'}))
  }
  return <div className="gm">
    <nav className="gm-tabs" aria-label="助手任务">{Object.entries(tasks).map(([id,label])=><button key={id} type="button" aria-pressed={id===task} disabled={running} onClick={()=>switchTo(id)}>{label}</button>)}</nav>
    {task==='audit'&&<RuleSummary report={report} project={project}/>}
    {asking&&<label className="field"><span>向本机模型提问</span><textarea disabled={running} rows={3} autoComplete="off" maxLength={12000} value={question} onChange={e=>{setQuestion(e.target.value);setAnswers([])}} placeholder="例如：为 200 人的发布会起草舞台、签到和引导物料清单，标出待确认的规格。"/></label>}
    {example&&<div className="gm-card"><div className="gm-row"><FileCheck2/><b>独立复算 · 江城创意节示例</b></div><p>向模型发送内置的虚构报价和点位、参考价，让模型独立查错并算出总额。不发送标准答案，也不读取当前项目。</p></div>}
    <div className="gm-bar">
      <b>选择模型{available.length?' · 可多选':''}</b>
      <button type="button" className="btn" disabled={running} onClick={onSettings}><Settings2/>{models.length?'管理模型':'添加模型'}</button>
    </div>
    {!available.length?<div className="gm-note"><Cpu/><span>{models.length?'自由输入仅交给本机模型。云端模型可用于「本单复核」或「样例独立复算」。':'尚未配置模型。点「添加模型」接入服务，可在测试连接后选择多款模型对照。关闭 AI 也能完成核验、修订与导出。'}</span></div>:<>
      <div className="gm-list">
        {available.map(m=>{
          const checked=selected.includes(m),status=state.get(m)
          return <div key={m.id} className={'gm-card'+(checked?' gm-selected':'')}>
            <div className="gm-bar">
              <label className="gm-check"><input type="checkbox" checked={checked} disabled={running} onChange={()=>{choose(checked?ids.filter(id=>id!==m.id):[...new Set([...ids,m.id])]);setAnswers([])}}/><Descriptor model={m}/></label>
              {status?.ok?<span className="gm-ready"><CheckCircle2/>本次已连通</span>:<Test model={m} checks={state}/>}
            </div>
            <Alert msg={status?.error}/>
          </div>
        })}
      </div>
      <div className="gm-note"><ShieldCheck/><span>{example?'只发送内置模拟样例，模型回复供对照，最终以本机复算为准。':asking?'仅向所选本机服务发送输入框中的内容，不附加项目资料。':<>{hasCloud&&'云端一次生成全套通用复核指引，软件在本机匹配本单问题。报价、客户资料和异常类型均不上传。'}{hasLocal&&'本机模型接收核验摘要，请确认其不会转发。'}{!selected.length&&'请勾选模型后再分析。'}</>} 金额以本机逐行取分为准，模型调用可能计费。</span></div>
      <div className="gm-bar gm-right">
        <button type="button" className="btn primary" disabled={running||!selected.length||(asking&&!question.trim())} onClick={ask}>
          {running?<Loader2 className="gm-spin"/>:<Sparkles/>}{running?'正在分析 · '+seconds+' 秒':selected.length>1?'对照 '+selected.length+' 个模型':asking?'发送提问':example?'独立复算样例':hasCloud?(displayed.some(a=>a.guide)?'刷新 AI 指引':'获取 AI 复核指引'):'解释本单'}
        </button>
      </div>
      <div ref={answerArea} className={'gm-answers'+(displayed.length>1?' gm-grid':'')} aria-live="polite">{displayed.map(a=><div className="gm-card" key={a.id}>
        <div className="gm-bar"><b>{a.name}</b>{a.text&&<button className="btn" type="button" onClick={async()=>{try{await navigator.clipboard.writeText(a.text);notify('已复制建议')}catch{notify('请手动复制')}}}><Copy/>复制</button>}</div>
        {a.loading?<p>正在等待模型回复，请保持窗口打开。本机核算结果不受影响。</p>:a.error?<Alert msg={a.error}/>:a.guide?<><small>{a.cached?'会话内复用 · ':''}模型通用建议 · 当前问题由本机匹配</small>{matchGuide(a.guide,report).map((hit,i)=><div key={i} className="gm-explain"><b>{i+1}. {hit.title}</b><p>{hit.text}</p></div>)}</>:<div className="gm-answer">{a.text}</div>}
      </div>)}</div>
    </>}
  </div>
}
export function ModelAssist(props){
  return <AssistantInner key={props.project.id} {...props}/>
}
