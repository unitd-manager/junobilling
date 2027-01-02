import { randomUUID } from 'node:crypto';
import { pool as defaultPool } from './db.js';

const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status});};
const wrap=fn=>async(req,res)=>{try{await fn(req,res);}catch(error){res.status(error.status||500).json({message:error.status?error.message:'POS management request failed'});}};
async function rows(db,sql,params=[]){return(await db.execute(sql,params))[0];}
async function tx(db,fn){const c=await db.getConnection();try{await c.beginTransaction();const result=await fn(c);await c.commit();return result;}catch(error){await c.rollback();throw error;}finally{c.release();}}
const managerRoles=['admin','manager','supervisor'];
const isManager=user=>managerRoles.includes(user.role);
const int=(value,label)=>{const n=Number(value);if(!Number.isInteger(n)||n<1)fail(`Invalid ${label}`);return n;};
async function assigned(db,user,counterId){if(isManager(user))return true;const [found]=await rows(db,'SELECT counter_id FROM pos_counter_assignments WHERE counter_id=? AND staff_id=?',[counterId,user.id]);return!!found;}
async function audit(db,user,counterId,action,ref,previous,next,reason=null){await db.execute('INSERT INTO pos_audit_log (staff_id,session_id,counter_id,action,transaction_ref,previous_value,new_value,reason) VALUES (?,?,?,?,?,?,?,?)',[user.id,user.sessionId||null,counterId||null,action,ref||null,previous?JSON.stringify(previous):null,next?JSON.stringify(next):null,reason]);}
async function cartDetail(db,id){const [head]=await rows(db,'SELECT c.*,s.name AS staff_name,pc.counter_code,pc.name AS counter_name,cl.name AS client_name FROM pos_carts c JOIN staff s ON s.id=c.staff_id JOIN pos_counters pc ON pc.id=c.counter_id LEFT JOIN clients cl ON cl.id=c.client_id WHERE c.id=?',[id]);if(!head)return null;const items=await rows(db,'SELECT * FROM pos_cart_items WHERE cart_id=? ORDER BY id',[id]);return{...head,items};}

