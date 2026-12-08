# Stock receipts - 06/11/2026

## Confirmed workflow

One delivery round is one receipt with one Stock destination, actual receipt timestamp, one or more product quantities and an optional note. Receipts may precede event start and occur on multiple days; saving is effective immediately without approval. Manager alone does not grant access. Assistant and Head Manpower can read/create/edit/delete across their event's Stocks; Head Stock is limited to assigned Stock points; Head Bar has no receipt access.

UI: Event → รับสินค้าเข้า → ประวัติรับเข้า / สรุปยอดรับ. Stock, actual calendar day and product filters are shared. Empty day means whole event. Date inputs/display use Gregorian DD/MM/YYYY HH:mm and Asia/Bangkok, independently of the computer timezone. History details show creator/creation timestamp and last editor/edit timestamp. Amounts display large units plus loose remainder. Summary drilldown selects a product in history.

## Persistence and corrections

- Receipt references its Event and Stock through a composite FK; only STOCK points are accepted by the API. Lines reference global products, so event product detachment preserves receipt history. New lines must reference an event product; original lines remain editable after detachment.
- Input is primary quantity + loose secondary quantity. Persist the exact integer total in secondary units, e.g. 10 × 12 + 5 = 125. Positive totals only, max 2,147,483,647 per line. Pack factor sent by the form must match current product metadata; stale conversion factors return 409. Display uses the current SKU's units/factor. Editing SKU metadata changes display/conversion interpretation, not the stored received unit count.
- Actual receipt timestamp (`receivedAt`) is distinct from server `createdAt` / `updatedAt`. Daily filters use [00:00, next 00:00) Asia/Bangkok. Summaries are derived from current receipt lines, never balance snapshots; they are **received totals**, not stock-on-hand or physical counts.
- Versioned edit/delete rejects stale corrections (409). Create uses client UUID + payload hash for idempotent retries, with conflict on changed payload. Mutations are atomic and share the project's advisory lock. Reports use a repeatable-read transaction for a consistent list/summary.
- No old-value audit snapshots or edit reasons. User deletion nulls creator/editor references while retaining receipts. Event deletion cascades receipts/lines but preserves central SKUs. Central SKU deletion removes its receipt lines and event links, disclosed in the central delete dialog; empty receipt headers remain visible.
- Used Stock points cannot be deleted or changed to another type until receipts are handled; this prevents accidental history loss. Product impact reporting includes events referenced by historical receipts, including detached products.

## API

Authenticated cookie and X-Stockflow: 1 for all mutations.

- GET `/api/v1/events/:eventId/receipts?stockPointId=…&day=YYYY-MM-DD`: authorized Stock options, current event products, filtered receipt history and per-product total received amounts/round counts.
- POST same base: `{requestId, stockPointId, receivedAt: ISO-with-offset, note, lines:[{productId, primaryQuantity, secondaryQuantity, unitsPerPrimary}]}`.
- PUT `/:id`: same payload without requestId, plus `version`.
- DELETE `/:id`: `{version}`.

## Verified

247 HTTP/invariant checks pass in isolated PostgreSQL test DB: before-event and multiple-day deliveries, Bangkok midnight boundaries, 125-unit pack+loose calculation, updates/removals recomputing totals, validation/rollback, stale versions, concurrent duplicate create retries, Stock/event scoping, Manager no-bypass, Head Bar denial, Head Manpower parity, detachment retaining history, product/event cascades. Four quantity-format checks pass (packs/loose/exact/zero). Browser tests created a two-line receipt (10 trays + 5 cans; 2 cases + 1 bottle), edited the first to 11 trays + 5 cans and observed updated summary; mobile form and page checked at 375px. Fixtures are isolated from user data.

Pre-migration dev/local-production dumps: `work/backups/receipts-2026-11-06/`. No existing business data reset.
