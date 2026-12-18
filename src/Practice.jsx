import React,{useState,useMemo,useEffect,useRef} from 'react'
import {ArrowRight,GraduationCap,FileSpreadsheet,ShieldCheck,CheckCircle2,RotateCcw,MousePointerClick,FileUp,ChevronRight} from 'lucide-react'
import {initial,entry} from './shared'
import {ImportDialog,PreviewDialog} from './SheetUI'
import {QuickEdit} from './QuickEdit'
import {RepairPreview} from './RepairPreview'
import {ReviewAll} from './editors'
import Workspace from './Workspace'
import Coach from './Coach'
import './practice.css'

const mark='quoteGuard.firstPractice.v1'
export function guideURL(){
 return location.hash==='#guide-repair'?'repair':location.hash==='#guide'?'quote':null
}
export function isFirstVisit(){
 try{return !localStorage.getItem(mark)}catch{return false}
}
export function rememberVisit(){try{localStorage.setItem(mark,'seen')}catch{}}

const quoteSteps=[
 ['import','导入报价','点「导入 Excel」','先练习导入一张报价。下一步有现成的练习文件，不用找自己的表格。'],
 ['load','导入报价','点「载入练习表」','这份虚构的活动报价有 5 处错漏。系统会拿点位清单和价格表与它对照。'],
 ['verify','导入报价','点「导入并核验」','三张表已匹配。报价有 4 条，点位需求有 5 条，看看系统会发现什么。'],
 ['quick','修改金额','点「快速编辑」','签到墙报了 600 元。我们来核对面积和单价，亲手改正第一处。'],
 ['amount','修改金额','把 600 改成 480','签到墙是 4 米 × 2 米，每平方米 60 元。请在高亮的金额格中输入 480。'],
 ['auto','修改金额','点「汇总改为自动」','480 元填对了。原表手填的合计和大写还没变，让它们跟着明细重新计算。'],
 ['save','修改金额','点「保存并核验」','刚才修改的是练习副本。保存后，系统会再查一遍剩下的数量、单价和漏项。'],
 ['missing','核对漏项','点导视牌旁的「漏项」','入口需要导视牌，报价里却少了整行。点红色标签，查看助手给出的补报依据。'],
 ['add','核对漏项','点「补入缺失物料」','点位清单要求 2 块，参考价每块 100 元。补入后未税合计增加 200 元。'],
 ['batch','确认修订','点「批量修订 2 项」','还剩易拉宝数量和地毯单价。先打开对比，确认前不会改动。'],
 ['apply','确认修订','点「确认修订 2 项」','核对两处变动：易拉宝 9 个改为 10 个，地毯每平方米 18 元改为 15 元。'],
 ['preview','客户交付','点「客户预览」','未税 4,300 元，税额 258 元，含税 4,558 元。核对通过，接下来看看客户能看到什么。'],
 ['export','客户交付','点「导出客户版 Excel」','客户版不含内部参考价和核验记录。点击会下载一份真实的练习文件。']
]
const repairSteps=[
 ['repair','原表整改','点「原表整改」','这次练习在原格式上修订，保留样式、合并区域和可核对的公式，不覆盖原文件。'],
 ['load','原表整改','点「载入练习表」','试试这份带两层表头和公式的书展报价。我们用内置文件练习，无需上传自己的报价。'],
 ['verify','原表整改','点「预览整改」','已识别报价、点位与价格表。现在查看原单元格位置和建议值。'],
 ['download','核对副本','点「确认导出整改副本」','确认 5 处改动，含税总额应为 3,866.88 元。副本包含内部资料，只适合内部复核。']
]
function Panel({children,skip}){
 const ref=useRef(null)
 useEffect(()=>{
   const el=ref.current
   const old=document.body.style.overflow
   document.body.style.overflow='hidden'
   el.showModal()
   return ()=>{el.close();document.body.style.overflow=old}
 },[])
 return <dialog className="lesson-panel" aria-labelledby="lesson-title" ref={ref} onCancel={e=>{e.preventDefault();skip()}}>
   {children}
 </dialog>
}
export function Welcome({begin,skip,onUpload}){
 return <Panel skip={skip}>
  <div className="lesson-brand"><img src="/mark.svg" alt=""/>报价卫士<span>新手引导</span></div>
  <h2 id="lesson-title">一起做出第一份报价</h2>
  <p>跟着高亮位置点一点、改一个数字，做完一步自动教下一步。练习不会修改你的项目。</p>
  <button className="lesson-route main-route" onClick={()=>begin('quote')}>
    <MousePointerClick/><span><b>开始练习</b><small>导入、改金额、查漏项，再导出客户版</small></span><ArrowRight/>
  </button>
  <button className="lesson-route" onClick={()=>begin('repair')}>
    <FileSpreadsheet/><span><b>练习原表整改</b><small>用 4 步保留原格式，下载修订副本</small></span><ChevronRight/>
  </button>
  <div className="lesson-foot"><button onClick={skip}>跳过引导</button>
    {onUpload?<button onClick={onUpload}><FileUp size={15}/>直接导入我的 Excel</button>:<small>可从「新手引导」重新开始</small>}
  </div>
 </Panel>
}
function Finish({repair,restart,swap,leave,downloaded}){
 return <Panel skip={leave}>
   <div className="lesson-seal"><CheckCircle2 size={34}/></div>
   <h2 id="lesson-title">练习完成</h2>
   <p>{repair?'你找到了原表中的 5 处错漏，核验了修订副本。':'你已改正签到墙金额、补上导视牌，并核对了数量、单价和大写。'}</p>
   <div className="lesson-sum"><span>练习单含税合计</span><b>{repair?'¥3,866.88':'¥4,558.00'}</b></div>
   <p>{downloaded?'已发起练习文件下载。':'本次未下载文件。'}退出后回到原页面，正式报价保持不变。</p>
   <button className="btn primary fill" onClick={leave}>结束练习<ArrowRight/></button>
   <div className="lesson-foot"><button onClick={restart}><RotateCcw size={14}/>再练一次</button><button onClick={swap}>{repair?'练习标准报价':'练习原表整改'}<ChevronRight size={15}/></button></div>
 </Panel>
}
const noop=()=>{}
// Each frame contains only exercise data. A previous frame is restored on Back;
// business project state, saving methods and provider settings never enter this component.
export function Practice({path,onSwitch,leave}){
 const repair=path==='repair'
 const list=repair?repairSteps:quoteSteps
 const data=useMemo(()=>initial(),[])
 const first=()=>({p:data.projects[0].p})
 const [stack,setStack]=useState(()=>[first()]),[failure,report]=useState('')
 const [revision,remount]=useState(0)
 const i=stack.length-1,frame=stack[i],p=frame.p
 const step=list[i]?.[0]
 const swap=()=>onSwitch(repair?'quote':'repair')
 useEffect(()=>{rememberVisit()},[])
 const advance=(patch={})=>{
   report('')
   setStack(prev=>prev.at(-1)===frame?[...prev,{...frame,...patch}]:prev)
 }
 const back=()=>{
   report('');remount(x=>x+1)
   setStack(prev=>prev.length>1?prev.slice(0,-1):prev)
 }
 const open=(type,payload={})=>{
   if(type===step)advance()
   if(type==='review'&&step==='batch')advance({review:payload})
 }
 const commit=next=>{if(step==='add')advance({p:next})}
 const practice={step,advance,report,parts:frame.parts,draft:frame.draft}
 const downloadDone=()=>advance({downloaded:true})
 return <>
  <header className="app-head"><div className="shell practice-head">
    <span className="logo"><img src="/mark.svg" alt=""/>报价卫士</span>
    <b><GraduationCap size={18}/>{repair?'原表整改练习':'新手引导'}</b>
    <span><ShieldCheck size={15}/>仅使用练习数据</span>
  </div></header>
  <main className="shell">
   <Workspace key={p.id} entry={entry(p)} {...{practice,commit,open}} edit={noop} undo={noop} confirm={noop} sync={noop} download={noop} notify={noop} models={[]} judge/>
  </main>
  {['load','verify'].includes(step)&&<ImportDialog key={step} project={p} original={repair} company={data.company} practice={practice} onClose={noop} onImport={x=>advance({p:{...x,demo:true}})}/>}
  {['amount','auto','save'].includes(step)&&<QuickEdit key={revision} project={p} close={noop} practice={practice} save={x=>advance({p:x})}/>}
  {step==='apply'&&<ReviewAll {...frame.review} close={noop} apply={()=>advance({p:frame.review.f.result})}/>}
  {step==='export'&&<PreviewDialog project={p} company={data.company} onClose={noop} onDownloaded={downloadDone}/>}
  {step==='download'&&<RepairPreview project={frame.repairProject} binding={frame.binding} onBack={back} close={noop} onStandard={noop} onDownloaded={downloadDone}/>}
  {step?<Coach key={i} {...{list,i,back,swap,leave,failure}} finish={()=>advance({downloaded:false})}/>:<Finish repair={repair} downloaded={frame.downloaded} leave={leave} swap={swap} restart={()=>{window.scrollTo(0,0);setStack([first()])}}/>}
 </>
}
