// Line protocol for a local Python adapter. No keys or scores cross into the chooser.
import {createInterface} from 'node:readline';
import {collect} from '../evals/bridge.mjs';

const input=createInterface({input:process.stdin,crlfDelay:Infinity});
const lines=input[Symbol.asyncIterator]();
try {
  const batch=await collect(async (prompt,allowed)=>{
    console.log(JSON.stringify({prompt,allowed}));
    const {value,done}=await lines.next();
    if (done || !allowed.includes(value)) throw Error();
    return value;
  });
  console.log(JSON.stringify({batch}));
} catch {
  console.error('Incomplete or invalid choice.');
  process.exitCode=2;
} finally {
  input.close();
  process.stdin.pause();
}
