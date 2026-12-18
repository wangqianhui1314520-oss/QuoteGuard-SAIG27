// 金额核算和核验保持纯函数；浏览器、离线测试、导出使用同一套口径。
import Decimal from 'decimal.js'
const D = Decimal.clone({ precision: 64, rounding: Decimal.ROUND_HALF_UP })
const ZERO = new D(0)
const blank = x => x == null || String(x).trim() === ''
const text = x => String(x ?? '').normalize('NFKC').trim()
const norm = x => text(x).toLowerCase().replace(/\s+/g, '')
const round = n => n.toDecimalPlaces(2)
const yuan = n => Number(round(n).toFixed(2))

// 禁止将空值、部分合法文本、科学计数法攻击或错误千分位误读为有效数字。
function decimal(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? new D(value) : null
  if (value instanceof D) return value.isFinite() ? value : null
  const s = text(value).replace(/^(?:¥|人民币)\s*/, '').replace(/元$/, '').trim()
  if (s.length > 36 || !/^[+-]?(?:(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d*)?|\.\d+)$/.test(s)) return null
  return new D(s.replaceAll(',', ''))
}

const digits = '零壹贰叁肆伍陆柒捌玖'
const shifts = ['', '拾', '佰', '仟']
const places = ['', '万', '亿', '万亿', '亿亿']
function groupText(chunk) {
  let result = '', gap = false
  for (let i = 0; i < chunk.length; i++) {
    if (chunk[i] === '0') { gap = result !== ''; continue }
    result += (gap ? '零' : '') + digits[Number(chunk[i])] + shifts[chunk.length - 1 - i]
    gap = false
  }
  return result
}

// 四位一组。低位组不足千位或中间隔空组时补一个零，角位为零、分不为零时同理。
function uppercaseRMB(value) {
  const input = decimal(value)
  if (!input || input.abs().gte('1e19')) return ''
  const n = round(input)
  const [whole, fraction] = n.abs().toFixed(2).split('.')
  let integral = '', gap = false
  const chunks = whole.match(/\d{1,4}(?=(?:\d{4})*$)/g)
  chunks.forEach((chunk, i) => {
    if (!Number(chunk)) { gap = true; return }
    if (integral && (gap || Number(chunk) < 1000)) integral += '零'
    integral += groupText(chunk) + places[chunks.length - i - 1]
    gap = false
  })
  const [jiao, fen] = fraction.split('').map(Number)
  const cents = (jiao ? digits[jiao] + '角' : fen && integral ? '零' : '') + (fen ? digits[fen] + '分' : '')
  return '人民币' + (n.lt(0) ? '负' : '') + (integral || '零') + '元' + (cents || '整')
}

function comparableRMB(value) {
  return norm(value).replace(/^(?:金额)?(?:大写:?)?(?:人民币:?)?(?:大写:?)?/, '')
    .replace(/[圆圓]/g,'元').replace(/正$/, '整').replace(/角整$/, '角')
    .replace(/[貳弍]/g, '贰').replace(/參/g,'叁').replace(/陸/g,'陆').replace(/萬/g,'万').replace(/億/g,'亿')
    .replace(/^零元零?(?=[壹贰叁肆伍陆柒捌玖][角分])/, '').replace(/元零(?=[壹贰叁肆伍陆柒捌玖]角)/,'元')
}

export const toUpper = uppercaseRMB
export function money(value) {
  const n = decimal(value)
  if (!n) return '—'
  const [whole, cents] = round(n).toFixed(2).split('.')
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + cents
}

