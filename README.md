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

## POS Billing

After importing the CRM schema, select the same database configured by `DB_NAME` and import `server/pos_schema.sql` once using MySQL Workbench or phpMyAdmin. Restart the API and open **POS Billing** in the sidebar.

When upgrading a database that already has the CRM and POS tables, apply `server/pos_order_integration.sql` once before restarting the API. A successful POS checkout now creates a completed CRM order with detailed order items and a linked POS invoice with invoice lines and split payments, in one transaction. Walk-in orders have no client ID.

For an existing database that already has the POS and purchasing tables, apply `server/inventory_procurement_upgrade.sql` once. It adds product inventory fields and stock adjustment history, plus purchase order payment status. New databases receive these fields from `server/pos_schema.sql` and `server/procurement_schema.sql`. The **Inventory** page follows the inventory list, adjust stock and history flow, supports CSV import with a downloadable sample, flags products at or below minimum stock, and records manual stock adjustments with staff and history. Supplier payments can be partial or full. Each payment updates the purchase order balance and its unpaid, partial or paid status.

An admin or manager can create services, products and packages in Catalog. Package definitions link to a service and specify the number of sessions. Staff can select an existing client or walk-in, link a scheduled appointment, assign staff to lines, apply a discount, and record cash, UPI, card or split payments. Active membership discounts are applied automatically. Invoice history is also linked from the client detail page.

GST is configured per catalog item and calculated on the discounted price. Finalization records the sale, stock changes, package sessions, commissions and payment breakdown together. Receipts support browser printing or saving as PDF and a WhatsApp message link. Managers can record a full refund and credit note; the original invoice amounts remain in history. Refund package redemptions before refunding their purchase.

Payments and refunds are records of externally completed transactions. This project does not connect to a payment gateway or send WhatsApp messages automatically. Reports show all-time net totals and commissions.

See [POS_MANUAL_UAT.md](POS_MANUAL_UAT.md) for sample records, expected results and a manual acceptance log.

### Orders and purchasing

The **Orders** section is the customer order module and supports order items, client, employee, dates, status and amounts. POS invoices remain in the POS history. For suppliers, import `server/procurement_schema.sql` into the same CRM database once, then restart the API. **Purchase Orders** lets staff create supplier orders with line quantities, unit costs and GST. **Supplier Payments** records payment method, date, reference and amount, and updates the linked purchase order balance. **Suppliers** lets staff create supplier records.

### Deployment scope

The supplied CRM schema uses one shared database and has no salon or tenant model. This POS implementation follows that data model and is not ready for a shared multi-tenant deployment. GST rates are configurable examples, not a tax compliance determination. Partial refunds, gateway settlement and automated invoice delivery are outside this implementation.
