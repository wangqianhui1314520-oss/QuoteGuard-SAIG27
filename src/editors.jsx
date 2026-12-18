import React,{useState} from 'react'
import {Modal,Field,uid,has,unitList,yuan,today,blankRow,stamp,baseline} from './shared'
import {audit} from './engine'
import {Trash2,Check,Plus,FilePenLine,Calculator,ArrowRight,AlertCircle,History,CheckCheck,RotateCcw} from 'lucide-react'
const num={type:'number',step:'any',min:'0'}
export function Editor({item,kind,save,remove,close,p,seed}){
 const [row,set]=useState(item||(seed?{...blankRow(),...seed,id:uid(),price:'',amount:'',source:''}:blankRow())),[error,err]=useState('')
 const field=(k,label,attrs={})=><Field {...{k,label,obj:row,set}} {...attrs}/>
 const price=['prices','catalog'].includes(kind),bill=kind==='rows'
 const label=price?'价格条目':bill?'报价明细':'点位物料'
 const line=audit({...p,rows:[row],prices:[],points:[]}).lines[0]
 const dims=['㎡','m²','平方米','米','延米','m'].includes(row.unit),area=['㎡','m²','平方米'].includes(row.unit)
 const select=name=>{
   const ref=p.prices.find(a=>a.name===name)
   set({...row,name,...(ref&&!price?{unit:ref.unit,price:ref.price}:{})})
 }
 function submit(e){
   e.preventDefault()
   if(!row.name.trim()||!row.unit.trim()||kind==='points'&&!row.place.trim())return err('请填写物料名称、计价单位和必要的点位。')
   if(price&&(!has(row.price)||Number(row.price)<0||!Number.isFinite(Number(row.price))))return err('请填写有效参考单价。')
   const value={...row,name:row.name.trim(),unit:row.unit.trim(),place:(row.place||'').trim()}
   if(!dims){value.length='';value.width=''}else if(!area)value.width=''
   if(price) save({name:value.name,id:row.id,unit:value.unit,price:value.price})
   else if(!bill){const {price,amount,...rest}=value;save(rest)}
   else save(value)
 }
 return <Modal title={(item?'编辑':'新增')+label} close={close} sub={bill?'编辑时保留原单的手填合计，采纳修订时联动更新。':null} footer={<>{item&&<button className="btn red push" onClick={remove}><Trash2/>删除</button>}<button className="btn" onClick={close}>取消</button><button form="itemform" className="btn primary"><Check/>保存</button></>}>
 <form className="fields" id="itemform" onSubmit={submit}>
 <label className="field">物料名称<input required value={row.name||''} list={price?undefined:'pl'} placeholder="输入或选择物料" onChange={e=>select(e.target.value)} maxLength={100}/><datalist id="pl">{p.prices.map(x=><option key={x.id} value={x.name}>{x.unit} · {yuan(x.price)}</option>)}</datalist></label>
 {!price&&field('place','所属点位',{placeholder:'例如：主舞台',maxLength:100,required:kind==='points'})}
 {field('unit','计价单位',{list:'units',required:true,maxLength:16})}<datalist id="units">{unitList.map(u=><option key={u}>{u}</option>)}</datalist>
 {!price&&field('qty',dims?'件数 / 总计价量':'数量',{...num,required:true})}
 {!price&&dims&&<>{field('length','长（米）',{...num,placeholder:'按总量计价时留空'})}{area&&field('width','宽（米）',{...num,placeholder:'按总量计价时留空'})}</>}
 {kind!=='points'&&field('price',price?'参考单价（元）':'单价（元）',{...num,required:price,placeholder:'待补价'})}
 {bill&&field('amount','填报行金额（元）',{...num,placeholder:'留空自动计算'})}
 {bill&&<div className="wide info"><Calculator/> {line.valid?'计价量 '+line.quantity+' '+row.unit+'，复算行金额 '+yuan(line.amount):'请补全数量、单价和对应尺寸'}<br/>如要由系统自动计算，请清空填报行金额。</div>}
 {bill&&row.agreement?.reason&&<div className="wide info">议价记录：{row.agreement.reason}　<button type="button" className="text-btn" onClick={()=>set({...row,agreement:null})}>撤销议价</button></div>}
 {error&&<p className="wide red">{error}</p>}
 </form></Modal>
}
export function ProjectForm({p,company,catalog,close,save}){
 const [v,set]=useState(()=>p||{id:uid(),code:(company.prefix||'Q')+'-'+today().replaceAll('-','')+'-'+Date.now().toString().slice(-4),name:'',client:'',date:today(),demo:false,prices:structuredClone(catalog),rows:[],points:[],rate:company.rate,expectedRate:company.rate,inclusive:company.inclusive,net:'',tax:'',total:'',upper:''})
 const field=(k,label,attrs={})=><Field {...{k,label,obj:v,set}} {...attrs}/>
 return <Modal title={p?'项目与计税设置':'新建报价项目'} close={close} sub={p?'调整项目资料和核验口径，原始版本会保留。':'自动复制企业物料库和默认税率，项目间互不影响。'} footer={<><button className="btn" onClick={close}>取消</button><button className="btn primary" form="projectform">{p?'保存设置':'创建项目'}</button></>}>
 <form className="fields" id="projectform" onSubmit={e=>{e.preventDefault();if(v.name.trim())save({...v,name:v.name.trim()})}}>
 {field('name','项目名称',{required:true,placeholder:'活动名称',maxLength:100})}{field('code','报价单号',{required:true,maxLength:55})}
 {field('client','客户单位',{placeholder:'填写客户名称',maxLength:100})}{field('date','报价日期',{type:'date',required:true})}
 {field('rate','报价税率（%）',{...num,required:true,max:100})}{field('expectedRate','约定税率（%）',{...num,max:100,placeholder:'独立核验依据'})}
 <div className="wide"><label className="check"><input type="checkbox" checked={!!v.inclusive} onChange={e=>set({...v,inclusive:e.target.checked})}/>单价已含税（从合计拆分税额，不再加税）</label></div>
 {p&&<><div className="wide section-label">原单汇总 <small>留空的字段自动计算，填值后独立核验</small></div>
 {field('net','未税合计',{...num,placeholder:'自动'})}{field('tax','填报税额',{...num,placeholder:'自动'})}
 {field('total','价税合计',{...num,placeholder:'自动'})}{field('upper','人民币大写',{placeholder:'自动生成',maxLength:140})}</>}
 </form></Modal>
}
export function HistoryDialog({entry,close,restore}){
 return <Modal title="修订记录" close={close} sub="保留原始版本和近期修订前的快照，可随时还原。">
 {[...entry.history,{before:entry.original,reason:'原始版本',at:null}].map((x,i)=><div className="list-row" key={i}><History/><div className="grow"><b>{x.reason}</b><p>{x.at?new Date(x.at).toLocaleString()+' · 修改前':'首次创建或导入时'}　{yuan(audit(x.before).total)}</p></div><button className="btn sm" onClick={()=>restore(x.before)}>还原</button></div>)}
 </Modal>
}
export function ReviewAll({a,f,close,apply}){
 return <Modal title="确认批量修订" sub="包含数量及价格调整，请核对每一项。仅修改工作副本，可撤销。" close={close} width={620} footer={<><button className="btn" onClick={close}>取消</button><button data-coach="apply" className="btn primary" onClick={apply}><CheckCheck/>确认修订 {f.count} 项</button></>}>
 {a.issues.map(x=><div className="list-row wrap" key={x.id}><div className="grow"><b>{x.title}</b><p>{x.before} → {x.fixable?(x.field==='upper'?f.a.upper:['net','tax','total'].includes(x.field)?yuan(f.a[x.field]):x.after):'需要人工核实'}</p></div><span className={'pill '+(x.fixable?'ok':'warn')}>{x.fixable?'可修订':'暂保留'}</span></div>)}
 <div className="info topgap">本次修订后含税合计 <b>{yuan(f.a.total)}</b>{f.a.issues.length?'，仍有 '+f.a.issues.length+' 项待核对。':'，已核验项目无异常。'}</div>
 </Modal>
}
export function KeepForm({issue,close,save}){
 const [reason,set]=useState('')
 return <Modal title="保留议定单价" width={450} close={close} footer={<><button className="btn" onClick={close}>取消</button><button className="btn primary" disabled={!reason.trim()} onClick={()=>save(reason)}>确认保留</button></>}>
 <p>{issue.title}，将保留 {issue.before}。如参考价或物料价格发生变化，系统将重新提示。</p><label className="field topgap">确认原因<input value={reason} onChange={e=>set(e.target.value)} placeholder="例如：加急制作，客户已确认" maxLength={160}/></label></Modal>
}
