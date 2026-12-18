import React,{useLayoutEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {ArrowLeft,ChevronRight,MousePointerClick,Keyboard,X,Check} from 'lucide-react'

const px=n=>Math.round(n)+'px'
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b))
function position(target,tip,lamp){
 const view=window.visualViewport,x=view?.offsetLeft||0,y=view?.offsetTop||0
 const width=view?.width||document.documentElement.clientWidth,height=view?.height||innerHeight
 const right=x+width,bottom=y+height
 const t=target.getBoundingClientRect(),w=tip.offsetWidth,h=tip.offsetHeight
 const midX=t.left+t.width/2,midY=t.top+t.height/2
 const pad=12,gap=23
 const opts=[
   ['top',t.bottom+gap,midX-w/2,bottom-t.bottom-h-gap-pad],
   ['bottom',t.top-h-gap,midX-w/2,t.top-y-h-gap-pad],
   ['right',midY-h/2,t.left-w-gap,t.left-x-w-gap-pad],
   ['left',midY-h/2,t.right+gap,right-t.right-w-gap-pad]
 ]
 // Prefer a short vertical path on small screens. At the ends of tables,
 // keep enough of the row clear so the user can still read the values.
 const sideFirst=width>850&&['download','verify','save','export','apply','add','auto'].includes(tip.dataset.step)
 const choices=sideFirst?[...opts.slice(2),...opts.slice(0,2)]:opts
 const [side,top,left]=choices.find(a=>a[3]>=0)||opts.sort((a,b)=>b[3]-a[3])[0]
 const l=clamp(left,x+pad,right-w-pad),u=clamp(top,y+pad,bottom-h-pad)
 tip.dataset.side=side
 Object.assign(tip.style,{left:px(l),top:px(u),visibility:'visible'})
 tip.style.setProperty('--arrow-x',px(clamp(midX-l,18,w-18)))
 tip.style.setProperty('--arrow-y',px(clamp(midY-u,18,h-18)))
 Object.assign(lamp.style,{left:px(t.left-5),top:px(t.top-5),width:px(t.width+10),height:px(t.height+10),visibility:'visible'})
}