const currency = n => decimal(n) ? '¥' + money(n) : (text(n) || '未填写')
const unitCurrency = n => n.decimalPlaces()>2 ? '¥'+n.toFixed() : currency(n)
const limit = new D('10000000000000')
const valid = n => !!n && n.gte(0) && n.lt(limit)
const positive = n => valid(n) && n.gt(0)
const toRate = value => {
  const n = decimal(text(value).replace(/%$/, ''))
  return valid(n) && n.lte(100) ? n : null
}
const priceOf = value => {
  const n = decimal(value)
  return valid(n) ? n : null
}
const show = (v, unit = '') => blank(v) ? '未填写' : text(v) + unit
const unitOf = value => {
  const u = norm(value)
  if (['平方米','平方','平米','平','m2','m^2'].includes(u)) return '㎡'
  if (['米','延米','延长米','m'].includes(u)) return '米'
  return u
}
function meters(value) {
  const [, number, u] = norm(value).match(/^(.*?)(mm|cm|m|毫米|厘米|米)?$/) ?? []
  const n = decimal(number)
  if (!positive(n)) return null
  return n.div(['mm','毫米'].includes(u) ? 1000 : ['cm','厘米'].includes(u) ? 100 : 1)
}

// 如果整行没有规格，数量直接表示总面积/总延米；只填了一个面积维度时不得猜另一个。
function calculate(r) {
  const unit = unitOf(r.unit), qty = decimal(r.qty), price = priceOf(r.price)
  const dimensions = (unit === '㎡' || unit === '米') && (!blank(r.length) || !blank(r.width))
  const l = dimensions ? meters(r.length) : null
  const w = dimensions && unit === '㎡' ? meters(r.width) : null
  const invalid = !unit ? 'unit' : !positive(qty) ? 'qty' : dimensions && !l ? 'length'
    : dimensions && unit === '㎡' && !w ? 'width' : null
  const factor = (l ?? new D(1)).times(w ?? 1)
  const count = invalid ? null : qty.times(factor)
  const quantity = positive(count) ? count : null
  const computed = quantity && price ? round(quantity.times(price)) : null
  const amount = valid(computed) ? computed : null
  const entered = priceOf(r.amount)
  const billed = entered ? round(entered) : amount
  return { unit, dimensions, l, w, factor, qty, price, quantity, amount, entered, billed,
    invalid: invalid || (!quantity ? 'qty' : null) }
}

function accounting(p, lines) {
  const rate = toRate(p.rate) ?? toRate(p.expectedRate) ?? ZERO
  const sum = lines.reduce((acc, x) => acc.plus(x.billed ?? 0), ZERO)
  const fraction = rate.div(100)
  const net = p.inclusive ? round(sum.div(fraction.plus(1))) : sum
  const tax = p.inclusive ? sum.minus(net) : round(net.times(fraction))
  const total = net.plus(tax)
  return { net: yuan(net), tax: yuan(tax), total: yuan(total), upper: toUpper(total) }
}

function group(list, key) {
  const map = new Map()
  for (const item of list) {
    const k = key(item)
    if (!map.has(k)) map.set(k, [])
    map.get(k).push(item)
  }
  return map
}
const pair = r => JSON.stringify([norm(r.place), norm(r.name)])
const priceKey = r => JSON.stringify([norm(r.name), unitOf(r.unit)])
const sizeKey = x => JSON.stringify([x.unit, x.l?.toString(), x.w?.toString()])
const pos = r => [text(r.place), text(r.name)].filter(Boolean).join(' · ') || '未命名物料'
const display = n => n.toDecimalPlaces(8).toFixed()
const sameMoney = (a, b) => !!decimal(a)?.eq(b)
const patchQty = q => Number.isSafeInteger(q.toNumber()) || q.eq(q.toNumber()) ? q.toNumber() : q.toFixed()

function issue(target, field, label, title, detail, before, after, patch = null, severity = 'error') {
  const key = target.rowId != null ? 'r:' + target.rowId : target.pointId != null ? 'p:' + target.pointId : 'summary'
  return { id: key + ':' + field, ...target, field, label, title, detail,
    before: String(before), after: String(after), fixable: patch !== null, severity, patch }
}

