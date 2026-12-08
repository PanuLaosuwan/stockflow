# Verification

`npm run typecheck` and `npm run build` validate the API, frontend and shared contracts.

Team tests: create an isolated `stockflow_team_test` PostgreSQL database; run `PGDATABASE=stockflow_team_test npm run db:deploy -w @stockflow/api`, then `npm run test:team`. The script starts a temporary API on port 3099, seeds its test-only Manager and performs real HTTP requests. It never uses the application dev/production database.

65 assertions/HTTP checks cover user CRUD, minimum-length/Unicode credentials, duplicate usernames, Manager-only changes, unassigned Manager denial, event team management by another Manager, foreign-event point rejection, many-to-many points, Head Bar restrictions, Assistant without assigned points, cross-event roles, membership removal, session revocation and last-Manager protection.

The initial empty migration is retained as an applied baseline. `202611050002_team_tables` creates the new schema. No old inventory schema has been restored.

Browser verification includes login, DataGrid, add/edit fields, deletion confirmation and responsive dialogs. `test:stack` checks frontend → API → PostgreSQL through the development proxy; pass http://127.0.0.1:8080 to check the production stack.

Event-details extension: 87 assertions/HTTP checks pass, including date-only round trips, inclusive day count, same-day/leap-year/year-boundary helpers, invalid/reversed dates, rejection of client-supplied dayCount, metadata edits and list/team responses. Schema change is additive; existing records and memberships remain intact.

DatePicker browser verification used the actual EventForm in an isolated local preview (no account credentials or application data changed): April 2027 renders in Gregorian year, end dates before April 13 are disabled, selecting April 16 changes the inclusive duration from 3 to 4 days. Typecheck and production build pass.
