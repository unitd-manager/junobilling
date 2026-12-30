import express from 'express';
import cors from 'cors';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import { pool } from './db.js';
import { mountPos } from './pos.js';

dotenv.config({ path: new URL('../../.env', import.meta.url) });
const app = express();
app.use(cors({ origin: true, credentials: true }));
app.use(express.json());

const sign = (staff) => jwt.sign(
  { id: staff.id, role: staff.role, name: staff.name },
  process.env.JWT_SECRET || 'development-secret',
  { expiresIn: '8h' }
);

function auth(requiredRoles = []) {
  return (req, res, next) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ message: 'Unauthorized' });
    try {
      req.user = jwt.verify(token, process.env.JWT_SECRET || 'development-secret');
      if (requiredRoles.length && !requiredRoles.includes(req.user.role)) {
        return res.status(403).json({ message: 'Forbidden' });
      }
      next();
    } catch {
      res.status(401).json({ message: 'Invalid or expired token' });
    }
  };
}

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ message: 'Email and password required' });
  const [rows] = await pool.execute(
    'SELECT id,name,email,phone,role,status,password_hash FROM staff WHERE email = ?',
    [email]
  );
  const staff = rows[0];
  if (!staff || staff.status !== 'active' || !(await bcrypt.compare(password, staff.password_hash))) {
    return res.status(401).json({ message: 'Invalid credentials' });
  }
  const { password_hash, ...safeStaff } = staff;
  res.json({ token: sign(staff), staff: safeStaff });
});

app.get('/api/auth/me', auth(), (req, res) => res.json({ staff: req.user }));

async function nextCode(table, column, prefix) {
  const [rows] = await pool.execute(`SELECT ${column} FROM ${table} ORDER BY id DESC LIMIT 1`);
  if (!rows.length) return `${prefix}0001`;
  const n = parseInt(String(rows[0][column]).replace(/\D/g, ''), 10) + 1;
  return `${prefix}${String(n).padStart(4, '0')}`;
}

