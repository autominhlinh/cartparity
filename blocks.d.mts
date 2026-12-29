import type {Quote,Context,Result} from './index.mjs';
export interface Settings {
  context:Context;allowClientRate?:boolean;
  products:Array<{sku:string;alias:string;name:string;options:string[]}>;
  coupons:string[];
  fees:string[];
  rateId:string;
  service:string;
}
export interface View {
  service:string; rateId:string; coupons:string[];
  rows:Array<{name:string;options:string[];quantity:string}>;
  items:string;shipping:string;discount:string|null;tax:string;total:string;
  fees:Array<{label:string;value:string}>;
}
export function projectBlocks(cart:unknown,settings:Settings):Quote;
export function fromBlocksView(view:View,settings:Settings):Quote;
export function readBlocks(page:{locator(selector:string):unknown},options?:{allowClientRate?:boolean}):Promise<View & {source:string}>;
export function compareBlocks(page:{locator(selector:string):unknown},cart:unknown,settings:Settings):Promise<Result & {shippingSource?:string}>;
