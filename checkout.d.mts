import type {Context,Quote,Woo,Result} from './index.mjs';
export type CaptureOptions={context:Context;aliases:Record<string,string>;method:'flat_rate';fees:0|1;coupons:0|1};
export function projectCart(cart:unknown,settings:CaptureOptions):Woo;
export function readClassicCart(page:{locator(selector:string):unknown},settings:CaptureOptions):Promise<Quote>;
export function compareCart(page:{locator(selector:string):unknown},cart:unknown,settings:CaptureOptions):Promise<Result>;