function crud(table, codeColumn, prefix, roles = []) {
  app.get(`/api/${table}`, auth(roles), async (req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 10));
    const offset = (page - 1) * limit;
    const search = String(req.query.search || '').trim();
    const status = String(req.query.status || '').trim();
    const where = [];
    const params = [];
    if (search) {
      const searchCol = table === 'bookings' ? 'service_name'
        : table === 'membership_plans' ? 'plan_name'
        : table === 'staff' || table === 'clients' || table === 'contacts' || table === 'enquiries'
          ? 'name' : table === 'order_items' ? 'item_name' : codeColumn;
      if (codeColumn) {
        where.push(`(${searchCol} LIKE ? OR ${codeColumn} LIKE ?)`);
        params.push(`%${search}%`, `%${search}%`);
      } else {
        where.push(`${searchCol} LIKE ?`);
        params.push(`%${search}%`);
      }
    }
    if (status) {
      if (!['all', ''].includes(status)) { where.push('status = ?'); params.push(status); }
    }
    const sql = `SELECT * FROM ${table}${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY id DESC LIMIT ? OFFSET ?`;
    const [rows] = await pool.execute(sql, [...params, limit, offset]);
    const [countRows] = await pool.execute(
      `SELECT COUNT(*) AS total FROM ${table}${where.length ? ` WHERE ${where.join(' AND ')}` : ''}`,
      params
    );
    res.json({ data: rows.map(row => codeColumn === 'staff_code' ? (({ password_hash, ...safe }) => safe)(row) : row), total: countRows[0].total, page, limit });
  });

  if (!['contacts','orders','contacts'].includes(table)) app.get(`/api/${table}/:id`, auth(roles), async (req, res) => {
    const [rows] = await pool.execute(`SELECT * FROM ${table} WHERE id = ?`, [req.params.id]);
    if (!rows.length) return res.status(404).json({ message: 'Not found' });
    const row = codeColumn === 'staff_code' ? (({ password_hash, ...safe }) => safe)(rows[0]) : rows[0];
    res.json(row);
  });

  if (!['contacts','appointments','bookings','orders','memberships'].includes(table)) app.post(`/api/${table}`, auth(roles), async (req, res) => {
    const body = { ...req.body };
    if (table === 'staff' && !body.password) {
      return res.status(400).json({ message: 'Password is required for a new employee account' });
    }
    if (codeColumn) body[codeColumn] = await nextCode(table, codeColumn, prefix);
    delete body.id;
    delete body.password_hash;
    delete body.created_at;
    delete body.updated_at;
    const cols = Object.keys(body).filter(k => body[k] !== undefined);
    if (!cols.length) return res.status(400).json({ message: 'No fields supplied' });
    if (body.password) body.password_hash = await bcrypt.hash(String(body.password), 10);
    delete body.password;
    const finalCols = Object.keys(body).filter(k => body[k] !== undefined);
    const placeholders = finalCols.map(() => '?').join(',');
    const [result] = await pool.execute(
      `INSERT INTO ${table} (${finalCols.join(',')}) VALUES (${placeholders})`,
      finalCols.map(k => body[k] === '' ? null : body[k])
    );
    const [rows] = await pool.execute(`SELECT * FROM ${table} WHERE id = ?`, [result.insertId]);
    const row = codeColumn === 'staff_code' ? (({ password_hash, ...safe }) => safe)(rows[0]) : rows[0];
    res.status(201).json(row);
  });

  if (!['contacts','appointments','bookings','memberships','orders'].includes(table)) app.put(`/api/${table}/:id`, auth(roles), async (req, res) => {
    const body = { ...req.body };
    delete body.id;
    delete body.password_hash;
    delete body.created_at;
    delete body.updated_at;
    if (body.password) body.password_hash = await bcrypt.hash(String(body.password), 10);
    delete body.password;
    const cols = Object.keys(body).filter(k => body[k] !== undefined);
    if (!cols.length) return res.status(400).json({ message: 'No fields supplied' });
    await pool.execute(
      `UPDATE ${table} SET ${cols.map(k => `${k} = ?`).join(',')} WHERE id = ?`,
      [...cols.map(k => body[k] === '' ? null : body[k]), req.params.id]
    );
    const [rows] = await pool.execute(`SELECT * FROM ${table} WHERE id = ?`, [req.params.id]);
    if (!rows.length) return res.status(404).json({ message: 'Not found' });
    const row = codeColumn === 'staff_code' ? (({ password_hash, ...safe }) => safe)(rows[0]) : rows[0];
    res.json(row);
  });

  app.delete(`/api/${table}/:id`, auth(roles), async (req, res) => {
    const [result] = await pool.execute(`DELETE FROM ${table} WHERE id = ?`, [req.params.id]);
    if (!result.affectedRows) return res.status(404).json({ message: 'Not found' });
    res.json({ message: 'Deleted' });
  });
}

crud('staff', 'staff_code', 'EMP', ['admin']);
crud('clients', 'client_code', 'CLT');
crud('contacts', null, null);
crud('enquiries', 'enquiry_no', 'ENQ');
crud('appointments', 'appointment_no', 'APT');
crud('bookings', 'booking_no', 'BKG');
crud('orders', 'order_no', 'ORD');
crud('memberships', 'membership_no', 'MEM');
crud('membership_plans', null, null);

// Contacts: only one primary contact per client.
app.post('/api/contacts', auth(), async (req, res) => {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    if (Number(req.body.is_primary) === 1) {
      await connection.execute('UPDATE contacts SET is_primary = 0 WHERE client_id = ?', [req.body.client_id]);
    }
    const cols = ['client_id','name','designation','email','phone','whatsapp','date_of_birth','is_primary'];
    const values = cols.map(k => req.body[k] === '' ? null : (req.body[k] ?? null));
    const [result] = await connection.execute(
      `INSERT INTO contacts (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`,
      values
    );
    await connection.commit();
    const [rows] = await pool.execute('SELECT * FROM contacts WHERE id = ?', [result.insertId]);
    res.status(201).json(rows[0]);
  } catch (error) {
    await connection.rollback();
    res.status(400).json({ message: error.message });
  } finally {
    connection.release();
  }
});

