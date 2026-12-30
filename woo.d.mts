export interface WooFixture {
  product:string; sku:string; quantity:number;
  coupon:string|null; service:string|null; feeLabel:string|null;
  items:number; shipping:number; fee:number; tax:number; discount:number; total:number;
}
export type WooOptions = {origin:string; expected:WooFixture} &
  ({environment:'local'} | {environment:'staging'; authorized:true});
export interface WooResult {
  verdict:'MATCH'|'DIFF'|'REVIEW'; exitCode:0|1|2;
  api:string[]; page:string[]; reason?:'incomplete';
}
export function checkWoo(page:{url():string; evaluate:Function},options:WooOptions):Promise<WooResult>;
export function wooReport(result:WooResult):string;
