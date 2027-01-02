import express from 'express';
import cors from 'cors';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import dotenv from 'dotenv';
import { pool } from './db.js';
import { mountPos } from './pos.js';
import { mountProcurement } from './procurement.js';
import { mountPosManagement } from './pos-management.js';

dotenv.config({ path: new URL('../../.env', import.meta.url) });
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET must be configured with at least 32 characters');
const app = express();
app.use(cors({ origin: true, credentials: true }));
app.use(express.json());

const sign = (staff, sessionId, timeoutMinutes) => jwt.sign(
  { id: staff.id, role: staff.role, name: staff.name, jti:sessionId },
  process.env.JWT_SECRET,
  { expiresIn: `${timeoutMinutes}m` }
);

function auth(requiredRoles = []) {
  return async (req, res, next) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ message: 'Unauthorized' });
    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch {
      return res.status(401).json({ message: 'Invalid or expired token' });
    }
    if (!decoded.jti) return res.status(401).json({ message: 'Session expired. Sign in again.' });
    try {
      const [sessions] = await pool.execute("SELECT s.id,s.name,s.role FROM staff_sessions ss JOIN staff s ON s.id=ss.staff_id WHERE ss.session_id=? AND ss.staff_id=? AND ss.logged_out_at IS NULL AND ss.expires_at>NOW() AND s.status='active'", [decoded.jti,decoded.id]);
      if (!sessions.length) return res.status(401).json({ message: 'Session expired or staff account inactive. Sign in again.' });
      req.user = { ...decoded, id:sessions[0].id, name:sessions[0].name, role:sessions[0].role, sessionId:decoded.jti };
      if (requiredRoles.length && !requiredRoles.includes(req.user.role)) return res.status(403).json({ message: 'Forbidden' });
      await pool.execute('UPDATE staff_sessions SET last_seen_at=NOW() WHERE session_id=?', [decoded.jti]);
      next();
    } catch (error) {
      console.error('Session validation failed:', error.message);
      res.status(503).json({ message: 'Unable to verify staff session' });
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
  const [settings] = await pool.execute("SELECT setting_value FROM pos_settings WHERE setting_key='session_timeout_minutes'");
  const timeoutMinutes=Math.min(1440,Math.max(15,Number(settings[0]?.setting_value)||480));
  const sessionId=randomUUID();
  const expiresAt=new Date(Date.now()+timeoutMinutes*60*1000).toISOString().slice(0,19).replace('T',' ');
  const [multipleSessions] = await pool.execute("SELECT setting_value FROM pos_settings WHERE setting_key='multiple_staff_sessions'");
  if (multipleSessions[0]?.setting_value === '0') await pool.execute('UPDATE staff_sessions SET logged_out_at=NOW() WHERE staff_id=? AND logged_out_at IS NULL', [staff.id]);
  await pool.execute('INSERT INTO staff_sessions (session_id,staff_id,ip_address,device_info,expires_at) VALUES (?,?,?,?,?)', [sessionId,staff.id,req.ip||req.socket.remoteAddress||null,String(req.headers['user-agent']||'').slice(0,500)||null,expiresAt]);
  res.json({ token: sign(staff,sessionId,timeoutMinutes), staff: safeStaff, session_id:sessionId });
});

app.get('/api/auth/me', auth(), (req, res) => res.json({ staff: req.user }));
app.post('/api/auth/logout', auth(), async (req,res) => {
  await pool.execute('UPDATE staff_sessions SET logged_out_at=NOW() WHERE session_id=? AND logged_out_at IS NULL', [req.user.sessionId]);
  res.json({ ok:true });
});

async function nextCode(table, column, prefix) {
  const [rows] = await pool.execute(`SELECT ${column} FROM ${table} ORDER BY id DESC LIMIT 1`);
  if (!rows.length) return `${prefix}0001`;
  const n = parseInt(String(rows[0][column]).replace(/\D/g, ''), 10) + 1;
  return `${prefix}${String(n).padStart(4, '0')}`;
}