app.put('/api/contacts/:id', auth(), async (req, res) => {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    if (Number(req.body.is_primary) === 1) {
      await connection.execute('UPDATE contacts SET is_primary = 0 WHERE client_id = ? AND id <> ?', [req.body.client_id, req.params.id]);
    }
    const allowed = ['client_id','name','designation','email','phone','whatsapp','date_of_birth','is_primary'];
    const cols = allowed.filter(k => req.body[k] !== undefined);
    await connection.execute(
      `UPDATE contacts SET ${cols.map(k => `${k} = ?`).join(',')} WHERE id = ?`,
      [...cols.map(k => req.body[k] === '' ? null : req.body[k]), req.params.id]
    );
    await connection.commit();
    const [rows] = await pool.execute('SELECT * FROM contacts WHERE id = ?', [req.params.id]);
    res.json(rows[0]);
  } catch (error) {
    await connection.rollback();
    res.status(400).json({ message: error.message });
  } finally {
    connection.release();
  }
});

// Convert an enquiry into a client.
app.post('/api/enquiries/:id/convert', auth(), async (req, res) => {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [enquiries] = await connection.execute('SELECT * FROM enquiries WHERE id = ?', [req.params.id]);
    if (!enquiries.length) return res.status(404).json({ message: 'Enquiry not found' });
    const enquiry = enquiries[0];
    if (enquiry.status === 'converted' && enquiry.client_id) {
      await connection.commit();
      return res.json({ client_id: enquiry.client_id, alreadyConverted: true });
    }
    const code = await nextCode('clients', 'client_code', 'CLT');
    const [clientResult] = await connection.execute(
      `INSERT INTO clients (client_code,name,email,phone,assigned_staff_id,status)
       VALUES (?,?,?,?,?,?)`,
      [code, enquiry.name, enquiry.email, enquiry.phone, enquiry.assigned_staff_id, 'active']
    );
    await connection.execute(
      `UPDATE enquiries SET client_id = ?, status = 'converted' WHERE id = ?`,
      [clientResult.insertId, enquiry.id]
    );
    await connection.commit();
    res.status(201).json({ client_id: clientResult.insertId });
  } catch (error) {
    await connection.rollback();
    res.status(400).json({ message: error.message });
  } finally {
    connection.release();
  }
});

// Appointment overlap check (cancelled appointments ignored).
app.post('/api/appointments', auth(), async (req, res) => {
  const [conflicts] = await pool.execute(
    `SELECT id, appointment_no FROM appointments
     WHERE staff_id = ? AND appointment_date = ? AND status <> 'cancelled'
       AND start_time < ? AND end_time > ?`,
    [req.body.staff_id, req.body.appointment_date, req.body.end_time, req.body.start_time]
  );
  if (conflicts.length) return res.status(409).json({ message: 'Employee has an overlapping appointment' });
  const code = await nextCode('appointments', 'appointment_no', 'APT');
  const cols = ['appointment_no','client_id','contact_id','staff_id','appointment_date','start_time','end_time','purpose','mode','status','notes'];
  const [result] = await pool.execute(
    `INSERT INTO appointments (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`,
    cols.map(k => k === 'appointment_no' ? code : (req.body[k] === '' ? null : (req.body[k] ?? null)))
  );
  const [rows] = await pool.execute('SELECT * FROM appointments WHERE id = ?', [result.insertId]);
  res.status(201).json(rows[0]);
});

app.put('/api/appointments/:id', auth(), async (req, res) => {
  const [conflicts] = await pool.execute(
    `SELECT id FROM appointments
     WHERE staff_id = ? AND appointment_date = ? AND status <> 'cancelled' AND id <> ?
       AND start_time < ? AND end_time > ?`,
    [req.body.staff_id, req.body.appointment_date, req.params.id, req.body.end_time, req.body.start_time]
  );
  if (conflicts.length) return res.status(409).json({ message: 'Employee has an overlapping appointment' });
  const allowed = ['client_id','contact_id','staff_id','appointment_date','start_time','end_time','purpose','mode','status','notes'];
  const cols = allowed.filter(k => req.body[k] !== undefined);
  await pool.execute(
    `UPDATE appointments SET ${cols.map(k => `${k} = ?`).join(',')} WHERE id = ?`,
    [...cols.map(k => req.body[k] === '' ? null : req.body[k]), req.params.id]
  );
  const [rows] = await pool.execute('SELECT * FROM appointments WHERE id = ?', [req.params.id]);
  res.json(rows[0]);
});

