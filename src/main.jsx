import React,{useEffect,useState,useRef} from 'react'
import {createRoot} from 'react-dom/client'
import {PanelsTopLeft,FolderOpen,Boxes,Building2,ShieldCheck,AlertTriangle,CloudCheck,Database,ChevronDown,LifeBuoy,Menu,Check,CheckCircle,Settings2,CircleHelp,LoaderCircle,RotateCw} from 'lucide-react'
import {api,Modal,Confirm,forecast,initial,stamp,uid,entry,baseline,blankRow,downloadJSON} from './shared'
import {ProjectForm,Editor,HistoryDialog,ReviewAll,KeepForm} from './editors'
import Workspace from './Workspace'
import {Projects,Catalog,Admin} from './Admin'
import {ModelAssist} from './Models'
import {ImportDialog,PreviewDialog} from './SheetUI'
import {downloadInternal} from './sheets'
import {Draft} from './Draft'
import {QuickEdit} from './QuickEdit'
import './theme.css'
import './live.css'
import './theme-dark.css'
import {Welcome,Practice,guideURL,isFirstVisit,rememberVisit} from './Practice.jsx'
function sample(clean=false){
 const data=initial(),base=data.projects[0].p
 const p={...(clean?forecast(base).result:base),id:'trial-'+uid()}
 return {...data,active:p.id,projects:[entry(p)]}
}
const smartURL=()=>location.hash==='#smart'
const judgeURL=()=>location.hash==='#judge'||smartURL()||!!guideURL()
const pages=[['work','核验工作台',PanelsTopLeft],['projects','项目管理',FolderOpen],['library','物料库',Boxes],['admin','企业后台',Building2]]
function App({boot}){
 const [theme,setTheme]=useState(()=>document.documentElement.dataset.theme==='dark'?'dark':'light')
 const toggleTheme=()=>{const n=theme==='dark'?'light':'dark';document.documentElement.dataset.theme=n;try{localStorage.setItem('quoteguard-theme',n)}catch{};setTheme(n)}
 const [lesson,teach]=useState(guideURL)
 const [intro,welcome]=useState(()=>!guideURL()&&!smartURL()&&isFirstVisit())
 const [trial,setTrial]=useState(()=>judgeURL()?sample():null)
 const [work,write]=useState(()=>boot.data||initial()),[models,setModels]=useState(boot.models),[page,setPage]=useState('work'),[section,change]=useState('company')
 const [status,setStatus]=useState('已保存至本机'),[error,err]=useState(''),[dialog,modal]=useState(()=>smartURL()?{type:'import'}:null),[toast,note]=useState('')
 const timer=useRef(),version=useRef(boot.version),latest=useRef(null),writing=useRef(false)
 const data=trial||work
 const active=data.projects.find(x=>x.p.id===data.active)||data.projects[0],p=active.p,company=data.company
 const notify=t=>{note(t);clearTimeout(timer.current);timer.current=setTimeout(()=>note(''),2850)}
 function dismissIntro(){rememberVisit();welcome(false)}
 function begin(path='quote'){
   dismissIntro();modal(null);note('');teach(path);window.scrollTo(0,0)
 }
 function leave(){
   if(guideURL())window.history.replaceState(null,'',location.pathname+location.search+'#judge')
   dismissIntro();teach(null);window.scrollTo(0,0)
 }
 const close=()=>modal(null),open=(type,props={})=>type==='tour'?begin():modal({type,...props})
 const confirm=(title,body,action,label,danger)=>open('confirm',{title,body,action,label,danger})
 async function persist(){
  if(writing.current)return
  writing.current=true;setStatus('保存中…');err('')
  try{
   while(latest.current){
    const sending=latest.current
    const res=await api('state',{method:'PUT',body:JSON.stringify({version:version.current,data:sending})})
    version.current=res.version
    if(latest.current===sending)latest.current=null
   }
   setStatus('已保存至本机')
  }catch(e){err(e.status?e.message:'本机服务未连接，修改尚未写入，请重新启动服务。');setStatus('未保存')}
  finally{writing.current=false}
 }
 function update(next){if(trial){setTrial(next);return}write(next);latest.current=next;persist()}
 useEffect(()=>{const exit=e=>{if(latest.current){e.preventDefault();e.returnValue=''}};window.addEventListener('beforeunload',exit);return()=>window.removeEventListener('beforeunload',exit)},[])
 function demoMode(mode){
   const exit=mode==='exit'
   window.history.replaceState(null,'',location.pathname+location.search+(exit?'':'#judge'))
   if(exit&&boot.judge){location.reload();return}
   setTrial(exit?null:sample(mode==='clean'));setPage('work');close();note('');window.scrollTo(0,0)
 }
 useEffect(()=>{
   const follow=()=>{
     if(smartURL()){teach(null);welcome(false);if(!trial)setTrial(sample());setPage('work');modal({type:'import'});return}
     const route=guideURL()
     if(route){if(!trial)setTrial(sample());setPage('work');begin(route);return}
     teach(null);welcome(false);demoMode(judgeURL()?'errors':'exit')
   }
   window.addEventListener('hashchange',follow)
   return ()=>window.removeEventListener('hashchange',follow)
 },[trial])
 function nav(to,sub='company'){if(trial&&to!=='work'){notify('请先退出体验，再进入企业后台');return}close();setPage(to);change(sub);window.scrollTo(0,0)}
 const replace=v=>{update(v);nav('work');notify('已恢复备份')}
 const start=id=>{if(data.active!==id)update({...data,active:id});nav('work')}
 const add=x=>{if(data.projects.some(e=>e.p.id===x.id))x={...x,id:uid()};update({...data,active:x.id,projects:[entry(x),...data.projects]});nav('work')}
 const duplicate=(x,demo=false)=>add({...x,id:uid(),name:demo?x.name:x.name+' · 副本',code:x.code+'-'+uid().slice(0,4).toUpperCase(),demo})
 const remove=x=>confirm('删除项目','将永久移除“'+x.name+'”及修订记录。建议先在企业后台备份。',()=>{
   const list=data.projects.filter(e=>e.p.id!==x.id)
   if(!list.length)list.push(entry(baseline()))
   update({...data,projects:list,active:x.id===data.active?list[0].p.id:data.active});notify('项目已移除')
 },'删除项目',true)
 const setEntry=(x,history)=>{const item={...active,p:x,history,at:stamp()};update({...data,projects:[item,...data.projects.filter(e=>e.p.id!==p.id)]});close()}
 const commit=(x,reason)=>{
   const history=[{reason,at:stamp(),before:p},...active.history].slice(0,Math.max(2,Math.min(12,Math.floor(5000/(p.rows.length+p.prices.length+p.points.length+1)))))
   setEntry(x,history);notify((trial?'体验副本 · ':'已保存 · ')+reason)
 }
 const undo=()=>{if(!active.history.length)return;setEntry(active.history[0].before,active.history.slice(1));notify('已撤销上一步')}
 const edit=(item,kind,point)=>open('editor',{item,kind,point})
 const saveItem=(value,kind)=>{
   const catalog=kind==='catalog',rows=catalog?data.catalog:p[kind],item=dialog.item,updating=!!item
   if(value&&['catalog','prices'].includes(kind)&&rows.some(x=>x.id!==value.id&&x.name===value.name&&x.unit===value.unit)){notify('相同名称与单位已存在，请编辑已有条目。');return}
   const list=value?updating?rows.map(r=>r.id===item.id?value:r):[...rows,value]:rows.filter(r=>r.id!==item.id)
   if(catalog){update({...data,catalog:list});close();notify('已更新企业物料库')}
   else commit({...p,[kind]:list},(value?(updating?'修改':'新增'):'移除')+(value||item).name)
 }
 const collect=()=>confirm('合并到企业物料库','将当前项目“'+p.name+'”的 '+p.prices.length+' 条参考价格合并到物料库。同名、同单位的企业价格将被覆盖。',()=>{
   const m=new Map([...data.catalog,...p.prices].map(r=>[JSON.stringify([r.name,r.unit]),r]))
   update({...data,catalog:[...m.values()].map(x=>({...x,id:uid()}))});notify('价格已合并')
 })
 const sync=()=>confirm('同步企业价格','用企业物料库中的 '+data.catalog.length+' 条记录替换项目参考价，保留原报价行单价并重新核对。',()=>commit({...p,prices:structuredClone(data.catalog)},'同步企业价格'))
 const download=async()=>{try{await downloadInternal(p,company);notify('已生成内部核验工作簿')}catch(e){notify(e.message)}}
 const props={project:p,company,onClose:close},d=dialog||{},is=t=>d.type===t
 if(lesson)return <Practice key={lesson} path={lesson} onSwitch={begin} leave={leave}/>
 return <>
 <header className="app-head"><div className="shell header-inner">
 <button className="logo" onClick={()=>nav('work')}><img src="/mark.svg" alt=""/>报价卫士</button>
 {trial?<div className="judge-nav">
 <span><ShieldCheck size={16}/>评委体验 <small>仅修改副本</small></span>
 <button title="重置为内含 5 处错漏的样例" onClick={()=>demoMode('errors')}><RotateCw size={15}/>5 处错漏</button>
 <button title="重置为已全部核准的样例" onClick={()=>demoMode('clean')}><CheckCircle size={15}/>干净样例</button>
 <button className="judge-guide" onClick={()=>begin()}><LifeBuoy size={15}/>新手引导</button>
 <button onClick={()=>demoMode('exit')}>退出体验</button>
 </div>:<><nav>{pages.map(([k,t,I])=><button className={page===k?'active':''} key={k} onClick={()=>nav(k)}><I/>{t}</button>)}</nav>
 <div className="head-right">{page==='work'&&<button className="guide-entry" onClick={()=>begin()}><LifeBuoy size={15}/>新手引导</button>}<button className="enter-judge" onClick={()=>demoMode('errors')}><PanelsTopLeft size={15}/>评委体验</button><div className={'local-status '+(error?'red':'')}>{error?<AlertTriangle/>:<ShieldCheck/>}{status}</div><button className="theme-toggle" title="切换浅色/深色主题" aria-label="切换浅色/深色主题" onClick={toggleTheme}>{theme==='dark'?'浅色':'深色'}</button><button className="icon" aria-label="使用指南" title="使用指南" onClick={()=>nav('admin','help')}><CircleHelp/></button><button className="company-btn" onClick={()=>nav('admin')}><span>{company.name.slice(0,1)||'企'}</span><b>{company.name}</b><ChevronDown/></button></div></>}
 </div></header>
 <main className="shell">
 {error&&!trial&&<div className="notice wrap"><AlertTriangle/>{error}<button className="btn sm" onClick={persist}>重试保存</button><button className="btn sm" onClick={()=>downloadJSON({type:'QuoteGuard/1',v:data},'报价卫士-未保存备份')}>下载当前备份</button></div>}
 {page==='work'&&<Workspace key={p.id} {...{entry:active,commit,open,edit,undo,confirm,sync,download,notify,models,judge:!!trial}}/>}
 {page==='projects'&&<Projects {...{data,start,open,duplicate,remove}}/>}
 {page==='library'&&<Catalog {...{data,edit,collect}}/>}
 {page==='admin'&&<Admin {...{data,update,notify,replace,confirm,models,setModels,section,change}}/>}
 </main>
 {intro&&<Welcome begin={begin} skip={dismissIntro} onUpload={!trial?()=>{dismissIntro();open('import')}:null}/>}
 {is('confirm')&&<Confirm {...d} close={close}/>}
 {(is('new')||is('project'))&&<ProjectForm p={is('new')?null:p} company={company} catalog={data.catalog} close={close} save={x=>is('new')?add(x):commit(x,'修改项目资料与汇总')}/>}
 {is('editor')&&<Editor {...d} seed={d.point} p={d.kind==='catalog'?{...p,prices:data.catalog}:p} close={close} save={value=>saveItem(value,d.kind)} remove={()=>confirm('确认移除','确定移除“'+d.item.name+'”？',()=>saveItem(null,d.kind),'移除',true)}/>}
 {is('keep')&&<KeepForm close={close} issue={d.issue} save={reason=>commit({...p,rows:p.rows.map(r=>r.id===d.issue.rowId?{...r,agreement:{name:r.name,unit:r.unit,price:r.price,reason,reference:d.issue.after}}:r)},'保留议价 · '+reason)}/>}
 {(is('import')||is('repair'))&&<ImportDialog key={trial?'trial':'work'} original={is('repair')} catalog={trial?null:data.catalog} {...props} onImport={x=>{if(x.id===p.id)commit(x,'导入核验资料');else add(x)}}/>}
 {is('preview')&&<PreviewDialog {...props}/>}
 {is('history')&&<HistoryDialog entry={active} close={close} restore={x=>{commit(x,'还原历史版本');nav('work')}}/>}
 {is('quick')&&<QuickEdit models={models} project={p} close={close} save={x=>commit(x,'快速编辑报价')}/>}
 {is('draft')&&<Draft project={p} close={close} onAdd={rows=>commit({...p,rows:[...p.rows,...rows]},'从草稿添加 '+rows.length+' 项')}/>}
 {is('review')&&<ReviewAll {...d} close={close} apply={()=>commit(d.f.result,'批量修订 '+d.f.count+' 项')}/>}
 {is('assist')&&<Modal width={780} title="AI 助手" close={close}><ModelAssist project={p} models={models} onSettings={()=>nav('admin','models')} notify={notify}/></Modal>}
 {toast&&<div className="toast" role="status">{toast}</div>}
 </>
}
const root=createRoot(document.getElementById('root'))
const direct=judgeURL()
api(direct?'judge':'state').then(boot=>root.render(<App boot={{...boot,judge:direct}}/>)).catch(()=>root.render(<div className="empty"><h2>无法读取本机工作台</h2><p>请启动报价卫士后重试。</p><button className="btn" onClick={()=>location.reload()}>重新连接</button></div>))

