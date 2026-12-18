import React,{useRef,useState} from 'react'
import {Check,Database,Building2,KeyRound,ShieldCheck,Download,Upload,Info,Box,Plus,Boxes,FolderOpen,Copy,Trash2,Search,ArrowUpRight,SquarePen,FileUp,BookOpen,FileCheck2,Library,FileClock,LockKeyhole,PlayCircle,ReceiptText,CloudCheck,Settings2} from 'lucide-react'
import {ModelSettings} from './Models'
import {yuan,initial,Field,downloadJSON,today,uid,baseline,dateTime} from './shared'
import {audit} from './engine'
function SearchBox({q,set,placeholder}){
 return <label className="searchbox"><Search/><input value={q} onChange={e=>set(e.target.value)} placeholder={placeholder}/></label>
}
export function Projects({data,start,open,duplicate,remove}){
 const [q,set]=useState('')
 const list=data.projects.filter(({p})=>[p.name,p.client,p.code].join(' ').toLowerCase().includes(q.trim().toLowerCase()))
 return <><div className="page-title spread"><div><h1>项目管理</h1><p>所有项目保存在本机。打开报价继续核对，或从已有项目复制一份。</p></div><div className="row"><button className="btn" onClick={()=>open('import')}><FileUp/>导入 Excel</button><button className="btn primary" onClick={()=>open('new')}><Plus/>新建项目</button></div></div>
 <div className="card"><div className="strip spread"><h2>报价项目 · {list.length}</h2><SearchBox q={q} set={set} placeholder="搜索名称、客户或编号"/></div>
 <div className="table-wrap"><table className="grid list-grid"><thead><tr><th>项目名称 / 单号</th><th>客户</th><th>最近保存</th><th className="num">含税金额</th><th>核验进度</th><th>操作</th></tr></thead><tbody>
 {list.map(({p,at})=>{const a=audit(p);return <tr key={p.id} onClick={()=>start(p.id)}><td><b>{p.name}</b><span className="point">{p.code} {p.demo?'· 示例':''}</span></td><td>{p.client||'—'}</td><td>{dateTime(at)}</td><td className="num"><b>{yuan(a.total)}</b></td><td><span className={'pill '+(a.issues.length||a.unchecked.length?'warn':'ok')}>{a.issues.length?a.issues.length+' 项待核对':a.unchecked.length?'部分未核验':'核验通过'}</span></td><td><div className="row nowrap"><button className="text-btn">打开<ArrowUpRight/></button>
 <button className="icon" aria-label="复制项目" title="创建副本" onClick={e=>{e.stopPropagation();duplicate(p)}}><Copy/></button><button className="icon" aria-label="删除项目" title="删除" onClick={e=>{e.stopPropagation();remove(p)}}><Trash2/></button></div></td></tr>})}</tbody></table></div>
 {!list.length&&<div className="empty">没有找到匹配的项目。</div>}</div>
 <div className="bottom-bar row"><button className="line-btn teal" onClick={()=>duplicate(baseline(),true)}><PlayCircle/>打开全新示例</button></div></>
}
export function Catalog({data,edit,collect}){
 const [q,set]=useState('')
 const list=data.catalog.filter(x=>x.name.toLowerCase().includes(q.toLowerCase()))
 return <><div className="page-title spread"><div><h1>企业物料库</h1><p>管理常用物料和标准单价。新项目自动继承，已保存的项目不会被改动。</p></div>
 <div className="row"><button className="btn" onClick={collect}><Download/>从当前项目合并</button><button className="btn primary" onClick={()=>edit(null,'catalog')}><Plus/>新增物料</button></div></div>
 <div className="card"><div className="strip spread"><h2>参考价格 · {list.length}</h2><SearchBox q={q} set={set} placeholder="按物料名称搜索"/></div>
 <div className="table-wrap"><table className="grid list-grid"><thead><tr><th>物料名称</th><th>计价单位</th><th>计价方式</th><th className="num">标准单价 (元)</th><th className="num">操作</th></tr></thead>
 <tbody>{list.map(x=><tr key={x.id} onClick={()=>edit(x,'catalog')}><td><div className="row"><div className="mini"><Box size={17}/></div><b>{x.name}</b></div></td><td>{x.unit}</td><td>{['㎡','m²','平方米'].includes(x.unit)?'按面积':['米','m','延米'].includes(x.unit)?'按长度':'按数量'}</td><td className="num"><b>{yuan(x.price)}</b></td><td className="num"><button className="text-btn"><SquarePen/>编辑</button></td></tr>)}</tbody></table></div>
 {!list.length&&<div className="empty">没有找到物料，可新增或合并项目价格。</div>}</div></>
}
function Company({company,onSave}){
 const [warning,setWarning]=useState('')
 async function logo(e){
   const file=e.target.files?.[0];e.target.value='';if(!file)return
   setWarning('')
   if(!['image/png','image/jpeg'].includes(file.type)||file.size>512*1024)return setWarning('请选择 512 KB 以内的 PNG 或 JPG 文件。')
   try{
     const bytes=new Uint8Array(await file.slice(0,4).arrayBuffer())
     if(!((file.type==='image/png'&&bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71)||(file.type==='image/jpeg'&&bytes[0]===255&&bytes[1]===216)))throw Error()
     const reader=new FileReader()
     reader.onload=()=>{const img=new Image();img.onload=()=>{if(img.width>4096||img.height>4096)return setWarning('图片尺寸过大，请使用 4096 像素以内的图片。');set(t=>({...t,logo:reader.result}))};img.onerror=()=>setWarning('图像数据无效。');img.src=reader.result}
     reader.onerror=()=>setWarning('读取文件失败。')
     reader.readAsDataURL(file)
   }catch{setWarning('无法读取标志图片，请检查文件格式。')}
 }
 const [v,set]=useState({...company})
 const field=(k,label,attrs={})=><Field {...{obj:v,set,k,label}} maxLength={100} {...attrs}/>
 return <form onSubmit={e=>{e.preventDefault();onSave({...v,name:v.name.trim(),rate:Number(v.rate)})}}>
 <h2>企业资料</h2><p>客户版报价单会使用下方信息，请在对外发送前确认。</p>
 <div className="row topgap brandline">
 <div className="logo-view">{v.logo?<img src={v.logo} alt="企业标志"/>:<Building2/>}</div><div className="grow"><b>企业标志</b><p>{warning||'用于客户版报价。PNG 或 JPG，最大 512 KB。'}</p></div>
 <label className="btn sm"><Upload/>{v.logo?'更换标志':'上传标志'}<input hidden type="file" onChange={logo} accept="image/png,image/jpeg"/></label>
 {v.logo&&<button type="button" className="icon" aria-label="移除标志" onClick={()=>set({...v,logo:''})}><Trash2/></button>}</div>
 <div className="fields topgap">{field('name','企业抬头',{required:true,pattern:'.*[^ ].*'})}{field('contact','报价联系人',{placeholder:'联系人'})}{field('phone','联系电话',{type:'tel',placeholder:'填写联系方式'})}{field('address','联系地址',{placeholder:'填写公司地址'})}
 <label className="field wide">客户版备注<textarea rows={3} value={v.note||''} onChange={e=>set({...v,note:e.target.value})} maxLength={600}/></label></div>
 <div className="section-label">新项目默认值 <small>已建立的报价不受影响</small></div>
 <div className="fields">{field('prefix','报价单号前缀',{maxLength:12,required:true})}{field('rate','默认税率（%）',{required:true,type:'number',min:0,max:100,step:'any'})}
 <label className="check wide"><input type="checkbox" checked={!!v.inclusive} onChange={e=>set({...v,inclusive:e.target.checked})}/>默认含税单价（由含税合计拆税）</label></div>
 <div className="form-actions"><button className="btn primary"><Check/>保存企业设置</button></div></form>
}
function Backup({data,replace,notify,confirm}){
 const input=useRef()
 const restore=async e=>{
  try{
   const file=e.target.files[0];if(!file)return
   if(file.size>30*1024*1024)throw Error('备份过大，请选择小于 30 MB 的工作区。')
   const {type,v}=JSON.parse(await file.text())
   if(v.company.logo&&!(typeof v.company.logo==='string'&&/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(v.company.logo)&&v.company.logo.length<710000))throw Error()
   if(type!=='QuoteGuard/1'||typeof v.company.name!=='string'||!Array.isArray(v.catalog)||!v.projects.length||!v.projects.some(it=>it.p.id===v.active))throw Error()
   const validRows=arr=>Array.isArray(arr)&&arr.every(r=>r&&typeof r.name==='string'&&typeof r.id==='string'&&Object.values(r).every(val=>val===null||typeof val!=='object'||val===r.agreement))
   if(!validRows(v.catalog))throw Error()
   const valid=p=>{if(!p.id||typeof p.name!=='string'||![p.rows,p.points,p.prices].every(validRows))throw Error();audit(p)}
   v.projects.forEach(it=>{valid(it.p);valid(it.original);it.history.forEach(h=>valid(h.before))})
   confirm('恢复本机备份','确定用备份中的 '+v.projects.length+' 个项目和企业资料替换当前工作区？请先下载当前备份。模型配置不变。',()=>replace(v),'恢复备份',true)
  }catch(ex){notify('备份文件格式有误，请选择本软件导出的 JSON 备份。')}
  finally{input.current.value=''}
 }
 return <div><h2>数据备份</h2><p>所有项目、价格、企业资料和修订记录均保存在本机数据库。</p>
 <div className="info topgap"><LockKeyhole/> 备份包含报价明细，不含模型凭据。请妥善保存在本地，不要对外转发。</div>
 <div className="list-row"><Database/><div className="grow"><b>导出工作区</b><p>{data.projects.length} 个项目，{data.catalog.length} 条物料价格</p></div><button className="btn primary" onClick={()=>downloadJSON({type:'QuoteGuard/1',v:data},'报价卫士-备份-'+today())}><Download/>保存备份</button></div>
 <div className="list-row"><FileClock/><div className="grow"><b>恢复备份</b><p>替换当前工作区，此操作不可撤销。</p></div><button className="btn" onClick={()=>input.current.click()}><Upload/>选择备份</button><input ref={input} hidden type="file" accept=".json" onChange={restore}/></div>
 <p className="topgap">本软件按单机单用户设计，同一时间请只在一个页面修改。更换电脑前先备份，模型密钥需要在新机重新配置。</p></div>
}
function Help(){
 return <><h2>工作台使用指南</h2><p>不配置任何模型即可核算、核对和交付。</p>
 {[
 ['1　创建或导入','点「导入 Excel」，选择 .xlsx、.xls 或 CSV 文件。智能识别在本机进行，核对黄色提示和所选区域，点「预览整改」直接生成新 Excel。要保留单张 .xlsx 报价格式，请用「原表整改」。'],
 ['2　录入物料','点击名称或行末编辑，按米输入尺寸。面积按长 × 宽 × 数量；已知总面积时清空长宽，直接输入总面积。填报行金额留空时自动计算，填值时对照复算。'],
 ['3　计税与大写','单击项目标题旁的铅笔，设置单价是否含税、填报税率与独立约定税率。未税按行取分后汇总计税，含税先合计再拆税。原单汇总和大写可留空自动计算，也可手填查错。'],
 ['4　核对和调整','点异常标签查看原因、差额和建议，确认后单项或批量修订。议价可备注保留。误操作可撤销或从修订记录还原。'],
 ['5　交付给客户','排除错误后在客户预览中导出 Excel 或打印为 PDF。含点位、参考价和核验详情的内部工作簿请勿发给客户。'],
 ['现场演示','点顶部「评委体验」，进入独立副本，可随时切换干净样例和 5 处错漏。点「新手引导」跟着高亮控件操作。刷新或退出体验后，本次练习不保留。'],
 ['6　使用 AI','右边的助手可查漏项、税额、大写；本机即时核验并匹配 Kimi 预置指引。「在线更新」或「多模型复核」需先在模型中心配置服务。云模型只接收内置虚构样例或固定指引请求，不接收报价内容。仅在信任本机推理服务不会转发数据时使用本机模型。']
 ].map(([t,d])=><div className="list-row" key={t}><div><b>{t}</b><p>{d}</p></div></div>)}</>
}
export function Admin({data,update,notify,replace,confirm,models,setModels,section,change}){
 const list=[['company','企业资料',Building2],['models','模型中心',Settings2],['backup','数据备份',Database],['help','使用指南',BookOpen]]
 return <><div className="page-title"><h1>企业后台</h1><p>自主管理企业信息、计税规则、模型与本机数据。</p></div>
 <div className="admin"><aside className="card side">{list.map(([k,t,I])=><button key={k} className={section===k?'active':''} onClick={()=>change(k)}><I/>{t}</button>)}</aside>
 <div className="card settings">
 {section==='company'&&<Company company={data.company} onSave={company=>{update({...data,company});notify('企业设置已更新')}}/>}
 {section==='models'&&<ModelSettings {...{models,setModels,notify}}/>}
 {section==='backup'&&<Backup {...{data,replace,notify,confirm}}/>}
 {section==='help'&&<Help/>}
 </div></div></>
}
