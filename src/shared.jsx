import React,{useEffect,useRef,useState} from 'react'
import {X,AlertTriangle,ChevronDown} from 'lucide-react'
import {money,audit,fixIssue,demoProject} from './engine.js'
export const uid=()=>crypto.randomUUID()
export const today=()=>new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10)
export const dateTime=t=>new Date(t).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false})
export const stamp=()=>new Date().toISOString()
export const has=n=>n!=null&&String(n).trim()!==''
export const yuan=n=>money(n)==='—'?'—':'¥'+money(n)
export const signed=n=>(n<0?'−':n>0?'+':'')+yuan(Math.abs(n))
export const unitList=['㎡','米','个','套','件','块','台','场','项','天','张','组','人','卷','箱','次','小时']
export const blankRow=()=>({id:uid(),place:'',name:'',unit:'个',length:'',width:'',qty:1,price:'',amount:''})
export const baseline=()=>{const p=demoProject();return {...p,client:p.client||'江城创意节组委会',code:'Q-2026-027',date:p.date||today(),demo:true}}
export const entry=(p)=>({p,original:p,history:[],at:stamp()})
export function initial(){
 const p=baseline()
 return {active:p.id,company:{name:'蜂鸟创意',contact:'',phone:'',address:'',note:'以上报价自出具之日起 15 日内有效。',rate:6,prefix:'Q',inclusive:false},catalog:p.prices,projects:[entry(p)]}
}
export {forecast} from './engine.js'
export async function api(path,options={}){
 const res=await fetch('/api/'+path,{...options,headers:{'Content-Type':'application/json'}})
 const body=await res.json()
 if(!res.ok)throw Object.assign(new Error(body.error||'本机服务无响应'),{status:res.status})
 return body
}
export function downloadJSON(obj,name){
 const url=URL.createObjectURL(new Blob([JSON.stringify(obj,null,2)],{type:'application/json'}))
 const a=document.createElement('a');a.href=url;a.download=name+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1500)
}
export function Modal({title,sub,children,close,width=580,footer}){
 const el=useRef()
 useEffect(()=>{
   const prev=document.activeElement,dialog=el.current
   const f=e=>{if(e.key==='Escape')close()
   if(e.key==='Tab'){const items=Array.from(dialog.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled)')).filter(x=>x.offsetParent);const first=items[0],last=items.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}}}
   document.addEventListener('keydown',f)
   const old=document.body.style.overflow;document.body.style.overflow='hidden';dialog.focus()
   return ()=>{document.removeEventListener('keydown',f);document.body.style.overflow=old;prev?.focus({preventScroll:true})}
 },[])
 return <div className="overlay" onMouseDown={e=>{if(e.currentTarget===e.target)close()}}><section ref={el} role="dialog" aria-modal="true" tabIndex={-1} aria-label={title} className="dialog" style={{maxWidth:width}}>
 <div className="dialog-head spread"><div><h2>{title}</h2>{sub&&<p>{sub}</p>}</div><button aria-label="关闭" onClick={close} className="icon"><X/></button></div>
 <div className="dialog-body">{children}</div>
 {footer&&<div className="dialog-foot">{footer}</div>}
 </section></div>
}
export function Confirm({title,body,action,label='确定',danger,close}){
 return <Modal title={title} close={close} width={450} footer={<><button className="btn" onClick={close}>取消</button><button className={danger?'btn danger':'btn primary'} onClick={()=>{close();action()}}>{label}</button></>}><div className="confirm-body">{body}</div></Modal>
}
export function Field({label,obj,set,k,children,hint,...props}){
 const attr={value:obj[k]??'',onChange:e=>set({...obj,[k]:e.target.value}),...props}
 return <label className="field"><span>{label}</span>{children?<select {...attr}>{children}</select>:<input {...attr}/>}{hint&&<small>{hint}</small>}</label>
}
export function Drop({label,items,primary,icon:Icon}){
 const [open,set]=useState(false),ref=useRef()
 useEffect(()=>{const check=e=>{if(!ref.current?.contains(e.target)||e.key==='Escape')set(false)};document.addEventListener('mousedown',check);document.addEventListener('keydown',check);return()=>{document.removeEventListener('mousedown',check);document.removeEventListener('keydown',check)}},[])
 return <div className="drop" ref={ref}><button className={'btn '+(primary?'primary':'')} aria-expanded={open} aria-label={label} onClick={()=>set(!open)}><Icon/>{label}<ChevronDown size={14}/></button>{open&&<div className="drop-panel">{items.map(([text,Sym,fn])=><button key={text} onClick={()=>{set(false);fn()}}><Sym/>{text}</button>)}</div>}</div>
}
