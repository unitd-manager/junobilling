# Juno POS manual acceptance record

Use a separate demonstration database. Import the CRM schema and then `server/pos_schema.sql` once. Start the CRM and sign in as an admin. Record actual results and Pass/Fail after each case. No real payment is collected by this application.

## Test data to create

Create client **Ravi Kumar**, phone **9000000001**, and staff **Meena** in the CRM. Create a scheduled appointment for Ravi with Meena. In POS Billing → Catalog create:

| Name | Type | Price | GST % | Commission % | Stock / sessions |
|---|---|---:|---:|---:|---|
| Haircut | service | 300 | 18 | 10 | — |
| Hair Spa | service | 700 | 18 | 10 | — |
| Shampoo | product | 500 | 18 | 0 | stock 10 |
| Haircut Pack | package | 1200 | 0 | 0 | Haircut, 5 sessions |

For membership testing create a plan with 10% discount and an active membership for Ravi covering today's date. Run the first sale before creating the membership, or cancel the membership until case 03.

## Manual cases

| ID | Steps | Expected result | Actual / status |
|---|---|---|---|
| POS-01 | Select Ravi and his appointment. Add Haircut, Hair Spa and Shampoo, assign Meena to both services. Enter ₹100 additional discount. | Subtotal ₹1,500; discount ₹100; taxable ₹1,400; GST ₹252; total ₹1,652. | Pending |
| POS-02 | Add split payment UPI ₹1,000 and cash ₹652. Finalize. | Balance ₹0; one paid invoice with a JUNO financial year number; appointment completed; Shampoo stock 9. Meena commission is ₹93.33 after proportional discount. | Pending |
| POS-03 | Open Clients → Ravi → View POS billing history. Open the invoice. Print / Save PDF; open WhatsApp share. | Saved invoice has the same lines, tax, discount and payment breakdown. Print shows receipt only. WhatsApp opens a prefilled message for manual sharing. | Pending |
| POS-04 | Create the active 10% membership. Bill Haircut, Hair Spa and Shampoo for Ravi with no additional discount. | Discount ₹150, taxable ₹1,350, GST ₹243, total ₹1,593. Stock becomes 8 after payment. | Pending |
| POS-05 | Purchase one Haircut Pack for Ravi while membership is active. | Package is excluded from membership discount; total ₹1,200; five Haircut sessions available. | Pending |
| POS-06 | Add Haircut for Ravi and select the package entitlement. Finalize with zero payment. | Total ₹0; sessions decrease to four; invoice appears in history. | Pending |
| POS-07 | Try to refund the package purchase before refunding the redemption. | Refund is rejected because a session was used. | Pending |
| POS-08 | Refund the redemption with a reason, then refund the package purchase. | Separate refund records appear; sessions restored before package is voided. Original invoice amounts remain visible. | Pending |
| POS-09 | Refund the first invoice with a reason after confirming the actual return of funds. | Full refund recorded; Shampoo stock increases by one; invoice remains in history marked refunded. Reports exclude refunded sales and commission. | Pending |
| POS-10 | Try to bill more Shampoo than available; try an excessive discount; try finalizing with payment below total. | Sale is blocked; no new invoice or stock change. | Pending |
| POS-11 | Bill a walk-in with one Haircut, pay by card. | Total ₹354; invoice shows Walk-in and card payment, without a CRM client. | Pending |
| POS-12 | Open Reports as admin. Compare net sales, GST, payment totals and staff commission with paid invoices. | Totals match paid invoices and exclude refunded invoices. | Pending |
| POS-13 | Attempt to redeem more sessions than remain, or use another service's entitlement. | Sale is blocked; entitlement balance is unchanged. | Pending |
| POS-14 | Double-click Finalize or retry the same checkout request after a connection interruption. | Only one invoice is recorded for the same checkout reference. | Pending |

### Execution log

| Tester | Date | Build / database | Cases passed | Failed case IDs / notes |
|---|---|---|---|---|
| | | | | |

### Calculation notes

GST is exclusive and rounded per line after discounts. Membership applies to services and products, excluding packages and redeemed sessions. Additional discount is allocated proportionally across nonredeemed lines. Commission is calculated on each assigned line's discounted value before GST.
