import type {Cart,Context,Unavailable} from './handoff.mjs';
export type BasketPolicy = {
  locale:'en-US'|'en-GB'|'vi-VN'|'fr-FR'|'de-DE'|'ja-JP';
  context:Context; expiresAt:number;
  products:{name:string;option:string;sku:string;variant:string}[];
  labels:({text:string} & (
    {field:'items'|'total'} | {field:'shipping';code:string;free?:string} |
    {field:'discount'|'fee'|'tax';code:string}
  ))[];
  zeroOmissions?:('fee'|'tax'|'discount')[];
};
export function localAmount(text:string,locale:string,currency:string):number|null;
export function mapBasket(snapshot:unknown,policy:BasketPolicy,capturedAt?:number):Cart|Unavailable;
export function readMarkedBasket(page:unknown,policy:BasketPolicy):Promise<Cart|Unavailable>;