// Booking validation.
app.post('/api/bookings', auth(), async (req, res) => {
  if (!req.body.from_datetime || !req.body.to_datetime || new Date(req.body.to_datetime) <= new Date(req.body.from_datetime)) {
    return res.status(400).json({ message: 'to_datetime must be after from_datetime' });
  }
  const code = await nextCode('bookings', 'booking_no', 'BKG');
  const cols = ['booking_no','client_id','staff_id','service_name','booking_date','from_datetime','to_datetime','persons','total_amount','advance_amount','status','notes'];
  const [result] = await pool.execute(
    `INSERT INTO bookings (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`,
    cols.map(k => k === 'booking_no' ? code : (req.body[k] === '' ? null : (req.body[k] ?? null)))
  );
  const [rows] = await pool.execute('SELECT *, (total_amount - advance_amount) AS balance FROM bookings WHERE id = ?', [result.insertId]);
  res.status(201).json(rows[0]);
});

// Membership uses plan duration and calculates end_date.
app.post('/api/memberships', auth(), async (req, res) => {
  const [plans] = await pool.execute('SELECT * FROM membership_plans WHERE id = ?', [req.body.plan_id]);
  if (!plans.length) return res.status(400).json({ message: 'Membership plan not found' });
  const [dates] = await pool.execute(
    'SELECT DATE_ADD(STR_TO_DATE(?, "%Y-%m-%d"), INTERVAL ? DAY) AS end_date',
    [req.body.start_date, plans[0].duration_days]
  );
  const code = await nextCode('memberships', 'membership_no', 'MEM');
  const [result] = await pool.execute(
    `INSERT INTO memberships (membership_no,client_id,plan_id,start_date,end_date,amount_paid,status)
     VALUES (?,?,?,?,?,?,?)`,
    [code, req.body.client_id, req.body.plan_id, req.body.start_date, dates[0].end_date, req.body.amount_paid || 0, req.body.status || 'active']
  );
  const [rows] = await pool.execute('SELECT * FROM memberships WHERE id = ?', [result.insertId]);
  res.status(201).json(rows[0]);
});

