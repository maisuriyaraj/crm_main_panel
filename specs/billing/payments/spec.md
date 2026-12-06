# Payments
**SRS section:** 7.5 · **Requirement IDs:** BI-P1, BI-P2, BI-P3, BI-P4, BI-P5, BI-P6 · **Priority:** Must 3, Should 2, Could 1 · **Feature flag:** billing_enabled
**Project:** crm_main_panel (Tenant Panel UI) · **Other side:** [crm_backend](../../../../crm_backend/specs/billing/payments/spec.md)
**Overall status in this project:** ⚠️ (3 of 6 requirements implemented; BI-P4 to BI-P6 not evaluated this round)

## Summary
Recording payments, automatic status, gateways and reminders. Used by Accountant, Tenant Admin.

Recording a payment, the status badges and the payment history are built (BI-P1, BI-P2,
BI-P3). All of it arrived with SRS 7.3's invoice screens rather than as this feature,
which is why this spec said "nothing is built" when in fact the payment dialog, the badge
and the payments card were all already on the invoice detail page. Gateways, reminders and
late fees (BI-P4 to BI-P6) remain unbuilt and were not looked at this round.

## Implementation status
Source: [OrbitOps SRS](../../../../docs/requirements/orbitops-srs.md). A requirement is fully done only when every project's spec shows ✅ or ➖; see the [coverage matrix](../../../../docs/requirements/coverage-matrix.md).

| Req ID | Requirement | Priority | Status | Evidence | Missing or unclear |
|---|---|---|---|---|---|
| BI-P1 | Record payment: amount (full or partial), date, method (Cash, Cheque, Bank transfer, Online/UPI, Card), reference, notes. | Must | ✅ | [invoice-payment-dialog.tsx](../../../components/billing/invoice-payment-dialog.tsx), opened from the "Record a payment" button on [the invoice detail page](../../../app/[orgnization]/settings/billing-invoices/[invoiceId]/page.tsx), submitted through `reqToRecordInvoicePayment` in [invoicesSlice.ts](../../../lib/store/slices/invoicesSlice.ts). All five fields collected: amount, date, method, reference, note. Built with 7.3; nothing added this round. | Nothing. The method dropdown reads `PAYMENT_METHODS` in [types.ts](../../../lib/invoices/types.ts) — seven values matching the backend enum exactly, covering the SRS's five by splitting "Online/UPI" into UPI and Online and adding "Something else". The dialog pre-fills the full balance, refuses an overpayment and a future date client-side (the API refuses both again), and warns that a payment cannot be reversed. |
| BI-P2 | Status updates automatically: partial → Partial, full → Paid, past due date with balance → Overdue (checked daily). | Must | ✅ | Statuses are decided by the API, not here; this project displays them. [invoice-status-badge.tsx](../../../components/billing/invoice-status-badge.tsx) words and colours every state in one place, including the derived "Partly paid". The [list](../../../app/[orgnization]/settings/billing-invoices/page.tsx) passes the server's display status, so a part-paid row badges as Partly paid, and shows `PartlyPaidNote` beside the total. **Fixed this round:** the detail page passes the *stored* status, so a part-paid invoice badged "Sent" or "Overdue" with nothing saying money had arrived — `PartlyPaidNote` is now rendered under its heading too. | Nothing. The detail badge still shows the stored status on purpose rather than the overlay: the API's `GET /:id` returns the stored status only, and what the lifecycle actually permits is driven by it. The paid/owed split beside it is what the overlay would have said. |
| BI-P3 | Payment history timeline per invoice. | Must | ✅ | The "Payments" card on [the invoice detail page](../../../app/[orgnization]/settings/billing-invoices/[invoiceId]/page.tsx): one entry per receipt, newest first, each showing amount, method, date, reference, note and who recorded it, a reversed receipt marked as such, and a paid-so-far / still-owed split under the list. Two empty states, one for an invoice not yet sent and one for a sent invoice nobody has paid. Built with 7.3; nothing added this round. | Nothing. Fed by the `payments` array already embedded in `GET /:id`, **not** by the new `GET /:id/payments` route added backend-side this round: the detail screen holds the same list already, so calling the new route would be a second request for data in hand. That route is there for any screen that wants the history without the whole invoice. |
| BI-P4 | Online payment links via Razorpay, Stripe or PayPal; successful payments recorded automatically through webhooks. | Should | ❌ | — | Not evaluated this round; status carried forward. (The old note here claimed no billing UI exists at all, which is false — see BI-P1 to BI-P3 above. Nothing for this requirement specifically was found.) |
| BI-P5 | Automatic reminders on a schedule (e.g. 3 days before due, on due date, 7 days after) by email and SMS. | Should | ❌ | — | Not evaluated this round; status carried forward. (The old note here claimed no billing UI exists at all, which is false — see BI-P1 to BI-P3 above. Nothing for this requirement specifically was found.) |
| BI-P6 | Late fees calculated automatically on overdue invoices per tenant rules. | Could | ❌ | — | Not evaluated this round; status carried forward. (The old note here claimed no billing UI exists at all, which is false — see BI-P1 to BI-P3 above. Nothing for this requirement specifically was found.) |

## Out-of-SRS behaviour
- **A payment cannot be reversed from the UI**, because no API route reverses one. The
  dialog says so before anything is saved, and the payments card repeats it, since getting
  an amount wrong currently has no undo anywhere in the product.
- **Reversed receipts are shown** in the history, marked "reversed", rather than hidden —
  the history is the point. Nothing in this project can create one yet.
- The dialog refuses an overpayment client-side and explains why (OrbitOps holds no credit
  for a client), matching the API rather than letting the request fail.

## Not evaluated this round
BI-P4 (gateways and payment links), BI-P5 (automatic reminders) and BI-P6 (late fees) were
outside the ask of the round that confirmed BI-P1 to BI-P3. Their ❌ above is the earlier
assessment carried forward unchanged, not a fresh finding. The detail page already tells
the user plainly that no gateway exists, driven by `paymentGatewayAvailable`.

## Tests
**None.** The round that fixed BI-P2's detail-page gap ran no tests, wrote none, and
**opened nothing in a browser**, by instruction. Untested:
- the method dropdown matching the backend enum exactly (both read and compared by hand —
  same seven values — but never round-tripped through a real request);
- the payment history card rendering with many payments and with none (both empty states
  and the reversed-receipt marker are unexercised);
- the newly added `PartlyPaidNote` on the detail heading, including how it sits under the
  badge row at narrow widths.
