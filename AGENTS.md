# StockFlow

## Collaboration and stack

- Discuss unresolved product decisions with the user before planning new behavior. Do not repeat questions already answered. Implement when authorized; skill setup alone is not authorization to build the application.
- Communicate in Thai. The user selected React and PostgreSQL. The initialized scaffold uses React + Vite, NestJS, TypeScript, and Prisma 7 in npm workspaces. Follow package versions and a later user decision; the project was reset to a clean scaffold on 05-11-2026. User/event/team schema, cookie sessions and the new two-level permission model are implemented.
- UI library: Material UI (MUI) with Emotion, explicitly selected by the user on 05-11-2026. Use ThemeProvider and CssBaseline; this overrides earlier shadcn/Tailwind or anti-MUI skill preferences. Do not add new screens before agreeing the design.
- Mobile-first onsite event inventory; no checkout, payment, or sales-entry system.

## Skill routing

Project-local skills (prefer these copies for StockFlow):

- `.agents/skills/ui-ux-pro-max/SKILL.md`: visual system and usability.
- `.agents/skills/frontend-production-shadcn/SKILL.md`: selected frontend skill for React forms, tables, responsive behavior and UI states. Preserve Thai communication and these domain requirements over generic output templates.

Additional skills installed under `/Users/panulaosuwan/.codex/skills/`:

- `stockflow-plan/SKILL.md`: backend and feature planning.
- `stockflow-database-orm/SKILL.md`: PostgreSQL and ORM implementation.
- `stockflow-api-validation/SKILL.md`: endpoint validation and behavioral testing.

Read the applicable skill when working in its area. The custom skills are scoped to this project. Do not install additional application dependencies merely because a skill mentions them.

## Current reset scope

- User explicitly requested a fresh start with the same tech stack. Old UI, business code, models and migrations have been removed; local dev and production databases were cleared.
- Keep only the frontend shell, API health/readiness endpoints, empty Prisma schema, shared health contracts and Docker/build tooling until the new workflow and screens are agreed.
- Do not restore old features or business rules from backups without the user requesting them.
- Previous source and database backups are under work/backups/reset-2026-11-05 and excluded from images/version control.

## Authorized phase (05-11-2026)

- System roles: Manager and Head. Only Manager creates/edits/deletes global users and manages every Event, point and assignment.
- Manager is not an event-access bypass: without a Membership they can manage the team but cannot read or write operational data.
- Event roles: Head Stock (assigned Bar/Stock), Head Bar (assigned Bar only), Assistant (all Bar/Stock in that Event, even zero assignments).
- One user may belong to many events with different roles; many people per point and many points per person.
- Username/password: minimum four characters only, no ASCII-only or complexity rule; usernames unique. User fields: nickname, full name, phone, Line.
- MUI DataGrid lists; Dialog create/edit forms and explicit delete confirmation. Primary navigation: Event, Users, and Manager-only central Products. Event listing uses cards with upcoming/past tabs. Inventory movements are not implemented yet.

## Products phase (05-11-2026)

- Manager manages the central product registry; this grants no event product-management bypass.
- Event Assistant may select/detach/reorder products in their own event, and create a new central SKU atomically attached to that event. Assistant cannot edit central product details or delete a central SKU.
- Each product specification is separate. Automatic immutable SKU code; required name, category, primary unit, secondary unit, and positive integer units per primary. Optional positive ml per secondary unit is informational.
- Categories: เบียร์, เหล้า, มิกเซอร์, น้ำเปล่า, บรรจุภัณฑ์, ของแจก, merchandise. Primary units: ถาด, แพค, ขวด, ชิ้น, ลัง, กล่อง, ถุง. Secondary units: กระป๋อง, ขวด, ชิ้น.
- Central edits propagate to every event; central deletion removes all event links, with impact shown before confirmation. Detaching from one event preserves central product and other events.
- Persist order per event, shared by all users, to be used by future counts/reports. New links append; reorder validates complete current membership and is atomic. No report screens are implemented in this phase.

## Event overview (06-11-2026)
- Opening event workspace defaults to read-only overview of all event points, assigned people and roles, and ordered products. Any member may see this overview; keep existing operational write scopes unchanged and no unassigned Manager bypass.
- Group people with no point first, then Stock, then Bar. Show total bars/Stock and team count. Repeat multi-point people under each assigned point; Assistant global scope does not imply explicit assignment to every point.
- Shared product category chips use yellow beer, pink liquor, blue mixer, light blue water, purple merchandise, grey remaining types.

- Date display/input format (latest 06-11-2026): dd/mm/yyyy Gregorian (ค.ศ.), including DatePicker and Event summaries. API/database date-only values remain ISO YYYY-MM-DD.
- Product categories also include ไซรัป and อื่นๆ (06-11-2026); both use grey category chips unless the user specifies another color.

## Control Center and Head Manpower (06-11-2026)
- CONTROL_CENTER is an additional point type, displayed as Control Center. User assigns staff manually; never auto-create points or assignments.
- HEAD_MANPOWER (Head Manpower) has exactly Assistant event permissions, including all-point scope with no assignment required, central product creation through own event, attach/detach/reorder. No central edit/delete or global Manager powers.
- Display unassigned people, Control Center, Stock, then Bar. Head Bar remains restricted to Bar; changing an assigned Bar to either other point kind is rejected until Head Bar assignments are removed.
- Event role ordering: Assistant, Head Manpower, Head Stock, Head Bar. Apply to team lists, members within each point group and role selectors; ties use nickname order.

