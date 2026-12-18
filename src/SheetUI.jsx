import React,{useMemo,useRef,useState,useEffect} from 'react'
import {createPortal} from 'react-dom'
import {AlertCircle, ArrowRight, Check, ChevronDown, ClipboardPaste, Download, FileSpreadsheet, FileUp, LockKeyhole, Printer, X} from 'lucide-react'
import {demoProject,audit,money,recalc} from './engine.js'
import {assemble,assignSources,binding,clientStatus,companyLogo,downloadWorkbook,groups,pastedSheet,readSheets,titleOf} from './sheets.js'
import './sheets.css'
import {RepairPreview} from './RepairPreview.jsx'
import sampleBook from '../交付资料/07-复杂表头-原表整改演示.xlsx?url'

// 对外单价有时以厘报价，不能将精度截为两位后再展示。
function unitPrice(value){
  const s=String(value??'').replaceAll(',','')
  return /^\d+\.\d{3,}$/.test(s)?s:money(value)
}

export function Overlay({title,subtitle,onClose,footer,children,icon:Icon}) {
  const ref=useRef(null)
  useEffect(()=>{
    const dialog=ref.current
    const focused=document.activeElement
    const old=document.body.style.overflow
    document.body.style.overflow='hidden'
    dialog.showModal()
    return ()=>{dialog.close();document.body.style.overflow=old;focused?.focus?.()}
  },[])
  return createPortal(<dialog ref={ref} aria-label={title} className="qs-dialog"
    onCancel={e=>{e.preventDefault();onClose()}}
    onClick={e=>{if(e.target===ref.current)onClose()}}>
    <div className="qs-shell">
      <header className="qs-head"><span className="qs-mark"><Icon size={21}/></span>
        <div><h2>{title}</h2><p>{subtitle}</p></div>
        <button type="button" className="qs-close" aria-label="关闭" onClick={onClose}><X size={20}/></button>
      </header>
      <div className="qs-body">{children}</div>
      <footer className="qs-foot">{footer}</footer>
    </div>
  </dialog>,document.body)
}

function Note({children,bad=false}) {
  return <div role={bad?'alert':'status'} className={'qs-note'+(bad?' qs-bad':'')}><AlertCircle size={16}/><span>{children}</span></div>
}

function SourceMap({type,sheets,b,onBind}){
  const g=groups[type]
  const columns=Array.from(b?.headers||b?.sheet.rows[b.index]||[],(x,i)=>x||'第 '+(i+1)+' 列')
  const sample=b?.sheet.rows.slice(b.index+1).filter(r=>b.fields.name!=null?r[b.fields.name]:r.some(v=>v!=null&&v!=='')).slice(0,3)||[]
  const active=g.fields.filter(k=>b?.fields[k]!=null)
  return <div className="qs-source">
    <div className="qs-source-head">
      <label>对应工作表
        <select aria-label={g.name+'来源'} value={b?.sheet.id||''} onChange={e=>{
          const found=sheets.find(s=>s.id===e.target.value)
          onBind(found?binding(found):null)
        }}>
          <option value="">不导入此表</option>
          {sheets.map(s=><option value={s.id} key={s.id}>{s.file?s.file+' / ':''}{s.name}</option>)}
        </select>
      </label>
      {b&&<label>表头行
        <select aria-label="表头行" value={b.index} onChange={e=>onBind(binding(b.sheet,Number(e.target.value)))}>
          {b.sheet.rows.slice(0,50).map((r,i)=><option key={i} value={i}>第 {i+1} 行</option>)}
        </select>
      </label>}
    </div>
    {b?<><div className="qs-sample">
      <table><thead><tr>{active.map(k=><th key={k}>{titleOf(k)}</th>)}</tr></thead>
        <tbody>{sample.map((r,i)=><tr key={i}>{active.map(k=><td key={k}>{r[b.fields[k]]??'—'}</td>)}</tr>)}</tbody>
      </table>
    </div>
    <details key={type+b.sheet.id} open={g.required.some(f=>b.fields[f]==null)||undefined}>
      <summary>调整列对应关系 <ChevronDown size={15}/></summary>
      <div className="qs-grid">{g.fields.map(key=><label key={key}>
        {titleOf(key)}{g.required.includes(key)&&<b> *</b>}
        <select value={b.fields[key]??''} onChange={e=>{
          const fields={...b.fields}
          if(e.target.value==='')delete fields[key]
          else fields[key]=Number(e.target.value)
          onBind({...b,fields})
        }}>
          <option value="">不使用</option>
          {columns.map((c,j)=><option key={j} value={j}>{c}</option>)}
        </select>
      </label>)}</div>
    </details></>:<p className="qs-hint">选择已加载的工作表，或继续添加文件。此表可稍后补充。</p>}
  </div>
}