// 以点位和物料为第一层索引，规格为第二层。支持同一点位拆行，禁止跨点位相抵。
function checkPoints(rows, points, prices, emit, pending) {
  if (!points.length) return
  const refs = group(points, x => pair(x.r))
  const buckets = new Map()
  for (const [k, set] of refs) {
    const items = group(set, x => sizeKey(x.line))
    const sizes = new Map()
    for (const [key, part] of items) {
      const first = part[0]
      if (!first.r.name || part.some(x => x.line.invalid)) {
        pending.push(issue({pointId:first.r.id}, 'point', '点位异常', pos(first.r) + '的点位资料不完整',
          '请先在点位清单补全物料、计量单位、数量和必要的尺寸。', '资料不足', '核实点位'))
        continue
      }
      const qty = part.reduce((s, x) => s.plus(x.line.qty), ZERO)
      sizes.set(key, {point: first.r, line: first.line, qty, rows:[]})
    }
    buckets.set(k, sizes)
  }
  for (const x of rows) {
    const sizes = buckets.get(pair(x.r))
    if (!sizes?.size) {
      if (!sizes && x.r.name) emit(x, 'place', '清单外', pos(x.r) + '未匹配点位',
        '点位清单未找到同一区域的同名物料。请检查点位和名称，或确认该项为临时增补。', pos(x.r), '核实增补', null, 'warn')
      continue
    }
    let entry = sizes.get(sizeKey(x.line))
    if (!entry && sizes.size === 1) entry = sizes.values().next().value
    if (!entry) {
      emit(x, 'unit', '规格不符', pos(x.r) + '的规格无法匹配',
        '此点位有多种规格，当前报价的单位或尺寸未匹配。请逐一对照点位清单。', text(x.r.unit), '核实规格')
      continue
    }
    entry.rows.push(x)
  }
  for (const sizes of buckets.values()) for (const {point, line, qty, rows: matched} of sizes.values()) {
    const target = qty.times(line.factor)
    if (!matched.length) {
      const refs = prices.get(priceKey(point)) ?? []
      const price = onlyPrice(refs)
      const newRow = { place:point.place, name:point.name, unit:point.unit, length:point.length ?? '',
        width:point.width ?? '', qty:patchQty(qty), price:price?.toNumber() ?? '', amount:'' }
      const value = calculate(newRow).amount
      const evidence = '点位清单要求 ' + display(target) + ' ' + point.unit
      pending.push(issue({pointId:point.id},'missing','漏项',pos(point) + '未报价',
        evidence + (value ? '，标准单价 ' + currency(price) + '，建议补报 ' + currency(value) + '。' : '，未匹配到唯一标准价，请在明细中补录并确认单价。'),
        '未报价', value ? currency(value) : '待补价', value ? {add:newRow} : null))
      continue
    }
    const subject = matched[0]
    let conflict = false
    for (const x of matched) {
      if (line.unit !== x.line.unit) {
        if (x.line.unit) emit(x, 'unit', '单位不符', pos(x.r) + '计价单位不同',
          '点位清单单位为“' + point.unit + '”，请确认规格、数量和单价后再修改。', text(x.r.unit), text(point.unit))
        conflict = true
        continue
      }
      if (x.line.invalid) { conflict = true; continue }
      if (line.dimensions && x.line.dimensions) {
        for (const [dim, key, label] of [['length','l','长度'],['width','w','宽度']]) {
          if (!line[key] || line[key].eq(x.line[key])) continue
          emit(x,dim,label+'有误',pos(x.r) + label + '与点位不符',
            '点位清单登记' + label + ' ' + display(line[key]) + ' m，报价填写 ' + display(x.line[key]) + ' m。请核实制作规格。',
            display(x.line[key]) + ' m', display(line[key]) + ' m', {[dim]:point[dim]}, 'warn')
        }
      }
    }
    if (conflict) continue
    const byCount = matched.every(x => x.line.dimensions === line.dimensions)
    const actual = matched.reduce((s, x) => s.plus(byCount ? x.line.qty : x.line.quantity), ZERO)
    const expect = byCount ? qty : target
    if (actual.eq(expect)) continue
    const unit = byCount && line.dimensions ? '件' : point.unit
    const expectedCount = byCount ? expect : expect.div(subject.line.factor)
    // 按总面积给出的需求不能自动拆成非整数块数，需人工确认规格。
    const fix = matched.length === 1 && (byCount || !subject.line.dimensions || expectedCount.isInteger())
      && expectedCount.times(byCount ? 1 : subject.line.factor).eq(expect)
    const repeated = matched.length > 1 && actual.gt(expect)
    const title = repeated ? '疑似重复报价' : actual.gt(expect) ? '数量偏多' : '数量不足'
    emit(subject, 'qty', repeated ? '疑似重复' : title, pos(point) + title,
      '点位清单要求 ' + display(expect) + ' ' + unit + '，' + (matched.length > 1 ? '报价 ' + matched.length + ' 行合计 ' : '报价填写 ') +
      display(actual) + ' ' + unit + '。' + (fix ? '建议按点位数量更新。' : '请核实分项后手动调整。'),
      display(actual) + ' ' + unit, display(expect) + ' ' + unit, fix ? {qty:patchQty(expectedCount)} : null, 'warn')
  }
}

