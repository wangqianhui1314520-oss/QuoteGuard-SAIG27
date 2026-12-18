// 本地表头分类器。训练集是通用列名示例，不学习或缓存用户表格。
// 字符 1~3 gram 的 TF-IDF 余弦近邻投票；样本类型用于交叉验证而不是猜数值。
// score 仅为匹配排序分，不是准确率。所有建议都应由用户核对。
const training = {
  name:'物料名称|物料详情|材料名称|制作项目描述|制作项目|制作物名称|制作物品|项目描述|物品描述|产品描述|商品描述|项目内容|品目名称|产品品名|物品品名|品项说明|物料描述|搭建内容|布展内容|采购内容|采购品目|采购物品|采购项目|广告品名|宣传品名称|活动道具|道具名称|设备名称|物资品名|服务内容|服务名称|费用名称|工程项目|项目明细|执行项目|展品名称|货品名|商品名|产品名|货名|货物明细|品项|商品或服务|商品和服务名称|名称及规格|品名及规格|product name|item description|material description|product description|goods description|description of goods|service item|item title|item name|article name|commodity|merchandise',
  place:'点位名称|点位描述|点位标识|安装点位|设置点位|陈列区位|安装区位|陈列位置|安装位置|摆放位置|摆放区域|布置场所|布展区位|摆放地点|布置地点|投放地点|场地区域|活动分区|所在展区|位置区域|展位名称|展位编号|展区|施工部位|布点|放置地点|投放点|使用地点|安装地|使用区域|场地分区|展位位置|install location|installation site|venue|placement|display zone|booth location|booth name|site name|location name|area name|zone name',
  unit:'单位|计量单位|测量单位|计量口径|物料单位|物资单位|材料单位|报价单位|价格单位|销售单位|采购计量单位|计数单位|计量方式|单位名称|单位符号|计费单位|单位简称|计量单元|unit of measure|unit of measurement|measure unit|pricing unit|sales unit|uom|units',
  length:'长度|长边|横长|画面长|成品长|成品长度|制作长度|物料长度|横向长度|横向尺寸|length|finished length|item length|length in metres',
  width:'宽度|高度|短边|纵宽|画面宽|画面高|成品高度|成品宽度|制作宽度|制作高度|物料宽度|纵向高度|纵向尺寸|width|height|finished width|item width|item height',
  spec:'规格|尺寸|规格及尺寸|外形尺寸|物料尺寸|制作规格|尺寸规格|成品规格|尺寸要求|成品大小|长宽尺寸|尺寸长宽|尺寸宽高|画面大小|物料规格|实际尺寸|尺寸长x宽|长x高|长x宽|宽x高|dimensions|finished size|item size|measurements|specification|product size|size l x w',
  qty:'数量|计数|件数|订制件数|订购件数|采购件数|计划件数|采购数量|需求数量|订货数量|订购数量|购买数量|订购量|采购量|需求量|用量|工程量|计划用量|实际用量|制作量|实报数量|成品数量|订制数量|配置数量|使用数量|安装数量|申报数量|执行数量|制作份数|印制份数|印量|幅数|台数|块数|套数|组数|件套数|总数|张数|个数|数量合计|物料数量|货物数量|订货量|qty|qnty|quantity|quantity ordered|ordered qty|order qty|quantity needed|number of items|number of pieces|pieces|order quantity|total qty|pcs|qty pcs|qty required|requested quantity',
  price:'单价|每件单价|每件价格|每件售价|每件报价|对客单价|对外单价|销售单价|报价单价|单项报价|单件价|每件价|单个价格|单件报价|单件价格|单项价|计费单价|投标单价|合同单价|结算单价|不含税单价|含税单价|含税单价元|不含税报价|含税报价|成交单价|核定单价|参考单价|参考定价|零售价|售价|结算价|成交价|协议价|市场价|挂牌价|执行价|单件金额|单方造价|定额单价|单价标准|unit price|unit rate|price per unit|per unit price|price each|price per piece|price per item|sales price|selling price|quoted unit price|price ea|price pcs|net unit price|unit selling price|unit charge|unitprice cny',
  amount:'金额|合价|小计|合计|总价|总额|行合价|单项总价|分项总价|单项总额|单项小计|总报价|总费用|总计金额|费用合计|明细合计|分项金额|分项合价|报价总额|金额合计|应付金额|合计价款|项目小计|价格合计|含税小计|含税总价|含税金额|未税总价|不含税总价|未税小计|不含税金额|合同金额|成交金额|本项金额|报价总价|总计|价款|合计报价|总金额|明细金额|总价格|报价小计|line amount|extended price|total price|line total|total amount|extended amount|net amount|total charge|sub total|item total|total value|total sum|gross amount|total incl vat',
  rate:'税率|税点|税率百分比|发票税率|含税税率|增值税税率|征收税率|开票税率|开票税点|销项税率|计税比例|征收率|增值税点|税金比例|发票税点|增值税比例|tax rate|vat rate|sales tax rate|gst rate|tax percentage|vat percent|vat %',
  ignore:'序号|项目编号|商品代码|型号|品牌|颜色|工艺说明|说明|备注|标识|日期|客户名称|公司名称|联系人姓名|供应商名称|采购单位|供货单位|单位地址|地址|联系电话|联系方式|税额|税款|税金|价税合计|大写金额|成本单价|采购单价|进货价|折扣率|折后金额|利润率|单件面积|合计面积|数量差异|单价差异|客户编号|成本金额|付款金额|预付款|已付金额|收款金额|单位成本|单价说明|数量备注|数量单位|unit cost|total cost|tax amount|tax total|client name|item number|product id|item code|item notes|unit discount|discount rate|shipping cost|customer name|company name|invoice number|date|remark'
}
// 同一前缀可以描述不同字段。加入对比样本，避免将「材料单价」混同「材料单位」。
for(const prefix of ['材料','物料','商品','产品','采购物品','成品','货品','项目','分项','道具']){
  for(const [key,suffix] of Object.entries({name:'名称',unit:'单位',price:'单价',qty:'数量',amount:'总价'})){
    training[key]+='|'+prefix+suffix
  }
}
training.name+='|布展物资|布展道具|制作明细|产品明细|展示物料|制作物料|定制物料|物品信息|服务明细|物料品项|采购商品名称|活动物料名称|工程项目名称|报价内容描述|物料及服务'
training.place+='|现场落位|点位区域|活动区域|展示区位|项目地点|安装地点|布置位置|陈列地点|活动地点|现场位置|落地点位|所在点位|布置点位名|display position'
training.qty+='|预估数量|制作数量|印刷份数|数量总计|物料用量|使用件数|购买件数|定制数量|预计数量|工程数量|生产数量'
training.price+='|计量单价|定制单价|出厂单价|商品价格|单件定价|报价单价|含税销售价格|product price|price per pc|item price|quotation per unit'
training.amount+='|单件总价|商品金额|分项总金额|结算金额|含税结算金额|售价合计|产品金额|金额含税|材料费总额|amount with tax|amount incl tax'
training.width+='|成品净宽|物料高度|成品净高'
training.length+='|成品净长'

