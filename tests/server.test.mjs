// node --test tests/server.test.mjs
// These tests use disposable storage and loopback simulators only.
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import https from 'node:https'
import { mkdtempSync, mkdirSync, realpathSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, basename } from 'node:path'
import { once } from 'node:events'
import { createApp } from '../server.mjs'

async function start(t,server) {
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(async ()=>{if (server.listening) await close(server)})
  return 'http://127.0.0.1:' + server.address().port
}
async function close(server) {
  server.close()
  server.closeAllConnections()
  await once(server,'close')
}
async function setup(t) {
  const base=realpathSync(tmpdir())
  const root=mkdtempSync(join(base,'quoteguard-test-'))
  const config={directory:join(root,'data'), dist:join(root,'dist')}
  mkdirSync(config.dist)
  writeFileSync(join(config.dist,'index.html'),'<main>报价卫士</main>')
  t.after(async ()=>{
    if (app.listening) await close(app)
    const target=realpathSync(root)
    assert.equal(dirname(target),base)
    assert.match(basename(target),/^quoteguard-test-[a-zA-Z0-9]{6}$/)
    rmSync(target,{recursive:true,force:true,maxRetries:5,retryDelay:80})
  })
  let app=createApp(config)
  let addr=await start(t,app)
  const request=(path,method='GET',body,extra={})=>fetch(addr+'/api/'+path,{
    method,headers:{Origin:addr,'Content-Type':'application/json',...extra},body:JSON.stringify(body)
  })
  const call=async (path,method,body)=>{
    const resp=await request(path,method,body)
    const result=await resp.json()
    assert.equal(resp.status,200,result.error)
    return result
  }
  return {
    addr,request,call,config,
    async restart(){
      await close(app)
      app=createApp(config)
      addr=await start(t,app)
    }
  }
}

test('评委入口仅获取模型描述，不读取企业数据，且不接受写入',async t=>{
  const {call,request}=await setup(t)
  const state=await call('state')
  await call('state','PUT',{version:state.version,data:{client:'此处模拟内部字段',items:['不应随评委入口返回']}})
  assert.deepEqual(await call('judge'),{models:[]})
  assert.equal((await request('judge','PUT',{})).status,404)
  assert.equal((await call('state')).version,state.version+1)
})

test('服务入口仅允许本机、同源和 JSON；拦截静态区外路径',async t=>{
  const {addr,request,call}=await setup(t)
  assert.deepEqual(await call('health'),{ok:true,app:'QuoteGuard'})
  const home=await fetch(addr)
  assert.match(await home.text(),/报价卫士/)
  assert.match(home.headers.get('content-security-policy'),/connect-src 'self'/)
  assert.equal((await fetch(addr+'/data/quoteguard.sqlite')).status,404)
  assert.equal((await fetch(addr+'/%2e%2e%2fdata/quoteguard.sqlite')).status,400)
  assert.equal((await request('state','PUT',{}, {Origin:'https://example.invalid'})).status,403)
  assert.equal((await request('state','PUT',{}, {'Content-Type':'text/plain'})).status,415)
  assert.equal((await request('state','PUT',{data:[],version:0})).status,400)
  assert.equal((await request('state','PUT',{data:{},version:-1})).status,400)
  assert.equal((await request('ask','POST',{prompt:'x'.repeat(260*1024)})).status,413)
  const reply=await new Promise((ok,bad)=>{
    http.get(addr+'/api/health',{headers:{Host:'example.invalid'}},res=>{res.resume();ok(res.statusCode)}).on('error',bad)
  })
  assert.equal(reply,403)
})

test('新工作区、并发保存冲突、关闭重开一致',async t=>{
  const {request,call,restart}=await setup(t)
  assert.deepEqual(await call('state'),{data:null,version:0,models:[]})
  const data={company:{name:'测试企业'},projects:[{rows:[{name:'展板',qty:3,price:66.23}]}]}
  const responses=await Promise.all([request('state','PUT',{version:0,data}),request('state','PUT',{version:0,data})])
  assert.deepEqual(responses.map(x=>x.status).sort(),[200,409])
  assert.deepEqual(await call('state'),{data,models:[],version:1})
  await restart()
  assert.deepEqual(await call('state'),{data,models:[],version:1})
  assert.deepEqual(await call('state','PUT',{version:1,data:{...data,code:'A-1'}}),{version:2})
})

