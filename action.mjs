import {lstatSync,readFileSync,realpathSync,appendFileSync} from 'node:fs';
import {isAbsolute,relative,resolve,sep} from 'node:path';
import {checkHandoff} from './handoff.mjs';
import {preflight} from './safety.mjs';
import {checkJourney} from './journey.mjs';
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
try{
 if(process.env.INPUT_JOURNEY){
  if(process.env.INPUT_AGENT||process.env.INPUT_STORE||process.env.INPUT_HANDOFF)throw Error();
  r=checkJourney(local(process.env.INPUT_JOURNEY));
 }else if(process.env.INPUT_HANDOFF){
  if(process.env.INPUT_AGENT||process.env.INPUT_STORE)throw Error();
  r=checkHandoff(local(process.env.INPUT_HANDOFF));
 }else{
 const a=local(process.env.INPUT_STORE),b=local(process.env.INPUT_AGENT);
 const gate=x=>['checkpoint','shopify-2026-04','acp-2026-04-17'].includes(x?.format);
 r=gate(a)||gate(b)?preflight(a,b):compare(a,b);
 }
}
catch{r={verdict:'REVIEW',exitCode:2,reason:'input'}}
const fields=r.fields?.join(',')||r.changes?.map(x=>x.field).join(',')||'';
if(process.env.GITHUB_OUTPUT)appendFileSync(process.env.GITHUB_OUTPUT,'verdict='+r.verdict+'\nfields='+fields+'\n');
console.log('CartParity '+r.verdict+(fields?' ('+fields+')':''));
process.exitCode=r.exitCode;
