import React,{useMemo,useRef,useState,useEffect} from 'react'
import {createPortal} from 'react-dom'
import {AlertCircle, ArrowRight, Check, Sparkles, ClipboardPaste, Download, FileSpreadsheet, FileUp, LockKeyhole, Printer, X} from 'lucide-react'
import {demoProject,audit,money,recalc,catalogMatches} from './engine.js'
import {assignSources,clientStatus,companyLogo,downloadWorkbook,groups,pastedSheet,readSheets} from './sheets.js'
import './sheets.css'
import './smart.css'
import {readLocalFile} from './localFiles.js'
import {analyzeSheets,prepare,needsReview,rateHint,example} from './smartImport.js'
import {Sources,SourceMap} from './SmartMap.jsx'
import StandardRepair from './StandardRepair.jsx'
import {RepairPreview} from './RepairPreview.jsx'
import quotePractice from '../交付资料/02-江城创意节-待核验.xlsx?url'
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

export function ImportDialog({project,company,onClose,onImport,original=false,practice,catalog=null}) {
  const [repair,mode]=useState(original),[preview,review]=useState(null)
  const input=useRef(null)
  const [paste,setPaste]=useState(false),[source,setSource]=useState('')
  const [entries,store]=useState(()=>{
    if(!practice?.parts)return []
    return Object.entries(assignSources(practice.parts)).map(([role,b])=>({role,b,kind:role}))
  })
  const [type,setType]=useState('rows'),[focus,pick]=useState('')
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[drag,setDrag]=useState(false)
  const [options,setOptions]=useState({}),[confirmed,confirm]=useState(false)
  const matches=entries.filter(e=>e.role===type)
  const selected=matches.find(e=>e.b.sheet.id===focus)||matches[0]
  const quotes=entries.filter(e=>e.role==='rows')
  const active=Object.keys(groups).filter(k=>entries.some(e=>e.role===k))
  const links=Object.fromEntries(active.map(k=>[k,entries.find(e=>e.role===k).b]))
  const writable=quotes.length===1&&!!links.rows.sheet.bytes&&!links.rows.sheet.region
  const rateWarning=useMemo(()=>practice?'':rateHint(entries),[practice,entries])
  const check=!practice&&(!!rateWarning||needsReview(entries))
  const {parsed,error:validation}=useMemo(()=>{
    if(!entries.length)return {}
    try{
      const base=entries.some(e=>e.role==='rows')?{expectedRate:company?.rate,defaultInclusive:company?.inclusive}:project
      return {parsed:prepare(entries,base)}
    }catch(e){return {error:e.message}}
  },[entries,project,company])
  const [pricing,setPricing]=useState(false)
  const [inspection,inspect]=useState(null)
  const references=useMemo(()=>practice||!entries.some(e=>e.role==='rows')||entries.some(e=>e.b.sheet.format==='sample')?[]:catalogMatches(parsed,catalog),[parsed,catalog,practice,entries])
  const data=parsed&&{...parsed,...options,...(pricing&&references.length?{prices:references}:{})}
  const reset=()=>{setOptions({});setPricing(false);confirm(false);setError('')}
  const updateOptions=patch=>{setOptions({...options,...patch});confirm(false)}
  const select=e=>{setType(e.role||'rows');pick(e.b.sheet.id)}
  const change=(entry,next,replace)=>{
    const updated=entries.map(e=>e===entry?next:e===replace?{...e,role:''}:e)
    store(updated);reset()
    if(next.role)select(next)
    else if(updated.some(e=>e.role))select(updated.find(e=>e.role))
    else{pick('');setType('rows')}
  }
  const add=parts=>{
    if(!parts.length)throw Error('未读取到工作表。')
    const fresh=analyzeSheets(parts,entries)
    if(!fresh.length)throw Error('未读取到表头或明细，请检查文件是否为空。')
    const priority=fresh.find(e=>e.role==='rows')||fresh.find(e=>e.role)
    reset()
    store(prev=>[...prev,...fresh])
    if(priority)select(priority)
    else setError('新表尚未选用。请展开「管理来源」，指定用途后再导入。')
    setPaste(false);setSource('')
  }
  const upload=async files=>{
    if(!files.length||busy)return
    setError('');setBusy(true)
    try{
      if(files.length>6)throw Error('一次最多添加 6 个文件。')
      const result=[]
      for(const file of files)result.push(...await readLocalFile(file,{simpleFormulas:true}))
      add(result)
    }catch(e){setError(e.message)}finally{setBusy(false);if(input.current)input.current.value=''}
  }
  async function loadPractice(){
    if(busy||!practice)return
    setError('');setBusy(true)
    try{
      const resp=await fetch(repair?sampleBook:quotePractice)
      if(!resp.ok)throw Error('练习表未能加载，请重试或重新启动报价卫士。')
      const bytes=await resp.arrayBuffer()
      const parts=(await readSheets(bytes,{simpleFormulas:repair})).map(s=>({...s,file:repair?'江畔书展 · 原表练习.xlsx':'江城创意节 · 报价练习.xlsx',bytes}))
      const matched=assignSources(parts)
      if(!matched.rows||!matched.points||!matched.prices)throw Error('练习表缺少核验资料。')
      practice.advance({parts})
    }catch(e){setError(e.message);practice.report(e.message)}
    finally{setBusy(false)}
  }
  const pasteNow=()=>{
    setError('')
    try{add([pastedSheet(source,'粘贴内容 '+(entries.length+1))])}catch(e){setError(e.message)}
  }
  const template=async()=>{
    setError('');setBusy(true)
    try{
      const t=demoProject()
      t.rows=t.rows.slice(0,1);t.points=t.points.slice(0,1);t.prices=t.prices.slice(0,1)
      await downloadWorkbook({...recalc(t),name:'物料报价示例',client:'',code:'',date:'',rate:company?.rate??6,expectedRate:company?.rate??6,inclusive:!!company?.inclusive},company,'template')
    }catch(e){setError(e.message)}finally{setBusy(false)}
  }
  const ready=!!data&&(!check||confirmed)&&(!repair||links.rows)&&(!links.rows||data.name.trim()!==''&&data.rate!==''&&data.expectedRate!==''&&[data.rate,data.expectedRate].every(v=>+v>=0&&+v<=100))
  const normalized=()=>({...data,rate:+data.rate,expectedRate:+data.expectedRate,name:data.name.trim()})
  const commit=async()=>{
    if(!ready||busy)return
    setBusy(true)
    try{
      await onImport(links.rows?normalized():parsed)
      onClose()
    }catch(e){review(null);setError(e.message)}finally{setBusy(false)}
  }
  const submit=()=>{
    if(!ready||busy)return
    if(!repair){commit();return}
    if(practice)practice.advance({binding:links.rows,repairProject:normalized()})
    else review({p:normalized(),original:writable})
  }
  if(preview)return preview.original?
    <RepairPreview project={preview.p} binding={links.rows} onBack={()=>review(null)} close={onClose} onStandard={()=>{review(null);mode(false)}}/>:
    <StandardRepair project={preview.p} company={company} back={()=>review(null)} close={onClose} work={commit}/>
  return <Overlay title={repair?'Excel 智能识别与原表整改':practice?'导入报价':'AI 智能导入'} subtitle={repair?'识别报价并核对修改位置，确认后下载新副本。':practice?'识别报价单、点位清单与价格表，可分开添加。':'在本机识别表头、匹配字段，支持同一张表内的多个报价区域。'} icon={FileSpreadsheet} onClose={onClose}
    footer={<>
      {check&&entries.length>0&&active.length>0?<label className="sm-check">
        <input type="checkbox" checked={confirmed} onChange={e=>confirm(e.target.checked)}/>
        {quotes.length?'我已核对区域、列和税率':'确认替换当前项目的核验资料'}
      </label>:<span className="qs-private"><LockKeyhole size={14}/>仅在本机解析 · 不修改原文件</span>}
      <button type="button" className="qs-action" onClick={onClose}>取消</button>
      {!practice&&!repair&&links.rows&&<button type="button" className="qs-action sm-preview" disabled={!ready||busy} onClick={()=>review({p:normalized(),original:false})}>预览整改</button>}
      <button data-coach="verify" type="button" className="qs-action qs-primary" disabled={!ready||busy} onClick={submit}>
        {repair?'预览整改':active.length&&!links.rows?'更新当前项目':'导入并核验'} <ArrowRight size={16}/>
      </button>
    </>}>
    {practice?<div className="practice-file">
      <FileSpreadsheet size={23}/><div><b>{repair?'江畔书展 · 原表练习.xlsx':'江城创意节 · 报价练习.xlsx'}</b><small>{entries.length?'已识别报价单、点位清单和价格表':'内置练习表 · 3 张工作表 · 无需选择文件'}</small></div>
      {!entries.length?<button data-coach="load" type="button" className="qs-action qs-primary" disabled={busy} onClick={loadPractice}>{busy?'正在加载…':'载入练习表'}</button>:<Check/>}
    </div>:<><div className="qs-addbar">
      <div className="qs-switch">
        <button type="button" aria-pressed={!paste&&!repair} onClick={()=>{mode(false);setPaste(false);setError('')}}><Sparkles size={16}/>智能识别</button>
        <button type="button" aria-pressed={paste} onClick={()=>{mode(false);setPaste(true);setError('')}}><ClipboardPaste size={16}/>粘贴表格</button>
        <button type="button" aria-pressed={repair} onClick={()=>{mode(true);setPaste(false);setError('')}}><FileSpreadsheet size={16}/>原表整改</button>
      </div>
      {repair?<a href={sampleBook} className="original-link" download="07-复杂表头-原表整改演示.xlsx"><Download size={15}/>下载整改样例</a>:<button type="button" className="qs-link" disabled={busy} onClick={template}><Download size={15}/>下载三表模板</button>}
    </div>
    <input ref={input} type="file" accept=".xlsx,.xls,.csv" multiple hidden onChange={e=>upload([...e.target.files])}/>
    {paste?<div className="qs-paste">
      <textarea value={source} onChange={e=>setSource(e.target.value)} aria-label="粘贴表格" placeholder={'从 Excel 复制表头和明细，每次一张表。例如：\n点位\t物料名称\t数量\t单位\t单价\n舞台\t易拉宝\t2\t个\t80'}/>
      <button type="button" className="qs-action" onClick={pasteNow} disabled={!source.trim()}>识别表格</button>
    </div>:<button type="button" className={'qs-drop'+(drag?' qs-drag':'')+(entries.length?' qs-slim':'')}
      disabled={busy} onClick={()=>input.current.click()}
      onDragOver={e=>{e.preventDefault();setDrag(true)}} onDragLeave={()=>setDrag(false)}
      onDrop={e=>{e.preventDefault();setDrag(false);upload([...e.dataTransfer.files])}}>
      <FileUp size={entries.length?20:32}/>
      <strong>{busy?'处理中…':entries.length?'继续添加文件':'拖入 Excel 或 CSV，或点击选择文件'}</strong>
      <span>支持 .xlsx、.xls、.csv · 可多选 · 每个文件不超过 5 MB</span>
    </button>}
    {!entries.length&&!paste&&!repair&&<button type="button" className="sm-try" disabled={busy} onClick={()=>{try{add([example()])}catch(e){setError(e.message)}}}>
      <Sparkles size={16}/><b>试用双区报价</b><span>体验不同表头的自动匹配，无需上传文件</span><ArrowRight size={15}/>
    </button>}
    </>}
    {error&&<Note bad>{error}</Note>}
    {repair&&<p className="original-hint">{entries.length&&!writable?'当前来源不适合原表写回。可在预览后导出标准 .xlsx，不覆盖原文件。':'单个 .xlsx 报价表可保留原格式。.xls、CSV 和多区域明细会转为标准 Excel 副本。'}</p>}
    {!entries.length?<div className="qs-guide">
      {Object.entries(groups).map(([key,g],i)=><div key={key}><b>0{i+1}</b><strong>{g.name}</strong>
        <p>{['至少包含物料、数量和单价。支持以米、厘米或毫米填写尺寸。','按点位核对物料与数量。可选，缺少时不检查漏项。','包含物料、单位与参考价。可选，缺少时不核验单价。'][i]}</p></div>)}
    </div>:<>
      {!practice&&<Sources inspect={inspect} entries={entries} selected={selected} select={select} change={change} rateWarning={rateWarning}/>}
      <div className="qs-tabs">
        {Object.entries(groups).map(([k,g])=><button type="button" key={k} aria-pressed={type===k} onClick={()=>{setType(k);pick('')}}>
          {g.name}{links[k]&&<Check size={15}/>}
        </button>)}
        <button type="button" className="qs-clear" disabled={busy} onClick={()=>{store([]);reset();setType('rows');pick('')}}>清空重选</button>
      </div>
      <SourceMap {...{inspection,type,entries,selected,select,change,practice}}/>
      {validation?<Note bad>{validation}</Note>:data&&(links.rows?
        <div className="qs-confirm">
          <p>{repair&&writable?'原表副本 · '+links.rows.sheet.name:'新建独立项目'} · {data.rows.length} 条明细 · {data.points.length} 条点位 · {data.prices.length} 条价格</p>
          <div className="qs-options">
            <label>项目名称<input value={data.name} onChange={e=>setOptions({...options,name:e.target.value})}/></label>
            <label>计价口径<select value={data.inclusive?'in':'ex'} onChange={e=>updateOptions({inclusive:e.target.value==='in'})}>
              <option value="ex">未税单价</option><option value="in">含税单价</option>
            </select></label>
            <label className={rateWarning?'sm-field':''}>原税率 (%)<input type="number" step="any" min="0" max="100" value={data.rate} onChange={e=>updateOptions({rate:e.target.value})}/></label>
            <label>约定税率 (%)<input type="number" step="any" min="0" max="100" value={data.expectedRate} onChange={e=>updateOptions({expectedRate:e.target.value})}/></label>
          </div>
          {references.length>0&&<label className="sm-ref">
            <input type="checkbox" checked={pricing} onChange={ev=>{setPricing(ev.target.checked);confirm(false)}}/>
            <span><strong>使用企业参考价</strong>　匹配到 {references.length} 种同名、同单位物料
              <small>仅用于核对，不覆盖原报价。请确认物料库已更新，且含税口径一致。</small></span>
          </label>}
          {!practice&&(!data.points.length||!data.prices.length)&&<p className="sm-absent">{[!data.points.length?'未导入点位清单，暂不核验漏项':'',!data.prices.length?'未导入价格表，暂不比对参考单价':''].filter(Boolean).join('；')}。</p>}
          <p className="qs-hint">请核对税率与计价单位。未匹配单位时，有长宽按平方米、仅有长按米、其他按个计；留空金额自动核算。</p>
        </div>:<Note>仅替换当前项目「{project.name}」的{active.map(k=>groups[k].name+'（'+parsed[k].length+' 条）').join('、')}，原报价明细保留。</Note>)}
    </>}
  </Overlay>
}

export function PreviewDialog({project:p,company:c={},onClose,onDownloaded}){
  const a=useMemo(()=>audit(p),[p]),block=clientStatus(p,a)
  const logo=useMemo(()=>companyLogo(c.logo),[c.logo])
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[ok,setOk]=useState(false)
  const warnings=a.issues.filter(i=>i.severity!=='error').length
  const confirm=warnings>0||a.unchecked?.length>0
  const stop=!!block||busy||confirm&&!ok
  async function save(){
    if(stop)return
    setBusy(true);setError('')
    try{await downloadWorkbook(p,c,'client');onDownloaded?.()}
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
      <button data-coach="export" type="button" disabled={stop} className="qs-action qs-primary" onClick={save}><Download size={16}/>{busy?'导出中…':'导出客户版 Excel'}</button></>}>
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
