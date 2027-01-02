import { pool as defaultPool } from './db.js';

const fail = message => { throw Object.assign(new Error(message), { status: 400 }); };
const wrap = fn => async (req, res) => {
  try { await fn(req, res); }
  catch (error) { res.status(error.status || 500).json({ message: error.status ? error.message : 'Procurement request failed' }); }
};
const money = value => {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 100000000 || Math.round(n * 100) / 100 !== n) fail('Enter a valid amount');
  return Math.round(n * 100);
};
const code = prefix => `${prefix}-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random()*10000).toString().padStart(4,'0')}`;

export function mountProcurement(app, auth, pool = defaultPool) {
  app.get('/api/suppliers', auth(), wrap(async (req, res) => {
    const search = `%${String(req.query.search || '').trim()}%`;
    const [rows] = await pool.execute('SELECT * FROM suppliers WHERE name LIKE ? OR supplier_code LIKE ? ORDER BY id DESC LIMIT 200', [search, search]);
    res.json({ data: rows });
  }));
  app.post('/api/suppliers', auth(), wrap(async (req, res) => {
    const name = String(req.body.name || '').trim().slice(0,150);
    if (!name) fail('Supplier name is required');
    const [result] = await pool.execute('INSERT INTO suppliers (supplier_code,name,phone,email,gst_no,address) VALUES (?,?,?,?,?,?)', [code('SUP'),name,req.body.phone || null,req.body.email || null,req.body.gst_no || null,req.body.address || null]);
    const [rows] = await pool.execute('SELECT * FROM suppliers WHERE id=?', [result.insertId]);
    res.status(201).json(rows[0]);
  }));
  app.get('/api/purchase-orders', auth(), wrap(async (req, res) => {
    const [rows] = await pool.execute('SELECT p.*,s.name AS supplier_name FROM purchase_orders p JOIN suppliers s ON s.id=p.supplier_id ORDER BY p.id DESC LIMIT 200');
    res.json({ data: rows });
  }));
  app.post('/api/purchase-orders', auth(), wrap(async (req, res) => {
    const b = req.body;
    if (!Number.isInteger(Number(b.supplier_id)) || !b.order_date || !Array.isArray(b.items) || !b.items.length || b.items.length > 100) fail('Supplier, date and at least one line item are required');
    const [supplier] = await pool.execute("SELECT id FROM suppliers WHERE id=? AND status='active'", [b.supplier_id]);
    if (!supplier.length) fail('Active supplier not found');
    const items = b.items.map(item => {
      const name = String(item.item_name || '').trim().slice(0,150), qty = Number(item.quantity), cost = money(Number(item.unit_cost)), gst = Number(item.gst_percent || 0);
      if (!name || !Number.isFinite(qty) || qty <= 0 || qty > 100000 || !Number.isFinite(gst) || gst < 0 || gst > 100) fail('Check each purchase item');
      const base = Math.round(qty * cost);
      return { name, qty, cost, gst, base, total: base + Math.round(base * gst / 100) };
    });
    const subtotal = items.reduce((sum, item) => sum + item.base, 0), total = items.reduce((sum, item) => sum + item.total, 0);
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const poNo = code('PO');
      const [result] = await connection.execute('INSERT INTO purchase_orders (po_no,supplier_id,order_date,expected_date,status,subtotal,tax,total,notes) VALUES (?,?,?,?,?,?,?,?,?)', [poNo,b.supplier_id,b.order_date,b.expected_date || null,b.status || 'ordered', (subtotal/100).toFixed(2),((total-subtotal)/100).toFixed(2),(total/100).toFixed(2),b.notes || null]);
      for (const item of items) await connection.execute('INSERT INTO purchase_order_items (purchase_order_id,item_name,quantity,unit_cost,gst_percent,line_total) VALUES (?,?,?,?,?,?)', [result.insertId,item.name,item.qty,(item.cost/100).toFixed(2),item.gst,(item.total/100).toFixed(2)]);
      await connection.commit();
      res.status(201).json({ id: result.insertId, po_no: poNo, total: (total/100).toFixed(2) });
    } catch (error) { await connection.rollback(); throw error; }
    finally { connection.release(); }
  }));
  app.get('/api/purchase-orders/:id', auth(), wrap(async (req, res) => {
    const [head] = await pool.execute('SELECT p.*,s.name AS supplier_name FROM purchase_orders p JOIN suppliers s ON s.id=p.supplier_id WHERE p.id=?', [req.params.id]);
    if (!head.length) return res.status(404).json({ message: 'Purchase order not found' });
    const [items] = await pool.execute('SELECT * FROM purchase_order_items WHERE purchase_order_id=?', [req.params.id]);
    res.json({ ...head[0], items });
  }));
  app.get('/api/supplier-payments', auth(), wrap(async (req, res) => {
    const [rows] = await pool.execute('SELECT p.*,s.name AS supplier_name,o.po_no FROM supplier_payments p JOIN suppliers s ON s.id=p.supplier_id LEFT JOIN purchase_orders o ON o.id=p.purchase_order_id ORDER BY p.id DESC LIMIT 300');
    res.json({ data: rows });
  }));
  app.post('/api/supplier-payments', auth(), wrap(async (req, res) => {
    const b = req.body;
    if (!b.supplier_id || !b.payment_date || !['cash','upi','bank_transfer','card','cheque'].includes(b.method)) fail('Supplier, date and method are required');
    if (!Array.isArray(b.allocations) || !b.allocations.length || b.allocations.length > 100) fail('Select one or more purchase orders and enter payment amounts');
    const allocations = b.allocations.map(item => ({ orderId:Number(item.purchase_order_id), amount:money(Number(item.amount)) }));
    if (allocations.some(item => !Number.isInteger(item.orderId) || item.orderId < 1 || item.amount < 1)) fail('Each selected purchase order needs a positive payment amount');
    if (new Set(allocations.map(item => item.orderId)).size !== allocations.length) fail('A purchase order can only be selected once');
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [supplier] = await connection.execute("SELECT id FROM suppliers WHERE id=? AND status='active'", [b.supplier_id]);
      if (!supplier.length) fail('Active supplier not found');
      const recorded = [];
      for (const allocation of allocations.sort((a,c)=>a.orderId-c.orderId)) {
        const [orders] = await connection.execute('SELECT * FROM purchase_orders WHERE id=? AND supplier_id=? FOR UPDATE', [allocation.orderId,b.supplier_id]);
        if (!orders.length) fail('Purchase order does not belong to this supplier');
        if (orders[0].status === 'cancelled') fail('Cannot pay a cancelled purchase order');
        const orderTotal = money(Number(orders[0].total));
        const alreadyPaid = money(Number(orders[0].paid_amount));
        const remaining = orderTotal - alreadyPaid;
        if (allocation.amount > remaining) fail('Payment exceeds the balance for ' + orders[0].po_no);
        const nextPaid = alreadyPaid + allocation.amount;
        const paymentStatus = nextPaid >= orderTotal ? 'paid' : 'partial';
        await connection.execute('UPDATE purchase_orders SET paid_amount=?,payment_status=? WHERE id=?', [(nextPaid/100).toFixed(2),paymentStatus,allocation.orderId]);
        const paymentNo = code('PAY');
        const [result] = await connection.execute('INSERT INTO supplier_payments (payment_no,supplier_id,purchase_order_id,payment_date,method,amount,reference,notes) VALUES (?,?,?,?,?,?,?,?)', [paymentNo,b.supplier_id,allocation.orderId,b.payment_date,b.method,(allocation.amount/100).toFixed(2),b.reference || null,b.notes || null]);
        recorded.push({ id:result.insertId, payment_no:paymentNo, purchase_order_id:allocation.orderId, amount:(allocation.amount/100).toFixed(2), payment_status:paymentStatus });
      }
      await connection.commit();
      res.status(201).json({ payments:recorded });
    } catch (error) { await connection.rollback(); throw error; }
    finally { connection.release(); }
  }));
}
