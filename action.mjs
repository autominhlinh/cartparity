import {lstatSync,readFileSync,realpathSync,appendFileSync} from 'node:fs';
import {isAbsolute,relative,resolve,sep} from 'node:path';
import {compare,parseQuote} from './core.mjs';
function local(input){
 const root=realpathSync(process.env.GITHUB_WORKSPACE);
 if(!input||isAbsolute(input)||!/^([\w.-]+\/)*[\w.-]+\.json$/.test(input))throw Error();
 let file=root;
 for(const part of input.split('/')){
   if(part.startsWith('.'))throw Error();
   file=resolve(file,part);
   if(lstatSync(file).isSymbolicLink())throw Error();
 }
 const rel=relative(root,realpathSync(file));
 const st=lstatSync(file);
 if(isAbsolute(rel)||rel.startsWith('..'+sep)||!st.isFile()||st.nlink!==1||st.size>65536)throw Error();
 return parseQuote(new TextDecoder('utf-8',{fatal:true}).decode(readFileSync(file)));
}
let r;
try{r=compare(local(process.env.INPUT_STORE),local(process.env.INPUT_AGENT))}
catch{r={verdict:'REVIEW',exitCode:2,reason:'input'}}
const fields=r.changes?.map(x=>x.field).join(',')||'';
if(process.env.GITHUB_OUTPUT)appendFileSync(process.env.GITHUB_OUTPUT,'verdict='+r.verdict+'\nfields='+fields+'\n');
console.log('CartParity '+r.verdict+(fields?' ('+fields+')':''));
process.exitCode=r.exitCode;