async function sendWhatsAppConfirmation({ phone, name, date, time, endTime }) {
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
  const templateName = process.env.WHATSAPP_TEMPLATE_NAME;
  const apiVersion = process.env.WHATSAPP_API_VERSION || 'v22.0';
  const templateLanguage = process.env.WHATSAPP_TEMPLATE_LANGUAGE || 'en_US';
  if (!phoneNumberId || !accessToken || !templateName) {
    return { status: 'not_configured', message: 'WhatsApp confirmation is not configured' };
  }
  const recipient = String(phone).replace(/\D/g, '');
  if (!recipient) return { status: 'failed', message: 'Invalid recipient phone number' };
  const url = `https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`;
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: recipient,
      type: 'template',
      template: {
        name: templateName,
        language: { code: templateLanguage },
        components: [
          {
            type: 'body',
            parameters: [
              { type: 'text', text: name },
              { type: 'text', text: date },
              { type: 'text', text: `${time}-${endTime}` }
            ]
          }
        ]
      }
    })
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = result.error?.message || `WhatsApp API returned ${response.status}`;
    return { status: 'failed', message: detail };
  }
  return { status: 'sent', message: 'WhatsApp confirmation sent', message_id: result.messages?.[0]?.id };
}

function crud(table, codeColumn, prefix, roles = []) {
  app.get(`/api/${table}`, auth(roles), async (req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 10));
    const offset = (page - 1) * limit;
    const search = String(req.query.search || '').trim();
    const status = String(req.query.status || '').trim();
    const staffId = String(req.query.staff_id || '').trim();
    const where = [];
    const params = [];
    if (staffId && ['staff_availability', 'staff_blocks'].includes(table)) {
      where.push('staff_id = ?');
      params.push(staffId);
    }
    if (search) {
      const searchCol = table === 'bookings' ? 'service_name'
        : table === 'membership_plans' ? 'plan_name'
        : table === 'services' || table === 'rooms' ? 'name'
        : table === 'staff_availability' ? 'staff_id'
        : table === 'staff_blocks' ? 'reason'
        : table === 'staff' || table === 'clients' || table === 'contacts' || table === 'enquiries'
          ? 'name' : table === 'order_items' ? 'item_name' : codeColumn;
      if (table === 'clients') {
        where.push('(name LIKE ? OR client_code LIKE ? OR phone LIKE ?)');
        params.push(`%${search}%`,`%${search}%`,`%${search}%`);
      } else if (codeColumn) {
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
    const selectColumns = table === 'staff_blocks'
      ? "id,staff_id,DATE_FORMAT(from_datetime,'%Y-%m-%d %H:%i:%s') AS from_datetime,DATE_FORMAT(to_datetime,'%Y-%m-%d %H:%i:%s') AS to_datetime,reason,created_at"
      : '*';
    const sql = `SELECT ${selectColumns} FROM ${table}${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY id DESC LIMIT ? OFFSET ?`;
    const [rows] = await pool.execute(sql, [...params, limit, offset]);
    const [countRows] = await pool.execute(
      `SELECT COUNT(*) AS total FROM ${table}${where.length ? ` WHERE ${where.join(' AND ')}` : ''}`,
      params
    );
    res.json({ data: rows.map(row => codeColumn === 'staff_code' ? (({ password_hash, ...safe }) => safe)(row) : row), total: countRows[0].total, page, limit });
  });

  if (!['contacts','orders','contacts'].includes(table)) app.get(`/api/${table}/:id`, auth(roles), async (req, res) => {
    const selectColumns = table === 'staff_blocks'
      ? "id,staff_id,DATE_FORMAT(from_datetime,'%Y-%m-%d %H:%i:%s') AS from_datetime,DATE_FORMAT(to_datetime,'%Y-%m-%d %H:%i:%s') AS to_datetime,reason,created_at"
      : '*';
    const [rows] = await pool.execute(`SELECT ${selectColumns} FROM ${table} WHERE id = ?`, [req.params.id]);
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
    const staffIds = table === 'services' && Array.isArray(body.staff_ids) ? body.staff_ids : null;
    if (table === 'services') delete body.staff_ids;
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
    if (staffIds) {
      for (const staffId of staffIds) {
        await pool.execute(
          'INSERT INTO staff_services (staff_id, service_id) VALUES (?,?)',
          [staffId, result.insertId]
        );
      }
    }
    const selectColumns = table === 'staff_blocks'
      ? "id,staff_id,DATE_FORMAT(from_datetime,'%Y-%m-%d %H:%i:%s') AS from_datetime,DATE_FORMAT(to_datetime,'%Y-%m-%d %H:%i:%s') AS to_datetime,reason,created_at"
      : '*';
    const [rows] = await pool.execute(`SELECT ${selectColumns} FROM ${table} WHERE id = ?`, [result.insertId]);
    const row = codeColumn === 'staff_code' ? (({ password_hash, ...safe }) => safe)(rows[0]) : rows[0];
    res.status(201).json(row);
  });

  if (!['contacts','appointments','bookings','memberships','orders'].includes(table)) app.put(`/api/${table}/:id`, auth(roles), async (req, res) => {
    const body = { ...req.body };
    delete body.id;
    delete body.password_hash;
    delete body.created_at;
    delete body.updated_at;
    if (table === 'staff_availability') {
      const normalizeTime = value => {
        const match = String(value || '').trim().match(/^(\d{2}):(\d{2})(?::(\d{2}))?$/);
        if (!match) return null;
        const [, hours, minutes, seconds = '00'] = match;
        if (Number(hours) > 23 || Number(minutes) > 59 || Number(seconds) > 59) return null;
        return `${hours}:${minutes}:${seconds}`;
      };
      const startTime = normalizeTime(body.start_time);
      const endTime = normalizeTime(body.end_time);
      if (!startTime || !endTime) {
        return res.status(400).json({ message: 'Start and end times must use HH:mm or HH:mm:ss' });
      }
      if (endTime <= startTime) {
        return res.status(400).json({ message: 'End time must be after start time' });
      }
      const staffId = body.staff_id;
      const dayOfWeek = body.day_of_week;
      if (staffId === undefined || dayOfWeek === undefined) {
        return res.status(400).json({ message: 'Staff and day are required' });
      }
      const [conflicts] = await pool.execute(
        `SELECT id FROM staff_availability
         WHERE staff_id = ? AND day_of_week = ? AND id <> ?
           AND start_time < ? AND end_time > ?`,
        [staffId, dayOfWeek, req.params.id, endTime, startTime]
      );
      if (conflicts.length) {
        return res.status(409).json({ message: 'Working hours overlap another time range for this employee and day' });
      }
      body.start_time = startTime;
      body.end_time = endTime;
      for (const key of Object.keys(body)) {
        if (!['staff_id','day_of_week','start_time','end_time'].includes(key)) delete body[key];
      }
    }
    const staffIds = table === 'services' && Array.isArray(body.staff_ids) ? body.staff_ids : null;
    if (table === 'services') delete body.staff_ids;
    if (body.password) body.password_hash = await bcrypt.hash(String(body.password), 10);
    delete body.password;
    const cols = Object.keys(body).filter(k => body[k] !== undefined);
    if (!cols.length && !(table === 'services' && staffIds)) {
      return res.status(400).json({ message: 'No fields supplied' });
    }
    if (cols.length) {
      await pool.execute(
        `UPDATE ${table} SET ${cols.map(k => `${k} = ?`).join(',')} WHERE id = ?`,
        [...cols.map(k => body[k] === '' ? null : body[k]), req.params.id]
      );
    }
    if (staffIds) {
      await pool.execute('DELETE FROM staff_services WHERE service_id = ?', [req.params.id]);
      for (const staffId of staffIds) {
        await pool.execute(
          'INSERT INTO staff_services (staff_id, service_id) VALUES (?,?)',
          [staffId, req.params.id]
        );
      }
    }
    const selectColumns = table === 'staff_blocks'
      ? "id,staff_id,DATE_FORMAT(from_datetime,'%Y-%m-%d %H:%i:%s') AS from_datetime,DATE_FORMAT(to_datetime,'%Y-%m-%d %H:%i:%s') AS to_datetime,reason,created_at"
      : '*';
    const [rows] = await pool.execute(`SELECT ${selectColumns} FROM ${table} WHERE id = ?`, [req.params.id]);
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
crud('services', null, null);
crud('rooms', null, null);
crud('staff_availability', null, null);
crud('staff_blocks', null, null);

app.get('/api/appointments-list', auth(), async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 10));
  const offset = (page - 1) * limit;
  const search = String(req.query.search || '').trim();
  const status = String(req.query.status || '').trim();
  const where = [];
  const params = [];
  if (search) {
    where.push('(a.appointment_no LIKE ? OR c.name LIKE ? OR s.name LIKE ? OR sv.name LIKE ? OR r.name LIKE ?)');
    params.push(...Array(5).fill(`%${search}%`));
  }
  if (status) {
    where.push('a.status = ?');
    params.push(status);
  }
  const [rows] = await pool.execute(
    `SELECT a.*,c.name AS client_name,s.name AS staff_name,sv.name AS service_name,r.name AS room_name
     FROM appointments a
     LEFT JOIN clients c ON c.id=a.client_id
     LEFT JOIN staff s ON s.id=a.staff_id
     LEFT JOIN services sv ON sv.id=a.service_id
     LEFT JOIN rooms r ON r.id=a.room_id
     ${where.length?`WHERE ${where.join(' AND ')}`:''}
     ORDER BY a.id DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );
  const [countRows] = await pool.execute(
    `SELECT COUNT(*) AS total FROM appointments a
     LEFT JOIN clients c ON c.id=a.client_id
     LEFT JOIN staff s ON s.id=a.staff_id
     LEFT JOIN services sv ON sv.id=a.service_id
     LEFT JOIN rooms r ON r.id=a.room_id
     ${where.length?`WHERE ${where.join(' AND ')}`:''}`,
    params
  );
  res.json({ data: rows, total: countRows[0].total, page, limit });
});

app.get('/api/services/:id/staff', auth(), async (req, res) => {
  const [rows] = await pool.execute(
    'SELECT staff_id FROM staff_services WHERE service_id = ? ORDER BY staff_id',
    [req.params.id]
  );
  res.json({ staff_ids: rows.map(row => row.staff_id) });
});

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
  if (!isPlainDate(req.body.appointment_date)) {
    return res.status(400).json({ message: 'appointment_date must use YYYY-MM-DD' });
  }
  const [conflicts] = await pool.execute(
    `SELECT id, appointment_no FROM appointments
     WHERE staff_id = ? AND appointment_date = ? AND status <> 'cancelled'
       AND start_time < ? AND end_time > ?`,
    [req.body.staff_id, req.body.appointment_date, req.body.end_time, req.body.start_time]
  );
  if (conflicts.length) return res.status(409).json({ message: 'Employee has an overlapping appointment' });
  const code = await nextCode('appointments', 'appointment_no', 'APT');
  const cols = ['appointment_no','client_id','contact_id','staff_id','service_id','room_id','is_walk_in','appointment_date','start_time','end_time','purpose','mode','status','notes'];
  const [result] = await pool.execute(
    `INSERT INTO appointments (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`,
    cols.map(k => k === 'appointment_no' ? code : k === 'is_walk_in' ? (req.body[k] === true || Number(req.body[k]) === 1 ? 1 : 0) : (req.body[k] === '' ? null : (req.body[k] ?? null)))
  );
  const [rows] = await pool.execute('SELECT * FROM appointments WHERE id = ?', [result.insertId]);
  res.status(201).json(rows[0]);
});

app.put('/api/appointments/:id', auth(), async (req, res) => {
  const [existingRows] = await pool.execute('SELECT * FROM appointments WHERE id = ?', [req.params.id]);
  if (!existingRows.length) return res.status(404).json({ message: 'Appointment not found' });
  const existing = existingRows[0];
  const effective = { ...existing, ...req.body };
  if (req.body.appointment_date !== undefined && !isPlainDate(req.body.appointment_date)) {
    return res.status(400).json({ message: 'appointment_date must use YYYY-MM-DD' });
  }
  if (effective.status === 'cancelled') {
    const allowed = ['client_id','contact_id','staff_id','service_id','room_id','is_walk_in','appointment_date','start_time','end_time','purpose','mode','status','notes'];
    const cols = allowed.filter(k => req.body[k] !== undefined);
    await pool.execute(
      `UPDATE appointments SET ${cols.map(k => `${k} = ?`).join(',')} WHERE id = ?`,
      [...cols.map(k => k === 'is_walk_in' ? (req.body[k] === true || Number(req.body[k]) === 1 ? 1 : 0) : req.body[k] === '' ? null : req.body[k]), req.params.id]
    );
    const [rows] = await pool.execute('SELECT * FROM appointments WHERE id = ?', [req.params.id]);
    return res.json(rows[0]);
  }
  const [conflicts] = await pool.execute(
    `SELECT id FROM appointments
     WHERE staff_id = ? AND appointment_date = ? AND status <> 'cancelled' AND id <> ?
       AND start_time < ? AND end_time > ?`,
    [effective.staff_id, effective.appointment_date, req.params.id, effective.end_time, effective.start_time]
  );
  if (conflicts.length) return res.status(409).json({ message: 'Employee has an overlapping appointment' });
  const allowed = ['client_id','contact_id','staff_id','appointment_date','start_time','end_time','purpose','mode','status','notes'];
  const cols = allowed.filter(k => req.body[k] !== undefined);
  await pool.execute(
    `UPDATE appointments SET ${cols.map(k => `${k} = ?`).join(',')} WHERE id = ?`,
    [...cols.map(k => k === 'is_walk_in' ? (req.body[k] === true || Number(req.body[k]) === 1 ? 1 : 0) : req.body[k] === '' ? null : req.body[k]), req.params.id]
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
        'INSERT INTO order_items (order_id,catalog_id,item_kind,item_name,quantity,unit_price,line_total,discount_amount,gst_percent,tax_amount,total_amount,staff_id,commission) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
        [orderResult.insertId,item.catalog_id || null,item.item_kind || null,item.item_name,item.quantity,item.unit_price,line_total,
         item.discount_amount || 0,item.gst_percent || 0,item.tax_amount || 0,item.total_amount ?? line_total,item.staff_id || null,item.commission || 0]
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

app.get('/api/calendar', auth(), async (req, res) => {
  const start = String(req.query.start || '').trim();
  const end = String(req.query.end || '').trim();
  if (!start || !end) return res.status(400).json({ message: 'start and end dates are required' });
  if (!isPlainDate(start) || !isPlainDate(end)) {
    return res.status(400).json({ message: 'start and end must use YYYY-MM-DD' });
  }
  const [rows] = await pool.execute(
    `SELECT a.id,a.appointment_no,a.appointment_date,a.start_time,a.end_time,a.status,a.purpose,
            a.is_walk_in,a.source,a.staff_id,a.service_id,a.room_id,
            c.name AS client_name,s.name AS staff_name,r.name AS room_name,sv.name AS service_name
     FROM appointments a
     LEFT JOIN clients c ON c.id=a.client_id
     LEFT JOIN staff s ON s.id=a.staff_id
     LEFT JOIN rooms r ON r.id=a.room_id
     LEFT JOIN services sv ON sv.id=a.service_id
     WHERE a.appointment_date >= ? AND a.appointment_date <= ?
     ORDER BY a.appointment_date,a.start_time`,
    [start, end]
  );
  res.json(rows);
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
  const [services] = await pool.execute("SELECT id,name,duration_minutes,price,status FROM services WHERE status='active'");
  const [rooms] = await pool.execute("SELECT id,name,capacity,status FROM rooms WHERE status='active'");
  res.json({ staff, clients, plans, services, rooms });
});

app.get('/api/public/services', async (req, res) => {
  const [rows] = await pool.execute(
    'SELECT id,name,duration_minutes,price FROM services WHERE status = ? ORDER BY name',
    ['active']
  );
  res.json(rows);
});

app.get('/api/staff-timing-week', auth(), async (req, res) => {
  const start = String(req.query.start || '').trim();
  const end = String(req.query.end || '').trim();
  if (!start || !end) return res.status(400).json({ message: 'start and end dates are required' });
  const [availability] = await pool.execute(
    `SELECT sa.staff_id,sa.day_of_week,sa.start_time,sa.end_time
     FROM staff_availability sa
     JOIN staff s ON s.id=sa.staff_id
     WHERE s.status='active'
     ORDER BY sa.staff_id,sa.day_of_week,sa.start_time`
  );
  const [blocks] = await pool.execute(
    `SELECT sb.staff_id,
            DATE_FORMAT(sb.from_datetime,'%Y-%m-%d %H:%i:%s') AS from_datetime,
            DATE_FORMAT(sb.to_datetime,'%Y-%m-%d %H:%i:%s') AS to_datetime,
            sb.reason
     FROM staff_blocks sb
     JOIN staff s ON s.id=sb.staff_id
     WHERE s.status='active' AND sb.from_datetime < ? AND sb.to_datetime > ?
     ORDER BY sb.staff_id,sb.from_datetime`,
    [`${end} 23:59:59`, `${start} 00:00:00`]
  );
  res.json({ availability, blocks });
});

app.get('/api/public/services/:id/staff', async (req, res) => {
  const [rows] = await pool.execute(
    `SELECT s.id,s.name FROM staff s
     JOIN staff_services ss ON ss.staff_id=s.id
     WHERE ss.service_id=? AND s.status='active'
     ORDER BY s.name`,
    [req.params.id]
  );
  res.json(rows);
});

app.get('/api/public/slots', async (req, res) => {
  const serviceId = Number(req.query.service_id);
  const staffId = req.query.staff_id ? Number(req.query.staff_id) : null;
  const date = String(req.query.date || '');
  if (!serviceId || !date) return res.status(400).json({ message: 'service_id and date are required' });
  if (!isPlainDate(date)) return res.status(400).json({ message: 'date must use YYYY-MM-DD' });
  const [services] = await pool.execute(
    'SELECT id,duration_minutes FROM services WHERE id=? AND status=?',
    [serviceId, 'active']
  );
  if (!services.length) return res.status(404).json({ message: 'Service not found' });

  const day = dayOfWeekPlainDate(date);
  let staffQuery = `SELECT DISTINCT s.id,s.name FROM staff s
    JOIN staff_services ss ON ss.staff_id=s.id
    JOIN staff_availability sa ON sa.staff_id=s.id
    WHERE ss.service_id=? AND s.status='active' AND sa.day_of_week=?`;
  const staffParams = [serviceId, day];
  if (staffId) {
    staffQuery += ' AND s.id=?';
    staffParams.push(staffId);
  }
  const [staffRows] = await pool.execute(staffQuery, staffParams);
  const [settings] = await pool.execute(
    "SELECT setting_value FROM booking_settings WHERE setting_key='staff_limit_per_slot'"
  );
  const staffLimit = Math.max(1, Number(settings[0]?.setting_value || 1));
  const [rooms] = await pool.query("SELECT id,capacity FROM rooms WHERE status='active'");
  const slots = [];
  const slotLength = 60;
  for (const staff of staffRows) {
    const [availability] = await pool.execute(
      'SELECT start_time,end_time FROM staff_availability WHERE staff_id=? AND day_of_week=?',
      [staff.id, day]
    );
    for (const hours of availability) {
      let cursor = timeToMinutes(hours.start_time);
      const end = timeToMinutes(hours.end_time);
      while (cursor + slotLength <= end) {
        const time = minutesToTime(cursor);
        const slotDateTime = `${date} ${time}:00`;
        const slotEnd = `${date} ${minutesToTime(cursor + slotLength)}:00`;
        const slotKey = `${date} ${time}`;
        if (slotKey <= istNowString()) {
          cursor += slotLength;
          continue;
        }
        const [[blockCount]] = await pool.query(
          `SELECT COUNT(*) AS value FROM staff_blocks
           WHERE staff_id=? AND from_datetime < ? AND to_datetime > ?`,
          [staff.id, slotEnd, slotDateTime]
        );
        const [[staffCount]] = await pool.query(
          `SELECT COUNT(*) AS value FROM appointments
           WHERE staff_id=? AND appointment_date=? AND status<> 'cancelled'
             AND start_time < ? AND end_time > ?`,
          [staff.id, date, minutesToTime(cursor + slotLength), time]
        );
        const staffRemaining = Math.max(0, staffLimit - Number(staffCount.value));
        if (!Number(blockCount.value) && staffRemaining > 0) {
          const existing = slots.find(item => item.time === time);
          if (existing) existing.staff_remaining += staffRemaining;
          else slots.push({ time, staff_remaining: staffRemaining, room_remaining: 0 });
        }
        cursor += slotLength;
      }
    }
  }
  for (const slot of slots) {
    let roomRemaining = 0;
    const slotEnd = minutesToTime(timeToMinutes(slot.time) + 60);
    for (const room of rooms) {
      const [[row]] = await pool.query(
        `SELECT COUNT(*) AS value FROM appointments
         WHERE room_id=? AND appointment_date=? AND status<> 'cancelled'
           AND start_time < ? AND end_time > ?`,
        [room.id, date, slotEnd, slot.time]
      );
      roomRemaining += Math.max(0, Number(room.capacity) - Number(row.value));
    }
    slot.room_remaining = roomRemaining;
    slot.remaining = Math.min(slot.staff_remaining, slot.room_remaining);
  }
  const availableSlots = slots
    .filter(slot => slot.remaining > 0)
    .map(({ staff_remaining, room_remaining, ...slot }) => slot);
  res.json(availableSlots.sort((a,b)=>a.time.localeCompare(b.time)));
});

app.post('/api/public/bookings', async (req, res) => {
  const { service_id, staff_id, date, time, name, phone } = req.body;
  if (!service_id || !date || !time || !name || !phone) {
    return res.status(400).json({ message: 'service_id, date, time, name and phone are required' });
  }
  if (!isPlainDate(date)) {
    return res.status(400).json({ message: 'date must use YYYY-MM-DD' });
  }
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    if (!isValidDateTime(date, time) || `${date} ${time}` <= istNowString()) {
      throw new Error('Past time slots cannot be booked');
    }
    const [services] = await connection.execute(
      'SELECT id,duration_minutes FROM services WHERE id=? AND status=?',
      [service_id, 'active']
    );
    if (!services.length) return res.status(404).json({ message: 'Service not found' });
    const startMinutes = timeToMinutes(time);
    const endTime = minutesToTime(startMinutes + 60);
    const [staffRows] = await connection.execute(
      `SELECT s.id FROM staff s JOIN staff_services ss ON ss.staff_id=s.id
       JOIN staff_availability sa ON sa.staff_id=s.id
       WHERE ss.service_id=? AND s.status='active' AND sa.day_of_week=?
         AND sa.start_time<=? AND sa.end_time>=?
         ${staff_id ? 'AND s.id=?' : ''}
       ORDER BY s.id
       FOR UPDATE`,
      staff_id
        ? [service_id, dayOfWeekPlainDate(date), time, endTime, staff_id]
        : [service_id, dayOfWeekPlainDate(date), time, endTime]
    );
    if (!staffRows.length) throw new Error('No suitable staff is available');
    const [settings] = await connection.execute(
      "SELECT setting_value FROM booking_settings WHERE setting_key='staff_limit_per_slot'"
    );
    const staffLimit = Math.max(1, Number(settings[0]?.setting_value || 1));
    let selectedStaff = null;
    for (const staff of staffRows) {
      const [blocks] = await connection.execute(
        'SELECT id FROM staff_blocks WHERE staff_id=? AND from_datetime<? AND to_datetime>? FOR UPDATE',
        [staff.id, `${date} ${endTime}:00`, `${date} ${time}:00`]
      );
      const [appointments] = await connection.execute(
        `SELECT id FROM appointments WHERE staff_id=? AND appointment_date=? AND status<> 'cancelled'
         AND start_time<? AND end_time>? FOR UPDATE`,
        [staff.id, date, endTime, time]
      );
      if (!blocks.length && appointments.length < staffLimit) {
        selectedStaff = staff.id;
        break;
      }
    }
    if (!selectedStaff) throw new Error('The selected slot is full');

    const [rooms] = await connection.execute(
      "SELECT id,capacity FROM rooms WHERE status='active' ORDER BY id FOR UPDATE"
    );
    let selectedRoom = null;
    let roomRemaining = 0;
    for (const room of rooms) {
      const [roomAppointments] = await connection.execute(
        `SELECT id FROM appointments WHERE room_id=? AND appointment_date=? AND status<> 'cancelled'
         AND start_time<? AND end_time>? FOR UPDATE`,
        [room.id, date, endTime, time]
      );
      if (roomAppointments.length < room.capacity) {
        if (!selectedRoom) selectedRoom = room.id;
        roomRemaining += room.capacity - roomAppointments.length;
      }
    }
    if (!selectedRoom || roomRemaining < 1) throw new Error('All rooms are full for this slot');

    let [clients] = await connection.execute('SELECT id FROM clients WHERE phone=? LIMIT 1', [String(phone)]);
    let clientId;
    if (clients.length) clientId = clients[0].id;
    else {
      const code = await nextCode('clients', 'client_code', 'CLT');
      const [clientResult] = await connection.execute(
        `INSERT INTO clients (client_code,name,phone,status) VALUES (?,?,?,?)`,
        [code, name, String(phone), 'active']
      );
      clientId = clientResult.insertId;
    }
    const code = await nextCode('appointments', 'appointment_no', 'APT');
    await connection.execute(
      `INSERT INTO appointments
       (appointment_no,client_id,staff_id,service_id,room_id,is_walk_in,source,appointment_date,start_time,end_time,status)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [code, clientId, selectedStaff, service_id, selectedRoom, 0, 'public', date, time, endTime, 'scheduled']
    );
    await connection.commit();
    const whatsapp = await sendWhatsAppConfirmation({ phone, name, date, time, endTime });
    res.status(201).json({
      message: 'Booking confirmed',
      date,
      time,
      end_time: endTime,
      whatsapp
    });
  } catch (error) {
    await connection.rollback();
    res.status(409).json({ message: error.message || 'Booking failed' });
  } finally {
    connection.release();
  }
});

