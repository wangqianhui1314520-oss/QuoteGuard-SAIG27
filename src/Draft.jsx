import React,{useState} from 'react'
import {Modal,uid,yuan,has,unitList} from './shared'
import {audit} from './engine'
import {ArrowRight,Check,Trash2} from 'lucide-react'

const example='舞台主背景板8米×3米，展区易拉宝10个，入口导视牌2块'
const tidy=s=>String(s??'').normalize('NFKC').replace(/\s+/g,'')
const units=u=>({m2:'㎡',平方米:'㎡',平米:'㎡',平方:'㎡',m:'米',延米:'米'}[u]||u)
const meters=(n,u)=>Number(n)/(['厘米','cm'].includes(u)?100:['毫米','mm'].includes(u)?1000:1)
const isArea=u=>['㎡','平方米','m²','m2','平米'].includes(u)
const isLength=u=>['米','m','延米'].includes(u)
const validPrice=p=>has(p)&&Number.isFinite(+p)&&+p>=0
const priceFor=(p,name,unit)=>{
  const matches=p.prices.filter(x=>tidy(x.name)===tidy(name)&&units(tidy(x.unit))===units(tidy(unit)))
  const price=matches[0]?.price
  return validPrice(price)&&matches.every(x=>validPrice(x.price)&&+x.price===+price)?price:''
}

// 本地分段提取，结果只进入待核对的草稿。未知费用必须留空。
function extract(input,p) {
  const catalog=p.prices.filter(x=>tidy(x.name)).sort((a,b)=>b.name.length-a.name.length)
  const locations=[...new Set(p.points.map(x=>tidy(x.place)).filter(Boolean))].sort((a,b)=>b.length-a.length)
  return input.split(/[，,、;；。\n]/).map(tidy).filter(Boolean).map(phrase=>{
    let s=phrase.replace(/^(?:我想要|我需要|请帮我|我想|请|制作|需要|准备|加上|新增|增加|要|做)+/,'')
    const size=s.match(/(\d+(?:\.\d+)?)(毫米|厘米|米|mm|cm|m)?(?:×|x|X|\*|乘以|乘)(\d+(?:\.\d+)?)(毫米|厘米|米|mm|cm|m)?/)
    const length=size?meters(size[1],size[2]||size[4]):''
    const width=size?meters(size[3],size[4]||size[2]):''
    if(size)s=s.replace(size[0],'')
    const amount=s.match(/(\d+(?:\.\d+)?)(平方米|平方|平米|延米|m2|个|套|件|块|台|场|项|天|张|组|人|卷|箱|次|小时|幅|面|米|m|根|条|支|座|本|把|辆|盏|对|盆|份)/)
    const qty=amount?Number(amount[1]):size?1:''
    if(amount)s=s.replace(amount[0],'')
    const ref=catalog.find(r=>s.includes(tidy(r.name)))
    const place=ref?s.split(tidy(ref.name))[0].replace(/[:：的]$/,''):
      locations.find(x=>s.startsWith(x))||s.match(/^(?:主舞台|舞台|签到区|入口|出口|展区|通道|会场|大厅|门口|前台)/)?.[0]||''
    const name=ref?.name||s.slice(place.length).replace(/^[:：的]/,'')
    const unit=size?'㎡':(units(amount?.[2])||ref?.unit||'个')
    return {id:uid(),place,name,unit,qty,length,width,price:priceFor(p,name,unit),amount:''}
  })
}

