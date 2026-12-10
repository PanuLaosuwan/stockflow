# Inventory movements - 06/11/2026

Event → เคลื่อนไหวสินค้า contains transfer history, external issue/damage/loss history, net bar allocation and separate depletion summary. Filter by explicitly selected business day; an empty day includes the whole Event. Actual occurrence time remains separately recorded in Asia/Bangkok. Display dates as Gregorian DD/MM/YYYY.

## Workflow and permissions

- TRANSFER: source records a pending transfer; destination confirms. Only confirmed lines affect net allocation. Distinct Stock/Bar points in the same Event are required. Control Center is not an inventory point.
- ISSUE means free goods given to someone outside the system, not a transfer. DAMAGE and LOSS are separate kinds. Reason/notes are optional for all movement kinds. They have no destination and become effective immediately.
- Assistant and Head Manpower operate across the Event, even without point assignments. Head Stock operates assigned Stock points; Head Bar operates assigned Bar points. Source permission controls create/edit/delete; destination permission controls confirmation. Manager has no operational bypass without membership.
- Forms accept multiple SKUs with primary quantities and loose secondary quantities. Store positive integer secondary-unit totals; stale pack factors are rejected. No stock-sufficiency rejection.
- Editing a confirmed transfer returns it to pending, removes its previous allocation effect, clears confirmation and requires confirmation again. Deletion removes its current effect. Version checks reject stale mutations; create and confirmation retries cannot apply quantities twice.

## Reporting and persistence

- Net allocation = confirmed incoming minus outgoing/returns, including inter-bar transfers. Rows are Bars, columns are individual SKUs in Event order; no Stock row. Negative allocation is valid. Clicking a quantity opens its confirmed transfer history.
- ISSUE/DAMAGE/LOSS are summarized separately by point and SKU and do not reduce net allocation. These screens do not implement physical counts, remaining balances or serving estimates.
- Reports derive from current records in a repeatable-read transaction. Writes are atomic and use the shared inventory advisory lock. Quantity corrections update reports immediately; there are no old-value audit snapshots.
- History retains actual/business timestamps, creator/editor and confirmation actors. User deletion nulls actor references. Event deletion cascades owned movements but retains global products. Product detachment preserves historical lines; central SKU deletion removes its lines with impact disclosed. Empty pending transfers cannot be confirmed.
- Used points cannot be deleted or retyped while movement history references them.

## API

Cookie authentication; X-Stockflow: 1 on mutations. Base: `/api/v1/events/:eventId/movements`.

- GET `?day=YYYY-MM-DD`: scoped history, points/products, managed point IDs, allocations and depletion summary.
- POST: `{requestId, kind, sourceId, destinationId, businessDate, occurredAt, reason, lines:[{productId, primaryQuantity, secondaryQuantity, unitsPerPrimary}]}`.
- PUT `/:id`: same data without requestId, plus version. Kind cannot change.
- POST `/:id/confirm`: `{version}`.
- DELETE `/:id`: `{version}`.

## Validation

350 HTTP/invariant checks pass in the isolated test database, including concurrent confirmation retries, daily/whole-event transfers and returns, inter-bar movement, negative allocation, separate depletion, edits/deletion, stale versions, role/event boundaries and cascades. Typecheck and API/web builds pass. Browser verification created and confirmed 10 trays + 5 cans, then recorded an external issue of 2 cans: allocation remained 125 units and separate issue summary showed 2. Mobile viewport 375px had no document overflow. Dev and local production frontend → API → PostgreSQL checks pass.

Pre-migration database backups: `work/backups/movements-2026-11-06/`. Test fixtures use a separate database and are removed after verification.

## Stock balance and visibility update

Head Stock reads every Bar's allocation and transfer history, including inter-bar transfers, while write/confirmation permissions remain scoped to assigned Stock points. Head Bar's scope is unchanged. The API adds `viewAllBars` and `stockBalances`; stock rows include historical detached SKUs.

The allocation screen now includes a separate **ยอดคงเหลือ Stock (คำนวณ)** table. Assistant/Head Manpower see all Stocks; Head Stock sees assigned Stocks; Head Bar receives no Stock balances. Compute cumulative receipts + confirmed transfers in - confirmed transfers out - issue/damage/loss. With a day filter, accumulate through the selected day (receipt timestamps use Bangkok midnight cutoff, movements use businessDate); bar allocations remain daily flows. Do not label this as a physical count. Negative balances are allowed and displayed in red with text.