export default function Coach({list,i,back,leave,swap,finish,failure}){
 const [step,group,title,body]=list[i]
 const [host,setHost]=useState(null),[retry,setRetry]=useState(false),[wrong,wrongValue]=useState(false)
 const box=useRef(null),halo=useRef(null)
 const move=useRef({back,leave,swap})
 move.current={back,leave,swap}
 const isInput=step==='amount',last=i===list.length-1
 useLayoutEffect(()=>{
   // Native <dialog> lives in the browser's top layer. The coach must be its
   // child as well, otherwise the guide would be dimmed and unable to receive clicks.
   const dialog=document.querySelector('dialog.qs-dialog')
   setHost(dialog||document.body)
 },[])
 useLayoutEffect(()=>{
  if(!host)return
  const tip=box.current,lamp=halo.current
  const target=document.querySelector('[data-coach="'+step+'"]')
  if(!target){setRetry(true);return}
  const oldDesc=target.getAttribute('aria-describedby')
  target.setAttribute('aria-describedby','coach-instruction')
  target.classList.add('coach-target')
  const shake=()=>{
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
      lamp.animate([{outlineOffset:'0px'},{outlineOffset:'6px'},{outlineOffset:'0px'}],{duration:340})
  }
  const guard=e=>{
    if(tip.contains(e.target)||target.contains(e.target)||e.target?.closest?.('a[download]')&&e.isTrusted===false)return
    e.preventDefault();e.stopImmediatePropagation()
    if(e.type==='pointerdown')shake()
  }
  const keys=e=>{
    if(e.key==='Escape'){
      e.preventDefault();e.stopImmediatePropagation();move.current.leave();return
    }
    if(e.key==='Tab'){
      const buttons=[target,...tip.querySelectorAll('button')].filter(n=>!n.disabled)
      const j=buttons.indexOf(document.activeElement)
      e.preventDefault();e.stopImmediatePropagation()
      buttons[(j+(e.shiftKey?-1:1)+buttons.length)%buttons.length]?.focus({preventScroll:true});return
    }
    if(target===e.target&&isInput&&!e.isComposing&&['ArrowDown','ArrowUp','Enter'].includes(e.key)){
      e.preventDefault();e.stopImmediatePropagation();shake();return
    }
    if(e.target!==target&&!tip.contains(e.target)&&!e.metaKey&&!e.ctrlKey){
      if([' ','Enter'].includes(e.key)){e.preventDefault();e.stopImmediatePropagation()}
    }
  }
  let raf,waiting,focused=false
  const track=()=>{
    if(!target.isConnected)return
    if(!target.getClientRects().length){raf=requestAnimationFrame(track);return}
    if(!focused){
      focused=true
      target.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'})
      target.focus({preventScroll:true})
      if(isInput)target.select()
    }
    position(target,tip,lamp)
  }
  const layout=()=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(track)}
  const center=()=>{focused=false;layout()}
  // People often click again before typing. Replace the example amount, not just part of it.
  const holdSelection=e=>{
    if(e.button===0&&document.activeElement===target){
      e.preventDefault()
      target.select()
    }
  }
  let selectTimer
  const selectAmount=()=>{selectTimer=setTimeout(()=>{if(document.activeElement===target)target.select()},0)}
  const change=()=>{
    clearTimeout(selectTimer)
    wrongValue(!['','4','48','480','480.0','480.00'].includes(target.value.normalize('NFKC').trim()))
  }
  const resize=new ResizeObserver(layout)
  resize.observe(target);resize.observe(tip)
  const panel=target.closest('.dialog,.qs-shell,.inspect,.board')
  if(panel)resize.observe(panel)
  const listen=['pointerdown','mousedown','click','dblclick','drop','dragover','contextmenu','focusin','touchstart']
  for(const name of listen)document.addEventListener(name,guard,{capture:true,passive:false})
  document.addEventListener('keydown',keys,true)
  if(isInput){
    target.addEventListener('input',change)
    target.addEventListener('mousedown',holdSelection)
    target.addEventListener('click',selectAmount)
  }
  window.addEventListener('resize',layout)
  window.addEventListener('scroll',layout,true)
  window.visualViewport?.addEventListener('resize',layout)
  window.visualViewport?.addEventListener('scroll',layout)
  const reveal=()=>{if(!target.disabled&&!focused)center();else layout()}
  const obs=new MutationObserver(reveal)
  obs.observe(target,{attributes:true,attributeFilter:['disabled']})
  waiting=setTimeout(()=>{if(!focused||target.disabled)setRetry(true)},8000)
  layout()
  return ()=>{
    cancelAnimationFrame(raf);clearTimeout(waiting);resize.disconnect();obs.disconnect()
    target.classList.remove('coach-target')
    if(oldDesc==null)target.removeAttribute('aria-describedby')
    else target.setAttribute('aria-describedby',oldDesc)
    for(const name of listen)document.removeEventListener(name,guard,true)
    document.removeEventListener('keydown',keys,true)
    target.removeEventListener('input',change)
    clearTimeout(selectTimer)
    target.removeEventListener('mousedown',holdSelection)
    target.removeEventListener('click',selectAmount)
    window.removeEventListener('resize',layout)
    window.removeEventListener('scroll',layout,true)
    window.visualViewport?.removeEventListener('resize',layout)
    window.visualViewport?.removeEventListener('scroll',layout)
  }
 },[host,step,isInput])
 if(!host)return null
 const Icon=isInput?Keyboard:MousePointerClick
 return createPortal(<>
  <div className="coach-lamp" ref={halo} aria-hidden="true"/>
  <section className={'coach-card'+(retry?' coach-retry':'')} ref={box} role="region" aria-label="手把手引导" data-step={step}>
    <div className="coach-line"><b><Icon size={16}/>{group}</b><span>{i+1} / {list.length}</span><button onClick={leave} aria-label="退出练习" title="退出练习 (Esc)">退出练习<X size={14}/></button></div>
    <div className="coach-meter" aria-hidden="true">{list.map(([k],n)=><i className={n<=i?'done':''} key={k}/>)}</div>
    <div id="coach-instruction" aria-live="polite" aria-atomic="true"><h3>{title}</h3>
      <p>{failure|| (retry?'若控件未就绪，请退回上一步重新操作，或退出练习。':body)}</p>
      {wrong&&<div className="coach-wrong">再算一下：4 × 2 × 60 = 480。输入 480 即可。</div>}
    </div>
    <div className="coach-foot">
     {i>0?<button onClick={back}><ArrowLeft size={14}/>上一步</button>:<button onClick={swap}>{step==='repair'?'练习标准报价':'练习原表整改'}<ChevronRight size={14}/></button>}
     {last?<button onClick={finish}><Check size={14}/>不下载，完成练习</button>:<span>{isInput?'填对后自动继续':'点击高亮处继续'}</span>}
    </div>
  </section>
 </>,host)
}
