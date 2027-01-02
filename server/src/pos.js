import { pool as defaultPool } from './db.js';
import { randomUUID } from 'node:crypto';

const fail = (message,status=400) => { throw Object.assign(new Error(message), { status }); };
const cents = n => Math.round(Number(n) * 100);
const money = n => (n / 100).toFixed(2);
const integer = (n, label, max = 10000) => {
  if (!Number.isInteger(Number(n)) || Number(n) < 1 || Number(n) > max) fail('Invalid ' + label);
  return Number(n);
};
const percent = n => {
  const v = Number(n);
  if (!Number.isFinite(v) || v < 0 || v > 100 || Math.round(v * 100) / 100 !== v) fail('Invalid percentage');
  return v;
};
const amount = n => {
  const v = Number(n);
  if (!Number.isFinite(v) || v < 0 || v > 10000000 || Math.abs(v * 100 - Math.round(v * 100)) > 0.00001) fail('Invalid amount');
  return cents(v);
};
const route = fn => async (req, res) => {
  try { await fn(req, res); }
  catch (e) { res.status(e.status || 500).json({ message: e.status ? e.message : 'Billing operation failed' }); }
};
async function transaction(database, fn) {
  const c = await database.getConnection();
  try {
    await c.beginTransaction();
    const result = await fn(c);
    await c.commit();
    return result;
  } catch (e) { await c.rollback(); throw e; }
  finally { c.release(); }
}
async function rows(c, sql, params = []) { return (await c.execute(sql, params))[0]; }
async function invoice(c, id) {
  const [head] = await rows(c, 'SELECT * FROM pos_invoices WHERE id = ?', [id]);
  if (!head) fail('Invoice not found');
  const [lines, payments, refunds] = await Promise.all([
    rows(c, 'SELECT * FROM pos_lines WHERE invoice_id = ? ORDER BY id', [id]),
    rows(c, 'SELECT * FROM pos_payments WHERE invoice_id = ? ORDER BY id', [id]),
    rows(c, 'SELECT * FROM pos_refunds WHERE invoice_id = ?', [id])
  ]);
  return { ...head, lines, payments, refund: refunds[0] || null };
}