function parseSelection(links,current){
  try{
    const ids=Object.values(links).filter(Boolean).map(i=>i.sheet.id)
    if(new Set(ids).size!==ids.length)throw Error('同一张工作表只能用于一种用途，请先取消重复选择。')
    return {parsed:assemble(links,current),error:''}
  }catch(e){return {parsed:null,error:e.message}}
}
export function ImportDialog({project,company,onClose,onImport,original=false}) {
  const [repair,mode]=useState(original),[preview,review]=useState(null)
  const input=useRef(null)
  const [paste,setPaste]=useState(false),[source,setSource]=useState('')
  const [sheets,setSheets]=useState([]),[links,setLinks]=useState({}),[type,setType]=useState('rows')
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[drag,setDrag]=useState(false)
  const [options,setOptions]=useState({})
  const {parsed,error:validation}=useMemo(()=>parseSelection(links,links.rows?{expectedRate:company?.rate,defaultInclusive:company?.inclusive}:project),[links,project,company])
  const data=parsed&&{...parsed,...options}
  const active=Object.keys(groups).filter(g=>links[g])
  const add=parts=>{
    if(!parts.length)throw Error('未读取到工作表。')
    const next=assignSources(parts,links)
    const changed=Object.keys(groups).find(g=>next[g]!==links[g])
    setSheets(prev=>[...prev,...parts])
    setLinks(next);setOptions({})
    if(changed)setType(changed)
    else setError('已添加工作表。请在下方「对应工作表」中指定要使用的新表。')
    setPaste(false);setSource('')
  }
  const upload=async files=>{
    if(!files.length||busy)return
    setError('');setBusy(true)
    try{
      if(files.length>6)throw Error('一次最多添加 6 个文件。')
      const result=[]
      for(const file of files){
        if(!/\.xlsx$/i.test(file.name))throw Error('请另存为 .xlsx，或复制带表头的表格粘贴导入。')
        if(file.size>5*1024*1024)throw Error(file.name+' 超过 5 MB，请先移除图片或拆分文件。')
        const bytes=await file.arrayBuffer()
        const parts=await readSheets(bytes,{simpleFormulas:repair})
        result.push(...parts.map(s=>({...s,file:file.name,bytes})))
      }
      add(result)
    }catch(e){setError(e.message)}finally{setBusy(false);input.current.value=''}
  }
  const pasteNow=()=>{
    setError('')
    try{add([pastedSheet(source,'粘贴内容 '+(sheets.length+1))])}catch(e){setError(e.message)}
  }
  const template=async()=>{
    setError('');setBusy(true)
    try{
      const t=demoProject()
      t.rows=t.rows.slice(0,1);t.points=t.points.slice(0,1);t.prices=t.prices.slice(0,1)
      await downloadWorkbook({...recalc(t),name:'物料报价示例',client:'',code:'',date:'',rate:company?.rate??6,expectedRate:company?.rate??6,inclusive:!!company?.inclusive},company,'template')
    }catch(e){setError(e.message)}finally{setBusy(false)}
  }
  const ready=!!data&&(!repair||!!links.rows?.sheet?.bytes)&&(!links.rows||data.name.trim()!==''&&data.rate!==''&&data.expectedRate!==''&&[data.rate,data.expectedRate].every(v=>+v>=0&&+v<=100))
  const submit=async()=>{
    if(!ready)return
    if(repair){review({...data,rate:+data.rate,expectedRate:+data.expectedRate,name:data.name.trim()});return}
    setBusy(true)
    try{
      await onImport(links.rows?{...data,rate:+data.rate,expectedRate:+data.expectedRate,name:data.name.trim()}:parsed)
      onClose()
    }catch(e){setError(e.message)}finally{setBusy(false)}
  }
  if(preview)return <RepairPreview project={preview} binding={links.rows} onBack={()=>review(null)} close={onClose} onStandard={()=>{review(null);mode(false)}}/>
  return <Overlay title={repair?'Excel 智能识别与原表整改':'导入报价'} subtitle={repair?'01 识别工作表与表头　→　02 核对修订　→　03 下载原格式副本':'识别报价单、点位清单与价格表，可分开添加。'} icon={FileSpreadsheet} onClose={onClose}
    footer={<>
      <span className="qs-private"><LockKeyhole size={14}/>仅在本机解析 · 不修改原文件</span>
      <button type="button" className="qs-action" onClick={onClose}>取消</button>
      <button type="button" className="qs-action qs-primary" disabled={!ready||busy} onClick={submit}>
        {repair?'预览整改':active.length&&!links.rows?'更新当前项目':'导入并核验'} <ArrowRight size={16}/>
      </button>
    </>}>
    <div className="qs-addbar">
      <div className="qs-switch">
        <button type="button" aria-pressed={!paste&&!repair} onClick={()=>{mode(false);setPaste(false);setError('')}}><FileUp size={16}/>Excel 文件</button>
        <button type="button" aria-pressed={paste} onClick={()=>{mode(false);setPaste(true);setError('')}}><ClipboardPaste size={16}/>粘贴表格</button>
        <button type="button" aria-pressed={repair} onClick={()=>{mode(true);setPaste(false);setError('')}}><FileSpreadsheet size={16}/>原表整改</button>
      </div>
      {repair?<a href={sampleBook} className="original-link" download="07-复杂表头-原表整改演示.xlsx"><Download size={15}/>下载整改样例</a>:<button type="button" className="qs-link" disabled={busy} onClick={template}><Download size={15}/>下载三表模板</button>}
    </div>
    <input ref={input} type="file" accept=".xlsx" multiple hidden onChange={e=>upload([...e.target.files])}/>
    {paste?<div className="qs-paste">
      <textarea value={source} onChange={e=>setSource(e.target.value)} aria-label="粘贴表格" placeholder={'从 Excel 复制表头和明细，每次一张表。例如：\n点位\t物料名称\t数量\t单位\t单价\n舞台\t易拉宝\t2\t个\t80'}/>
      <button type="button" className="qs-action" onClick={pasteNow} disabled={!source.trim()}>识别表格</button>
    </div>:<button type="button" className={'qs-drop'+(drag?' qs-drag':'')+(sheets.length?' qs-slim':'')}
      disabled={busy} onClick={()=>input.current.click()}
      onDragOver={e=>{e.preventDefault();setDrag(true)}} onDragLeave={()=>setDrag(false)}
      onDrop={e=>{e.preventDefault();setDrag(false);upload([...e.dataTransfer.files])}}>
      <FileUp size={sheets.length?20:32}/>
      <strong>{busy?'处理中…':sheets.length?'继续添加文件':'拖放 Excel 文件到此处，或点击选择'}</strong>
      <span>支持多选 · .xlsx · 单个文件不超过 5 MB</span>
    </button>}
    {error&&<Note bad>{error}</Note>}
    {repair&&<p className="original-hint">{sheets.length&&!links.rows?.sheet?.bytes?'请选择原始 .xlsx 报价工作表，粘贴内容仅适用于标准导入。':'原表模式只改报价工作表副本，保留其他工作表、合并单元格及样式。文件仅在浏览器内处理。'}</p>}
    {!sheets.length?<div className="qs-guide">
      {Object.entries(groups).map(([key,g],i)=><div key={key}><b>0{i+1}</b><strong>{g.name}</strong>
        <p>{['至少包含物料、数量和单价。支持以米、厘米或毫米填写尺寸。','按点位核对物料与数量。可选，缺少时不检查漏项。','包含物料、单位与参考价。可选，缺少时不核验单价。'][i]}</p></div>)}
    </div>:<>
      <div className="qs-tabs">
        {Object.entries(groups).map(([k,g])=><button type="button" key={k} aria-pressed={type===k} onClick={()=>setType(k)}>
          {g.name}{links[k]&&<Check size={15}/>}
        </button>)}
        <button type="button" className="qs-clear" onClick={()=>{setSheets([]);setLinks({});setOptions({});setType('rows');setError('')}}>清空重选</button>
      </div>
      <SourceMap type={type} sheets={sheets} b={links[type]} onBind={b=>{setLinks({...links,[type]:b});setOptions({});setError('')}}/>
      {validation?<Note bad>{validation}</Note>:data&&(links.rows?
        <div className="qs-confirm">
          <p>{repair?'已识别 · '+links.rows.sheet.name:'新建独立项目'} · {data.rows.length} 条明细 · {data.points.length} 条点位 · {data.prices.length} 条价格</p>
          <div className="qs-options">
            <label>项目名称<input value={data.name} onChange={e=>setOptions({...options,name:e.target.value})}/></label>
            <label>计价口径<select value={data.inclusive?'in':'ex'} onChange={e=>setOptions({...options,inclusive:e.target.value==='in'})}>
              <option value="ex">未税单价</option><option value="in">含税单价</option>
            </select></label>
            <label>原税率 (%)<input type="number" step="any" min="0" max="100" value={data.rate} onChange={e=>setOptions({...options,rate:e.target.value})}/></label>
            <label>约定税率 (%)<input type="number" step="any" min="0" max="100" value={data.expectedRate} onChange={e=>setOptions({...options,expectedRate:e.target.value})}/></label>
          </div>
          <p className="qs-hint">请核对税率与计价单位。未匹配单位时，有长宽按平方米、仅有长按米、其他按个计；留空金额自动核算。</p>
        </div>:<Note>仅替换当前项目「{project.name}」的{active.map(k=>groups[k].name+'（'+parsed[k].length+' 条）').join('、')}，原报价明细保留。</Note>)}
    </>}
  </Overlay>
}

