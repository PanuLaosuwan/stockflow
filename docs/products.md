# Products

Implemented 05-11-2026 using existing React/MUI, NestJS and Prisma/PostgreSQL stack.

- `Product` is the central SKU registry. PostgreSQL sequence generates immutable numeric codes displayed as `SKU-000001`; gaps are allowed and deleted codes are not reused.
- `EventProduct` links one SKU to one Event with persisted `position`. Reads use position order. New products append. Future count/report consumers must use this same order; reports are not implemented yet.
- Manager manages central products, with event impact disclosed before edit/delete. Central edits are live across all linked events. Central deletion cascades links. Event deletion retains global products.
- Event Assistant can select, detach, reorder and create products in their own Event, even without point assignments. Creation of SKU and link is atomic. Assistant cannot edit/delete central products. Manager has no event bypass; they must be an Assistant member to mutate event products.
- Other event members can view their event product list. Unassigned users cannot access it.
- Validation: required trimmed name, enumerated category/units, positive integer pack factor. Optional positive finite ml is informational. Every specification is a separate SKU.
- Event mutations and central edit/delete share a transaction advisory lock. Repeated attachment is idempotent. Reorder requires the complete current SKU set and rejects stale/missing/duplicate IDs with 409. Concurrent valid reorder requests serialize; last valid write wins.

## API

All paths are under `/api/v1`; mutations require existing cookie authentication and `X-Stockflow: 1`.

- `GET/POST /products`: Manager list/create.
- `PUT/DELETE /products/:id`: Manager edit/delete.
- `GET /products/:id/impact`: affected Event names for Manager.
- `GET /events/:eventId/products`: member ordered list.
- `GET /events/:eventId/product-catalog`: Assistant central selection options.
- `POST /events/:eventId/products`: attach `{ productIds }`.
- `POST /events/:eventId/products/new`: create central product and attach.
- `PUT /events/:eventId/products/order`: persist complete ordered `{ productIds }`.
- `DELETE /events/:eventId/products/:productId`: detach only.

## Verification

- TypeScript and frontend/backend production builds passed.
- `npm run test:team`: 132 assertions/HTTP checks on isolated `stockflow_team_test`, including product input validation, auto-code uniqueness, role boundaries, concurrent duplicate attachment, order validation, shared edits, detachment isolation and central deletion cascade.
- Browser tested actual frontend/API on isolated DB: product form, Assistant creation with omitted ml, move-up ordering, central registry visibility and edit impact dialog. Persisted data independently verified, including event deletion retaining central products. Test fixtures cleaned up.
- 375px event-product layout has no page horizontal overflow. Native drag handle is implemented; browser verification covered move buttons rather than drag gestures.
- Dev (5173) and local production (8080) frontend → API → PostgreSQL readiness checks passed after migration.
- Pre-migration backups: `work/backups/products-2026-11-05/` (excluded from images).

## Event overview (06-11-2026)

Event workspace now opens on Overview: all event points and member nickname/full-name/role assignments, then all ordered products. Unassigned people precede Stock and Bar groups; point names use Thai natural numeric sorting. Counts reflect all event points, not only the current user's assignments. Only authenticated members of that event can read this overview; existing mutation permissions and assigned-point scope remain unchanged. Contact details are not included in overview member responses.

Product category chips: beer amber, liquor pink, mixer blue, water light blue, merchandise purple, remaining categories grey. Shared chip used in central grid and event lists. Validation: 137 integration assertions passed; desktop overview and 375px overflow checked in isolated UI environment; both Docker stacks pass frontend/API/PostgreSQL readiness checks.

## Event tabs (06-11-2026)

Workspace has two tabs for all members: ตำแหน่งและทีม (team table only) and รายการสินค้า (compact DataGrid). Assistant controls remain available in the product table: create, select, detach, drag via order cell, and up/down buttons. Other members see read-only rows. Ordering uses global event positions even while filtering/paging; column sorting is disabled to preserve the saved order. Browser verified up/down persistence after tab remount; TypeScript/build passed and both Docker web services updated.

## Additional categories (06-11-2026)

Added ไซรัป and อื่นๆ to the shared product form, API validation and PostgreSQL category constraint via additive allowlist migration. Both use the existing grey fallback category chip. Central Manager creation/edit and event Assistant creation are covered by real database integration checks. Existing categories/data are retained.

## Head Manpower (06-11-2026)

HEAD_MANPOWER shares every Assistant capability, including product catalog access and create/attach/detach/reorder within its own event only. Central editing/deletion remains Manager-only. CONTROL_CENTER is a selectable point type; manual assignment only. Shared frontend role predicate and point label mapping keep team dialogs, workspace controls and overview consistent.