export function Draft({project,onAdd,close}) {
  const [input,setInput]=useState(''),[rows,setRows]=useState([]),[error,setError]=useState('')
  function parse(){
    const list=extract(input,project)
    if(!list.length||list.length>40)return setError('请每次填写 1 至 40 项物料。')
    setRows(list);setError('')
  }
  function change(id,k,value){
    setRows(rows.map(r=>{
      if(r.id!==id)return r
      const next={...r,[k]:value}
      if(k==='name'||k==='unit')next.price=priceFor(project,next.name,next.unit)
      if(k==='unit'&&!isArea(value)){next.width='';if(!isLength(value))next.length=''}
      return next
    }))
    setError('')
  }
  function submit(e){
    e.preventDefault()
    if(rows.some(r=>!r.name.trim()||!r.unit.trim()||!(+r.qty>0)))return setError('请补全物料名称、单位及数量。')
    if(rows.some(r=>isArea(r.unit)&&has(r.length)!==has(r.width)))return setError('面积计价需同时填写长、宽；如果按总面积计价，请将两项都留空。')
    onAdd(rows.map(r=>({...r,name:r.name.trim(),place:r.place.trim(),unit:r.unit.trim()})))
  }
  const lineData=audit({...project,rows,points:[],prices:[],upper:'',tax:'',net:'',total:''})
  const pending=rows.filter(x=>!has(x.price)).length
  const field=(r,k,label,numeric=false,attrs={})=><label className="field">{label}
    <input value={r[k]} style={{minWidth:0,width:'100%'}} onChange={e=>change(r.id,k,e.target.value)}
      {...numeric?{type:'number',step:'any',min:k==='price'?0:0.000001}:{maxLength:100}} {...attrs}/>
  </label>
  return <Modal title="快速起草" sub="使用本项目价格表在本机匹配物料。每项用逗号或换行分开。" width={720} close={close}
    footer={<><button className="btn" onClick={close}>取消</button>
      {rows.length?<button className="btn primary" key="submit" form="qg-draft" type="submit"><Check/>确认添加 {rows.length} 项</button>:
        <button className="btn primary" key="parse" type="button" disabled={!input.trim()} onClick={parse}>解析明细<ArrowRight/></button>}</>}>
    <div className="spread"><b>描述活动物料</b><button className="btn sm" onClick={()=>{setInput(example);setError('');setRows([])}}>填入示例</button></div>
    <textarea value={input} onChange={e=>{setInput(e.target.value);setRows([]);setError('')}} rows={3}
      maxLength={1800} aria-label="描述活动物料" placeholder={example}
      style={{width:'100%',resize:'vertical',font:'inherit',lineHeight:1.7,borderRadius:10,border:'1px solid var(--line)',padding:12,margin:'12px 0 6px'}}/>
    {rows.length>0?<form id="qg-draft" onSubmit={submit}>
      <p className="info">{pending?pending+' 项尚未匹配单价，可手填或添加后补价。':'已匹配所有单价。'} 请逐项核对，确认后将追加至当前报价。</p>
      <datalist id="draft-units">{unitList.map(u=><option key={u} value={u}/>)}</datalist>
      {rows.map((r,i)=><div key={r.id} style={{borderBottom:'1px solid var(--line)',padding:'12px 0'}}>
        <div className="spread" style={{marginBottom:8}}>
          <b style={{color:'var(--green)'}}>{i+1}　{lineData.lines[i].valid?'金额 '+yuan(lineData.lines[i].amount):'待补全'}</b>
          <button className="icon" type="button" aria-label={'删除第'+(i+1)+'项'} onClick={()=>setRows(rows.filter(x=>x.id!==r.id))}><Trash2/></button>
        </div>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(110px,1fr))',gap:10}}>
          {field(r,'place','点位')}{field(r,'name','物料名称',false,{required:true})}
          {field(r,'unit','计价单位',false,{list:'draft-units',required:true})}
          {(isArea(r.unit)||isLength(r.unit))&&field(r,'length','长（米）',true)}
          {isArea(r.unit)&&field(r,'width','宽（米）',true)}
          {field(r,'qty',has(r.length)?'件数':'数量',true,{required:true})}
          {field(r,'price','单价（元）',true,{placeholder:'待补价'})}
        </div>
      </div>)}
    </form>:<small className="muted">示例：{example}。尺寸默认以米计，未匹配单价时保留空白。</small>}
    {error&&<p className="red" role="alert">{error}</p>}
  </Modal>
}
