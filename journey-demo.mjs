import {checkJourney} from './journey.mjs';

function frame(step,event,edits={}){
  const context={market:'US-OR',buyer:'guest',delivery:'ground',promotion:'eligible',
    window:'slot-1',policy:'shared',taxMode:'exclusive',expectedCurrency:'USD'};
  const values={items:3000,shipping:300,fee:0,tax:0,discount:300,...edits};
  values.total=values.items+values.shipping+values.fee+values.tax-values.discount;
  const quote={format:'quote',currency:'USD',context,lines:[{sku:'cup-blue',quantity:1}],values};
  return {step,event,settled:true,quote,coupons:values.discount?[{id:1,amount:values.discount}]:[]};
}

// Fixed $3 coupon for a merchandise subtotal of at least $30.
// The calculator is independent of the comparator and only generates examples.
export function thresholdFixture(items){
  const discount=items>=3000?300:0;
  return {steps:[frame(1,'accepted',{items,discount}),frame(2,'refresh',{items,discount})]};
}

export function journeyCases(){
  const trial=(label,expected,edit)=>{
    const steps=[frame(1,'accepted'),frame(2,'contact'),frame(3,'address'),frame(4,'confirm')];
    edit(steps);
    return {label,expected,steps};
  };
  return [
    trial('Coupon disappears, then returns','DIFF',s=>{s[1]=frame(2,'contact',{discount:0})}),
    trial('No price change','MATCH',()=>{}),
    trial('Free shipping hides the loss','DIFF',s=>{s[2]=frame(3,'address',{discount:0,shipping:0})}),
    trial('A different coupon pays the same','DIFF',s=>{s[2].coupons[0].id=2}),
    trial('The tax changes by one cent','DIFF',s=>{s[2]=frame(3,'address',{tax:1})}),
    trial('The quote is still loading','REVIEW',s=>{s[2].settled=false}),
    trial('The delivery region changes','REVIEW',s=>{s[2].quote.context.market='US-WA'}),
    trial('The discount split is missing','REVIEW',s=>{s[1].coupons=[]}),
    trial('A fee offsets a larger discount','DIFF',s=>{s[1]=frame(2,'contact',{fee:50,discount:350})}),
    trial('Discount missing at confirmation','DIFF',s=>{s[3]=frame(4,'confirm',{discount:0})}),
    trial('Two coupons trade amounts','DIFF',s=>{
      for(const item of s) item.coupons=[{id:1,amount:100},{id:2,amount:200}];
      s[2].coupons=[{id:1,amount:200},{id:2,amount:100}];
    }),
    trial('Tax changes after region switch','REVIEW',s=>{
      s[2]=frame(3,'address',{tax:80});
      s[2].quote.context.market='US-WA';
    })
  ];
}

export function scoreJourneys(){
  return journeyCases().map(({label,expected,steps})=>{
    const endpoint=steps[0].quote.values.total===steps.at(-1).quote.values.total?'MATCH':'DIFF';
    const result=checkJourney({steps});
    return {label,expected,endpoint,actual:result.verdict,first:result.first};
  });
}