// Orders are created and updated atomically with order_items.
app.post('/api/orders', auth(), async (req, res) => {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const items = Array.isArray(req.body.items) ? req.body.items : [];
    if (!items.length) return res.status(400).json({ message: 'At least one order item is required' });
    const code = await nextCode('orders', 'order_no', 'ORD');
    const sub_total = items.reduce((sum, item) => sum + Number(item.quantity) * Number(item.unit_price), 0);
    const discount = Number(req.body.discount || 0);
    const tax = Number(req.body.tax || 0);
    const total_amount = sub_total - discount + tax;
    const [orderResult] = await connection.execute(
      `INSERT INTO orders (order_no,client_id,staff_id,order_date,delivery_date,sub_total,discount,tax,total_amount,payment_status,status)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [code,req.body.client_id,req.body.staff_id || null,req.body.order_date,req.body.delivery_date || null,
       sub_total,discount,tax,total_amount,req.body.payment_status || 'unpaid',req.body.status || 'pending']
    );
    for (const item of items) {
      const line_total = Number(item.quantity) * Number(item.unit_price);
      await connection.execute(
        'INSERT INTO order_items (order_id,item_name,quantity,unit_price,line_total) VALUES (?,?,?,?,?)',
        [orderResult.insertId,item.item_name,item.quantity,item.unit_price,line_total]
      );
    }
    await connection.commit();
    const [orderRows] = await pool.execute('SELECT * FROM orders WHERE id = ?', [orderResult.insertId]);
    const [itemRows] = await pool.execute('SELECT * FROM order_items WHERE order_id = ?', [orderResult.insertId]);
    res.status(201).json({ ...orderRows[0], items: itemRows });
  } catch (error) {
    await connection.rollback();
    res.status(400).json({ message: error.message });
  } finally {
    connection.release();
  }
});

app.get('/api/orders/:id', auth(), async (req, res) => {
  const [orders] = await pool.execute('SELECT * FROM orders WHERE id = ?', [req.params.id]);
  if (!orders.length) return res.status(404).json({ message: 'Not found' });
  const [items] = await pool.execute('SELECT * FROM order_items WHERE order_id = ?', [req.params.id]);
  res.json({ ...orders[0], items });
});

// Dashboard metrics and follow-ups.
app.get('/api/dashboard', auth(), async (req, res) => {
  const [[clients]] = await pool.query('SELECT COUNT(*) AS value FROM clients');
  const [[newEnquiries]] = await pool.query("SELECT COUNT(*) AS value FROM enquiries WHERE status = 'new'");
  const [[todayAppointments]] = await pool.query('SELECT COUNT(*) AS value FROM appointments WHERE appointment_date = CURDATE()');
  const [[pendingBookings]] = await pool.query("SELECT COUNT(*) AS value FROM bookings WHERE status = 'pending'");
  const [[monthOrders]] = await pool.query("SELECT COALESCE(SUM(total_amount),0) AS value FROM orders WHERE order_date >= DATE_FORMAT(CURDATE(), '%Y-%m-01') AND order_date < DATE_ADD(DATE_FORMAT(CURDATE(), '%Y-%m-01'), INTERVAL 1 MONTH)");
  const [[expiring]] = await pool.query("SELECT COUNT(*) AS value FROM memberships WHERE status = 'active' AND end_date BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 7 DAY)");
  const [followUps] = await pool.query(
    `SELECT e.*, c.client_code
     FROM enquiries e LEFT JOIN clients c ON c.id = e.client_id
     WHERE e.follow_up_date = CURDATE() ORDER BY e.id DESC`
  );
  res.json({
    cards: {
      totalClients: clients.value,
      newEnquiries: newEnquiries.value,
      todayAppointments: todayAppointments.value,
      pendingBookings: pendingBookings.value,
      monthOrderValue: monthOrders.value,
      expiringMemberships: expiring.value
    },
    followUps
  });
});

// Client detail aggregates.
app.get('/api/clients/:id/view', auth(), async (req, res) => {
  const [clientRows] = await pool.execute('SELECT * FROM clients WHERE id = ?', [req.params.id]);
  if (!clientRows.length) return res.status(404).json({ message: 'Client not found' });
  const [contactsRows] = await pool.execute('SELECT * FROM contacts WHERE client_id = ?', [req.params.id]);
  const [appointmentRows] = await pool.execute('SELECT * FROM appointments WHERE client_id = ?', [req.params.id]);
  const [bookingRows] = await pool.execute('SELECT *, (total_amount-advance_amount) AS balance FROM bookings WHERE client_id = ?', [req.params.id]);
  const [orderRows] = await pool.execute('SELECT * FROM orders WHERE client_id = ?', [req.params.id]);
  const [membershipRows] = await pool.execute('SELECT * FROM memberships WHERE client_id = ?', [req.params.id]);
  res.json({
    client: clientRows[0],
    contacts: contactsRows,
    appointments: appointmentRows,
    bookings: bookingRows,
    orders: orderRows,
    memberships: membershipRows
  });
});

app.get('/api/options', auth(), async (req, res) => {
  const [staff] = await pool.execute("SELECT id,staff_code,name,role,status FROM staff WHERE status='active'");
  const [clients] = await pool.execute("SELECT id,client_code,name FROM clients WHERE status='active'");
  const [plans] = await pool.execute("SELECT id,plan_name,duration_days,price,discount_percent,status FROM membership_plans");
  res.json({ staff, clients, plans });
});

app.put('/api/bookings/:id', auth(), async (req, res) => {
  if (!req.body.from_datetime || !req.body.to_datetime || new Date(req.body.to_datetime) <= new Date(req.body.from_datetime)) {
    return res.status(400).json({ message: 'to_datetime must be after from_datetime' });
  }
  const allowed = ['client_id','staff_id','service_name','booking_date','from_datetime','to_datetime','persons','total_amount','advance_amount','status','notes'];
  const cols = allowed.filter(k => req.body[k] !== undefined);
  await pool.execute(
    `UPDATE bookings SET ${cols.map(k => `${k} = ?`).join(',')} WHERE id = ?`,
    [...cols.map(k => req.body[k] === '' ? null : req.body[k]), req.params.id]
  );
  const [rows] = await pool.execute('SELECT *, (total_amount-advance_amount) AS balance FROM bookings WHERE id = ?', [req.params.id]);
  res.json(rows[0]);
});

app.put('/api/memberships/:id', auth(), async (req, res) => {
  const planId = req.body.plan_id;
  let endDate = req.body.end_date;
  if (planId) {
    const [plans] = await pool.execute('SELECT duration_days FROM membership_plans WHERE id = ?', [planId]);
    if (!plans.length) return res.status(400).json({ message: 'Membership plan not found' });
    const [dates] = await pool.execute(
      'SELECT DATE_ADD(STR_TO_DATE(?, "%Y-%m-%d"), INTERVAL ? DAY) AS end_date',
      [req.body.start_date, plans[0].duration_days]
    );
    endDate = dates[0].end_date;
  }
  const allowed = ['client_id','plan_id','start_date','amount_paid','status'];
  const cols = allowed.filter(k => req.body[k] !== undefined);
  if (endDate) cols.push('end_date');
  await pool.execute(
    `UPDATE memberships SET ${cols.map(k => `${k} = ?`).join(',')} WHERE id = ?`,
    [...cols.map(k => k === 'end_date' ? endDate : (req.body[k] === '' ? null : req.body[k])), req.params.id]
  );
  const [rows] = await pool.execute('SELECT * FROM memberships WHERE id = ?', [req.params.id]);
  res.json(rows[0]);
});

app.put('/api/orders/:id', auth(), async (req, res) => {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const items = Array.isArray(req.body.items) ? req.body.items : null;
    if (items && !items.length) throw new Error('At least one order item is required');
    const sub_total = items
      ? items.reduce((sum, item) => sum + Number(item.quantity) * Number(item.unit_price), 0)
      : null;
    let discount = req.body.discount !== undefined ? Number(req.body.discount) : null;
    let tax = req.body.tax !== undefined ? Number(req.body.tax) : null;
    if (sub_total !== null && (discount === null || tax === null)) {
      const [existing] = await connection.execute('SELECT discount,tax FROM orders WHERE id = ?', [req.params.id]);
      discount = discount ?? Number(existing[0]?.discount || 0);
      tax = tax ?? Number(existing[0]?.tax || 0);
    }
    const allowed = ['client_id','staff_id','order_date','delivery_date','payment_status','status'];
    const cols = allowed.filter(k => req.body[k] !== undefined);
    if (sub_total !== null) cols.push('sub_total');
    if (discount !== null) cols.push('discount');
    if (tax !== null) cols.push('tax');
    if (sub_total !== null) {
      const effectiveDiscount = discount ?? 0;
      const effectiveTax = tax ?? 0;
      cols.push('total_amount');
      const values = [
        ...cols.map(k => k === 'sub_total' ? sub_total :
          k === 'discount' ? effectiveDiscount : k === 'tax' ? effectiveTax :
          k === 'total_amount' ? sub_total - effectiveDiscount + effectiveTax :
          (req.body[k] === '' ? null : req.body[k]))
      ];
      await connection.execute(
        `UPDATE orders SET ${cols.map(k => `${k} = ?`).join(',')} WHERE id = ?`,
        [...values, req.params.id]
      );
    } else if (cols.length) {
      await connection.execute(
        `UPDATE orders SET ${cols.map(k => `${k} = ?`).join(',')} WHERE id = ?`,
        [...cols.map(k => req.body[k] === '' ? null : req.body[k]), req.params.id]
      );
    }
    if (items) {
      await connection.execute('DELETE FROM order_items WHERE order_id = ?', [req.params.id]);
      for (const item of items) {
        const line_total = Number(item.quantity) * Number(item.unit_price);
        await connection.execute(
          'INSERT INTO order_items (order_id,item_name,quantity,unit_price,line_total) VALUES (?,?,?,?,?)',
          [req.params.id,item.item_name,item.quantity,item.unit_price,line_total]
        );
      }
    }
    await connection.commit();
    const [rows] = await pool.execute('SELECT * FROM orders WHERE id = ?', [req.params.id]);
    const [itemRows] = await pool.execute('SELECT * FROM order_items WHERE order_id = ?', [req.params.id]);
    res.json({ ...rows[0], items: itemRows });
  } catch (error) {
    await connection.rollback();
    res.status(400).json({ message: error.message });
  } finally {
    connection.release();
  }
});

const port = Number(process.env.PORT || 5000);
mountPos(app, auth);
app.listen(port, () => console.log(`CRM API listening on http://localhost:${port}`));
