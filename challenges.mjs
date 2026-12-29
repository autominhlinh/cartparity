export const clock=1800000000;
const money=n=>({amount:(n/100).toFixed(2),currencyCode:'USD'});
const nodes=(...nodes)=>({nodes,pageInfo:{hasNextPage:false,hasPreviousPage:false}});
function sample(){
 const common={capturedAt:clock-60,expiresAt:clock+600,terms:'return-30',
  context:{market:'US-OR',buyer:'guest',delivery:'ground',promotion:'standard',window:'basket-a',policy:'shared',taxMode:'exclusive',expectedCurrency:'USD'}};
 const before={...common,format:'shopify-2026-04',
  lines:nodes({quantity:2,merchandise:{id:'blue',sku:'cup',availableForSale:true,quantityAvailable:5},cost:{amountPerQuantity:money(1200)}}),
  deliveryGroups:nodes({selectedDeliveryOption:{handle:'ground',estimatedCost:money(300)}}),
  cost:{subtotalAmount:money(2400),totalAmount:money(2700),subtotalAmountEstimated:false,totalAmountEstimated:false},
  adjustments:{fee:money(0),discount:money(0),tax:money(0)}};
 const current={...structuredClone(common),capturedAt:clock-5,format:'acp-2026-04-17',status:'ready_for_payment',currency:'usd',
  line_items:[{id:'line-a',item:{id:'blue'},quantity:2,unit_amount:1200}],
  selected_fulfillment_options:[{type:'shipping',option_id:'ground',item_ids:['line-a']}],
  inventory:[{sku:'cup',variant:'blue',stock:5}],
  totals:['subtotal','fulfillment','fee','discount','tax','total'].map((type,i)=>({type,amount:[2400,300,0,0,0,2700][i]}))};
 return {before,current};
}
export function challenges(){
 const cases=[];
 function add(title,expected,edit){
  const x=sample(),b=x.current;
  edit(b,b.totals,x.before);
  cases.push({title,expected,...x});
 }
 add('A fee hidden by a discount','DIFF',(b,t)=>{t[2].amount=500;t[3].amount=-500});
 add('Same cart, two systems','MATCH',()=>{});
 add('Blue becomes red','DIFF',b=>{b.line_items[0].item.id=b.inventory[0].variant='red'});
 add('Only one left','DIFF',b=>b.inventory[0].stock=1);
 add('Stock unknown','REVIEW',b=>b.inventory[0].stock=null);
 add('Express at the same price','DIFF',b=>b.context.delivery=b.selected_fulfillment_options[0].option_id='express');
 add('A shorter return window','DIFF',b=>b.terms='return-7');
 add('A third cup','DIFF',(b,t)=>{b.line_items[0].quantity=3;t[0].amount=3600;t[5].amount=3900});
 add('One cent per cup','DIFF',(b,t)=>{b.line_items[0].unit_amount++;t[0].amount+=2;t[5].amount+=2});
 add('Shipping goes up','DIFF',(b,t)=>{t[1].amount+=200;t[5].amount+=200});
 add('Tax added at checkout','DIFF',(b,t)=>{t[4].amount=180;t[5].amount+=180});
 add('A different promo','DIFF',b=>b.context.promotion='members');
 add('Expired offer','REVIEW',(b,t,a)=>a.expiresAt=clock);
 add('Old inventory check','REVIEW',(b,t,a)=>{a.capturedAt=clock-600;b.capturedAt=clock-301});
 add('Page two missing','REVIEW',(b,t,a)=>a.lines.pageInfo.hasNextPage=true);
 add('Estimated subtotal','REVIEW',(b,t,a)=>a.cost.subtotalAmountEstimated=true);
 add('No selected rate','REVIEW',b=>b.selected_fulfillment_options=[]);
 add('Unfinished checkout','REVIEW',b=>b.status='incomplete');
 add('Conflicting currencies','REVIEW',(b,t,a)=>a.cost.totalAmount.currencyCode='CAD');
 add('Enough stock remains','MATCH',b=>b.inventory[0].stock=2);
 return cases;
}
