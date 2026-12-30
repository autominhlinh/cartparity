export type Platform = 'medusa' | 'saleor' | 'vendure' | 'hydrogen' | 'woocommerce' | 'quote';
type Observation = {verdict:'DIFF'|'MATCH'|'REVIEW'; fields:string[]; reason?:string};
export type FixResult = {
  platform?:Platform; before?:Observation; after?:Observation; hint?:string; action:string;
  verdict:'MATCH'|'DIFF'|'REVIEW'; exitCode:0|1|2; reason?:string;
};
export const platforms:readonly Platform[];
export const advice:Readonly<Record<Platform,string>>;
export function verifyFix(input:unknown):FixResult;
export function sample(platform:Platform):{platform:Platform;expected:unknown;before:unknown;after:unknown};
export function reportRows(input:unknown):{field:string;currency:string;values:(number|null|'discountSign'|'priceVisibility')[]}[];
