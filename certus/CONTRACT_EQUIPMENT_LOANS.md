# Master contract equipment-loan API contract

Portal base path: `/api/master/companies/{companyId}/contracts/{contractId}/equipment-loans`.
Every route requires the existing Master bearer session; all reads/writes are company-scoped and contract-bound.

- `GET` list: returns `items[]`; each item includes the recorded delivery facts and append-only `events[]` in newest-first order.
- `POST` create delivery record, JSON: `{ item_description, asset_identifier?, serial_number?, condition_on_delivery, delivered_at: "YYYY-MM-DD", expected_return_at: "YYYY-MM-DD", notes?, audit_note }`. `condition_on_delivery` is `new|good|fair|damaged|unknown`; `audit_note` is mandatory, 8–500 characters. Success `201 {item,note}`.
- `POST /{loanId}/return` JSON: `{ returned_at: "YYYY-MM-DD", return_condition, notes?, audit_note }`; the same condition set and audit-note requirements apply. Success `201 {item,note}`; duplicate/invalid transitions are rejected.

These are factual inventory records and an operational return ledger only. They do not create or amend legal text, approve a document, establish contract effectiveness, record consent or signatures, send email/OTP, issue payment, or change a contract's validity state. Use only actual facts; keep draft/legal approval/signature workflows separate.