Updated integration suite: 382 checks pass, including cross-day carryover, a future receipt excluded by the cutoff, pending transfers excluded, returns, Stock losses, all-Bar visibility for Head Stock, denied Bar transfer mutations and no Stock balances for Head Bar.

- Latest layout: append calculated Stock remainder rows after the bar total in the same allocation table. Keep the bar total exclusive of Stock balances, preserve cumulative cutoff and negative-balance warnings.

- Transfer quantity update: new transfers accept integer primary units only (secondary quantity zero), enforced by API. Existing loose transfer amounts remain intact and may be retained on unchanged lines; corrected quantities must use whole primary units. ISSUE/DAMAGE/LOSS still accept loose units. Allocation/Stock matrix displays right-aligned primary-unit numbers without unit suffix, allowing decimals for historical loose quantities; stored base-unit amounts remain exact.

## Head Bar transfer destinations (10/12/2026)

Head Bar may create or edit transfers only from an assigned Bar to another Bar with the same non-null primaryStockId. Bars without a linked Stock cannot send transfers as Head Bar; Stock destinations and cross-group Bars are rejected by the API. The destination selector applies the same restriction and clears an incompatible destination when the source changes. Head Stock, Assistant and Head Manpower retain their existing destination scope, including cross-group transfers. Existing history, source deletion rights and recipient confirmation rights are unchanged. GET returns `sameStockBarsOnly` for the form.

## Available stock, received SKUs and matrix orientation (10/12/2026)

- All roles must have enough stock to create/edit/confirm a transfer. The shared inventory transaction lock serializes checks and writes. No schema change is required.
- Per point/SKU, use the latest physical observation by business day and round (08:00 through 07:00; OPEN first, CLOSE last), latest correction breaks ties. Start with dry + wet units + wet ml / known bottle volume. Hourly cutoff follows business-day round time; OPEN/CLOSE use the recorded count time. Without a count, start at zero and include all ledger flows.
- Add receipts after that observation and confirmed incoming transfers, subtract confirmed outgoing transfers and ISSUE/DAMAGE/LOSS after it. Transfers take effect at the later of their occurrence and confirmation timestamps so late confirmations cannot disappear behind a count. Missing bottle volume with wet ml blocks a transfer instead of guessing.
- Every pending outgoing transfer reserves its quantity, regardless of count age; pending incoming transfers provide no stock. Edits exclude the old movement from the check before reserving the replacement. Confirmation excludes its own reservation, rechecks availability, then converts it into a confirmed effect once. Deletion releases the reservation. Idempotent retries do not reserve twice. Existing negative historical balances remain visible; receipt/count corrections are still permitted, but subsequent transfers must pass the live check.
- `receivedProductIds` records positive receipt / confirmed transfer-in history per permitted point, independent of remaining balance or report date. A known SKU at zero remains visible. An SKU never received is hidden in the point's movement selector and count form; matrices omit columns with no received SKU in scope and leave individual never-received cells blank. Group totals exclude those blank point/SKU pairs. Central/event product lists remain complete. Receipt entry still permits first delivery.
- Allocation, count summary, daily usage and total usage tables have a toolbar axis toggle. Flipping changes presentation only, preserves values and point/product order, keeps Stock color and bold group totals, and works with refresh/export. Shared DataGrid height is now 760px compact / 960px normal (double the previous size).

## Optional secondary units (11/12/2026)

A product may omit `secondaryUnit` (or send null/empty string); it is stored as an empty string with `unitsPerPrimary: 1`. Deploy migration `202612110001_optional_secondary_unit` before the new API; it expands the existing database check constraint and enforces factor 1 for primary-only products, without rewriting existing records. A supplied secondary unit still requires a positive integer conversion factor. Primary-only products reject nonzero secondary quantities in receipts, movements and physical counts. UI hides loose-unit inputs and conversion captions, displays primary quantities only, and retains separate dry/wet primary counts. Optional ml describes one primary unit when no secondary unit exists. Existing products keep their current units until explicitly edited; the existing central-edit impact warning still applies to historical interpretation.
