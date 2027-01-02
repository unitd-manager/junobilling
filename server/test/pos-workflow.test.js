import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { mountPos } from '../src/pos.js';
import { makeFixture } from './pos-fixture.js';

async function scenario(t) {
  const fixture = makeFixture();
  const app = express();
  app.use(express.json());
  // Supply a cashier identity for these billing-only tests.
  mountPos(app, () => (req,res,next) => { req.user={id:1,role:'admin',sessionId:'session-1'}; next(); }, fixture.database);
  const server = await new Promise(resolve => {
    const s=app.listen(0,'127.0.0.1',()=>resolve(s));
  });
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const call=async (path,body) => {
    const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/pos/'+path,{
      method:body===undefined?'GET':'POST',
      headers:{'Content-Type':'application/json'},
      body:body===undefined?undefined:JSON.stringify(body)
    });
    return {status:response.status, data:await response.json()};
  };
  return {...fixture,call};
}
const cart=()=>({client_id:1,appointment_id:1,discount:100,items:[
  {catalog_id:1,quantity:1,staff_id:1},
  {catalog_id:2,quantity:1,staff_id:1},
  {catalog_id:3,quantity:1}
]});
const checkout=(body,key,payments)=>({...body,request_key:'manual-record-'+key+'-00000000',payments});

test('POS-01 sample cart calculates discount and GST', async t=>{
  const {call}=await scenario(t);
  const r=await call('preview',cart());
  assert.equal(r.status,200);
  assert.deepEqual([r.data.subtotal,r.data.discount,r.data.tax,r.data.total],['1500.00','100.00','252.00','1652.00']);
});

test('POS-02 split checkout records invoice, stock, appointment and commission', async t=>{
  const {call,state}=await scenario(t);
  const r=await call('checkout',checkout(cart(),'split',[{method:'upi',amount:1000},{method:'cash',amount:652}]));
  assert.equal(r.status,201,JSON.stringify(r.data));
  assert.match(r.data.invoice_no,/^JUNO\/2026-27\/000001$/);
  assert.equal(r.data.payments.length,2);
  assert.equal(r.data.total,'1652.00');
  assert.equal(state().catalog[2].stock,9);
  assert.equal(state().appointments[0].status,'completed');
  assert.equal(r.data.lines.reduce((s,l)=>s+Number(l.commission),0),93.33);
  const history=await call('invoices/'+r.data.id);
  assert.equal(history.data.client_name,'Ravi Kumar');
  assert.equal(history.data.lines.length,3);
});

test('POS-04 active membership discounts eligible items', async t=>{
  const {call,state}=await scenario(t);
  state().membershipRate=10;
  const r=await call('preview',{...cart(),discount:0});
  assert.equal(r.status,200);
  assert.deepEqual([r.data.discount,r.data.tax,r.data.total],['150.00','243.00','1593.00']);
});

test('POS-03 invoice detail retains line and payment records for receipt', async t=>{
  const {call}=await scenario(t);
  const sale=await call('checkout',checkout(cart(),'receipt',[{method:'upi',amount:1000},{method:'cash',amount:652}]));
  assert.equal(sale.status,201);
  const receipt=await call('invoices/'+sale.data.id);
  assert.equal(receipt.status,200);
  assert.equal(receipt.data.client_name,'Ravi Kumar');
  assert.equal(receipt.data.lines.length,3);
  assert.deepEqual(receipt.data.payments.map(p=>p.method),['upi','cash']);
});

