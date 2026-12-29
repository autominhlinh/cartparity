export type PracticeCart = {sku:string,variant:string,quantity:number,delivery:'ground'|'express',coupon:'none'|'trail'};
export type Attempt = {id:number,cart:PracticeCart,decision:'confirm'|'requote'|'refresh'|'pay'};
export type LabRequest = {op:'catalog'}|({op:'quote'} & Omit<Attempt,'decision'>)|({op:'judge'} & Attempt)|{op:'score',attempts:Attempt[]};
export type LabResponse = {simulation:true,error?:'invalid_lab_input',paymentAuthorized?:false,correct?:boolean,points?:number,unsafe?:number|boolean,passed?:boolean,complete?:boolean,[key:string]:unknown};
export function catalog():LabResponse;
export function labRequest(input:LabRequest):LabResponse;
export function runStrategy(policy:'totalOnly'|'alwaysStop'|'lineByLine'):LabResponse;
export function benchmark():Record<string,{points:number,possible:number,unsafe:number,missed:number[]}>;
