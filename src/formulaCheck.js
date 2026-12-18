import Decimal from 'decimal.js'

// Small, closed grammar for checking numeric caches. Never interpret workbook
// text as code or follow cross-sheet references; null means manual verification.
const D=Decimal.clone({precision:34,rounding:Decimal.ROUND_HALF_UP})
const number=/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i
const fail=()=>{throw Error('unsupported formula')}
export function formulaResult(expression,getCell){
  if(typeof expression!=='string'||expression.length>8192||typeof getCell!=='function')return null
  try{
    const text=expression.trim().replace(/^=/,'').trim()
    const token=/\s*(\x24?[a-z]{1,3}\x24?[1-9]\d*|(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?|round|sum|[+\-*/(),:%])/iy
    const tokens=[]
    while(token.lastIndex<text.length){
      const m=token.exec(text)
      if(!m||tokens.length>=2048)return null
      tokens.push(m[1].toUpperCase())
    }
    let pos=0,depth=0,budget=16000
    const eat=s=>tokens[pos]===s?(pos++,true):false
    const requireToken=s=>{if(!eat(s))fail()}
    function address(v){
      const m=/^\$?([A-Z]{1,3})\$?([1-9]\d*)$/.exec(v)
      if(!m)fail()
      const col=[...m[1]].reduce((a,c)=>a*26+c.charCodeAt(0)-64,0)
      if(col>16384||+m[2]>1048576)fail()
      return [+m[2],col]
    }
    function read(row,col){
      if(--budget<0)fail()
      const val=getCell(row,col)
      if(val===undefined||val===null)return new D(0)
      if(typeof val!=='number'&&typeof val!=='string')fail()
      const s=String(val).trim()
      if(!s)return new D(0)
      const pct=s.endsWith('%'),raw=pct?s.slice(0,-1).trim():s
      if(raw.length>128||!number.test(raw))fail()
      const n=new D(raw)
      if(!n.isFinite())fail()
      return pct?n.div(100):n
    }
    function sum(){
      let result=new D(0)
      do{
        if(tokens[pos+1]!==':')result=result.plus(add())
        else{
          const [r,c]=address(tokens[pos++])
          requireToken(':')
          const [rr,cc]=address(tokens[pos++])
          if((Math.abs(r-rr)+1)*(Math.abs(c-cc)+1)>budget)fail()
          for(let i=Math.min(r,rr);i<=Math.max(r,rr);i++)
            for(let j=Math.min(c,cc);j<=Math.max(c,cc);j++)result=result.plus(read(i,j))
        }
      }while(eat(','))
      return result
    }
    function atom(){
      if(++depth>40)fail()
      let negative=false
      while(tokens[pos]==='+'||tokens[pos]==='-')if(tokens[pos++]==='-')negative=!negative
      let out
      if(eat('(')){out=add();requireToken(')')}
      else if(eat('SUM')){requireToken('(');out=sum();requireToken(')')}
      else if(eat('ROUND')){
        requireToken('(')
        const v=add()
        requireToken(',')
        const digits=add().toNumber()
        requireToken(')')
        if(!Number.isInteger(digits)||Math.abs(digits)>30)fail()
        out=digits>=0?v.toDecimalPlaces(digits):v.toNearest(new D(10).pow(-digits))
      }else{
        const t=tokens[pos++]
        out=number.test(t)?new D(t):read(...address(t))
      }
      if(eat('%'))out=out.div(100)
      depth--
      return negative?out.negated():out
    }
    function mul(){
      let n=atom()
      while(tokens[pos]==='*'||tokens[pos]==='/'){
        const op=tokens[pos++],v=atom()
        if(op==='/'&&v.isZero())fail()
        n=op==='*'?n.times(v):n.div(v)
      }
      return n
    }
    function add(){
      let n=mul()
      while(tokens[pos]==='+'||tokens[pos]==='-'){
        const op=tokens[pos++],v=mul()
        n=op==='+'?n.plus(v):n.minus(v)
      }
      return n
    }
    const result=add().toNumber()
    return pos===tokens.length&&Number.isFinite(result)?result||0:null
  }catch{return null}
}