// The same calculation is used for the preview and the committed sale.
async function calculate(c, body, lock) {
  const input = body.items;
  if (!Array.isArray(input) || !input.length || input.length > 100) fail('Add 1 to 100 items');
  let client = null, memberRate = 0;
  if (body.client_id) {
    const [found] = await rows(c, "SELECT * FROM clients WHERE id = ? AND status = 'active'", [integer(body.client_id, 'client')]);
    if (!found) fail('Active client not found');
    client = found;
    const [plan] = await rows(c, "SELECT MAX(p.discount_percent) AS rate FROM memberships m JOIN membership_plans p ON p.id = m.plan_id WHERE m.client_id = ? AND m.status = 'active' AND p.status = 'active' AND CURDATE() BETWEEN m.start_date AND m.end_date", [client.id]);
    memberRate = percent(plan.rate || 0);
  }
  if (body.appointment_id) {
    const [a] = await rows(c, "SELECT * FROM appointments WHERE id = ? AND client_id = ? AND status IN ('scheduled','completed')", [integer(body.appointment_id, 'appointment'), client?.id || 0]);
    if (!a) fail('Appointment does not match client');
  }
  const ids = [...new Set(input.map(i => integer(i.catalog_id, 'item')))].sort((a,b) => a-b);
  const catalog = await rows(c, 'SELECT * FROM pos_catalog WHERE id IN (' + ids.map(() => '?').join(',') + ') ORDER BY id' + (lock ? ' FOR UPDATE' : ''), ids);
  const byId = new Map(catalog.map(x => [x.id, x]));
  const [stockPolicy] = await rows(c, "SELECT setting_value FROM pos_settings WHERE setting_key='allow_negative_stock'");
  const allowNegativeStock=stockPolicy?.setting_value==='1';
  const stock = new Map(), used = new Map(), lines = [];
  for (const item of input) {
    const p = byId.get(Number(item.catalog_id));
    if (!p || !p.active) fail('Item is inactive or missing');
    const quantity = integer(item.quantity, 'quantity', 1000);
    let staffId = null;
    if (item.staff_id) {
      const [staff] = await rows(c, "SELECT id FROM staff WHERE id = ? AND status = 'active'", [integer(item.staff_id, 'staff')]);
      if (!staff) fail('Active employee not found');
      staffId = staff.id;
    }
    if (p.kind === 'package' && !client) fail('Select a client to purchase a package');
    if (p.kind === 'product') stock.set(p.id, (stock.get(p.id) || 0) + quantity);
    if (!allowNegativeStock && stock.get(p.id) > p.stock) fail('Insufficient stock: ' + p.name);
    let entitlement = null;
    if (item.entitlement_id) {
      if (!client || p.kind !== 'service') fail('Package redemption requires a client and service');
      const [e] = await rows(c, 'SELECT * FROM pos_entitlements WHERE id = ? AND client_id = ? AND service_id = ? AND voided = 0' + (lock ? ' FOR UPDATE' : ''), [integer(item.entitlement_id, 'entitlement'), client.id, p.id]);
      if (!e) fail('Package entitlement not found');
      used.set(e.id, (used.get(e.id) || 0) + quantity);
      if (used.get(e.id) > e.remaining) fail('Insufficient package sessions');
      entitlement = e.id;
    }
    const price = cents(p.price);
    lines.push({ p, quantity, staffId, entitlement, price, gross: price * quantity, discount: entitlement ? price * quantity : 0 });
  }
  for (const l of lines) {
    if (!l.entitlement && l.p.kind !== 'package') l.discount = Math.round(l.gross * memberRate / 100);
  }
  let manual = amount(body.discount || 0);
  let eligible = lines.reduce((s,l) => s + (l.entitlement ? 0 : l.gross - l.discount), 0);
  if (manual > eligible) fail('Discount exceeds available amount');
  for (const l of lines) {
    if (!l.entitlement) {
      const base = l.gross - l.discount;
      const share = eligible ? Math.min(base, Math.round(manual * base / eligible)) : 0;
      l.discount += share; manual -= share; eligible -= base;
    }
    l.tax = Math.round((l.gross - l.discount) * Number(l.p.gst_percent) / 100);
    l.total = l.gross - l.discount + l.tax;
    l.commission = l.staffId ? Math.round((l.gross - l.discount) * Number(l.p.commission_percent) / 100) : 0;
  }
  const sum = k => lines.reduce((s,l) => s + l[k], 0);
  return { client, memberRate, lines, subtotal: sum('gross'), discount: sum('discount'), tax: sum('tax'), total: sum('total'), allowNegativeStock };
}
function previewResult(b) {
  return { subtotal: money(b.subtotal), discount: money(b.discount), tax: money(b.tax), total: money(b.total), memberRate: b.memberRate,
    lines: b.lines.map(l => ({ name: l.p.name, discount: money(l.discount), tax: money(l.tax), total: money(l.total) })) };
}

