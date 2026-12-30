import type {Input} from './index.mjs';

export type Event='accepted'|'refresh'|'contact'|'address'|'shipping'|'retry'|'confirm';
export type Snapshot={settled:boolean;quote:Input;coupons:{id:number;amount:number}[]};
export type Step=Snapshot & {step:number;event:Event};
export type Journey={steps:Step[]};
export type Decision='MATCH'|'DIFF'|'REVIEW';
export type Observation={step:number;verdict:Decision;fields:string[];changed?:string[];recovered?:boolean};
export type JourneyResult={verdict:Decision;exitCode:0|1|2;first:number|null;fields:string[];rows:Observation[];
  action:'confirm_with_buyer'|'review_changes'|'collect_evidence'};
export function checkJourney(input:unknown):JourneyResult;
export function createJourney():{
  capture<Page>(page:Page,event:Event,project:(page:Page)=>Snapshot|Promise<Snapshot>):Promise<void>;
  result():JourneyResult;
};