export function mountPosManagement(app,auth,pool=defaultPool){
  app.get('/api/pos/counters',auth(),wrap(async(req,res)=>{
    const all=isManager(req.user);
    const sql=`SELECT c.id,c.counter_code,c.name,c.enabled,c.network_status,
      sh.id AS shift_id,sh.staff_id AS operator_id,s.name AS operator_name,sh.opened_at
      FROM pos_counters c LEFT JOIN pos_shifts sh ON sh.counter_id=c.id AND sh.status='open'
      LEFT JOIN staff s ON s.id=sh.staff_id ${all?'':'JOIN pos_counter_assignments ca ON ca.counter_id=c.id AND ca.staff_id=?'}
      ORDER BY c.id`;
    res.json(await rows(pool,sql,all?[]:[req.user.id]));
  }));
  app.post('/api/pos/counters',auth(['admin']),wrap(async(req,res)=>{
    const code=String(req.body.counter_code||'').trim().toUpperCase().slice(0,24),name=String(req.body.name||'').trim().slice(0,100);
    if(!code||!name)fail('Counter code and name are required');
    const [result]=await pool.execute('INSERT INTO pos_counters (counter_code,name,enabled,network_status) VALUES (?,?,?,?)',[code,name,req.body.enabled===false?0:1,'online']);
    res.status(201).json({id:result.insertId,counter_code:code,name,enabled:req.body.enabled===false?0:1});
  }));
  app.patch('/api/pos/counters/:id',auth(['admin']),wrap(async(req,res)=>{
    const enabled=req.body.enabled?1:0,network=['online','offline'].includes(req.body.network_status)?req.body.network_status:'online';
    await pool.execute('UPDATE pos_counters SET enabled=?,network_status=? WHERE id=?',[enabled,network,int(req.params.id,'counter')]);
    res.json({ok:true});
  }));
  app.get('/api/pos/settings',auth(['admin']),wrap(async(req,res)=>{const settings=await rows(pool,'SELECT setting_key,setting_value FROM pos_settings ORDER BY setting_key');res.json(Object.fromEntries(settings.map(item=>[item.setting_key,item.setting_value])));}));
  app.put('/api/pos/settings',auth(['admin']),wrap(async(req,res)=>{
    const allowed=['allow_negative_stock','credit_payments_enabled','multiple_staff_sessions'];
    await tx(pool,async c=>{for(const key of allowed)if(req.body[key]!==undefined){if(!['0','1',0,1,false,true].includes(req.body[key]))fail(`Invalid ${key}`);const value=['1',1,true].includes(req.body[key])?'1':'0';await c.execute('UPDATE pos_settings SET setting_value=?,updated_by=? WHERE setting_key=?',[value,req.user.id,key]);}if(req.body.session_timeout_minutes!==undefined){const timeout=Number(req.body.session_timeout_minutes);if(!Number.isInteger(timeout)||timeout<15||timeout>1440)fail('Session timeout must be 15 to 1,440 minutes');await c.execute("UPDATE pos_settings SET setting_value=?,updated_by=? WHERE setting_key='session_timeout_minutes'",[String(timeout),req.user.id]);}if(req.body.invoice_prefix!==undefined){const prefix=String(req.body.invoice_prefix).trim().replace(/[^a-zA-Z0-9-]/g,'').slice(0,12);if(!prefix)fail('Invoice prefix required');await c.execute("UPDATE pos_settings SET setting_value=?,updated_by=? WHERE setting_key='invoice_prefix'",[prefix,req.user.id]);}await audit(c,req.user,null,'pos.settings.update','settings',null,req.body);});res.json({ok:true});
  }));
  app.put('/api/pos/counters/:id/assignments',auth(['admin']),wrap(async(req,res)=>{
    const id=int(req.params.id,'counter'),staffIds=[...new Set((Array.isArray(req.body.staff_ids)?req.body.staff_ids:[]).map(v=>int(v,'staff')) )];
    await tx(pool,async c=>{await c.execute('DELETE FROM pos_counter_assignments WHERE counter_id=?',[id]);for(const staffId of staffIds)await c.execute('INSERT INTO pos_counter_assignments (counter_id,staff_id,assigned_by) VALUES (?,?,?)',[id,staffId,req.user.id]);await audit(c,req.user,id,'counter.assignments',`counter:${id}`,null,{staff_ids:staffIds});});
    res.json({ok:true,staff_ids:staffIds});
  }));
  app.get('/api/pos/counters/:id/assignments',auth(['admin']),wrap(async(req,res)=>{
    const id=int(req.params.id,'counter');res.json(await rows(pool,'SELECT staff_id FROM pos_counter_assignments WHERE counter_id=? ORDER BY staff_id',[id]));
  }));
  app.post('/api/pos/shifts/open',auth(),wrap(async(req,res)=>{
    const counterId=int(req.body.counter_id,'counter'),openingCash=Number(req.body.opening_cash||0);
    if(!Number.isFinite(openingCash)||openingCash<0||openingCash>100000000)fail('Invalid opening cash');
    if(!await assigned(pool,req.user,counterId))fail('You are not assigned to this counter',403);
    const result=await tx(pool,async c=>{
      const [counter]=await rows(c,'SELECT * FROM pos_counters WHERE id=? AND enabled=1 FOR UPDATE',[counterId]);if(!counter)fail('Counter is disabled or unavailable');
      const [open]=await rows(c,"SELECT id FROM pos_shifts WHERE counter_id=? AND status='open' FOR UPDATE",[counterId]);if(open)fail('This counter already has an open shift');
      const [created]=await c.execute('INSERT INTO pos_shifts (counter_id,staff_id,session_id,opening_cash) VALUES (?,?,?,?)',[counterId,req.user.id,req.user.sessionId,openingCash.toFixed(2)]);
      await c.execute('UPDATE staff_sessions SET counter_id=? WHERE session_id=?',[counterId,req.user.sessionId]);
      await audit(c,req.user,counterId,'shift.open',`shift:${created.insertId}`,null,{opening_cash:openingCash});
      return created.insertId;
    });
    const [shift]=await rows(pool,'SELECT * FROM pos_shifts WHERE id=?',[result]);res.status(201).json(shift);
  }));
  app.get('/api/pos/shifts/current',auth(),wrap(async(req,res)=>{
    const counterId=req.query.counter_id?int(req.query.counter_id,'counter'):null;
    let [shift]=await rows(pool,"SELECT sh.*,pc.counter_code,pc.name AS counter_name,ss.logged_out_at,ss.expires_at FROM pos_shifts sh JOIN pos_counters pc ON pc.id=sh.counter_id JOIN staff_sessions ss ON ss.session_id=sh.session_id WHERE sh.staff_id=? AND sh.status='open'"+(counterId?' AND sh.counter_id=?':'')+' ORDER BY sh.id DESC LIMIT 1',counterId?[req.user.id,counterId]:[req.user.id]);
    if(shift&&shift.session_id!==req.user.sessionId&&(shift.logged_out_at||new Date(shift.expires_at)<new Date())){
      await tx(pool,async c=>{
        const [locked]=await rows(c,"SELECT id,session_id FROM pos_shifts WHERE id=? AND status='open' FOR UPDATE",[shift.id]);
        if(locked&&locked.session_id===shift.session_id){
          await c.execute('UPDATE pos_shifts SET session_id=? WHERE id=?',[req.user.sessionId,shift.id]);
          await c.execute('UPDATE pos_carts SET session_id=?,version=version+1 WHERE shift_id=? AND session_id=? AND status=\'draft\'',[req.user.sessionId,shift.id,shift.session_id]);
          await c.execute('UPDATE staff_sessions SET counter_id=? WHERE session_id=?',[shift.counter_id,req.user.sessionId]);
        }
      });
      [shift]=await rows(pool,'SELECT sh.*,pc.counter_code,pc.name AS counter_name FROM pos_shifts sh JOIN pos_counters pc ON pc.id=sh.counter_id WHERE sh.id=?',[shift.id]);
      if(shift?.session_id!==req.user.sessionId)shift=null;
    } else if(shift?.session_id!==req.user.sessionId) shift=null;
    res.json(shift||null);
  }));
  app.post('/api/pos/shifts/:id/close',auth(),wrap(async(req,res)=>{
    const shiftId=int(req.params.id,'shift'),actual=Number(req.body.actual_cash);
    if(!Number.isFinite(actual)||actual<0||actual>100000000)fail('Enter a valid counted cash amount');
    const result=await tx(pool,async c=>{
      const [shift]=await rows(c,"SELECT * FROM pos_shifts WHERE id=? AND status='open' FOR UPDATE",[shiftId]);if(!shift)fail('Open shift not found');
      if(shift.staff_id!==req.user.id&&!isManager(req.user))fail('You cannot close another staff member\'s shift',403);
      const [cash]=await rows(c,"SELECT COALESCE(SUM(p.amount),0) AS total FROM pos_payments p WHERE p.shift_id=? AND p.method='cash' AND p.status='paid'",[shiftId]);
      const [cashRefunds]=await rows(c,"SELECT COALESCE(SUM(LEAST(r.amount,COALESCE(cp.cash_paid,0))),0) AS total FROM pos_refunds r JOIN pos_invoices i ON i.id=r.invoice_id LEFT JOIN (SELECT invoice_id,SUM(amount) AS cash_paid FROM pos_payments WHERE method='cash' AND status='paid' GROUP BY invoice_id) cp ON cp.invoice_id=i.id WHERE i.shift_id=?",[shiftId]);
      const [events]=await rows(c,"SELECT COALESCE(SUM(CASE WHEN event_type='deposit' THEN amount ELSE -amount END),0) AS total FROM pos_cash_events WHERE shift_id=?",[shiftId]);
      const expected=Number(shift.opening_cash)+Number(cash.total)-Number(cashRefunds.total)+Number(events.total),difference=actual-expected;
      await c.execute("UPDATE pos_shifts SET status='closed',closed_at=NOW(),actual_cash=?,expected_cash=?,cash_difference=?,close_note=? WHERE id=?",[actual.toFixed(2),expected.toFixed(2),difference.toFixed(2),String(req.body.close_note||'').slice(0,500)||null,shiftId]);
      await audit(c,req.user,shift.counter_id,'shift.close',`shift:${shiftId}`,{status:'open'},{status:'closed',actual_cash:actual,expected_cash:expected,cash_difference:difference});
      return{expected_cash:expected.toFixed(2),actual_cash:actual.toFixed(2),cash_difference:difference.toFixed(2)};
    });
    res.json(result);
  }));
  app.post('/api/pos/shifts/:id/cash-event',auth(),wrap(async(req,res)=>{
    const shiftId=int(req.params.id,'shift'),eventType=req.body.event_type,amount=Number(req.body.amount),note=String(req.body.note||'').trim().slice(0,250);
    if(!['deposit','withdrawal'].includes(eventType)||!Number.isFinite(amount)||amount<=0||amount>100000000||!note)fail('Enter a valid cash event, amount and reason');
    const [shift]=await rows(pool,"SELECT id,staff_id FROM pos_shifts WHERE id=? AND status='open'",[shiftId]);if(!shift)fail('Open shift not found');if(shift.staff_id!==req.user.id&&!isManager(req.user))fail('You cannot update another staff member\'s shift',403);
    const [result]=await pool.execute('INSERT INTO pos_cash_events (shift_id,staff_id,event_type,amount,note) VALUES (?,?,?,?,?)',[shiftId,req.user.id,eventType,amount.toFixed(2),note]);
    res.status(201).json({id:result.insertId});
  }));
  app.get('/api/pos/shifts/:id/summary',auth(),wrap(async(req,res)=>{
    const id=int(req.params.id,'shift');const [shift]=await rows(pool,'SELECT sh.*,pc.counter_code,pc.name AS counter_name,s.name AS staff_name FROM pos_shifts sh JOIN pos_counters pc ON pc.id=sh.counter_id JOIN staff s ON s.id=sh.staff_id WHERE sh.id=?',[id]);
    if(!shift)fail('Shift not found',404);if(shift.staff_id!==req.user.id&&!isManager(req.user))fail('Forbidden',403);
    const payments=await rows(pool,"SELECT p.method,SUM(p.amount) AS amount,COUNT(*) AS count FROM pos_payments p WHERE p.shift_id=? AND p.status='paid' GROUP BY p.method",[id]);
    res.json({shift,payments});
  }));
  app.get('/api/pos/carts/current',auth(),wrap(async(req,res)=>{
    const counterId=int(req.query.counter_id,'counter');if(!await assigned(pool,req.user,counterId))fail('You are not assigned to this counter',403);
    const [shift]=await rows(pool,"SELECT id FROM pos_shifts WHERE staff_id=? AND session_id=? AND counter_id=? AND status='open'",[req.user.id,req.user.sessionId,counterId]);if(!shift)fail('Open a counter shift before billing');
    let cart=await rows(pool,"SELECT id FROM pos_carts WHERE session_id=? AND counter_id=? AND status='draft'",[req.user.sessionId,counterId]);
    if(!cart.length){try{const [created]=await pool.execute('INSERT INTO pos_carts (cart_ref,staff_id,counter_id,shift_id,session_id) VALUES (?,?,?,?,?)',[randomUUID(),req.user.id,counterId,shift.id,req.user.sessionId]);cart=[{id:created.insertId}];}catch(error){if(error.code!=='ER_DUP_ENTRY')throw error;cart=await rows(pool,"SELECT id FROM pos_carts WHERE session_id=? AND counter_id=? AND status='draft'",[req.user.sessionId,counterId]);}}
    res.json(await cartDetail(pool,cart[0].id));
  }));
  app.put('/api/pos/carts/:id',auth(),wrap(async(req,res)=>{
    const id=int(req.params.id,'cart');if(!Array.isArray(req.body.items)||req.body.items.length>100)fail('Cart items must contain no more than 100 rows');
    const result=await tx(pool,async c=>{
      const [cart]=await rows(c,"SELECT * FROM pos_carts WHERE id=? AND status='draft' FOR UPDATE",[id]);if(!cart)fail('Draft cart not found');
      if(cart.staff_id!==req.user.id&&!isManager(req.user))fail('This cart belongs to another staff member',403);
      if(Number(req.body.version)!==Number(cart.version))fail('Cart changed on another terminal. Refresh and try again.',409);
      if(cart.staff_id===req.user.id&&cart.shift_id){const [shift]=await rows(c,"SELECT id FROM pos_shifts WHERE id=? AND staff_id=? AND status='open'",[cart.shift_id,req.user.id]);if(!shift)fail('The cart shift is closed');}
      const discount=Number(req.body.discount||0);if(!Number.isFinite(discount)||discount<0||discount>10000000)fail('Invalid cart discount');
      const clientId=req.body.client_id?int(req.body.client_id,'client'):null,appointmentId=req.body.appointment_id?int(req.body.appointment_id,'appointment'):null;
      await c.execute('UPDATE pos_carts SET client_id=?,appointment_id=?,discount=?,note=?,version=version+1 WHERE id=?',[clientId,appointmentId,discount.toFixed(2),String(req.body.note||'').slice(0,500)||null,id]);
      await c.execute('DELETE FROM pos_cart_items WHERE cart_id=?',[id]);
      for(const item of req.body.items){const catalogId=int(item.catalog_id,'catalog item'),quantity=int(item.quantity,'quantity');await c.execute('INSERT INTO pos_cart_items (cart_id,catalog_id,quantity,staff_id,entitlement_id) VALUES (?,?,?,?,?)',[id,catalogId,quantity,item.staff_id?int(item.staff_id,'staff'):null,item.entitlement_id?int(item.entitlement_id,'entitlement'):null]);}
      await audit(c,req.user,cart.counter_id,'cart.update',cart.cart_ref,{version:cart.version},{version:Number(cart.version)+1,item_count:req.body.items.length});
      return Number(cart.version)+1;
    });
    res.json({version:result,cart:await cartDetail(pool,id)});
  }));
  app.post('/api/pos/carts/:id/hold',auth(),wrap(async(req,res)=>{
    const id=int(req.params.id,'cart');const cart=await tx(pool,async c=>{const [found]=await rows(c,"SELECT * FROM pos_carts WHERE id=? AND staff_id=? AND status='draft' FOR UPDATE",[id,req.user.id]);if(!found)fail('Your draft cart was not found');if(Number(req.body.version)!==Number(found.version))fail('Cart changed on another terminal. Refresh and try again.',409);await c.execute("UPDATE pos_carts SET status='held',note=?,version=version+1 WHERE id=?",[String(req.body.note||'').slice(0,500)||null,id]);await audit(c,req.user,found.counter_id,'cart.hold',found.cart_ref,{status:'draft'},{status:'held'},req.body.note);return found;});res.json(await cartDetail(pool,cart.id));
  }));
  app.get('/api/pos/carts/held',auth(),wrap(async(req,res)=>{
    const search=`%${String(req.query.search||'').trim()}%`,all=isManager(req.user);
    const carts=await rows(pool,`SELECT c.id,c.cart_ref,c.staff_id,c.counter_id,c.client_id,c.note,c.version,c.updated_at,s.name AS staff_name,pc.name AS counter_name,cl.name AS client_name,(SELECT COUNT(*) FROM pos_cart_items i WHERE i.cart_id=c.id) AS item_count FROM pos_carts c JOIN staff s ON s.id=c.staff_id JOIN pos_counters pc ON pc.id=c.counter_id LEFT JOIN clients cl ON cl.id=c.client_id WHERE c.status='held' AND (?=1 OR c.staff_id=?) AND (c.cart_ref LIKE ? OR s.name LIKE ? OR COALESCE(cl.name,'') LIKE ?) ORDER BY c.updated_at DESC LIMIT 200`,[all?1:0,req.user.id,search,search,search]);res.json(carts);
  }));
  app.post('/api/pos/carts/:id/resume',auth(),wrap(async(req,res)=>{
    const id=int(req.params.id,'cart');await tx(pool,async c=>{const [cart]=await rows(c,"SELECT * FROM pos_carts WHERE id=? AND status='held' FOR UPDATE",[id]);if(!cart)fail('Held cart not found');if(cart.staff_id!==req.user.id&&!isManager(req.user))fail('This held cart belongs to another staff member',403);const [shift]=await rows(c,"SELECT id FROM pos_shifts WHERE counter_id=? AND staff_id=? AND session_id=? AND status='open'",[cart.counter_id,req.user.id,req.user.sessionId]);if(!shift)fail('Open a shift on this counter before resuming the cart');const [other]=await rows(c,"SELECT id FROM pos_carts WHERE session_id=? AND counter_id=? AND status='draft' FOR UPDATE",[req.user.sessionId,cart.counter_id]);if(other){const [count]=await rows(c,'SELECT COUNT(*) AS item_count FROM pos_cart_items WHERE cart_id=?',[other.id]);if(Number(count.item_count)>0)fail('Finish or hold the current cart before resuming another');await c.execute("UPDATE pos_carts SET status='cancelled',version=version+1 WHERE id=?",[other.id]);await audit(c,req.user,cart.counter_id,'cart.cancel.empty',other.id,{status:'draft',item_count:0},{status:'cancelled'},'Replaced by held bill resume');}await c.execute("UPDATE pos_carts SET status='draft',shift_id=?,session_id=?,version=version+1 WHERE id=?",[shift.id,req.user.sessionId,id]);await audit(c,req.user,cart.counter_id,'cart.resume',cart.cart_ref,{status:'held'},{status:'draft'});});res.json(await cartDetail(pool,id));
  }));
  app.post('/api/pos/carts/:id/transfer',auth(managerRoles),wrap(async(req,res)=>{
    const id=int(req.params.id,'cart'),staffId=int(req.body.staff_id,'staff'),counterId=int(req.body.counter_id,'counter');
    await tx(pool,async c=>{const [cart]=await rows(c,"SELECT * FROM pos_carts WHERE id=? AND status='held' FOR UPDATE",[id]);if(!cart)fail('Held cart not found');const [assignment]=await rows(c,'SELECT counter_id FROM pos_counter_assignments WHERE counter_id=? AND staff_id=?',[counterId,staffId]);if(!assignment)fail('Target staff member is not assigned to this counter');const [shift]=await rows(c,"SELECT id,session_id FROM pos_shifts WHERE counter_id=? AND staff_id=? AND status='open'",[counterId,staffId]);if(!shift)fail('Target staff member must have an open shift at the counter');const [other]=await rows(c,"SELECT id FROM pos_carts WHERE session_id=? AND counter_id=? AND status='draft' FOR UPDATE",[shift.session_id,counterId]);if(other)fail('Target staff member already has a draft at this counter');await c.execute("UPDATE pos_carts SET staff_id=?,counter_id=?,shift_id=?,session_id=?,status='draft',version=version+1 WHERE id=?",[staffId,counterId,shift.id,shift.session_id,id]);await audit(c,req.user,counterId,'cart.transfer',cart.cart_ref,{staff_id:cart.staff_id,counter_id:cart.counter_id},{staff_id:staffId,counter_id:counterId},req.body.reason);});res.json(await cartDetail(pool,id));
  }));
  app.post('/api/pos/carts/:id/cancel',auth(),wrap(async(req,res)=>{const id=int(req.params.id,'cart');await tx(pool,async c=>{const [cart]=await rows(c,"SELECT * FROM pos_carts WHERE id=? AND status IN ('draft','held') FOR UPDATE",[id]);if(!cart)fail('Open cart not found');if(cart.staff_id!==req.user.id&&!isManager(req.user))fail('This cart belongs to another staff member',403);await c.execute("UPDATE pos_carts SET status='cancelled',version=version+1 WHERE id=?",[id]);await audit(c,req.user,cart.counter_id,'cart.cancel',cart.cart_ref,{status:cart.status},{status:'cancelled'},req.body.note);});res.json({ok:true});}));
  app.get('/api/pos/manager/dashboard',auth(),wrap(async(req,res)=>{
    const date=String(req.query.date||new Date().toISOString().slice(0,10));
    const counters=await rows(pool,`SELECT c.id,c.counter_code,c.name,c.enabled,c.network_status,sh.id AS shift_id,sh.status AS shift_status,sh.opened_at,st.name AS staff_name,sh.staff_id,
      (SELECT COUNT(*) FROM pos_invoices i WHERE i.counter_id=c.id AND DATE(i.created_at)=? AND i.status IN ('paid','partial','unpaid')) AS bill_count,
      (SELECT COALESCE(SUM(i.total),0) FROM pos_invoices i WHERE i.counter_id=c.id AND DATE(i.created_at)=? AND i.status IN ('paid','partial','unpaid')) AS sales_total,
      (SELECT COUNT(*) FROM pos_carts h WHERE h.counter_id=c.id AND h.status='held') AS held_count,
      (SELECT COALESCE(SUM(p.amount),0) FROM pos_payments p WHERE p.counter_id=c.id AND DATE(p.paid_at)=? AND p.status='paid' AND p.method='cash') AS cash_total,
      (SELECT COALESCE(SUM(p.amount),0) FROM pos_payments p WHERE p.counter_id=c.id AND DATE(p.paid_at)=? AND p.status='paid' AND p.method='card') AS card_total,
      (SELECT COALESCE(SUM(p.amount),0) FROM pos_payments p WHERE p.counter_id=c.id AND DATE(p.paid_at)=? AND p.status='paid' AND p.method='upi') AS upi_total,
      (SELECT COALESCE(SUM(p.amount),0) FROM pos_payments p WHERE p.counter_id=c.id AND DATE(p.paid_at)=? AND p.status='paid' AND p.method='bank_transfer') AS bank_total
      FROM pos_counters c LEFT JOIN pos_shifts sh ON sh.counter_id=c.id AND sh.status='open' LEFT JOIN staff st ON st.id=sh.staff_id WHERE (?=1 OR EXISTS (SELECT 1 FROM pos_counter_assignments ca WHERE ca.counter_id=c.id AND ca.staff_id=?)) ORDER BY c.id`,[date,date,date,date,date,date,isManager(req.user)?1:0,req.user.id]);
    res.json({date,counters});
  }));
  app.get('/api/pos/reports',auth(managerRoles),wrap(async(req,res)=>{
    const date=String(req.query.date||new Date().toISOString().slice(0,10));if(!/^\d{4}-\d{2}-\d{2}$/.test(date))fail('Invalid report date');
    const staff=await rows(pool,`SELECT s.id,s.name,COUNT(i.id) AS bill_count,COALESCE(SUM(i.total),0) AS gross_sales,COALESCE(SUM(i.discount),0) AS discounts,COALESCE(SUM(r.amount),0) AS refunds,COALESCE(SUM(i.total),0)-COALESCE(SUM(r.amount),0) AS net_sales FROM pos_invoices i JOIN staff s ON s.id=i.cashier_id LEFT JOIN pos_refunds r ON r.invoice_id=i.id WHERE DATE(i.created_at)=? AND i.status<>'refunded' GROUP BY s.id,s.name ORDER BY s.name`,[date]);
    const payments=await rows(pool,"SELECT p.method,COALESCE(SUM(p.amount),0) AS amount,COUNT(*) AS transactions FROM pos_payments p WHERE DATE(p.paid_at)=? AND p.status='paid' GROUP BY p.method ORDER BY p.method",[date]);
    const shifts=await rows(pool,`SELECT sh.id,sh.opened_at,sh.closed_at,sh.opening_cash,sh.expected_cash,sh.actual_cash,sh.cash_difference,sh.status,pc.counter_code,pc.name AS counter_name,s.name AS staff_name FROM pos_shifts sh JOIN pos_counters pc ON pc.id=sh.counter_id JOIN staff s ON s.id=sh.staff_id WHERE DATE(sh.opened_at)=? ORDER BY sh.opened_at DESC`,[date]);
    res.json({date,staff,payments,shifts});
  }));
  app.get('/api/pos/audit',auth(managerRoles),wrap(async(req,res)=>{
    const limit=Math.min(500,Math.max(1,Number(req.query.limit)||100));const data=await rows(pool,'SELECT a.*,s.name AS staff_name,c.counter_code,c.name AS counter_name FROM pos_audit_log a LEFT JOIN staff s ON s.id=a.staff_id LEFT JOIN pos_counters c ON c.id=a.counter_id ORDER BY a.id DESC LIMIT ?',[limit]);res.json(data);
  }));
}