export function mountPos(app, auth, pool = defaultPool) {
  app.get('/api/pos/staff', auth(), route(async (req,res) => {
    res.json(await rows(pool, "SELECT id,name FROM staff WHERE status='active' ORDER BY name"));
  }));
  app.get('/api/pos/payment-policy',auth(),route(async(req,res)=>{
    const settings=await rows(pool,"SELECT setting_key,setting_value FROM pos_settings WHERE setting_key IN ('credit_payments_enabled')");
    res.json({credit_payments_enabled:settings.some(x=>x.setting_key==='credit_payments_enabled'&&x.setting_value==='1')});
  }));
  app.get('/api/pos/appointments', auth(), route(async (req,res) => {
    if (!req.query.client_id) return res.json([]);
    res.json(await rows(pool, "SELECT a.id,a.appointment_no,a.appointment_date,a.purpose FROM appointments a LEFT JOIN pos_invoices i ON i.appointment_id=a.id WHERE a.client_id=? AND a.status='scheduled' AND i.id IS NULL ORDER BY a.appointment_date DESC LIMIT 100", [integer(req.query.client_id, 'client')]));
  }));
  app.get('/api/pos/catalog', auth(), route(async (req,res) => {
    res.json(await rows(pool, 'SELECT * FROM pos_catalog ORDER BY name'));
  }));
  app.get('/api/inventory', auth(), route(async (req,res) => {
    res.json(await rows(pool, "SELECT id AS inventory_id, CONCAT('INV-',LPAD(id,5,'0')) AS inventory_code, name AS product_name, COALESCE(NULLIF(category,''),'Product') AS product_type, item_code, unit, stock, minimum_stock AS minimum_order_level FROM pos_catalog WHERE kind='product' ORDER BY name"));
  }));
  app.put('/api/inventory/:id/stock', auth(['admin','manager','supervisor']), route(async (req,res) => {
    const nextStock = Number(req.body.stock);
    if (!Number.isInteger(nextStock) || nextStock < 0 || nextStock > 1000000) fail('Stock must be a whole number between 0 and 1,000,000');
    const reason = String(req.body.reason || '').trim().slice(0,250);
    await transaction(pool, async c => {
      const [item] = await rows(c, "SELECT id,stock FROM pos_catalog WHERE id=? AND kind='product' FOR UPDATE", [integer(req.params.id, 'inventory item')]);
      if (!item) fail('Inventory item not found');
      const adjustment = nextStock - Number(item.stock);
      await c.execute('UPDATE pos_catalog SET stock=? WHERE id=?', [nextStock,item.id]);
      await c.execute('INSERT INTO pos_stock_adjustments (catalog_id,previous_stock,adjustment,new_stock,reason,staff_id) VALUES (?,?,?,?,?,?)', [item.id,item.stock,adjustment,nextStock,reason || null,req.user.id]);
      await c.execute("INSERT INTO pos_stock_movements (catalog_id,staff_id,movement_type,quantity_change,stock_after,note) VALUES (?,?,'adjustment',?,?,?)",[item.id,req.user.id,adjustment,nextStock,reason||null]);
    });
    res.json({ ok:true, stock:nextStock });
  }));
  app.get('/api/inventory/:id/history', auth(), route(async (req,res) => {
    const id = integer(req.params.id, 'inventory item');
    res.json(await rows(pool, 'SELECT a.*,s.name AS staff_name FROM pos_stock_adjustments a LEFT JOIN staff s ON s.id=a.staff_id WHERE a.catalog_id=? ORDER BY a.id DESC LIMIT 200', [id]));
  }));
  app.post('/api/inventory/import', auth(['admin','manager','supervisor']), route(async (req,res) => {
    if (!Array.isArray(req.body.items) || !req.body.items.length || req.body.items.length > 5000) fail('Upload between 1 and 5,000 inventory rows');
    const imported = await transaction(pool, async c => {
      let added = 0, updated = 0;
      for (const source of req.body.items) {
        const itemCode = String(source.ProductCode ?? source.item_code ?? '').trim().slice(0,60);
        const name = String(source.ProductName ?? source.product_name ?? source.name ?? '').trim().slice(0,150);
        const price = money(Number(source.Price ?? source.price));
        const stock = Number(source.Stock ?? source.stock);
        if (!itemCode || !name || !Number.isInteger(stock) || stock < 0 || stock > 1000000) fail('Each row needs a product code, product name, valid price and whole-number stock');
        const unit = String(source.Unit ?? source.unit ?? 'pcs').trim().slice(0,30) || 'pcs';
        const category = String(source.Category ?? source.category ?? '').trim().slice(0,100) || null;
        const description = String(source.Description ?? source.description ?? '').trim() || null;
        const [found] = await rows(c, "SELECT id,stock FROM pos_catalog WHERE item_code=? AND kind='product' FOR UPDATE", [itemCode]);
        if (found) {
          await c.execute('UPDATE pos_catalog SET name=?,description=?,category=?,price=?,unit=?,stock=? WHERE id=?', [name,description,category,(price/100).toFixed(2),unit,stock,found.id]);
          const adjustment = stock - Number(found.stock);
          if (adjustment) {
            await c.execute('INSERT INTO pos_stock_adjustments (catalog_id,previous_stock,adjustment,new_stock,reason,staff_id) VALUES (?,?,?,?,?,?)', [found.id,found.stock,adjustment,stock,'Inventory import',req.user.id]);
            await c.execute("INSERT INTO pos_stock_movements (catalog_id,staff_id,movement_type,quantity_change,stock_after,note) VALUES (?,?,'import',?,?,?)",[found.id,req.user.id,adjustment,stock,'Inventory import']);
          }
          updated += 1;
        } else {
          const [result] = await c.execute("INSERT INTO pos_catalog (name,kind,price,item_code,category,description,unit,stock) VALUES (?,'product',?,?,?,?,?,?)", [name,(price/100).toFixed(2),itemCode,category,description,unit,stock]);
          await c.execute('INSERT INTO pos_stock_adjustments (catalog_id,previous_stock,adjustment,new_stock,reason,staff_id) VALUES (?,?,?,?,?,?)', [result.insertId,0,stock,stock,'Inventory import',req.user.id]);
          await c.execute("INSERT INTO pos_stock_movements (catalog_id,staff_id,movement_type,quantity_change,stock_after,note) VALUES (?,?,'import',?,?,?)",[result.insertId,req.user.id,stock,stock,'Inventory import']);
          added += 1;
        }
      }
      return { added, updated };
    });
    res.json(imported);
  }));
  app.post('/api/pos/catalog', auth(['admin','manager','supervisor']), route(async (req,res) => {
    const b = req.body;
    const name = String(b.name || '').trim().slice(0,150);
    if (!name || !['service','product','package'].includes(b.kind)) fail('Name and kind required');
    let service = null, sessions = null;
    if (b.kind === 'package') {
      service = integer(b.service_id, 'package service');
      const [s] = await rows(pool, "SELECT id FROM pos_catalog WHERE id = ? AND kind = 'service' AND active = 1", [service]);
      if (!s) fail('Select an active service');
      sessions = integer(b.sessions, 'sessions', 1000);
    }
    const stock = Number(b.stock || 0);
    if (!Number.isInteger(stock) || stock < 0 || stock > 1000000) fail('Invalid stock');
    const minimumStock = Number(b.minimum_stock || 0);
    if (!Number.isInteger(minimumStock) || minimumStock < 0 || minimumStock > 1000000) fail('Invalid minimum stock');
    const [r] = await pool.execute('INSERT INTO pos_catalog (name,kind,price,gst_percent,commission_percent,item_code,category,description,unit,minimum_stock,stock,service_id,sessions) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
      [name,b.kind,money(amount(b.price)),percent(b.gst_percent || 0),percent(b.commission_percent || 0),String(b.item_code || '').trim().slice(0,60) || null,String(b.category || '').trim().slice(0,100) || null,String(b.description || '').trim() || null,String(b.unit || 'pcs').trim().slice(0,30) || 'pcs',minimumStock,stock,service,sessions]);
    await pool.execute('INSERT INTO pos_audit_log (staff_id,session_id,action,transaction_ref,new_value) VALUES (?,?,?,?,?)',[req.user.id,req.user.sessionId||null,'catalog.create',`catalog:${r.insertId}`,JSON.stringify({name,kind:b.kind,price:money(amount(b.price))})]);
    res.status(201).json({ id: r.insertId });
  }));
  app.patch('/api/pos/catalog/:id', auth(['admin','manager','supervisor']), route(async (req,res) => {
    const b = req.body;
    const name = String(b.name || '').trim().slice(0,150);
    if (!name) fail('Name required');
    const stock = Number(b.stock || 0);
    if (!Number.isInteger(stock) || stock < 0 || stock > 1000000) fail('Invalid stock');
    const minimumStock = Number(b.minimum_stock || 0);
    if (!Number.isInteger(minimumStock) || minimumStock < 0 || minimumStock > 1000000) fail('Invalid minimum stock');
    const [existing]=await rows(pool,'SELECT * FROM pos_catalog WHERE id=?',[integer(req.params.id,'catalog item')]);if(!existing)fail('Catalog item not found');
    const [r] = await pool.execute('UPDATE pos_catalog SET name=?,price=?,gst_percent=?,commission_percent=?,item_code=?,category=?,description=?,unit=?,minimum_stock=?,stock=?,active=? WHERE id=?',
      [name,money(amount(b.price)),percent(b.gst_percent || 0),percent(b.commission_percent || 0),String(b.item_code || '').trim().slice(0,60) || null,String(b.category || '').trim().slice(0,100) || null,String(b.description || '').trim() || null,String(b.unit || 'pcs').trim().slice(0,30) || 'pcs',minimumStock,stock,b.active ? 1 : 0,req.params.id]);
    if (!r.affectedRows) fail('Catalog item not found');
    await pool.execute('INSERT INTO pos_audit_log (staff_id,session_id,action,transaction_ref,previous_value,new_value) VALUES (?,?,?,?,?,?)',[req.user.id,req.user.sessionId||null,'catalog.update',`catalog:${req.params.id}`,JSON.stringify({name:existing.name,price:existing.price,stock:existing.stock,active:existing.active}),JSON.stringify({name,price:money(amount(b.price)),stock,active:!!b.active})]);
    res.json({ ok: true });
  }));
  app.delete('/api/pos/catalog/:id', auth(['admin','manager','supervisor']), route(async (req,res) => {
    const [result] = await pool.execute('UPDATE pos_catalog SET active=0 WHERE id=?', [integer(req.params.id, 'catalog item')]);
    if (!result.affectedRows) fail('Catalog item not found');
    await pool.execute('INSERT INTO pos_audit_log (staff_id,session_id,action,transaction_ref,new_value) VALUES (?,?,?,?,?)',[req.user.id,req.user.sessionId||null,'catalog.deactivate',`catalog:${req.params.id}`,JSON.stringify({active:false})]);
    res.json({ ok: true, active: false });
  }));
  app.get('/api/pos/entitlements', auth(), route(async (req,res) => {
    if (!req.query.client_id) return res.json([]);
    res.json(await rows(pool, 'SELECT e.*, p.name AS service_name FROM pos_entitlements e JOIN pos_catalog p ON p.id=e.service_id WHERE e.client_id=? AND e.voided=0 AND e.remaining>0 ORDER BY e.id', [integer(req.query.client_id, 'client')]));
  }));
  app.post('/api/pos/preview', auth(), route(async (req,res) => res.json(previewResult(await calculate(pool, req.body, false)))));
  app.post('/api/pos/checkout', auth(), route(async (req,res) => {
    const requestKey=String(req.body.request_key||'');
    if(!/^[a-zA-Z0-9-]{16,80}$/.test(requestKey))fail('Checkout reference required');
    let id;
    try{id=await transaction(pool,async c=>{
      const [existing]=await rows(c,'SELECT id FROM pos_invoices WHERE request_key=?',[requestKey]);
      if(existing)return existing.id;
      let cart=null,body=req.body;
      if(req.body.cart_id){
        const cartId=integer(req.body.cart_id,'cart');
        const [found]=await rows(c,'SELECT * FROM pos_carts WHERE id=? FOR UPDATE',[cartId]);
        if(!found)fail('Billing cart not found');
        const [byCart]=await rows(c,'SELECT id FROM pos_invoices WHERE cart_id=?',[cartId]);
        if(byCart)return byCart.id;
        if(found.status!=='draft')fail('This cart is no longer open');
        if(found.staff_id!==req.user.id||found.session_id!==req.user.sessionId)fail('This billing cart belongs to another staff session',403);
        if(!found.client_id)fail('Choose or create a customer before completing this POS order');
        if(Number(req.body.cart_version)!==Number(found.version))fail('Cart changed on another terminal. Refresh the cart before submitting.',409);
        const [shift]=await rows(c,"SELECT id FROM pos_shifts WHERE id=? AND staff_id=? AND session_id=? AND status='open' FOR UPDATE",[found.shift_id,req.user.id,req.user.sessionId]);
        if(!shift)fail('The counter shift is closed');
        const items=await rows(c,'SELECT catalog_id,quantity,staff_id,entitlement_id FROM pos_cart_items WHERE cart_id=? ORDER BY id',[cartId]);
        cart=found;body={client_id:found.client_id,appointment_id:found.appointment_id,discount:found.discount,items};
      }
      const b=await calculate(c,body,true);
      const payments=req.body.payments;
      if(!Array.isArray(payments)||payments.length>10||(!payments.length&&b.total>0))fail('Enter payment breakdown');
      let paid=0;
      for(const payment of payments){
        if(!['cash','upi','card','bank_transfer'].includes(payment.method))fail('Invalid payment method');
        const value=amount(payment.amount);if(!value)fail('Payment must be positive');paid+=value;
      }
      const [creditSetting]=await rows(c,"SELECT setting_value FROM pos_settings WHERE setting_key='credit_payments_enabled'");
      const creditEnabled=creditSetting?.setting_value==='1';
      if(paid>b.total)fail('Payments cannot exceed invoice total');
      if(paid<b.total&&!creditEnabled)fail('Payments must equal invoice total');
      const paymentStatus=paid===b.total?'paid':paid===0?'unpaid':'partial';
      const orderNo='POS-'+Date.now().toString(36).toUpperCase()+'-'+Math.random().toString(36).slice(2,6).toUpperCase();
      const [orderResult]=await c.execute('INSERT INTO orders (order_no,client_id,staff_id,order_date,sub_total,discount,tax,total_amount,payment_status,status) VALUES (?,?,?,CURDATE(),?,?,?,?,?,?)',[orderNo,b.client?.id||null,req.user.id,money(b.subtotal),money(b.discount),money(b.tax),money(b.total),paymentStatus,'completed']);
      const orderId=orderResult.insertId;
      for(const line of b.lines)await c.execute('INSERT INTO order_items (order_id,catalog_id,item_kind,item_name,quantity,unit_price,line_total,discount_amount,gst_percent,tax_amount,total_amount,staff_id,commission) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',[orderId,line.p.id,line.p.kind,line.p.name,line.quantity,money(line.price),money(line.gross),money(line.discount),line.p.gst_percent,money(line.tax),money(line.total),line.staffId,money(line.commission)]);
      const counterId=cart?.counter_id||null,shiftId=cart?.shift_id||null;
      const [invoiceResult]=await c.execute('INSERT INTO pos_invoices (request_key,order_id,counter_id,shift_id,session_id,cart_id,client_id,appointment_id,cashier_id,client_name,client_phone,subtotal,discount,tax,total) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',[requestKey,orderId,counterId,shiftId,cart?req.user.sessionId:null,cart?.id||null,b.client?.id||null,body.appointment_id||null,req.user.id,b.client?.name||'Walk-in',b.client?.phone||null,money(b.subtotal),money(b.discount),money(b.tax),money(b.total)]);
      const invoiceId=invoiceResult.insertId;
      await c.execute('UPDATE pos_invoices SET status=?,paid_amount=?,balance_due=? WHERE id=?',[paymentStatus,money(paid),money(b.total-paid),invoiceId]);
      const [year]=await rows(c,'SELECT YEAR(CURDATE()) AS y, MONTH(CURDATE()) AS m');
      const fy=Number(year.m)>=4?Number(year.y):Number(year.y)-1;
      const prefixRows=await rows(c,"SELECT setting_value FROM pos_settings WHERE setting_key='invoice_prefix'");
      const prefix=String(prefixRows[0]?.setting_value||'JUNO').replace(/[^a-zA-Z0-9-]/g,'').slice(0,12)||'JUNO';
      const invoiceNo=prefix+'/'+fy+'-'+String(fy+1).slice(-2)+'/'+String(invoiceId).padStart(6,'0');
      await c.execute('UPDATE pos_invoices SET invoice_no=? WHERE id=?',[invoiceNo,invoiceId]);
      for(const line of b.lines){
        await c.execute('INSERT INTO pos_lines (invoice_id,catalog_id,name,kind,quantity,unit_price,discount,gst_percent,tax,total,staff_id,commission) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',[invoiceId,line.p.id,line.p.name,line.p.kind,line.quantity,money(line.price),money(line.discount),line.p.gst_percent,money(line.tax),money(line.total),line.staffId,money(line.commission)]);
        if(line.p.kind==='product'){
          const stockUpdate=b.allowNegativeStock?await c.execute('UPDATE pos_catalog SET stock=stock-? WHERE id=?',[line.quantity,line.p.id]):await c.execute('UPDATE pos_catalog SET stock=stock-? WHERE id=? AND stock>=?',[line.quantity,line.p.id,line.quantity]);
          if(!stockUpdate[0].affectedRows)fail('Stock changed during checkout for '+line.p.name+'. Refresh the cart and try again.',409);
          await c.execute("INSERT INTO pos_stock_movements (catalog_id,invoice_id,counter_id,shift_id,staff_id,movement_type,quantity_change,stock_after,reference,note) SELECT id,?,?,?,?, 'sale',-?,stock,?,? FROM pos_catalog WHERE id=?",[invoiceId,counterId,shiftId,req.user.id,line.quantity,invoiceNo,'POS checkout',line.p.id]);
        }
        if(line.p.kind==='package'){
          const sessions=line.quantity*Number(line.p.sessions);
          await c.execute('INSERT INTO pos_entitlements (client_id,invoice_id,service_id,issued,remaining) VALUES (?,?,?,?,?)',[b.client.id,invoiceId,line.p.service_id,sessions,sessions]);
        }
        if(line.entitlement){await c.execute('UPDATE pos_entitlements SET remaining=remaining-? WHERE id=? AND remaining>=?',[line.quantity,line.entitlement,line.quantity]);await c.execute('INSERT INTO pos_redemptions (invoice_id,entitlement_id,quantity) VALUES (?,?,?)',[invoiceId,line.entitlement,line.quantity]);}
      }
      for(const payment of payments)await c.execute('INSERT INTO pos_payments (invoice_id,transaction_ref,method,amount,reference,staff_id,counter_id,shift_id,status) VALUES (?,?,?,?,?,?,?,?,?)',[invoiceId,randomUUID(),payment.method,money(amount(payment.amount)),String(payment.reference||'').slice(0,150)||null,req.user.id,counterId,shiftId,'paid']);
      if(body.appointment_id)await c.execute("UPDATE appointments SET status='completed' WHERE id=?",[body.appointment_id]);
      if(cart){await c.execute("UPDATE pos_carts SET status='completed',version=version+1 WHERE id=?",[cart.id]);await c.execute('INSERT INTO pos_audit_log (staff_id,session_id,counter_id,action,transaction_ref,new_value) VALUES (?,?,?,?,?,?)',[req.user.id,req.user.sessionId,counterId,'invoice.create',invoiceNo,JSON.stringify({invoice_id:invoiceId,order_id:orderId,cart_id:cart.id,total:money(b.total)})]);}
      return invoiceId;
    });}catch(error){if(error.code!=='ER_DUP_ENTRY')throw error;const [duplicate]=await rows(pool,'SELECT id FROM pos_invoices WHERE request_key=?',[requestKey]);if(!duplicate)throw error;id=duplicate.id;}
    res.status(201).json(await invoice(pool,id));
  }));
  app.get('/api/pos/invoices', auth(), route(async (req,res) => {
    const client = req.query.client_id ? integer(req.query.client_id, 'client') : null;
    const manager=['admin','manager','supervisor'].includes(req.user.role),where=[],params=[];if(client){where.push('client_id=?');params.push(client);}if(!manager){where.push('cashier_id=?');params.push(req.user.id);}
    res.json(await rows(pool, 'SELECT * FROM pos_invoices'+(where.length?' WHERE '+where.join(' AND '):'')+' ORDER BY id DESC LIMIT 200',params));
  }));
  app.get('/api/pos/invoices/:id', auth(), route(async (req,res) => {const data=await invoice(pool,req.params.id);if(data.cashier_id!==req.user.id&&!['admin','manager','supervisor'].includes(req.user.role))fail('This invoice belongs to another staff member',403);res.json(data);}));
  app.post('/api/pos/invoices/:id/payments',auth(),route(async(req,res)=>{
    const invoiceId=integer(req.params.id,'invoice'),reference=String(req.body.request_key||'');
    if(!/^[a-zA-Z0-9-]{16,80}$/.test(reference))fail('Payment reference required');
    const value=amount(req.body.amount);if(!value)fail('Payment amount must be positive');
    if(!['cash','upi','card','bank_transfer'].includes(req.body.method))fail('Invalid payment method');
    let result;
    try{result=await transaction(pool,async c=>{
      const [duplicate]=await rows(c,'SELECT id,invoice_id,amount FROM pos_payments WHERE transaction_ref=?',[reference]);
      if(duplicate){if(Number(duplicate.invoice_id)!==invoiceId)fail('Payment reference belongs to another invoice',409);return{duplicate:true};}
      const [head]=await rows(c,'SELECT * FROM pos_invoices WHERE id=? FOR UPDATE',[invoiceId]);if(!head)fail('Invoice not found');
      if(head.status==='refunded')fail('Refunded invoices cannot accept payment');
      if(head.cashier_id!==req.user.id&&!['admin','manager','supervisor'].includes(req.user.role))fail('This invoice belongs to another staff member',403);
      if(value>cents(head.balance_due||0))fail('Payment exceeds the balance due');
      const [enabled]=await rows(c,"SELECT setting_value FROM pos_settings WHERE setting_key='credit_payments_enabled'");if(enabled?.setting_value!=='1')fail('Partial payments are disabled');
      const [shift]=await rows(c,"SELECT id,counter_id FROM pos_shifts WHERE staff_id=? AND session_id=? AND status='open' FOR UPDATE",[req.user.id,req.user.sessionId]);if(!shift)fail('Open a counter shift before collecting payment');
      await c.execute('INSERT INTO pos_payments (invoice_id,transaction_ref,method,amount,reference,staff_id,counter_id,shift_id,status) VALUES (?,?,?,?,?,?,?,?,?)',[invoiceId,reference,req.body.method,money(value),String(req.body.reference||'').slice(0,150)||null,req.user.id,shift.counter_id,shift.id,'paid']);
      const paid=cents(head.paid_amount||0)+value,balance=cents(head.total)-paid,status=balance===0?'paid':'partial';
      await c.execute('UPDATE pos_invoices SET paid_amount=?,balance_due=?,status=? WHERE id=?',[money(paid),money(balance),status,invoiceId]);
      if(head.order_id)await c.execute('UPDATE orders SET payment_status=? WHERE id=?',[status,head.order_id]);
      await c.execute('INSERT INTO pos_audit_log (staff_id,session_id,counter_id,action,transaction_ref,previous_value,new_value) VALUES (?,?,?,?,?,?,?)',[req.user.id,req.user.sessionId||null,shift.counter_id,'payment.record',reference,JSON.stringify({status:head.status,balance_due:head.balance_due}),JSON.stringify({status,balance_due:money(balance),amount:money(value)})]);
      return{duplicate:false};
    });}catch(error){if(error.code!=='ER_DUP_ENTRY')throw error;const [duplicate]=await rows(pool,'SELECT invoice_id FROM pos_payments WHERE transaction_ref=?',[reference]);if(!duplicate||Number(duplicate.invoice_id)!==invoiceId)throw error;result={duplicate:true};}
    res.status(result.duplicate?200:201).json(await invoice(pool,invoiceId));
  }));
  app.post('/api/pos/invoices/:id/refund', auth(['admin','manager','supervisor']), route(async (req,res) => {
    const reason = String(req.body.reason || '').trim().slice(0,250);
    if (!reason) fail('Refund reason required');
    await transaction(pool, async c => {
      const [i] = await rows(c, 'SELECT * FROM pos_invoices WHERE id=? FOR UPDATE', [req.params.id]);
      if (!i || i.status !== 'paid') fail('Paid invoice required');
      const issued = await rows(c, 'SELECT * FROM pos_entitlements WHERE invoice_id=? FOR UPDATE', [i.id]);
      if (issued.some(e => e.remaining !== e.issued)) fail('Refund redeemed service invoices first');
      const lines = await rows(c, 'SELECT * FROM pos_lines WHERE invoice_id=?', [i.id]);
      for (const l of lines) if (l.kind === 'product') {
        await c.execute('UPDATE pos_catalog SET stock=stock+? WHERE id=?', [l.quantity,l.catalog_id]);
        await c.execute("INSERT INTO pos_stock_movements (catalog_id,invoice_id,counter_id,shift_id,staff_id,movement_type,quantity_change,stock_after,reference,note) SELECT ?,id,counter_id,shift_id,?,'refund',?,stock,invoice_no,? FROM pos_invoices WHERE id=?",[l.catalog_id,req.user.id,l.quantity,reason,i.id]);
      }
      const redeemed = await rows(c, 'SELECT * FROM pos_redemptions WHERE invoice_id=?', [i.id]);
      for (const r of redeemed) await c.execute('UPDATE pos_entitlements SET remaining=remaining+? WHERE id=?', [r.quantity,r.entitlement_id]);
      await c.execute('UPDATE pos_entitlements SET voided=1 WHERE invoice_id=?', [i.id]);
      await c.execute('INSERT INTO pos_refunds (invoice_id,credit_note_no,staff_id,amount,reason) VALUES (?,?,?,?,?)', [i.id,'CN/' + i.invoice_no,req.user.id,i.total,reason]);
      await c.execute("UPDATE pos_invoices SET status='refunded' WHERE id=?", [i.id]);
      await c.execute('INSERT INTO pos_audit_log (staff_id,session_id,counter_id,action,transaction_ref,previous_value,new_value,reason) VALUES (?,?,?,?,?,?,?,?)',[req.user.id,req.user.sessionId||null,i.counter_id,'invoice.refund',i.invoice_no,JSON.stringify({status:i.status}),JSON.stringify({status:'refunded',amount:i.total}),reason]);
    });
    res.json(await invoice(pool,req.params.id));
  }));
  app.get('/api/pos/report', auth(['admin','manager','supervisor']), route(async (req,res) => {
    const [summary] = await rows(pool, "SELECT COUNT(*) AS sales_count, COALESCE(SUM(total),0) AS net_sales, COALESCE(SUM(tax),0) AS net_tax FROM pos_invoices WHERE status IN ('paid','partial','unpaid')");
    const commissions = await rows(pool, "SELECT s.id,s.name,SUM(l.commission) AS commission FROM pos_lines l JOIN pos_invoices i ON i.id=l.invoice_id JOIN staff s ON s.id=l.staff_id WHERE i.status IN ('paid','partial','unpaid') GROUP BY s.id,s.name");
    const payments = await rows(pool, "SELECT p.method,SUM(p.amount) AS amount FROM pos_payments p WHERE p.status='paid' GROUP BY p.method");
    res.json({ summary, commissions, payments });
  }));
}