test('本机四种协议与多模型并行、加密凭据重启后复用、删除模型',async t=>{
  const {request,call,config,restart}=await setup(t)
  const samples=[]
  const endpoint=await start(t,http.createServer(async (req,res)=>{
    let txt=''
    for await (const chunk of req) txt+=chunk
    samples.push({url:req.url,headers:req.headers,body:JSON.parse(txt)})
    const answer={
      '/v1/chat/completions':{choices:[{message:{content:'openai 正常'}}]},
      '/api/chat':{message:{content:'ollama 正常'}},
      '/v1/messages':{content:[{text:'anthropic 正常'}]},
      '/v1beta/models/mock:generateContent':{candidates:[{content:{parts:[{text:'gemini 正常'}]}}]},
    }[req.url]
    res.end(JSON.stringify(answer))
  }))
  let entries=[]
  const key='mock-local-secret-value-abc123'
  for (const protocol of ['openai','ollama','anthropic','gemini']) {
    const url=protocol==='openai' ? endpoint+'/v1/' : endpoint.replace('127.0.0.1','localhost')
    const response=await call('models','POST',{protocol,name:protocol,model:'mock',url,key})
    assert.ok(!JSON.stringify(response).includes(key))
    entries=response.models
  }
  assert.equal(entries.length,4)
  assert.ok(entries.every(x=>x.hasKey))
  const one=entries[0]
  const saved=await call('models','POST',{...one,name:'测试',key:''})
  assert.equal(saved.models.find(x=>x.id===one.id).hasKey,true)
  assert.equal((await request('models','POST',{...one,url:'https://new.invalid'})).status,400)
  await restart()
  const state=await call('state')
  assert.equal(state.models.length,4)
  assert.ok(!JSON.stringify(state).includes(key))
  assert.ok(!readFileSync(join(config.directory,'quoteguard.sqlite')).includes(key))
  const results=await Promise.all(entries.map(e=>call('ask','POST',{id:e.id,task:'draft',prompt:'模拟物料'})))
  for (const [i,entry] of entries.entries()) assert.equal(results[i].text,entry.protocol+' 正常')
  assert.equal(samples.length,4)
  assert.ok(samples.every(x=>JSON.stringify(x.body).includes('模拟物料')))
  for (const sample of samples) {
    if (sample.url.includes('models/')) assert.equal(sample.headers['x-goog-api-key'],key)
    else if (sample.url.includes('messages')) assert.equal(sample.headers['x-api-key'],key)
    else assert.equal(sample.headers.authorization,'Bearer '+key)
  }
  const deleted=await call('models/'+one.id,'DELETE')
  assert.ok(!deleted.models.some(x=>x.id===one.id))
  assert.equal((await request('ask','POST',{id:one.id,task:'test'})).status,404)
})

test('云服务只接收固定样例，草稿被阻止；重定向、错误详情和凭据不传给浏览器',async t=>{
  const {request,call}=await setup(t)
  const requests=[]
  const key='mock-cloud-placeholder'
  const local=await start(t,http.createServer(async (req,res)=>{
    let data=''
    for await (const c of req) data+=c
    requests.push(data)
    if (requests.length===3) {
      res.writeHead(302,{Location:local+'/malicious'})
      res.end(key)
    } else res.end(JSON.stringify({choices:[{message:{content:'OK '+key}}]}))
  }))
  // No DNS, TLS, or third-party traffic. Replace only the transport in this test.
  t.mock.method(https,'request',(url,options,cb)=> {
    assert.equal(url.href,'https://llm.invalid/v1/chat/completions')
    return http.request(local+url.pathname,{...options,lookup:undefined},cb)
  })
  const input={url:'https://llm.invalid/v1',model:'mock',name:'云端测试',protocol:'openai',key}
  const {models:[{id}]}=await call('models','POST',input)
  const prompt='此处为不应转发的客户资料'
  assert.equal((await request('ask','POST',{id,task:'draft',prompt})).status,403)
  assert.equal(requests.length,0)
  for (const task of ['test','audit']) {
    const result=await call('ask','POST',{id,task,prompt})
    assert.ok(!result.text.includes(key))
  }
  assert.ok(!requests[0].includes(prompt)&&!requests[1].includes(prompt))
  assert.ok(requests[1].includes('4579.20')&&!requests[1].includes('4558.00'))
  const error=await request('ask','POST',{id,task:'test'})
  assert.equal(error.status,502)
  assert.ok(!(await error.text()).includes(key))
  assert.equal(requests.length,3)
  for (const bad of [
    {url:'http://llm.invalid'},{url:'https://127.0.0.2'},{url:'https://192.168.1.1'},
    {url:'https://169.254.169.254'},{url:'https://u:p@llm.invalid'},{url:'https://llm.invalid/?key=open'},
    {protocol:'ollama'},{protocol:'unknown'},{url:local,model:'demo:cloud'},
  ]) assert.equal((await request('models','POST',{...input,...bad})).status,400)
})

test('Kimi 云端通用指引：两次请求内容完全一样、无客户字段，禁止自带内容，错误格式不生效', async t=>{
  const {call,request}=await setup(t)
  const outbound=[]
  const guide=Object.fromEntries('area qty price amount missing tax total upper other ok'.split(' ').map(k=>[k,'请逐项核对']))
  const local=await start(t,http.createServer(async(req,res)=>{
    let data=''
    for await (const b of req)data+=b
    outbound.push(data)
    const content=outbound.length<=2?JSON.stringify(guide):'unexpected'
    res.end(JSON.stringify({choices:[{message:{content}}]}))
  }))
  t.mock.method(https,'request',(url,options,cb)=>{
    assert.equal(url.href,'https://llm.markyin.com/v1/chat/completions')
    assert.equal(options.headers.Authorization,'Bearer mock-testing-only')
    return http.request(local+url.pathname,{...options,lookup:undefined},cb)
  })
  const {models:[{id}]}=await call('models','POST',{model:'kimi-k3.1-pro',protocol:'openai',name:'Kimi',url:'https://llm.markyin.com/v1',key:'mock-testing-only'})
  for(const version of [0,1]){
    await call('state','PUT',{version,data:{private:'client-not-for-network-'+version,amount:515475}})
    const {guide:actual}=await call('ask','POST',{id,task:'guide'})
    assert.deepEqual(actual,guide)
  }
  assert.equal(outbound.length,2)
  assert.equal(outbound[0],outbound[1])
  assert.equal(JSON.parse(outbound[0]).model,'kimi-k3.1-pro')
  assert.doesNotMatch(outbound[0],/client-not-for-network|515475|mock-testing-only/)
  for(const extra of [{prompt:'private'},{details:{company:'client-not-for-network'}}]){
    assert.equal((await request('ask','POST',{task:'guide',id,...extra})).status,400)
  }
  assert.equal(outbound.length,2)
  assert.equal((await request('ask','POST',{task:'guide',id})).status,502)
})
