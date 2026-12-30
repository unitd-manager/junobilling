# POS test execution record

## Result

11 automated tests passed, 0 failed. The tests use manually entered sample records and an in-memory database adapter through the actual POS HTTP routes.

MySQL connection attempt returned `ETIMEDOUT`. Database persistence, SQL execution, transaction behavior in MySQL, and browser printing and WhatsApp interaction remain unverified.

## Sample records

| Record | Value |
|---|---|
| Customer | Ravi Kumar, 9000000001 |
| Staff | Meena |
| Appointment | Scheduled for Ravi with Meena |
| Haircut | ₹300, GST 18%, commission 10% |
| Hair Spa | ₹700, GST 18%, commission 10% |
| Shampoo | ₹500, GST 18%, opening stock 10 |
| Haircut Pack | ₹1,200, 5 sessions, GST 0% |
| Membership | 10% discount when enabled in the fixture |

## Observed results

| Case | Actual result | Status |
|---|---|---|
| POS-01 | ₹1,500 subtotal, ₹100 discount, ₹252 GST, ₹1,652 total | Pass |
| POS-02 | Split payment recorded, stock 9, appointment completed, commission ₹93.33 | Pass |
| POS-03 | Invoice detail returned customer, lines and payments | Pass for API, browser actions pending |
| POS-04 | 10% membership produced ₹150 discount, ₹243 GST and ₹1,593 total | Pass |
| POS-05–08 | Five sessions issued, one redeemed, purchase refund blocked until redemption refunded, credit notes recorded | Pass |
| POS-09 | Full refund preserved invoice total and restored stock | Pass |
| POS-10 | Excess stock, discount and short payment blocked | Pass |
| POS-11 | Walk-in card invoice total ₹354 | Pass |
| POS-12 | Net report included paid sale and excluded refunded sale and commission | Pass |
| POS-13 | Insufficient sessions rejected without changing balance | Pass |
| POS-14 | Sequential repeat returned the same invoice without reducing stock twice | Pass |

## Repeat

Run `npm test --prefix server` from the project root. The fixture is recreated for each test. For browser and database acceptance, use the steps in `POS_MANUAL_UAT.md` with a working MySQL database.