const clean = value => String(value??'').normalize('NFKC').trim().toLowerCase()
// 规则匹配和近似匹配都必须先看完整列名，再去掉括号里的注解。
// 保留「采购数量」「采购物品」这类非价格字段。
export function isCostHeader(value){
  const label=clean(value).replace(/\s/g,'')
  return /成本|进货|进价|内部价|利润|cost/.test(label)||
    /采购|供货|供应|进项|内部|进销|拿货|purchase|buying|supplier|vendor|internal/.test(label)&&
    /价|金额|小计|合计|price|rate|amount|total/.test(label)
}
function tokens(value){
  const word=value.replace(/[×*✕]/g,'x').replace(/[^\p{L}\p{N}]/gu,'')
  const terms=new Set()
  for(let n=1;n<=3;n++)for(let i=0;i<=word.length-n;i++)terms.add(word.slice(i,i+n))
  return terms
}
function train(){
  const index=new Map(),docs=[]
  for(const [key,examples] of Object.entries(training)){
    for(const word of new Set(examples.split('|'))){
      const doc={key,word,weight:0}
      docs.push(doc)
      for(const term of tokens(word)){
        if(!index.has(term))index.set(term,{docs:[]})
        index.get(term).docs.push(doc)
      }
    }
  }
  const weight=(term,count=0)=>(1+Math.log((1+docs.length)/(1+count)))**2*[0,0.45,1,1.1][term.length]
  for(const [term,bucket] of index){
    bucket.weight=weight(term,bucket.docs.length)
    for(const d of bucket.docs)d.weight+=bucket.weight
  }
  return function neighbors(word){
    const overlap=new Map()
    let mass=0
    for(const term of tokens(word)){
      const bucket=index.get(term)
      if(!bucket){mass+=weight(term)*0.5;continue}
      mass+=bucket.weight
      for(const d of bucket.docs)overlap.set(d,(overlap.get(d)||0)+bucket.weight)
    }
    const votes=new Map()
    for(const [d,n] of overlap){
      const similarity=n/Math.sqrt(d.weight*mass)
      if(similarity<0.23)continue
      const group=votes.get(d.key)||[]
      group.push({word:d.word,similarity})
      votes.set(d.key,group)
    }
    const ranked=[]
    for(const [key,group] of votes){
      group.sort((a,b)=>b.similarity-a.similarity)
      const best=group[0]
      const support=group.slice(1,4).reduce((sum,v)=>sum+v.similarity,0)
      ranked.push({key,word:best.word,score:best.similarity+0.14*support})
    }
    return ranked.sort((a,b)=>b.score-a.score)
  }
}
const neighbors=train()
const excluded=/成本|采购单价|进价|进货价|进货单价|采购价|供货单价|利润|折扣|差价|差额|差异|赠送|库存|折后|优惠|税金金额|税额|税款|大写|客户|联系人|供应商|公司|电话|日期|编号|备注|序号|编码|收款|付款|折让|面积|原价|cost|discount|item\s*(?:no\b|code|id\b)|profit|customer|client|invoice\s*(?:number|no\b)|weight|payment|balance|freight|(?:tax|vat)\s*(?:amount|value|paid|charge|total)|(?:amount|total)\s*(?:vat|tax)\b/
const ambiguous=/^(?:rate|tax|unitamount|unitvalue|unitquantity|amountperunit|数量单位|单件数量|金额单位|单位数量|税率单位|计价标准|总计单价)$|税[点费率]金额|折价|打折|供应单位|供应价|供应单价|税金|(?:单价|售价).*(?:数量|件数|用量|总价|小计|合计)|(?:数量|件数|用量).*(?:单价|售价|金额)/
const numeric=/^[¥￥]?[+-]?(?:\d+(?:,\d{3})*(?:\.\d+)?|\.\d+)元?$/
const dimension=/^\d+(?:\.\d+)?(?:mm|cm|m|毫米|厘米|米)?$/
const pair=/^\d+(?:\.\d+)?(?:mm|cm|m|毫米|厘米|米)?[×*x✕✖]\d/
const unit=/^(?:个|件|只|组|套|米|平|延米|平米|平方米|平方|台|块|幅|张|份|面|次|项|辆|天|批|人|座|条|把|对|根|套装|场|卷|箱|片|支|m|m2|pcs?|sets?|ea|units?|sqm)$/
function sampleFit(key,rows,col){
  const sample=[]
  for(const row of rows){
    const value=row?.[col]
    if(value==null||value==='')continue
    const s=clean(value).replace(/\s/g,'')
    if(!s||/^[-—/]+$/.test(s))continue
    sample.push(s)
    if(sample.length>=8)break
  }
  if(!sample.length)return {boost:0,reason:'请核对列内容'}
  const tests={
    unit:[v=>unit.test(v),'常用单位'],
    spec:[v=>pair.test(v),'长宽格式'],
    length:[v=>dimension.test(v),'尺寸数值'],
    width:[v=>dimension.test(v),'尺寸数值'],
    name:[v=>!numeric.test(v)&&!unit.test(v)&&!pair.test(v),'文本'],
    place:[v=>!numeric.test(v)&&!unit.test(v)&&!pair.test(v),'文本'],
    rate:[v=>/^\d+(?:\.\d+)?%?$/.test(v)&&Number(v.replace('%',''))<=100,'税率数值']
  }
  const [valid,kind]=tests[key]||[v=>numeric.test(v),'数值']
  const ratio=sample.filter(valid).length/sample.length
  if(ratio<0.6)return null
  return {boost:ratio*0.1,reason:'样本为'+kind}
}

