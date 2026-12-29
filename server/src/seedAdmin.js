import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import { pool } from './db.js';

dotenv.config({ path: new URL('../../.env', import.meta.url) });

const email = process.env.ADMIN_EMAIL;
const password = process.env.ADMIN_PASSWORD;
if (!email || !password) throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD are required');

const [rows] = await pool.query('SELECT id FROM staff WHERE email = ?', [email]);
if (rows.length) {
  console.log('Admin staff already exists:', email);
  process.exit(0);
}
const password_hash = await bcrypt.hash(password, 10);
await pool.execute(
  'INSERT INTO staff (staff_code,name,email,password_hash,role,status) VALUES (?,?,?,?,?,?)',
  ['STF0001', 'Administrator', email, password_hash, 'admin', 'active']
);
console.log('Created admin staff:', email);
process.exit(0);
