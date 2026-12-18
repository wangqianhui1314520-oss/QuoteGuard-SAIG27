import React,{memo,useCallback,useDeferredValue,useMemo,useRef,useState,useEffect} from 'react'
import {Check,Plus,Trash2,RotateCcw,ChevronLeft,ChevronRight,ClipboardPaste,ScanLine} from 'lucide-react'
import {Modal,blankRow,has,unitList,yuan} from './shared'
import {audit} from './engine'
import {DraftTip} from './Live.jsx'
import './quick.css'

const columns=[['place','点位'],['name','物料名称'],['unit','单位'],['length','长 (m)'],['width','宽 (m)'],['qty','数量'],['price','单价 (元)'],['amount','填报金额 (元)']]
const labels=[['rate','报价税率 (%)'],['net','未税合计'],['tax','填报税额'],['total','价税合计'],['upper','人民币大写']]
const PAGE=50, LIMIT=2500
function normalize(v) {
  const s=String(v??'').normalize('NFKC').trim().replace(/^¥\s*/,'').replace(/元$/,'')
  return /^\d{1,3}(?:,\d{3})+(?:\.\d*)?$/.test(s)?s.replaceAll(',',''):s
}
const validNum=v=>!has(v)||(/^(?:\d+\.?\d*|\.\d+)$/.test(normalize(v))&&+normalize(v)<1e13)
const diff=(a,b)=>String(a??'')!==String(b??'')

const LivePreview=memo(function LivePreview({report,rows,target,models}){
  const {issues,total,complete,unchecked}=report
  const [picked,pick]=useState(null)
  const missing=issues.filter(x=>x.field==='missing')
  const related=target?.previousMissing?missing.filter(x=>!target.previousMissing.has(x.id)):
    target?issues.filter(x=>x.rowId===target.rowId&&x.pointId==null):[]
  const first=related.find(x=>x.field===target?.field)??related[0]??issues[0]
  const tags=[...new Set([first,missing[0],...issues.slice(0,5)].filter(Boolean))].slice(0,5)
  const active=tags.includes(picked)?picked:first
  return <div className="qe-live">
    <div className="qe-live-head">
      <b><ScanLine size={16}/>实时核验</b>
      <span aria-live="polite" aria-atomic="true">{issues.length?'发现 '+issues.length+' 处错漏'+(missing.length?' · 漏项 '+missing.length+' 处':''):'暂未发现错漏'}</span>
      <span>含税{complete?'合计':'暂计'} <strong>{yuan(total)}</strong></span>
    </div>
    {active&&<>
      <div className="qe-live-tags">
        {tags.map(item=>{
          const prefix=item.rowId!=null?'第 '+(rows.findIndex(r=>r.id===item.rowId)+1)+' 行':
            item.field==='missing'?'待补 '+(missing.indexOf(item)+1):item.pointId!=null?'点位':'汇总'
          return <button key={item.id} type="button" aria-pressed={item===active} title={'核验预览：'+item.title}
            onClick={()=>pick(item)}>{prefix+' · '+item.label}</button>
        })}
        {issues.length>tags.length&&<small>另有 {issues.length-tags.length} 处</small>}
      </div>
      <p><strong>{active.title+'：'}</strong>{active.detail}</p>
      <DraftTip models={models} a={report} issue={active}/>
    </>}
    {!!unchecked.length&&<small>{unchecked.join(' · ')}</small>}
  </div>
})

const QuickRow=memo(function QuickRow({r,original,index,onChange,remove}){
  return <tr>
    <th scope="row">{index+1}</th>
    {columns.map(([key,label],col)=>{
      const v=r[key]??''
      return <td key={key} className={(col>=3?'qe-dec ':'')+(diff(v,original?.[key])?'qe-mod':'')}>
        <input data-coach={index===1&&key==='amount'?'amount':undefined} aria-label={'第 '+(index+1)+' 行'+label} data-pos={index+':'+col}
          list={key==='unit'?'qe-units':undefined} inputMode={col>=3?'decimal':'text'}
          placeholder={key==='amount'?'自动':key==='price'?'待补价':key==='name'?'填写物料':'—'}
          autoComplete="off" value={v} maxLength={col>=3?32:120}
          onChange={e=>onChange(index,key,e.target.value,r.id)} onFocus={e=>e.currentTarget.select()}/>
      </td>
    })}
    <td><button className="icon" type="button" aria-label={'删除第 '+(index+1)+' 行'} onClick={()=>remove(index)}><Trash2/></button></td>
  </tr>
})