function onlyPrice(refs) {
  const val = priceOf(refs[0]?.price)
  return val && refs.every(r => priceOf(r.price)?.eq(val)) ? val : null
}

// Derive a small, detached reference sheet. Never copy the whole catalogue,
// supplier notes, internal IDs or unrelated materials into an imported quote.
export function catalogMatches(project, catalog) {
  if (!project?.rows?.length || project.prices?.length || !catalog?.length) return []
  const wanted = new Set([...project.rows,...(project.points || [])]
    .filter(r=>norm(r.name)&&norm(r.unit)).map(priceKey))
  const matches = []
  for(const [key,refs] of group(catalog,priceKey)){
    if(!wanted.has(key) || !onlyPrice(refs)) continue
    const {name,unit,price}=refs[0]
    matches.push({id:crypto.randomUUID(),name,unit,price,source:'企业物料库'})
  }
  return matches
}

function checkLine(x, prices, hasCatalog, emit) {
  const {r,line} = x
  const name = text(r.name) || '第 ' + (x.index + 1) + ' 项'
  if (blank(r.name)) emit(x,'name','缺物料名',name + '未登记物料名称',
    '物料名称用于对照点位和价格，请先补全。','空白','补名称')
  if (line.invalid) {
    const label = {unit:'单位',qty:'数量',length:'长度',width:'宽度'}[line.invalid]
    const detail = line.invalid === 'unit' ? '请填写计价单位，如 ㎡、米、个。' :
      line.invalid === 'qty' ? '数量必须为有效正数。' : '按尺寸计价时需填写完整、有效的正数尺寸。已知总计价量时，清空尺寸再填写数量。'
    emit(x,line.invalid,label+'异常',name + label + '不完整',detail,show(r[line.invalid]),'待补全')
  }
  const refs = prices.get(priceKey(r)) ?? []
  const price = onlyPrice(refs)
  if (!line.price) {
    emit(x,'price','缺单价',name + '单价无效',
      price ? '当前单价缺失或无效，价格表中相同物料、相同计价单位的单价为 ' + currency(price) + '。'
        : '请录入非负单价。系统不会把缺失价格视为免费物料。',show(r.price),price ? currency(price) : '待补价',
      price ? {price:price.toNumber()} : null)
  } else if (price && !price.eq(line.price)) {
    const delta = line.price.minus(price)
    const diff = delta.abs().toFixed(Math.max(2, delta.decimalPlaces()))
    emit(x,'price','单价偏差',name + '单价' + (delta.gt(0) ? '高于' : '低于') + '参考价',
      '标准价格表中该物料为 ' + unitCurrency(price) + '/' + r.unit + '，每' + r.unit + '相差 ' + diff + ' 元。若已协商特殊价格，请保留并注明原因。',
      unitCurrency(line.price),unitCurrency(price),{price:price.toNumber()},'warn')
  } else if (!price && hasCatalog && r.name && line.unit) {
    emit(x,'price','待议价',name + '没有唯一参考价',
      refs.length ? '同物料同单位的价格表存在空值或多档价格，请先明确适用的档位。' :
        '价格表没有同名、同单位的有效记录。请确认是否为临时报价或补全价目。',currency(line.price),'人工确认',null,'warn')
  }
  if (!line.amount && line.quantity && line.price) {
    emit(x, 'amount','金额过大',name + '金额超出核算范围','请确认数量、尺寸和单价是否有误。',show(r.amount),'人工核查')
    return
  }
  // 如果修改上游字段后即可与原行金额一致，金额差异只是连锁影响，不另计一处。
  if (blank(r.amount) || !line.amount || line.entered?.eq(line.amount)) return
  const upstream = x.issues.filter(y => y.patch).map(y => y.patch)
  if (upstream.length && line.entered?.eq(calculate(Object.assign({},r,...upstream)).amount)) {
    // 保留一条根因，但有算术错误时必须在出单前解决。
    for (const problem of x.issues) if (problem.patch) problem.severity = 'error'
    return
  }
  const dimensions = line.dimensions ? [line.l, line.w].filter(Boolean).map(d => display(d) + ' m').join(' × ') +
    (line.qty.gt(1) ? ' × ' + display(line.qty) + ' 件' : '') + ' = ' : ''
  const delta = line.entered?.minus(line.amount)
  const title = !delta || delta.abs().lt(0.01) ? '的行金额有误' :
    '金额' + (delta.gt(0) ? '多算' : '少算') + '了 ' + money(delta.abs()) + ' 元'
  emit(x,'amount','金额有误',name + title,
    dimensions + display(line.quantity) + ' ' + r.unit + '，按 ' + line.price.toFixed(Math.max(2,line.price.decimalPlaces())) +
    ' 元/' + r.unit + ' 计算，行金额应为 ' + currency(line.amount) + '。',currency(r.amount),currency(line.amount),{amount:yuan(line.amount)})
}

