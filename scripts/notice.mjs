import {readFileSync,readdirSync,writeFileSync} from 'node:fs'
const notices=['QuoteGuard · third-party acknowledgments\nNode.js runtime and bundled software: see runtime/LICENSE-Node.txt']
const lock=JSON.parse(readFileSync('package-lock.json','utf8'))
for(const key of Object.keys(lock.packages).filter(x=>x)){
 try{
   const info=JSON.parse(readFileSync(key+'/package.json','utf8'))
   const files=readdirSync(key).filter(x=>/^(licen[sc]e|copyright|notice|copying)([. _-]|$)/i.test(x))
   const sections=files.map(f=>readFileSync(key+'/'+f,'utf8'))
   notices.push([info.name+' '+info.version+'   '+(info.license||''),info.homepage,...sections].filter(Boolean).join('\n'))
 }catch{}
}
writeFileSync('THIRD-PARTY.txt',notices.join('\n\n'+'-'.repeat(72)+'\n\n'))
console.log(notices.length+' notices')