export function QuickEdit({project,close,save,models=[],practice}){
  const [draft,set]=useState(practice?.draft||project),[page,go]=useState(0),[error,warn]=useState(''),[hint,tip]=useState('')
  const grid=useRef(null),rows=draft.rows
  useEffect(()=>{
    if(practice?.step==='amount'&&/^480(?:\.0{1,2})?$/.test(normalize(draft.rows[1]?.amount))){
      practice.advance({draft})
    }
  },[draft,practice])
  function clearTotals(){
    const next={...draft,net:'',tax:'',total:'',upper:''}
    set(next);preview(null);warn('');tip('已清空手填汇总和大写，将自动计算。')
    if(practice?.step==='auto')practice.advance({draft:next})
  }
  const original=useMemo(()=>new Map(project.rows.map(r=>[r.id,r])),[project])
  const pages=Math.max(1,Math.ceil(rows.length/PAGE))
  const delayed=useDeferredValue(draft)
  const [target,preview]=useState(null)
  // 同一次本机核验提供异常提示与自动汇总，不改写原单和参照表。
  const calc=useMemo(()=>audit(delayed),[delayed])
  function focus(i,j){
    go(Math.floor(i/PAGE))
    function locate(){
      const field=grid.current?.querySelector('[data-pos="'+i+':'+j+'"]')
      field?.focus({preventScroll:true})
      field?.scrollIntoView({block:'nearest',inline:'nearest'})
      return !!field
    }
    if(!locate())requestAnimationFrame(locate)
  }
  function reset(){set(project);preview(null);go(0);warn('');tip('已还原至打开编辑器时的报价。')}
  const change=useCallback((i,k,v,rowId)=>{
    warn('');tip('');preview({rowId,field:k})
    set(prev=>{
      const list=prev.rows.slice()
      list[i]={...list[i],[k]:v}
      return {...prev,rows:list}
    })
  },[])
  const remove=useCallback(i=>{
    const list=rows.filter((_,j)=>j!==i)
    preview({previousMissing:new Set(calc.issues.filter(x=>x.field==='missing').map(x=>x.id))})
    set({...draft,rows:list});warn('');tip('已移除第 '+(i+1)+' 行，保存前可还原。')
    if(page*PAGE>=list.length)go(Math.max(0,page-1))
  },[draft,page,rows,calc])
  function add(){
    if(rows.length>=LIMIT)return warn('最多编辑 '+LIMIT+' 行，请分拆项目。')
    const row=blankRow()
    preview({rowId:row.id})
    set({...draft,rows:[...rows,row]});warn('');tip('');focus(rows.length,0)
  }
  function navigate(e){
    if(e.nativeEvent.isComposing||!e.target.dataset.pos)return
    const [i,j]=e.target.dataset.pos.split(':').map(Number)
    const step=e.shiftKey?-1:1
    if(e.key==='Tab'&&((step>0&&j===7)||(step<0&&!j))&&i+step>=0&&i+step<rows.length){
      e.preventDefault();focus(i+step,step>0?0:7)
    }else if(['Enter','ArrowDown','ArrowUp'].includes(e.key)&&j!==2){
      e.preventDefault()
      const next=i+(e.key==='ArrowUp'?-1:e.key==='ArrowDown'?1:step)
      if(next>=0&&next<rows.length)focus(next,j)
    }
  }
  function paste(e){
    if(!e.target.dataset.pos)return
    const s=e.clipboardData.getData('text/plain').replace(/\r\n?/g,'\n').replace(/\n+$/,'')
    if(!/[\t\n]/.test(s))return
    e.preventDefault();tip('')
    if(practice)return warn('练习时请只输入一个金额。')
    if(s.length>1000000)return warn('粘贴内容过长，请拆分或改用 Excel 导入。')
    const [i,j]=e.target.dataset.pos.split(':').map(Number)
    const matrix=s.split('\n').map(line=>line.split('\t'))
    if(i+matrix.length>LIMIT||matrix.some(r=>r.length+j>columns.length))
      return warn('粘贴超出明细区域。请从目标起始格粘贴，最多 8 列、'+LIMIT+' 行。')
    if(matrix.some(r=>r.some((v,c)=>v.trim().length>(j+c>=3?32:120))))return warn('某个单元格过长，请先检查粘贴内容。')
    const list=rows.slice()
    matrix.forEach((fields,r)=>{
      const item={...(list[i+r]??blankRow())}
      fields.forEach((field,c)=>{item[columns[j+c][0]]=field.trim()})
      list[i+r]=item
    })
    preview({rowId:list[i].id,field:columns[j][0]})
    set({...draft,rows:list});warn('');tip('已粘贴 '+matrix.length+' 行，请核对列与单位。')
  }
  function submit(){
    const edited=[]
    for (let i=0;i<rows.length;i++){
      const r={...rows[i]}
      for (const [j,[k,label]] of columns.entries()){
        const raw=String(r[k]??'').trim()
        const error=!raw&&['unit','name'].includes(k)?'请补全'+label:
          j>=3&&!validNum(raw)?label+'须为非负数或留空':''
        if(error){focus(i,j);return warn('第 '+(i+1)+' 行：'+error+'。')}
        if(diff(raw,r[k])||j>=3&&diff(normalize(raw),raw))r[k]=j>=3?normalize(raw):raw
      }
      if(r.agreement&&['name','price','unit'].some(k=>diff(r[k],r.agreement[k])))delete r.agreement
      edited.push(r)
    }
    const next={...draft,rows:edited,upper:String(draft.upper??'').trim()}
    for(const [k,label] of labels.slice(0,4)){
      const v=normalize(next[k])
      const rate=k==='rate'
      if(!validNum(v)||(rate&&(!v||Number(v)>100))){
        grid.current.querySelector('[data-qes="'+k+'"]')?.focus()
        return warn(label+(rate?'应填 0 到 100 的百分数。':'须为非负数或留空。'))
      }
      if(diff(next[k],v))next[k]=v
    }
    save(next)
  }
  return <Modal title="批量编辑报价" width={1024} close={close}
    sub="编辑工作副本，保留原有填报值。点位清单、项目价格表和约定税率不变。"
    footer={<>
      <span className="qe-foot push">{error?<span role="alert" className="red">{error}</span>:hint?<span role="status">{hint}</span>:<>当前含税{calc.complete?'合计':'暂计'} <strong>{yuan(calc.total)}</strong></>}</span>
      <button type="button" className="btn" onClick={close}>取消</button>
      <button data-coach="save" type="button" className="btn primary" onClick={submit}><Check/>保存并核验</button>
    </>}>
    <div className="qe" ref={grid}>
      <div className="spread qe-bar">
        <div className="row"><b>报价明细</b><span className="demo">{rows.length} 行</span>
          <small className="qe-help"><ClipboardPaste size={14}/> 可粘贴 Excel 区域，不含表头 · Tab 换格</small></div>
        <div className="row">
          <button className="line-btn" onClick={reset} disabled={draft===project}><RotateCcw/>还原本次编辑</button>
          <button className="btn sm" onClick={add}><Plus/>新增行</button>
        </div>
      </div>
      <LivePreview models={models} report={calc} rows={delayed.rows} target={target}/>
      <div className="qe-scroll" onPaste={paste} onKeyDown={navigate}>
        <table aria-label="编辑报价明细">
          <colgroup>{[5,13,18,8,8,8,8,12,15,5].map((w,i)=><col key={i} style={{width:w+'%'}}/>)}</colgroup>
          <thead><tr><th>#</th>{columns.map(([k,label],i)=><th key={k} className={i>=3?'qe-dec':''}>{label}</th>)}<th>移除</th></tr></thead>
          <tbody>{rows.slice(page*PAGE,(page+1)*PAGE).map((r,i)=><QuickRow key={r.id} {...{r,original:original.get(r.id),index:i+PAGE*page,onChange:change,remove}}/>)}</tbody>
        </table>
        {rows.length===0&&<div className="qe-none">还没有明细，请新增一行后填写或粘贴。</div>}
      </div>
      <datalist id="qe-units">{unitList.map(u=><option key={u} value={u}/>)}</datalist>
      <div className="spread qe-caption">
        <small>尺寸按米填。面积 = 长 × 宽 × 数量；已有总面积时留空长宽。金额留空自动计算。</small>
        {pages>1&&<div className="row"><button className="icon" aria-label="上一页" disabled={!page} onClick={()=>go(page-1)}><ChevronLeft/></button><small>{page+1} / {pages}</small>
          <button className="icon" aria-label="下一页" disabled={page+1===pages} onClick={()=>go(page+1)}><ChevronRight/></button></div>}
      </div>
      <div className="spread qe-bar">
        <div className="row"><b>原单汇总</b><small>{project.inclusive?'含税单价':'未税单价'} · 约定税率 {has(project.expectedRate)?project.expectedRate+'%':'未设置'}</small></div>
        <button data-coach="auto" className="text-btn" onClick={clearTotals}>汇总改为自动</button>
      </div>
      <div className="qe-summary">
        {labels.map(([k,label])=><label key={k} className="field">{label}
          <input data-qes={k} inputMode={k==='upper'?'text':'decimal'} maxLength={k==='upper'?140:32}
            className={diff(project[k],draft[k])?'qe-mod':''} value={draft[k]??''}
            onChange={e=>{warn('');tip('');preview({field:k});set({...draft,[k]:e.target.value})}}
            placeholder={k==='rate'?'0 ~ 100':calc.complete?'自动 · '+(k==='upper'?calc.upper:calc[k].toFixed(2)):'留空自动计算'}/>
        </label>)}
      </div>
    </div>
  </Modal>
}