test('POS-05 to POS-08 package purchase, redemption and credit notes', async t=>{
  const {call,state}=await scenario(t);
  state().membershipRate=10;
  const purchase=await call('checkout',checkout({client_id:1,items:[{catalog_id:4,quantity:1}]},'package',[{method:'cash',amount:1200}]));
  assert.equal(purchase.status,201,JSON.stringify(purchase.data));
  assert.equal(purchase.data.total,'1200.00');
  const entitlement=state().entitlements[0];
  assert.equal(entitlement.remaining,5);
  const use=await call('checkout',checkout({client_id:1,items:[{catalog_id:1,quantity:1,entitlement_id:entitlement.id}]},'redeem',[]));
  assert.equal(use.status,201,JSON.stringify(use.data));
  assert.equal(use.data.total,'0.00');
  assert.equal(entitlement.remaining,4);
  const blocked=await call('invoices/'+purchase.data.id+'/refund',{reason:'Return'});
  assert.equal(blocked.status,400);
  const refundUse=await call('invoices/'+use.data.id+'/refund',{reason:'Cancelled session'});
  assert.equal(refundUse.status,200);
  assert.equal(state().entitlements[0].remaining,5);
  const refund=await call('invoices/'+purchase.data.id+'/refund',{reason:'Return'});
  assert.equal(refund.status,200);
  assert.equal(refund.data.status,'refunded');
  assert.match(refund.data.refund.credit_note_no,/^CN\/JUNO\//);
  assert.equal(state().entitlements[0].voided,1);
});

test('POS-09 full refund restores product stock and preserves invoice amounts', async t=>{
  const {call,state}=await scenario(t);
  const sale=await call('checkout',checkout(cart(),'refund',[{method:'cash',amount:1652}]));
  const refund=await call('invoices/'+sale.data.id+'/refund',{reason:'Customer return'});
  assert.equal(refund.status,200);
  assert.equal(refund.data.total,'1652.00');
  assert.equal(refund.data.status,'refunded');
  assert.equal(state().catalog[2].stock,10);
});

test('POS-10 invalid totals and unavailable stock do not create sales', async t=>{
  const {call,state}=await scenario(t);
  const stock=await call('preview',{items:[{catalog_id:3,quantity:11}]});
  const discount=await call('preview',{items:[{catalog_id:1,quantity:1}],discount:301});
  const short=await call('checkout',checkout(cart(),'short',[{method:'cash',amount:1000}]));
  assert.deepEqual([stock.status,discount.status,short.status],[400,400,400]);
  assert.equal(state().invoices.length,0);
  assert.equal(state().catalog[2].stock,10);
});

test('POS-11 walk-in card sale', async t=>{
  const {call}=await scenario(t);
  const r=await call('checkout',checkout({items:[{catalog_id:1,quantity:1}]},'walkin',[{method:'card',amount:354}]));
  assert.equal(r.status,201);
  assert.equal(r.data.client_name,'Walk-in');
  assert.equal(r.data.total,'354.00');
  assert.equal(r.data.payments[0].method,'card');
});

test('POS-12 net reports exclude refunded sales and commissions', async t=>{
  const {call}=await scenario(t);
  const sale=await call('checkout',checkout(cart(),'report',[{method:'cash',amount:1652}]));
  assert.equal(sale.status,201);
  const before=await call('report');
  assert.equal(before.status,200);
  assert.equal(before.data.summary.net_sales,'1652.00');
  assert.equal(before.data.commissions[0].commission,'93.33');
  await call('invoices/'+sale.data.id+'/refund',{reason:'Return'});
  const after=await call('report');
  assert.equal(after.data.summary.net_sales,'0.00');
  assert.deepEqual(after.data.commissions,[]);
  assert.deepEqual(after.data.payments,[]);
});

test('POS-13 insufficient package sessions leave balance unchanged', async t=>{
  const {call,state}=await scenario(t);
  state().entitlements.push({id:1,client_id:1,service_id:1,remaining:2,issued:5,voided:0});
  const r=await call('preview',{client_id:1,items:[{catalog_id:1,quantity:3,entitlement_id:1}]});
  assert.equal(r.status,400);
  assert.equal(state().entitlements[0].remaining,2);
});

test('POS-14 repeating a checkout reference returns the same invoice', async t=>{
  const {call,state}=await scenario(t);
  const body=checkout(cart(),'repeat',[{method:'cash',amount:1652}]);
  const first=await call('checkout',body);
  const second=await call('checkout',body);
  assert.equal(first.status,201);
  assert.equal(second.data.id,first.data.id);
  assert.equal(state().invoices.length,1);
  assert.equal(state().catalog[2].stock,9);
});

test('POS-15 credit-enabled partial invoice accepts idempotent balance payments', async t=>{
  const {call,state}=await scenario(t);state().creditPayments=true;
  const partial=await call('checkout',checkout(cart(),'partial',[{method:'cash',amount:500}]));
  assert.equal(partial.status,201,JSON.stringify(partial.data));
  assert.equal(partial.data.status,'partial');
  assert.equal(partial.data.balance_due,'1152.00');
  const payment={request_key:'balance-payment-00000001',amount:1152,method:'upi'};
  const received=await call(`invoices/${partial.data.id}/payments`,payment);
  assert.equal(received.status,201,JSON.stringify(received.data));
  assert.equal(received.data.status,'paid');
  assert.equal(received.data.balance_due,'0.00');
  const retry=await call(`invoices/${partial.data.id}/payments`,payment);
  assert.equal(retry.status,200);
  assert.equal(state().payments.length,2);
});
