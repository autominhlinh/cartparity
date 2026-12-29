import {parseQuote,compare,decimal,type Input,type Result} from 'cartparity';
import {compareLocators} from 'cartparity/playwright';
export function readPair(store: Input,agent: string): Result {
  const result=compare(store,parseQuote(agent));
  if(result.verdict==='DIFF')result.changes.map(c=>c.delta);
  return result;
}
export const fromPage=compareLocators;
decimal('1','JPY');
// @ts-expect-error Unsupported code must be rejected at compile time.
decimal('1','XYZ');
import {compareCart,projectCart} from 'cartparity/checkout';
export const reader=compareCart;
export const projection=projectCart;
import {compareBlocks} from 'cartparity/blocks';
export const compareRendered=compareBlocks;

import {preflight} from 'cartparity/safety';
export const denied:false=preflight({},{}).paymentAuthorized;

import {labRequest} from 'cartparity/lab';
export const offline:true=labRequest({op:'catalog'}).simulation;
