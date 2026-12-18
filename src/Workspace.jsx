import React,{useMemo,useState,useEffect,useRef} from 'react'
import {FileSpreadsheet,ArrowUpRight,NotebookText,ArrowRight,CheckCheck,CloudCheck,PanelRight,SlidersHorizontal,ListFilter,Calculator,ArrowDownRight,Trash2,CornerUpLeft,CheckCircle2,AlertTriangle,CircleAlert,ShieldCheck,ClipboardList,ChevronRight,ChevronLeft,ArrowDownToLine,ChevronDown,FileUp,Eye,ArrowUpFromLine,Plus,X,Edit3,Settings2,Grid2X2,Sparkles,History,Undo2,FileText,BookOpenCheck,Search,Rows3,ScanLine,FilePenLine,Pencil,ChevronsUpDown,CircleCheck,Shield,SquarePen,FileDown,RefreshCw,WandSparkles,LockKeyhole,MapPin,Clock3,Tag,CalendarDays} from 'lucide-react'
import {LiveSidebar,ModelTip} from './Live'
import {money,audit,fixIssue,recalc} from './engine'
import {Drop,has,yuan,signed,uid,forecast} from './shared'
const qtyText=n=>has(n)?Number(Number(n).toFixed(5)).toLocaleString('en-US',{maximumFractionDigits:5}):'—'
function Wave(){
 return <svg className="waves" viewBox="0 0 620 140" preserveAspectRatio="none" aria-hidden="true">
 <defs><linearGradient id="wave"><stop stopColor="#5bf1cd" stopOpacity="0"/><stop offset=".45" stopColor="#51d9b4" stopOpacity=".37"/><stop offset="1" stopColor="#9cf5c1" stopOpacity=".62"/></linearGradient></defs>
 {Array.from({length:38},(_,i)=><path key={i} d={'M0 '+(145+i*1.65)+' C 210 '+(159-i*2.3)+' 284 '+(-80+i*6)+' 430 '+(53+i*2.35)+' S 590 '+(44-i*2.4)+' 667 '+(-20+i*1.4)} stroke="url(#wave)" strokeWidth=".96" fill="none"/>)}
 {Array.from({length:14},(_,i)=><path key={i} d={'M80 '+(164+i*3)+' Q 231 '+(43-i*2)+' 390 '+(100+i*3)+' T 667 '+(27-i*5)} stroke="url(#wave)" opacity=".6" fill="none"/>)}
 </svg>
}
function Summary({a,f,review,count,original}){
 const d=Math.round((f.a.total-a.total)*100)/100
 return <div className="hero"><Wave/><div className="hero-main"><div className="metric"><div>{a.complete?'当前含税金额':'暂计含税金额'}<span className="currency">CNY</span></div><strong><em>¥</em>{money(a.total)}</strong></div>
 <div className="metric"><div>{count?'建议修订后':'核算后金额'}</div><strong><em>¥</em>{money(f.a.total)}</strong></div>
 <div className="metric"><div>预计差额</div><strong className="delta">{d<0?<ArrowDownRight/>:d>0?<ArrowUpRight/>:null}{signed(d)}</strong></div>
 <div className="hero-end">{f.count>0?<button data-coach="batch" className="btn bright" onClick={review}><CheckCheck/>批量修订 {f.count} 项</button>:<span className="hero-label"><ShieldCheck/>{count?'待人工核对':a.unchecked.length?'部分未核验':'核验通过'}</span>}</div>
 </div></div>
}
const tabNames={rows:'报价明细',points:'点位清单',prices:'项目价格表'}
function status(x){return x.severity==='warn'?'warn':'bad'}
function Badge({x,more=0,click}){
 const Sym=x?.severity==='warn'?AlertTriangle:x?CircleAlert:CircleCheck
 const C=click?'button':'span'
 return <C data-coach={click&&x?.field==='missing'?'missing':undefined} className={'pill '+(x?status(x):'ok')} onClick={click}><Sym/>{x?x.label:'通过'}{more>0?' +'+more:''}</C>
}
function ReadValue({v}){return <strong className={String(v).length>10?'long':''}>{v}</strong>}
function Inspector({p,a,issue,choose,open,commit,edit,close,f,models,judge}){
 const idx=a.issues.indexOf(issue),n=a.issues.length
 const row=p.rows.find(r=>r.id===issue?.rowId),point=p.points.find(r=>r.id===issue?.pointId)
 const go=step=>choose(a.issues[(idx+step+n)%n])
 const next=issue?.fixable?fixIssue(p,issue):null
 const delta=next?Math.round(100*(audit(next).total-a.total))/100:0
 const detail=issue?.field==='missing'?'点位清单':issue?.field==='price'?'项目价格表':issue?.field==='qty'||issue?.field==='place'?'点位清单':'核算依据'
 const locate=row?(row.source||'明细第 '+(p.rows.indexOf(row)+1)+' 行')+'  /  '+(row.place||row.name):point?'点位清单  /  '+point.place:'报价单  /  汇总区'
 const manual=()=>row?edit(row,'rows'):point&&issue.field==='missing'?edit(null,'rows',point):point?edit(point,'points'):issue.field==='rows'?edit(null,'rows'):open('project')
 return <><div className="ins-head spread"><div className="row"><Sparkles className="teal" size={19}/><h2>AI 助手</h2><span className="live-status">实时核验</span></div>
 {n>0&&<div className="row pager"><span>{idx+1} / {n}</span><button className="icon" disabled={n<2} aria-label="上一条" onClick={()=>go(-1)}><ChevronLeft/></button><button className="icon" disabled={n<2} aria-label="下一条" onClick={()=>go(1)}><ChevronRight/></button></div>}
 <button className="icon mobile" aria-label="收起详情" onClick={close}><X/></button></div>
 <LiveSidebar {...{a,p,f,issue,choose}}/>
 {issue?<div className="ins-body">
 <div className="row issue-top"><Badge x={issue}/><span>{locate}</span></div>
 <h3>{issue.title}</h3>
 <div className="compare"><div className="spread nowrap"><div><small>当前值</small><ReadValue v={issue.before}/></div><ArrowRight/><div><small>建议值</small><ReadValue v={issue.after}/></div></div>
 {next&&<div className="spread cost"><span>含税影响</span><b>{signed(delta)}</b></div>}</div>
 <div className="basis"><div className="row"><BookOpenCheck size={16}/>{detail}</div><p>{issue.detail}</p></div>
 {next?<button data-coach={issue.field==='missing'?'add':undefined} className="btn primary fill" onClick={()=>commit(next,issue.title)}><CheckCheck/>{issue.field==='missing'?'补入缺失物料':issue.field==='upper'?'同步大写金额':('采纳修订 · '+issue.after)}</button>:<button className="btn primary fill" onClick={manual}><Pencil/>手动处理</button>}
 <ModelTip {...{a,issue,models,open,judge}}/>
 <div className="spread ins-foot">{issue.field==='price'&&issue.severity==='warn'?<button className="text-btn" onClick={()=>open('keep',{issue})}>保留议定单价</button>:<button className="text-btn" onClick={manual}><FilePenLine/>编辑原值</button>}<button className="text-btn" onClick={()=>open('assist')}><Sparkles/>模型对照</button></div>
 </div>:<div className="success"><ShieldCheck/><h3>{a.unchecked.length?'当前未发现异常':'已完成核验'}</h3><p>{a.unchecked.length?a.unchecked.join('，')+'。请补充资料。':'金额、税额和大写已核对，点位与参考价格无待处理项。'}</p><ModelTip {...{a,issue,models,open,judge}}/><button className="btn primary fill" onClick={()=>open('preview')}><Eye/>客户预览</button><button className="text-btn" onClick={()=>open('history')}><History/>查看修订记录</button></div>}
 </>
}
function ExtraTable({p,kind,edit,open,sync}){
 const points=kind==='points'
 return <div className="card ref-table">
 <div className="spread strip"><div><h2>{tabNames[kind]} · {p[kind].length}</h2><p>{points?'按点位、物料名称和规格独立核对数量。':'仅用于本项目。更新企业物料库后可手动同步。'}</p></div>
 <div className="row">{!points&&<button className="btn" onClick={sync}><RefreshCw/>同步企业价格</button>}<button className="btn" onClick={()=>open('import')}><FileUp/>导入</button><button className="btn primary" onClick={()=>edit(null,kind)}><Plus/>新增{points?'点位物料':'价格'}</button></div></div>
 <div className="table-wrap"><table className="grid"><thead><tr><th>序号</th>{points&&<th>点位</th>}<th>物料名称</th>{points&&<th>长 × 宽 (m)</th>}<th>计价单位</th><th className="num">{points?'需求数量':'参考单价 (元)'}</th><th className="num">操作</th></tr></thead>
 <tbody>{p[kind].map((x,i)=><tr key={x.id} onClick={()=>edit(x,kind)}><td>{i+1}</td>{points&&<td>{x.place}</td>}<td><b>{x.name}</b></td>{points&&<td>{[x.length,x.width].filter(has).join(' × ')||'—'}</td>}<td>{x.unit}</td><td className="num">{points?x.qty:money(x.price)}</td><td className="num"><button className="text-btn">编辑</button></td></tr>)}</tbody></table></div>
 {!p[kind].length&&<div className="empty">暂无记录，添加数据后将自动核验。</div>}</div>
}
export default function Workspace({entry:en,commit,open,edit,undo,confirm,sync,download,notify,models,judge,practice}){
 const p=en.p
 const [tab,tabTo]=useState('rows'),[only,filter]=useState(false),[id,set]=useState(null),[isMobile,mob]=useState(false),[q,search]=useState(''),[find,bar]=useState(false)
 const a=useMemo(()=>audit(p),[p]),f=useMemo(()=>forecast(p,a),[p]),issues=a.issues
 const mobile=practice?practice.step==='add':isMobile
 const issue=(practice?.step==='add'?issues.find(x=>x.field==='missing'):issues.find(x=>x.id===id))||issues[0],n=issues.length
 const pick=(x,focus=true)=>{if(practice){if(practice.step==='missing'&&x?.field==='missing')practice.advance();return}set(x?.id);if(window.innerWidth<=940&&focus)mob(true)}
 const choose=x=>{tabTo('rows');pick(x);if(!x?.rowId) return;search('');requestAnimationFrame(()=>{const e=document.querySelector('.bill-table tr.selected');if(!e)return;const b=e.getBoundingClientRect();if(b.top<90||b.bottom>window.innerHeight-45)e.scrollIntoView({block:'nearest',behavior:'smooth'})})}
 const map=useMemo(()=>{const m=new Map();for(const i of issues){if(!m.has(i.rowId))m.set(i.rowId,[]);m.get(i.rowId).push(i)}return m},[issues])
 const missing=issues.filter(x=>x.field==='missing'),byPoint=new Map(p.points.map(x=>[x.id,x]))
 const agg=issues.filter(x=>!x.rowId&&x.field!=='missing')
 useEffect(()=>{if(!n){mob(false);filter(false)}},[n])
 const allRows=[...p.rows.map((r,i)=>({r,i,list:map.get(r.id)||[]})),...missing.map(x=>({r:byPoint.get(x.pointId)||{},i:-1,list:[x]}))]
 const rows=allRows.filter(({r,list})=>(!only||list.length)&&[r.name,r.place].join(' ').toLowerCase().includes(q.trim().toLowerCase()))
 const openRow=(r,i,x)=>i<0?pick(x):edit(r,'rows')
 const restore=()=>confirm('恢复原始版本','当前内容会替换为首次创建或导入时的版本。本次操作也可以撤销。',()=>commit(en.original,'恢复原始版本'))
 const inspectProps={p,a,f,issue,choose,open,commit,edit,models,judge,close:()=>mob(false)}
 const side=useRef(null)
 const showSide=()=>{if(innerWidth<=940){mob(true)}else{side.current?.scrollIntoView({behavior:'smooth',block:'nearest'});side.current?.querySelector('.quick-top button:last-child')?.focus({preventScroll:true})}}
 useEffect(()=>{if(side.current)side.current.scrollTop=0},[issue?.id,mobile])
 return <>
 <div className="workspace-head spread">
 <div><div className="row title-row"><h1>{p.name}</h1><button className="icon" aria-label="编辑项目与计税" title="编辑项目与计税" onClick={()=>open('project')}><Pencil/></button>{p.demo&&<span className="demo">示例项目</span>}</div>
 <div className="meta"><span><NotebookText/>{p.code}</span><span><CalendarDays/>{p.date}</span>{p.client&&<span>{p.client}</span>}</div></div>
 <div className="row main-actions"><button data-coach="repair" className="btn repair-entry" onClick={()=>open('repair')}><FileSpreadsheet/>原表整改</button><button data-coach="import" className="btn" onClick={()=>open('import')}><FileUp/>导入 Excel</button><button data-coach="preview" className="btn" onClick={()=>open('preview')}><Eye/>客户预览</button>
 <Drop primary label="导出报价" icon={ArrowDownToLine} items={[['客户版 Excel / PDF',FileText,()=>open('preview')],['内部核验工作簿',FileSpreadsheet,download],['修订记录',History,()=>open('history')]]}/></div>
 </div>
 <Summary a={a} count={n} f={f} review={()=>open('review',{f,a})}/>
 <div className="tabs-bar spread">
 <div className="tabs">{Object.entries(tabNames).map(([k,label])=><button key={k} className={tab===k?'active':''} onClick={()=>tabTo(k)}>{label}<span>{p[k].length}</span></button>)}</div>
 <div className="row tab-actions"><button className="line-btn" disabled={!en.history.length} onClick={undo}><Undo2/>撤销</button><button className="line-btn" onClick={()=>open('history')}><History/>修订记录</button><button className="line-btn teal" onClick={()=>open('assist')}><Sparkles/>多模型复核</button><button className="line-btn teal mobile-ai" onClick={showSide}><Sparkles/>AI 助手</button></div></div>
 {tab==='rows'&&a.unchecked.length>0&&<div className="notice"><AlertTriangle/> {a.unchecked.join('　·　')}　请补齐对照资料</div>}
 <div className="work-grid">
 {tab!=='rows'?<ExtraTable {...{p,edit,open,sync}} kind={tab}/>:
 <div className="card board"><div className="spread strip">
 <div className="row"><h2>物料清单</h2>{n>0?<button className="count" onClick={()=>{pick(issue);filter(!only)}}>{n} 项待核对</button>:<span className="pill ok">{a.unchecked.length?'暂无异常':'核验通过'}</span>}</div>
 <div className="row tools"><button data-coach="quick" className="line-btn fast" onClick={()=>open('quick')}><FilePenLine/>快速编辑</button><i/><button className="icon" title="搜索物料" aria-label="搜索物料" onClick={()=>{bar(!find);search('')}}><Search/></button><button aria-pressed={only} className={'line-btn '+(only?'teal':'')} onClick={()=>filter(!only)}><ListFilter/>{only?'显示全部':'只看异常'}</button><i/>
 <button className="line-btn teal" onClick={()=>edit(null,'rows')}><Plus/>新增物料</button></div></div>
 {find&&<div className="search-inline"><input autoFocus placeholder="输入物料或点位" value={q} onChange={e=>search(e.target.value)}/><button className="icon" onClick={()=>{bar(false);search('')}}><X/></button></div>}
 <div className="table-wrap"><table className="grid bill-table"><thead><tr><th className="serial">#</th><th>物料 / 点位</th><th className="spec">规格 (m)</th><th className="num">计价量</th><th className="num unitcost">单价 (元)</th><th className="num">金额 (元)</th><th className="center">核验状态</th><th className="op"></th></tr></thead><tbody>
 {rows.map(({r,i,list})=>{
 const x=list[0],miss=i<0,selected=issue&&list.includes(issue),line=a.lines[i]
 const cl=(...types)=>{const match=list.find(v=>types.includes(v.field));return match?status(match)+'-value':''}
 
 const amount=has(r.amount)?money(r.amount):line?.valid?money(line.amount):'—'
 return <tr key={miss?'miss'+r.id:r.id} className={(selected?'selected ':'')+(miss?'miss':'')} onClick={()=>x?pick(x):openRow(r,i,x)}>
 <td className="serial">{miss?'–':String(i+1).padStart(2,'0')}</td>
 <td><button className="material" title={miss?'查看漏项':'编辑明细'} onClick={e=>{e.stopPropagation();openRow(r,i,x)}}>{r.name||'未命名物料'}</button><span className="point">{r.place||'未填点位'}{r.agreement?.reason&&!list.some(v=>v.field==='price')?' · 议价':''}</span></td>
 <td className={'spec '+cl('length','width')}>{[r.length,r.width].filter(has).join(' × ')||'—'}{has(r.length)&&Number(r.qty)>1?<small> × {r.qty}件</small>:null}</td>
 <td className={'num '+cl('qty','unit')}>{miss?'—':(line.quantity?qtyText(line.quantity)+' '+r.unit:'—')}</td>
 <td className={'num unitcost '+cl('price')}>{miss?'—':/^\d+\.\d{3,}$/.test(String(r.price))?r.price:money(r.price)}</td>
 <td className={'num amount '+cl('amount','missing')}>{amount}</td>
 <td className="center">{x?<Badge x={selected?issue:x} more={list.length-1} click={e=>{e.stopPropagation();pick(selected?list[(list.indexOf(issue)+1)%list.length]:x)}}/>:a.unchecked.length?<span className="pill neutral">已核算</span>:<Badge/>}</td>
 <td className="op"><button className="icon" aria-label={miss?'查看漏报':'编辑'+r.name} onClick={e=>{e.stopPropagation();openRow(r,i,x)}}>{miss?<ChevronRight/>:<SquarePen/>}</button></td>
 </tr>})}
 </tbody></table></div>
 {!rows.length&&<div className="empty">{!p.rows.length?'点击新增物料，或用一句话快速起草报价。':'没有符合条件的明细。'}</div>}
 {agg.map(x=><button className={'summary-issue '+(x===issue?'selected':'')} key={x.id} onClick={()=>pick(x)}><CircleAlert/>{x.field==='upper'?<><span>金额大写</span><b>{x.before}</b></>:<b>{x.title}</b>}<span className="pill bad">{x.label}</span></button>)}
 {!agg.some(x=>x.field==='upper')&&<div className="summary-normal"><span>金额大写</span> {a.upper}</div>}
 <div className="spread totals"><button className="line-btn" onClick={()=>open('project')} title="编辑原单汇总、税率和大写"><Settings2/>税率 {p.rate}%{p.inclusive?' · 含税':''}</button>
 <div className="row"><span>未税 {yuan(a.net)}</span><span>税额 {yuan(a.tax)}</span><strong>{a.complete?'价税合计':'暂计'}　{yuan(a.total)}</strong></div></div></div>}
 <aside ref={side} aria-label="AI 助手" className={'card inspect '+(mobile?'pop':'')}><Inspector {...inspectProps}/></aside>
 {mobile&&<button className="mask mobile" aria-label="关闭详情" onClick={()=>mob(false)}/>}
 </div>
 {tab==='rows'&&<div className="spread bottom-bar"><div className="row"><button className="line-btn" onClick={()=>open('draft')}><WandSparkles/>一句话起草</button><button className="line-btn" onClick={()=>open('project')}><Settings2/>原单汇总与税率</button><button className="line-btn" onClick={restore}><CornerUpLeft/>恢复原始版本</button></div><span><LockKeyhole/>{judge?'体验副本 · 刷新即重置':'数据仅保存在本机'}</span></div>}
 </>
}