function checkSummary(p, totals, issues, complete) {
  const rate = toRate(p.rate), expected = toRate(p.expectedRate)
  if (!blank(p.expectedRate) && !expected) issues.push(issue({},'expectedRate','基准异常',
    '约定税率无效','请在项目中确认独立约定税率，输入 0 至 100 的百分数。',show(p.expectedRate),'人工确认'))
  if (!rate || (expected && !rate.eq(expected))) {
    const formatted = rate ? rate.toFixed() + '%' : show(p.rate)
    issues.push(issue({}, 'rate','税率有误', expected ? '税率与项目约定不符' : '报价税率无效',
      expected ? '报价填写 ' + formatted + '，项目独立约定为 ' + expected.toFixed() + '%。请核实后重新计税。' :
        '税率必须为 0 至 100 之间的百分数。',formatted,expected ? expected.toFixed() + '%' : '核实税率',
      expected ? {rate:expected.toNumber()} : null))
  }
  if (!complete) return
  const where = p.inclusive ? '含税单价先汇总，再按税率拆分价税。' : '逐行金额保留两位后汇总，再按税率计算税额。'
  // 总额差异恰好等于行金额、漏项或税率造成的连锁变化时，只提示根因。
  let projected = null
  const roots = issues.filter(x => x.fixable && x.severity === 'error')
  if (roots.length && (['net','tax','total'].some(k => !blank(p[k]) && !sameMoney(p[k],totals[k])) ||
      (blank(p.total) && !blank(p.upper)))) {
    const corrected = patchRows(p,issues,roots)
    projected = accounting(corrected,corrected.rows.map(calculate))
  }
  for (const [key,label] of [['net','未税合计'],['tax','税额'],['total','价税合计']]) {
    if (blank(p[key]) || sameMoney(p[key], totals[key]) || (projected && sameMoney(p[key],projected[key]))) continue
    issues.push(issue({},key,label+'差',label + '与明细不符',where + '按当前明细复算，' + label + '应为 ' + currency(totals[key]) + '。',
      currency(p[key]),currency(totals[key]),{[key]:totals[key]}))
  }
  const reported = priceOf(p.total) ?? totals.total
  if (!blank(p.upper) && comparableRMB(p.upper) !== comparableRMB(toUpper(reported)) &&
      !(projected && blank(p.total) && comparableRMB(p.upper) === comparableRMB(projected.upper))) {
    issues.push(issue({},'upper','大写不符','大写金额与小写不一致',
      '小写合计为 ' + currency(reported) + '。核准金额后应填写“' + toUpper(reported) + '”，采纳后将跟随合计同步。',
      text(p.upper),toUpper(reported),{upper:toUpper(reported)}))
  }
}

