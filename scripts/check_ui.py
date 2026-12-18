"""Run against a clean temporary database only; use --screens to update competition screenshots."""
import os,sys,socket,subprocess,tempfile,time,urllib.request,json,zipfile
from pathlib import Path
from xml.etree import ElementTree as ET
from playwright.sync_api import sync_playwright,expect

root=Path(sys.argv[sys.argv.index('--root')+1]).resolve() if '--root' in sys.argv else Path(__file__).resolve().parents[1]
docs=root/'交付资料'
shots=docs/'比赛截图'
if '--screens' in sys.argv: shots.mkdir(exist_ok=True)
def run(url,temp):
    problems=[];connections=[]
    with sync_playwright() as w:
        b=w.chromium.launch(channel='chrome',headless=True)
        p=b.new_page(viewport={'width':1440,'height':960},device_scale_factor=1.5)
        p.set_default_timeout(5000)
        p.on('pageerror',lambda error:problems.append(str(error)))
        p.on('request',lambda req:connections.append(req.url) if req.url.startswith('http') and not req.url.startswith(url+'/') else None)
        p.on('response',lambda r:problems.append((r.url,r.status)) if r.status>=400 else None)
        def text(t):return p.get_by_text(t,exact=True).first
        def click(t):text(t).click()
        def visible(t):text(t).wait_for(state='visible')
        def capture(name):
            if '--screens' not in sys.argv: return
            p.mouse.move(4,4)
            p.locator('.toast').wait_for(state='hidden')
            p.wait_for_timeout(300)
            p.screenshot(path=str(shots/(name+'.png')),animations='disabled')
        def ensure():
            p.locator('.local-status').filter(has_text='已保存至本机').wait_for(state='attached')
            assert not p.locator('.local-status.red').count()
        def report():
            return p.locator('.board').inner_text()
        def inject_five():
            click('快速编辑')
            p.locator('[data-pos="0:3"]').fill('9')
            p.locator('[data-pos="2:6"]').fill('25')
            p.locator('[aria-label="删除第 4 行"]').click()
            p.locator('[data-qes="rate"]').fill('13')
            p.locator('[data-qes="upper"]').fill('人民币壹元整')
        p.goto(url)
        visible('5 项待核对')
        click('导入 Excel')
        p.locator('.qs-dialog input[type=file]').set_input_files(next(docs.glob('02-*.xlsx')))
        visible('调整列对应关系')
        capture('01-导入与列匹配')
        click('导入并核验')
        ensure()
        assert p.locator('.demo').count()==0
        assert '4,579.20' in report()
        capture('02-核验工作台')
        p.locator('tr.miss').click()
        visible('补入缺失物料')
        capture('03-点位漏项')
        click('批量修订 5 项')
        visible('确认修订 5 项')
        capture('04-修订前后')
        click('确认修订 5 项')
        ensure()
        assert '4,558.00' in report()
        assert '肆仟伍佰伍拾捌元整' in report()
        click('客户预览')
        visible('导出客户版 Excel')
        capture('05-客户版报价单')
        with p.expect_download() as dl:click('导出客户版 Excel')
        dl.value.save_as(temp/'client.xlsx')
        with zipfile.ZipFile(temp/'client.xlsx') as z:
            assert not z.testzip() and 'xl/worksheets/sheet2.xml' not in z.namelist()
            assert '4558' in z.read('xl/worksheets/sheet1.xml').decode()
        click('返回核验')
        click('导出报价')
        with p.expect_download() as dl:click('内部核验工作簿')
        dl.value.save_as(temp/'team.xlsx')
        with zipfile.ZipFile(temp/'team.xlsx') as z:
            assert 'xl/worksheets/sheet4.xml' in z.namelist()
        print('Excel input, audit 5/5, repair, Chinese uppercase, client and internal export: PASS')
        inject_five()
        click('保存并核验')
        visible('5 项待核对')
        ensure()
        before=report()
        for t in ['长度有误','单价偏差','漏项','税率有误','大写不符']:assert t in before,before
        p.reload();visible('5 项待核对')
        click('批量修订 5 项');click('确认修订 5 项')
        assert '4,558.00' in report()
        click('撤销');visible('5 项待核对')
        print('Five independent edits, saved data reload and undo: PASS')
        click('一句话起草');click('填入示例');click('解析明细');visible('确认添加 3 项')
        click('取消')
        click('企业后台')
        p.get_by_label('企业抬头').fill('青禾活动策划')
        p.get_by_label('默认税率（%）').fill('9')
        capture('06-企业后台')
        click('保存企业设置')
        ensure()
        p.reload()
        visible('青禾活动策划')
        click('项目管理');click('新建项目')
        assert p.get_by_label('报价税率（%）').input_value()=='9'
        click('取消')
        click('企业后台');click('数据备份')
        with p.expect_download() as dl: click('保存备份')
        dl.value.save_as(temp/'backup.json')
        assert json.loads((temp/'backup.json').read_text('utf8'))['v']['company']['rate']==9
        click('核验工作台')
        for width in (1366,1024,768,390,320):
            p.set_viewport_size({'width':width,'height':820})
            assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'),width
        print('Draft confirmation, enterprise settings, backup, layouts 320–1366: PASS')
        p.set_viewport_size({'width':1440,'height':960})
        ensure()
        state_writes=[]
        def watch_state(req):
            if req.method in ('PUT','POST') and req.url.split('?',1)[0].rstrip('/')==url+'/api/state':
                state_writes.append((req.method,req.url))
        p.context.on('request',watch_state)
        click('评委体验')
        visible('退出体验')
        p.locator('.inspect .ins-head').filter(has_text='AI 助手').wait_for(state='visible')
        click('查漏项')
        assert '导视牌' in p.locator('.quick-answer p').inner_text()
        click('定位问题')
        visible('补入缺失物料')
        click('算税额')
        assert '259.20' in p.locator('.quick-answer p').inner_text()
        click('核大写')
        assert '人民币' in p.locator('.quick-answer p').inner_text()
        click('问一问')
        p.get_by_label('本机查询',exact=True).fill('还差几处')
        p.get_by_label('查询',exact=True).click()
        assert '待核对 5 项' in p.locator('.quick-answer p').inner_text()
        click('干净样例')
        p.locator('.board .pill.ok').filter(has_text='核验通过').wait_for(state='visible')
        inject_five()
        p.locator('.qe-live').filter(has_text='发现 5 处错漏').wait_for(state='visible')
        assert p.locator('.qe-live-tags button').count()==5
        assert 'Kimi' in p.locator('.qe-method').inner_text()
        click('保存并核验')
        visible('5 项待核对')
        before=report()
        for t in ['长度有误','单价偏差','漏项','税率有误','大写不符']:assert t in before,before
        click('批量修订 5 项');click('确认修订 5 项')
        p.locator('.board .pill.ok').filter(has_text='核验通过').wait_for(state='visible')
        assert '4,558.00' in report()
        click('5 处错漏');visible('5 项待核对')
        click('退出体验');visible('青禾活动策划')
        ensure()
        # 从空白页直达，验证首次加载的路由，而非仅改变当前页面的 hash。
        p.goto('about:blank')
        p.goto(url+'/#judge')
        visible('退出体验');visible('5 项待核对')
        click('退出体验');visible('青禾活动策划')
        ensure()
        assert not state_writes,state_writes
        print('Judge mode, live audit 5/5, repair, reset, direct #judge and zero state writes: PASS')
        # Only the synthetic three-sheet fixture is used here; never select a user file.
        original=next(docs.glob('07-*.xlsx'))
        click('原表整改')
        p.locator('.qs-dialog input[type=file]').set_input_files(original)
        click('预览整改')
        export=p.get_by_role('button',name='确认导出整改副本',exact=True)
        expect(export).to_be_enabled()
        capture('07-原表整改')
        with p.expect_download() as dl: export.click()
        repaired=temp/'repaired.xlsx'
        dl.value.save_as(repaired)
        with zipfile.ZipFile(original) as src,zipfile.ZipFile(repaired) as out:
            assert not out.testzip()
            ns='{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
            def read_quote(book):return ET.fromstring(book.read('xl/worksheets/sheet1.xml'))
            def cell_map(ws):return {c.get('r'):c for c in ws.iter(ns+'c')}
            def merges(ws):return {m.get('ref') for m in ws.iter(ns+'mergeCell')}
            before,after=read_quote(src),read_quote(out)
            old,new=cell_map(before),cell_map(after)
            assert merges(before) and merges(before)==merges(after)
            for addr in ('H6','H7','H8','H9','H10','H12','H13','H14'):
                formula=old[addr].findtext(ns+'f')
                assert formula and new[addr].findtext(ns+'f')==formula,addr
            for addr,value in {'C6':6,'F7':10,'G8':32,'H11':380,'H12':3648,'H13':218.88,'H14':3866.88}.items():
                assert float(new[addr].findtext(ns+'v'))==value,addr
            for sheet in ('xl/worksheets/sheet2.xml','xl/worksheets/sheet3.xml'):
                assert src.read(sheet)==out.read(sheet),sheet
        print('Original Excel repair: 3866.88, formulas, merges and both reference sheets preserved: PASS')
        assert not problems,problems
        assert not connections,connections
        print('Browser errors: 0; external HTTP requests: 0')
        b.close()
with tempfile.TemporaryDirectory() as path:
    temp=Path(path)
    with socket.socket() as sk:
        sk.bind(('127.0.0.1',0))
        port=str(sk.getsockname()[1])
    url='http://127.0.0.1:'+port
    exe=root/'runtime/node.exe'
    service=subprocess.Popen([str(exe) if exe.is_file() else 'node','server.mjs'],cwd=root,env={**os.environ,'PORT':port,'QUOTEGUARD_DATA':str(temp/'db')},stdout=subprocess.DEVNULL)
    try:
        for _ in range(50):
            try:
                with urllib.request.urlopen(url+'/api/health',timeout=.5) as r:assert json.load(r)['ok']
                break
            except OSError:time.sleep(.1)
        run(url,temp)
    finally:
        service.terminate()
        service.wait(timeout=6)

