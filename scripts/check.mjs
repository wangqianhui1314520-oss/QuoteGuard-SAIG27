import fs from 'node:fs'
import {audit} from '../src/engine.js'
const p=JSON.parse(fs.readFileSync(process.argv[2],'utf8'))
const a=audit(p)
console.log(JSON.stringify({issues:a.issues.length,net:a.net,tax:a.tax,total:a.total,upper:a.upper}))

