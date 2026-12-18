"""Package a clean Windows build with a fixed allow-list. Never copy data/ or work-area files."""
from pathlib import Path
from zipfile import ZipFile,ZIP_DEFLATED
from hashlib import sha256
import os,subprocess,socket,tempfile
root=Path(__file__).resolve().parents[1]
def checksum(p):return sha256(p.read_bytes()).hexdigest()
def package(filename,entries):
    target=root/filename
    with ZipFile(target,'w',compression=ZIP_DEFLATED,compresslevel=6) as z:
        for name in entries:
            base=root/name
            assert base.exists(),name
            for p in sorted(base.rglob('*')) if base.is_dir() else [base]:
                if p.is_file() and not p.name.endswith(('.pyc','.log')):
                    rel=p.relative_to(root)
                    if p.name.startswith('~$'):continue
                    if rel.parts[0]=='launcher' and p.suffix not in ('.cs','.ps1'):continue
                    if rel.parts[0]=='verification' and p.name not in ('changes.json','original.json','original.sha256','modified.json','restored.json'):continue
                    if rel.parts[0]=='交付资料' and not (p.name.startswith(('01-','02-','03-','04-','05-','06-','07-','08-','09-')) or p.name=='使用与交接.txt'):continue
                    assert 'data' not in rel.parts and p.suffix not in ('.sqlite','.dpapi','.env','.bak')
                    z.write(p,'QuoteGuard/'+rel.as_posix())
    with ZipFile(target) as z:
        assert z.testzip() is None
        assert len([n for n in z.namelist() if '/比赛截图/' in n])==7
        print(target.name, 'files',len(z.namelist()),'bytes',target.stat().st_size,'integrity PASS',checksum(target))
    return target
dest=package('QuoteGuard-Windows-x64.zip',['QuoteGuard.exe','启动报价卫士.cmd','dist','server.mjs','runtime/node.exe','runtime/LICENSE-Node.txt','THIRD-PARTY.txt','交付资料'])
src=package('QuoteGuard-Source.zip',['src','server.mjs','public','scripts','tests','launcher','index.html','package.json','package-lock.json','.gitignore','README.md','CONTRACT.md','THIRD-PARTY.txt','交付资料','verification','ROLLBACK.sh'])
(root/'SHA256SUMS.txt').write_text(''.join(checksum(p)+'  '+p.name+'\n' for p in [dest,src]),encoding='utf-8')
with tempfile.TemporaryDirectory() as d:
    folder=Path(d)/'免安装 测试'/ 'QuoteGuard'
    with ZipFile(dest) as z:z.extractall(folder.parent)
    assert checksum(folder/'runtime/node.exe')==checksum(root/'runtime/node.exe')
    assert not (folder/'data').exists()
    with socket.socket() as sk:
        sk.bind(('127.0.0.1',0))
        port=str(sk.getsockname()[1])
    env={**os.environ,'PORT':port}
    env.pop('QUOTEGUARD_DATA',None)
    subprocess.run([str(folder/'QuoteGuard.exe'),'--smoke-test'],env=env,cwd=folder,timeout=25,check=True)
    assert (folder/'data'/'quoteguard.sqlite').is_file()
    print('Extracted EXE + runtime + SQLite: PASS (exit 0)')
    subprocess.run([os.sys.executable,str(root/'scripts'/'check_ui.py'),'--root',str(folder)],check=True,timeout=75)

