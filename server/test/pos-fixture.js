// Manually entered demonstration records for billing workflow tests.
export function makeFixture() {
  let state = {
    clients: [{id:1,name:'Ravi Kumar',phone:'9000000001',status:'active'}],
    staff: [{id:1,name:'Meena',status:'active'}],
    appointments: [{id:1,client_id:1,status:'scheduled'}],
    catalog: [
      {id:1,name:'Haircut',kind:'service',price:'300.00',gst_percent:'18.00',commission_percent:'10.00',stock:0,active:1},
      {id:2,name:'Hair Spa',kind:'service',price:'700.00',gst_percent:'18.00',commission_percent:'10.00',stock:0,active:1},
      {id:3,name:'Shampoo',kind:'product',price:'500.00',gst_percent:'18.00',commission_percent:'0.00',stock:10,active:1},
      {id:4,name:'Haircut Pack',kind:'package',price:'1200.00',gst_percent:'0.00',commission_percent:'0.00',service_id:1,sessions:5,stock:0,active:1}
    ],
    membershipRate: 0, creditPayments:false, orders:[], orderItems:[], invoices:[], lines:[], payments:[], stockMovements:[], entitlements:[], redemptions:[], refunds:[],shifts:[{id:8,counter_id:1}]
  };
  let snapshot;
  const connection = {
    async beginTransaction() { snapshot = structuredClone(state); },
    async commit() { snapshot = undefined; },
    async rollback() { if (snapshot) state = snapshot; snapshot = undefined; },
    release() {},
    async execute(sql, p = []) {
      const s = sql.replace(/\s+/g,' ').replace(/\s*=\s*/g,'=').trim();
      const select = a => [structuredClone(a), []];
      const inserted = (a, row) => {
        const id = a.length + 1; a.push({id,...row}); return [{insertId:id,affectedRows:1},[]];
      };
      if (s.startsWith('SELECT * FROM clients')) return select(state.clients.filter(x=>x.id===Number(p[0]) && x.status==='active'));
      if (s.startsWith('SELECT MAX(p.discount_percent)')) return select([{rate:state.membershipRate}]);
      if (s.startsWith('SELECT setting_value FROM pos_settings')) return select([{setting_value:s.includes('invoice_prefix')?'JUNO':s.includes('credit_payments_enabled')&&state.creditPayments?'1':'0'}]);
      if (s.startsWith('SELECT * FROM appointments')) return select(state.appointments.filter(x=>x.id===Number(p[0]) && x.client_id===Number(p[1])));
      if (s.startsWith('SELECT * FROM pos_catalog WHERE id IN')) return select(state.catalog.filter(x=>p.includes(x.id)));
      if (s.startsWith('SELECT id FROM staff')) return select(state.staff.filter(x=>x.id===Number(p[0]) && x.status==='active'));
      if (s.startsWith('SELECT * FROM pos_entitlements WHERE id')) return select(state.entitlements.filter(x=>x.id===Number(p[0]) && x.client_id===Number(p[1]) && x.service_id===Number(p[2]) && !x.voided));
      if (s.startsWith('SELECT id FROM pos_invoices WHERE request_key')) return select(state.invoices.filter(x=>x.request_key===p[0]).map(x=>({id:x.id})));
      if (s.startsWith('INSERT INTO orders')) {
        const [order_no,client_id,staff_id,sub_total,discount,tax,total_amount,payment_status,status]=p;
        return inserted(state.orders,{order_no,client_id,staff_id,sub_total,discount,tax,total_amount,payment_status,status});
      }
      if (s.startsWith('INSERT INTO order_items')) {
        const [order_id,catalog_id,item_kind,item_name,quantity,unit_price,line_total,discount_amount,gst_percent,tax_amount,total_amount,staff_id,commission]=p;
        return inserted(state.orderItems,{order_id,catalog_id,item_kind,item_name,quantity,unit_price,line_total,discount_amount,gst_percent,tax_amount,total_amount,staff_id,commission});
      }
      if (s.startsWith('INSERT INTO pos_invoices')) {
        const [request_key,order_id,counter_id,shift_id,session_id,cart_id,client_id,appointment_id,cashier_id,client_name,client_phone,subtotal,discount,tax,total]=p;
        return inserted(state.invoices,{request_key,order_id,counter_id,shift_id,session_id,cart_id,client_id,appointment_id,cashier_id,client_name,client_phone,subtotal,discount,tax,total,status:'paid'});
      }
      if (s.startsWith('SELECT YEAR(CURDATE())')) return select([{y:2026,m:12}]);
      if (s.startsWith('UPDATE pos_invoices SET invoice_no')) {
        state.invoices.find(x=>x.id===p[1]).invoice_no=p[0]; return [{affectedRows:1},[]];
      }
      if (s.startsWith('UPDATE pos_invoices SET status=?,paid_amount=?')) {
        const row=state.invoices.find(x=>x.id===p[3]);Object.assign(row,{status:p[0],paid_amount:p[1],balance_due:p[2]});return [{affectedRows:1},[]];
      }
      if (s.startsWith('UPDATE pos_invoices SET paid_amount=?,balance_due=?,status=?')) {
        const row=state.invoices.find(x=>x.id===p[3]);Object.assign(row,{paid_amount:p[0],balance_due:p[1],status:p[2]});return [{affectedRows:1},[]];
      }
      if (s.startsWith('SELECT id,invoice_id,amount FROM pos_payments WHERE transaction_ref')) return select(state.payments.filter(x=>x.transaction_ref===p[0]));
      if (s.startsWith('SELECT id,counter_id FROM pos_shifts WHERE staff_id=')) return select(state.shifts);
      if (s.startsWith('UPDATE orders SET payment_status=')) {const order=state.orders.find(x=>x.id===p[1]);if(order)order.payment_status=p[0];return [{affectedRows:1},[]];}
      if (s.startsWith('INSERT INTO pos_lines')) {
        const [invoice_id,catalog_id,name,kind,quantity,unit_price,discount,gst_percent,tax,total,staff_id,commission]=p;
        return inserted(state.lines,{invoice_id,catalog_id,name,kind,quantity,unit_price,discount,gst_percent,tax,total,staff_id,commission});
      }
      if (s.startsWith('UPDATE pos_catalog SET stock=stock-')) {
        state.catalog.find(x=>x.id===p[1]).stock-=p[0]; return [{affectedRows:1},[]];
      }
      if (s.startsWith('INSERT INTO pos_stock_movements')) {
        if (s.includes("'refund'")) {
          const [catalog_id,staff_id,quantity_change,note,invoice_id]=p;const product=state.catalog.find(x=>x.id===catalog_id);
          return inserted(state.stockMovements,{catalog_id,invoice_id,staff_id,movement_type:'refund',quantity_change,stock_after:product.stock,reference:'',note});
        }
        const [invoice_id,counter_id,shift_id,staff_id,quantity_change,reference,note,catalog_id]=p;
        const product=state.catalog.find(x=>x.id===catalog_id);
        return inserted(state.stockMovements,{invoice_id,counter_id,shift_id,staff_id,catalog_id,movement_type:'sale',quantity_change,stock_after:product.stock,reference,note});
      }
      if (s.startsWith('INSERT INTO pos_audit_log')) return [{insertId:1,affectedRows:1},[]];
      if (s.startsWith('UPDATE pos_catalog SET stock=stock+')) {
        state.catalog.find(x=>x.id===p[1]).stock+=p[0]; return [{affectedRows:1},[]];
      }
      if (s.startsWith('INSERT INTO pos_entitlements')) {
        const [client_id,invoice_id,service_id,issued,remaining]=p;
        return inserted(state.entitlements,{client_id,invoice_id,service_id,issued,remaining,voided:0});
      }
      if (s.startsWith('UPDATE pos_entitlements SET remaining=remaining-')) {
        state.entitlements.find(x=>x.id===p[1]).remaining-=p[0]; return [{affectedRows:1},[]];
      }
      if (s.startsWith('UPDATE pos_entitlements SET remaining=remaining+')) {
        state.entitlements.find(x=>x.id===p[1]).remaining+=p[0]; return [{affectedRows:1},[]];
      }
      if (s.startsWith('INSERT INTO pos_redemptions')) {
        const [invoice_id,entitlement_id,quantity]=p; return inserted(state.redemptions,{invoice_id,entitlement_id,quantity});
      }
      if (s.startsWith('INSERT INTO pos_payments')) {
        const [invoice_id,transaction_ref,method,amount,reference,staff_id,counter_id,shift_id,status]=p; return inserted(state.payments,{invoice_id,transaction_ref,method,amount,reference,staff_id,counter_id,shift_id,status});
      }
      if (s.startsWith("UPDATE appointments SET status='completed'")) {
        state.appointments.find(x=>x.id===Number(p[0])).status='completed'; return [{affectedRows:1},[]];
      }
      if (s.startsWith('SELECT * FROM pos_invoices WHERE id=')) return select(state.invoices.filter(x=>x.id===Number(p[0])));
      if (s.startsWith('SELECT * FROM pos_lines WHERE invoice_id=')) return select(state.lines.filter(x=>x.invoice_id===Number(p[0])));
      if (s.startsWith('SELECT * FROM pos_payments WHERE invoice_id=')) return select(state.payments.filter(x=>x.invoice_id===Number(p[0])));
      if (s.startsWith('SELECT * FROM pos_refunds WHERE invoice_id=')) return select(state.refunds.filter(x=>x.invoice_id===Number(p[0])));
      if (s.startsWith('SELECT * FROM pos_entitlements WHERE invoice_id=')) return select(state.entitlements.filter(x=>x.invoice_id===Number(p[0])));
      if (s.startsWith('SELECT * FROM pos_redemptions WHERE invoice_id=')) return select(state.redemptions.filter(x=>x.invoice_id===Number(p[0])));
      if (s.startsWith('UPDATE pos_entitlements SET voided=1')) {
        state.entitlements.filter(x=>x.invoice_id===Number(p[0])).forEach(x=>x.voided=1); return [{affectedRows:1},[]];
      }
      if (s.startsWith('INSERT INTO pos_refunds')) {
        const [invoice_id,credit_note_no,staff_id,amount,reason]=p; return inserted(state.refunds,{invoice_id,credit_note_no,staff_id,amount,reason});
      }
      if (s.startsWith("UPDATE pos_invoices SET status='refunded'")) {
        state.invoices.find(x=>x.id===Number(p[0])).status='refunded'; return [{affectedRows:1},[]];
      }
      if (s.startsWith('SELECT COUNT(*) AS sales_count')) {
        const paid=state.invoices.filter(i=>i.status==='paid');
        return select([{sales_count:paid.length,net_sales:paid.reduce((n,i)=>n+Number(i.total),0).toFixed(2),net_tax:paid.reduce((n,i)=>n+Number(i.tax),0).toFixed(2)}]);
      }
      if (s.startsWith('SELECT s.id,s.name,SUM(l.commission)')) {
        const paid=new Set(state.invoices.filter(i=>i.status==='paid').map(i=>i.id));
        return select(state.staff.map(s=>({id:s.id,name:s.name,commission:state.lines.filter(l=>l.staff_id===s.id && paid.has(l.invoice_id)).reduce((n,l)=>n+Number(l.commission),0).toFixed(2)})).filter(s=>Number(s.commission)>0));
      }
      if (s.startsWith('SELECT p.method,SUM(p.amount)')) {
        const paid=new Set(state.invoices.filter(i=>i.status==='paid').map(i=>i.id));
        const sums=new Map();
        for(const p of state.payments.filter(p=>paid.has(p.invoice_id))) sums.set(p.method,(sums.get(p.method)||0)+Number(p.amount));
        return select([...sums].map(([method,n])=>({method,amount:n.toFixed(2)})));
      }
      throw Object.assign(new Error('Unsupported fixture query: '+s), { status: 500 });
    }
  };
  return { database: {...connection, async getConnection() { return connection; }}, state:()=>state };
}