function timeToMinutes(value) {
  const [hours, minutes] = String(value).slice(0,5).split(':').map(Number);
  return hours * 60 + minutes;
}

function minutesToTime(value) {
  const hours = Math.floor(value / 60);
  const minutes = value % 60;
  return `${String(hours).padStart(2,'0')}:${String(minutes).padStart(2,'0')}`;
}

function istNowString() {
  const now = new Date();
  const ist = new Date(now.getTime() + (5.5 * 60 * 60 * 1000));
  return ist.toISOString().slice(0,16).replace('T',' ');
}

function isValidDateTime(date, time) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return false;
  const [hours, minutes] = time.split(':').map(Number);
  return hours <= 23 && minutes === 0 && isPlainDate(date);
}

function isPlainDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
  const [year, month, day] = String(value).split('-').map(Number);
  const candidate = new Date(Date.UTC(year, month - 1, day));
  return candidate.getUTCFullYear() === year &&
    candidate.getUTCMonth() === month - 1 &&
    candidate.getUTCDate() === day;
}

function dayOfWeekPlainDate(value) {
  const [year, month, day] = String(value).split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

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
          'INSERT INTO order_items (order_id,catalog_id,item_kind,item_name,quantity,unit_price,line_total,discount_amount,gst_percent,tax_amount,total_amount,staff_id,commission) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
          [req.params.id,item.catalog_id || null,item.item_kind || null,item.item_name,item.quantity,item.unit_price,line_total,
           item.discount_amount || 0,item.gst_percent || 0,item.tax_amount || 0,item.total_amount ?? line_total,item.staff_id || null,item.commission || 0]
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

app.use((error, req, res, next) => {
  console.error(`API ${req.method} ${req.originalUrl}:`, error);
  res.status(error.status || 500).json({ message: error.message || 'Request failed' });
});

const port = Number(process.env.PORT || 5000);
mountPos(app, auth);
mountPosManagement(app, auth);
mountProcurement(app, auth);
app.listen(port, () => console.log(`CRM API listening on http://localhost:${port}`));
