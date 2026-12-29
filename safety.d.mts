export type Finding = {field:string,line?:number,from?:number,to?:number,delta?:number};
export type Decision = {paymentAuthorized:false} & (
 {verdict:'REVIEW',exitCode:2,side:'before'|'current'|'both',reason:string,action:'get_fresh_evidence'} |
 {verdict:'MATCH'|'DIFF',exitCode:0|1,changes:Finding[],currency:string,minorUnit:number,payableDelta:number,action:'ask_buyer_to_confirm'|'stop_and_requote'});
export function preflight(before:unknown,current:unknown,time?:number):Decision;
export function project(input:unknown):unknown;