export function audit(project) {
  const p = {rows:[], prices:[], points:[], ...project}
  const rows = p.rows.map((r, index) => ({ r, line:calculate(r), index, issues:[] }))
  const points = p.points.map(r => ({r,line:calculate(r)}))
  const prices = group(p.prices, priceKey)
  const emit = (x,...args) => {
    const candidate = issue({rowId:x.r.id}, ...args)
    const agreement = x.r.agreement
    // 议价只适用于原物料、单位、约定价和当时的参考价，不能跨物料或价格版本继承。
    if (candidate.field === 'price' && candidate.severity === 'warn' && !blank(agreement?.reason)
        && ['name','unit','price'].every(k => String(agreement[k]) === String(x.r[k]))
        && String(agreement.reference) === candidate.after) return
    x.issues.push(candidate)
  }
  const pending = [], unchecked = []
  if (!p.prices.length) unchecked.push('单价未核验')
  if (!p.points.length) unchecked.push('漏项未核验')
  if (blank(p.expectedRate)) unchecked.push('税率未比对')
  checkPoints(rows, points, prices, emit, pending)
  for (const x of rows) checkLine(x, prices, p.prices.length > 0, emit)
  const issues = [...rows.flatMap(x => x.issues), ...pending]
  if (!rows.length && !points.length) issues.push(issue({},'rows','无明细','尚未添加报价明细',
    '请填写明细或导入报价单。','无明细','新增物料'))
  const totals = accounting(p, rows.map(x => x.line))
  const hasTotals = rows.every(x => x.line.billed != null) && totals.total < limit.toNumber()
  const complete = hasTotals && rows.length>0 && !!toRate(p.rate) && rows.every(x => x.line.amount != null)
  if (totals.total >= limit.toNumber()) issues.push(issue({}, 'overflow','超限','总额超过核算范围',
    '合计金额必须低于十万亿元，请核实数量与单价。','超限','人工核查'))
  checkSummary(p, totals, issues, hasTotals)
  const lines = rows.map(({line}) => ({quantity:line.quantity?.toNumber() ?? 0, amount:line.amount ? yuan(line.amount) : 0,
    valid:line.amount != null}))
  return {issues, ...totals, lines, unchecked, complete}
}

// 新建表/显式“重新核算”：覆盖行金额、合计和大写，不改原始对象。
export function recalc(project) {
  const rows = project.rows.map(r => {
    const n = calculate(r).amount
    return {...r, amount:n ? yuan(n) : ''}
  })
  const lines = rows.map(calculate)
  const totals = accounting(project, lines)
  return {...project, rows, ...totals}
}

function linkedTotals(project, next, old, changed) {
  // 原先就不符的汇总需保留独立核查；原先正确的汇总才联动，留空仍保持自动模式。
  const current = accounting(next, next.rows.map(calculate))
  for (const k of ['net','tax','total']) if (changed.has(k) || (!blank(project[k]) && sameMoney(project[k], old[k]))) next[k] = current[k]
  const originalUpper = toUpper(priceOf(project.total) ?? old.total)
  if (changed.has('upper') || (!blank(project.upper) && comparableRMB(project.upper) === comparableRMB(originalUpper))) {
    next.upper = toUpper(priceOf(next.total) ?? current.total)
  }
  return next
}