export function inferColumns(headers,sampleRows=[],fields={}){
  const reserved=new Set(Object.values(fields))
  const candidates=new Map()
  headers.forEach((raw,col)=>{
    if(reserved.has(col)||typeof raw!=='string'||raw.length>72)return
    const label=clean(raw)
    if(!label||isCostHeader(label)||excluded.test(label)||/[:：=]/.test(label))return
    // 仅移除单位注解；例如「单价(成本)」需先按成本列排除。
    const word=label.replace(/[(【\[]\s*(?:元(?:\/[^)]{1,8})?|人民币|rmb|cny|含税|未税|不含税|税前|税后|mm|cm|m|毫米|厘米|米|台|个|件|张|块|份|%|¥)\s*[)】\]]/g,'')
      .replace(/[¥￥]/g,'').replace(/(?:[\/_\s-](?:元|mm|cm|m|rmb|cny))$/,'').trim()
    if(word.length<2||word.length>38||!/[a-z\u3400-\u9fff]/.test(word)||ambiguous.test(word.replace(/[\s._-]/g,'')))return
    const [best,second]=neighbors(word)
    if(!best||best.key==='ignore'||fields[best.key]!=null||best.score<0.49)return
    if(second&&best.score-second.score<0.12)return
    if((/单价/.test(word)&&best.key!=='price')||(/总价|总额|小计/.test(word)&&best.key!=='amount')||
      (/数量|件数|qty|quantity/.test(word)&&best.key!=='qty')||(/单位/.test(word)&&best.key!=='unit'))return
    if(best.key==='amount'&&/^[a-z]/.test(word)&&!/(amount|total|price|value|sum)/.test(word))return
    const fit=sampleFit(best.key,sampleRows,col)
    if(!fit)return
    const score=Math.min(0.98,Math.round((best.score*0.78+fit.boost)*100)/100)
    if(score<0.51)return
    const group=candidates.get(best.key)||[]
    group.push({key:best.key,col,score,reason:'近似「'+best.word+'」 · '+fit.reason})
    candidates.set(best.key,group)
  })
  const result=[]
  for(const group of candidates.values()){
    // 例如两列同时给出含税与未税售价，交给用户选，禁止凭列顺序决定。
    if(group.length===1)result.push(group[0])
  }
  return result.sort((a,b)=>a.col-b.col)
}
