# CRM Project

React/Vite/Tailwind CRM with an Express/MySQL API.

## Prerequisites

- Node.js 20+
- MySQL 8+ (or XAMPP MySQL)
- npm

## Setup

1. Start MySQL and create/import the schema:
   ```powershell
   mysql -u root -p < crm_schema.sql
   ```
   In XAMPP, open phpMyAdmin and import `crm_schema.sql`.

2. Copy `.env.example` to `.env` and set MySQL credentials and JWT/admin values.

3. Install dependencies:
   ```powershell
   npm run install:all
   ```

4. Seed the initial administrator:
   ```powershell
   npm run seed:admin --prefix server
   npm run build --prefix client
   ```

5. Start both applications:
   ```powershell
   npm run dev
   ```

Open `http://localhost:5173`. The API runs at `http://localhost:5000`.