function patchRows(project, issues, selected) {
  const next = {...project, rows:project.rows.slice()}
  const positions = new Map(next.rows.map((r,i)=>[r.id,i]))
  const leaveAmount = new Set(issues.filter(x => x.field === 'amount').map(x => x.rowId))
  const changedRows = new Set()
  for (const item of selected) {
    if (item.field === 'missing') {
      let id = 'added-' + item.pointId
      while (positions.has(id)) id += '-1'
      positions.set(id,next.rows.length)
      next.rows.push({id, ...item.patch.add, amount:yuan(calculate(item.patch.add).amount)})
    } else if (item.rowId != null) {
      const idx = positions.get(item.rowId)
      if (idx === undefined) continue
      if (item.field === 'amount') leaveAmount.delete(item.rowId)
      next.rows[idx] = {...next.rows[idx], ...item.patch}
      changedRows.add(idx)
    } else if (item.field === 'rate') next.rate = item.patch.rate
  }
  for (const idx of changedRows) {
    const r = next.rows[idx]
    const value = calculate(r).amount
    if (value && !blank(r.amount) && !leaveAmount.has(r.id)) r.amount = yuan(value)
  }
  return next
}

// 只接受重新核验后仍存在的 id；不信任调用方带入的补丁或过期建议值。
export function fixIssue(project, selection) {
  const old = audit(project)
  const item = old.issues.find(x => x.id === (selection?.id ?? selection))
  if (!item?.fixable) return project
  const next = patchRows(project, old.issues, [item])
  return linkedTotals(project,next,old,new Set([item.field]))
}

// 批量预览逐行合并变更，每批只复算一次汇总；新暴露的问题再核查。
export function forecast(project, report = audit(project)) {
  let result = project, a = report
  const applied = new Set()
  for (let i = 0; i < 5; i++) {
    const changes = a.issues.filter(x => x.fixable && !applied.has(x.id))
    if (!changes.length) break
    const next = patchRows(result, a.issues, changes)
    result = linkedTotals(result, next, a, new Set(changes.map(x => x.field)))
    changes.forEach(x => applied.add(x.id))
    a = audit(result)
  }
  return {result,a,count:applied.size}
}

export function demoProject() {
  const rows = [
    ['舞台','主背景板','㎡',8,3,1,80,1920],
    ['签到区','签到墙','㎡',4,2,1,60,600],
    ['展区','易拉宝','个','','',9,80,720],
    ['通道','地毯','㎡',20,3,1,18,1080]
  ].map(([place,name,unit,length,width,qty,price,amount], i) => ({
    id:'r' + (i+1), place,name,unit,length,width,qty,price,amount,source:'报价单 · ' + (8+i) + ' 行'
  }))
  // 示例三表保持独立；核验时不依赖示例值或预设错误。
  const points = [
    ['舞台','主背景板','㎡',8,3,1],['签到区','签到墙','㎡',4,2,1],
    ['展区','易拉宝','个','','',10],['通道','地毯','㎡',20,3,1],['入口','导视牌','块','','',2]
  ].map(([place,name,unit,length,width,qty],i) => ({id:'p'+(i+1),place,name,unit,length,width,qty}))
  const prices = [
    ['主背景板','㎡',80],['签到墙','㎡',60],['易拉宝','个',80],['地毯','㎡',15],['导视牌','块',100]
  ].map(([name,unit,price],i)=>({id:'m'+(i+1),name,unit,price}))
  return {
    id:'demo',name:'江城创意节 · 开幕式',code:'Q-2026-027',client:'江城创意节组委会',date:'2026-12-18',
    demo:true,rate:6,expectedRate:6,inclusive:false,rows,points,prices,
    net:4320,tax:259.2,total:4579.2,upper:'人民币肆仟伍佰柒拾玖元整'
  }
}
