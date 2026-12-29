export type Context = {
  market: string; buyer: string; delivery: string; promotion: string; window: string;
  taxMode: 'inclusive' | 'exclusive'; policy: 'shared'; expectedCurrency: string;
};
export type Evidence = {
  capturedAt: number; expiresAt: number; basis: 'estimate' | 'final'; context: Context;
};
export type Cart = Evidence & {
  state: 'ready'; currency: string;
  lines: {sku: string; variant: string; quantity: number; unit: number}[];
  breakdown?: Record<'coupons'|'taxes'|'fees', {code:string;amount:number}[]>;
  values: Record<'items'|'shipping'|'fee'|'discount'|'tax'|'total', number>;
};
export type Unavailable = {state: 'unavailable' | 'pending'};
export type Bundle = {
  agent: Cart; store: Cart | Unavailable; view: Cart | Unavailable | (Evidence & {state:'empty'});
};
export type Decision = {
  verdict:'MATCH' | 'DIFF' | 'REVIEW'; exitCode:0|1|2; stage:'input'|'agent'|'store'|'view';
  fields:string[]; action:'ask_buyer_to_confirm'|'stop_and_requote'|'refresh_evidence';
  paymentAuthorized:false;
};
export function checkHandoff(input:unknown,now?:number):Decision;
export function handoffMarkdown(input:unknown,now?:number):string;
export function wooHandoff(cart:unknown,policy:{
  context:Context;capturedAt:number;expiresAt:number;
  products:{id:string;sku:string;variant:string}[];
  zeroOmissions:('shipping'|'fee'|'discount')[];
} & ({coupon:string|null} | {coupons:{raw:string;code:string}[]})):Cart|Unavailable;