export function PreviewDialog({project:p,company:c={},onClose}){
  const a=useMemo(()=>audit(p),[p]),block=clientStatus(p,a)
  const logo=useMemo(()=>companyLogo(c.logo),[c.logo])
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[ok,setOk]=useState(false)
  const warnings=a.issues.filter(i=>i.severity!=='error').length
  const confirm=warnings>0||a.unchecked?.length>0
  const stop=!!block||busy||confirm&&!ok
  async function save(){
    if(stop)return
    setBusy(true);setError('')
    try{await downloadWorkbook(p,c,'client')}
    catch(e){setError(e.message)}finally{setBusy(false)}
  }
  const print=()=>{
    if(stop)return
    document.body.classList.add('qs-printing')
    try{window.print()}finally{document.body.classList.remove('qs-printing')}
  }
  return <Overlay title="客户版预览" subtitle="仅保留对外报价，不含参考价、内部核验记录及模型建议。" onClose={onClose} icon={FileSpreadsheet}
    footer={<><button type="button" className="qs-action qs-first" onClick={onClose}>返回核验</button>
      <button type="button" disabled={stop} className="qs-action" onClick={print}><Printer size={16}/>打印 / PDF</button>
      <button type="button" disabled={stop} className="qs-action qs-primary" onClick={save}><Download size={16}/>{busy?'导出中…':'导出客户版 Excel'}</button></>}>
    {error&&<Note bad>{error}</Note>}
    {block?<Note bad>{block} 以下为待修订预览。</Note>:confirm?<label className="qs-ack">
      <input type="checkbox" checked={ok} onChange={e=>setOk(e.target.checked)}/>
      我已人工确认{[warnings?warnings+' 项提示':'',...(a.unchecked||[])].filter(Boolean).join('、')}，按当前版本出具报价。
    </label>:null}
    <article className="qs-paper" data-block={!!stop}>
      <div className="qs-letter"><div className="qs-identity">{logo&&<img src={logo.src} alt="企业标志" onError={e=>{e.currentTarget.hidden=true}}/>}
        <div><h3>{c.name||'物料报价单'}</h3><p>{[c.contact,c.phone,c.address].filter(Boolean).join('　')}</p></div></div>
        <div><strong>报价单</strong><p>{p.code}</p></div></div>
      <div className="qs-client"><div><strong>{p.name}</strong><p>客户：{p.client||'—'}</p></div>
        <div><strong>{p.date}</strong><p>人民币 · {p.inclusive?'含税':'未税'}单价</p></div>
      </div>
      <div className="qs-sample">
        <table><thead><tr><th>物料 / 点位</th><th>尺寸 (m)</th><th>数量</th><th>计价量</th><th>单价</th><th>金额（元）</th></tr></thead>
          <tbody>{p.rows.map((r,i)=><tr key={r.id}><td>{r.name}{r.place&&<p>{r.place}</p>}</td>
            <td>{[r.length,r.width].filter(Boolean).join(' × ')||'—'}</td><td>{r.qty}</td>
            <td>{a.lines[i].quantity} {r.unit}</td><td>{unitPrice(r.price)}</td>
            <td>{money(block&&r.amount!==''&&r.amount!=null?r.amount:a.lines[i].amount)}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <div className="qs-total"><div>未税合计 <span>¥{money(a.net)}</span></div><div>税额（{p.rate}%）<span>¥{money(a.tax)}</span></div>
        <div>价税合计 <strong>¥{money(a.total)}</strong></div><p>{a.upper}</p>
      </div>
      {c.note&&<p className="qs-terms">备注：{c.note}</p>}
      <div className="qs-sign"><span>报价方：{c.name}</span><span>客户确认：</span></div>
    </article>
  </Overlay>
}