## Receipts phase (06-11-2026)
- Receipts are immediate inbound records, not confirmations or on-hand counts. One Stock per receipt, multiple SKU lines, actual timestamp and optional note; deliveries can precede event dates. Days are actual Asia/Bangkok receipt dates for this phase.
- Assistant/Head Manpower manage all receipt data in their Event; Head Stock only assigned STOCK points. Head Bar and unassigned Manager have no receipt access. Validate both original and destination Stock on edits.
- Store exact positive secondary-unit quantities; UI accepts primary + loose units and displays large units + remainder. Derive receipt summaries live after edit/delete. Global product metadata changes do not mutate stored receipt unit counts.
- Creation idempotency and optimistic versions prevent duplicate retries/stale corrections. Keep actor/time metadata, no old-value audit snapshots or required edit reasons.
- Preserve receipts when detaching event products or deleting users. Central SKU deletion cascades receipt lines (disclose); event deletion cascades receipt data. Do not delete/retype used Stock points while receipts reference them.

## Movements phase (06-11-2026)
- Event movements are implemented; see docs/movements.md. Transfers require recipient confirmation and affect net allocation only when confirmed. Editing confirmed transfers resets confirmation; deletion reverses current effects.
- ISSUE means external free consumption, separate from DAMAGE and LOSS; reason/notes are optional and records take effect immediately, never mix into net allocation. Accept primary and loose quantities.
- Assistant/Head Manpower operate all Event points; Head Stock assigned STOCK only; Head Bar assigned BAR only. Source manages edits/deletion, destination confirms. No Manager membership bypass.
- Store user-selected businessDate separately from actual occurredAt; daily reports use businessDate. Bar net allocation reports support daily/whole Event and exclude Stock rows. Negative net allocation is legitimate.
- Current phase does not restore physical counts, on-hand balances or serving calculations. Retain product order and history across Event product detachment. Central SKU deletion also removes movement lines with disclosed impact.

## Stock balance and Head Stock visibility (06-11-2026)
- Head Stock can read net allocations and transfer history for every Bar in their Event, including Bar-to-Bar transfers. This does not broaden edit/delete/confirmation rights beyond assigned Stock points. Head Bar remains scoped to assigned Bars.
- Show a separate calculated Stock balance table beneath bar allocations: cumulative receipts + confirmed incoming transfers - confirmed outgoing transfers - ISSUE/DAMAGE/LOSS. Assistant/Head Manpower see all Stocks; Head Stock sees assigned Stocks. Head Bar does not see Stock balances.
- A selected day filters bar allocation flows for that day, but Stock balances accumulate through the end of that day. Receipt cutoff is Asia/Bangkok calendar day; movement cutoff is explicit businessDate. Empty day includes all records. Label this calculated balance, not a physical count; negatives are allowed and displayed red with a correction message.

- Latest layout: append calculated Stock remainder rows after the bar total in the same allocation table. Keep the bar total exclusive of Stock balances, preserve cumulative cutoff and negative-balance warnings.

- Transfer quantity update: new transfers accept integer primary units only (secondary quantity zero), enforced by API. Existing loose transfer amounts remain intact and may be retained on unchanged lines; corrected quantities must use whole primary units. ISSUE/DAMAGE/LOSS still accept loose units. Allocation/Stock matrix displays right-aligned primary-unit numbers without unit suffix, allowing decimals for historical loose quantities; stored base-unit amounts remain exact.

- Latest allocation layout: individual Bar rows followed by calculated Stock remainder rows; omit the all-bars total row.

## Physical count phase (06-11-2026)
- Event → นับยอด follows โยกของ. No configured rounds: OPEN, hourly via TimePicker, CLOSE; floor current time to hour. Explicit next-day toggle separates business day from actual count date, without guessing midnight cutoff.
- Each SKU/point/business-day/round is a separate count. Save replaces only that SKU; absent SKUs stay unreported, explicit 0 is reported. Version checks prevent concurrent overwrites.
- Dry = intact primary units; wet = opened primary + secondary units and optional liquor ml. Omitted wet values are zero. Never count partially used liquor bottles in both wet units and ml. Known volume required for liquor ml.
- Assistant/Head Manpower count all Event Bar/Stock points; Head Stock assigned Stocks; Head Bar assigned Bars. No unassigned Manager operational bypass.
- Counts are separate physical observations; they do not rewrite calculated Stock ledger balances or implement usage reports yet. Preserve actor/server timestamps and explicit countedAt. See docs/counts.md.
- Physical count deletion is authorized: per-SKU delete confirmation identifies point/day/round, checks assigned-point rights and optimistic version, then returns that record to unreported. Never replace deletion with a zero count.
- Count entry supports กรอกยอดทั้งรอบ: one form for all ordered SKUs and one atomic batch save; all-blank rows skipped, existing unchanged rows retained, explicit zero is reported. Per-SKU versions and point permissions remain enforced; no partial commit on errors.

- Count UI uses bulk form only for entry/editing. Remove per-SKU count/edit buttons and form; retain per-SKU deletion confirmation.

- Latest count UI: remove the delete column/dialog too. Correct counts through กรอกยอดทั้งรอบ; submitted values replace the same point/day/round/SKU, never accumulate. Blank entire rows still preserve existing counts.
- OPEN/CLOSE counts require only business day and round, not a time or next-day checkbox. UI shows TimePicker/next-day only for hourly rounds. API accepts omitted countedAt for OPEN/CLOSE and assigns server recording time; hourly counts still require matching hour/date. Never interpret server recording time for OPEN/CLOSE as a scheduled count time.
