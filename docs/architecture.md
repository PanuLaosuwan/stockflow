# Users, events and teams

System roles: MANAGER and HEAD. Only Manager creates, edits or deletes users and manages Event metadata, points and team assignments. Manager can manage any Event's team but has no operational access unless they are a member. System-role privileges never bypass event membership.

Each Event has Bar/Stock points and Membership records. Membership links one global user to one event role (Head Stock, Head Bar or Assistant); Assignment is a many-to-many join to points. A person can have different roles in different events. Head Stock accesses assigned Bar/Stock points; Head Bar accesses only assigned Bars. Assistant accesses all points in their Event even with no assignments. Membership/point scope is queried on every request. Event deletion retains global users; user deletion removes sessions and memberships.

Username/password accept any characters with a minimum of four Unicode code points, with no password-complexity or ASCII-only rule. Usernames must be unique. Passwords are salted scrypt hashes. Sessions use random opaque tokens, hashed in the database, with HttpOnly/SameSite cookies. Non-GET API requests require the same-origin X-Stockflow header; no cross-origin API access is enabled. Role/password changes revoke sessions. The last Manager cannot be removed or demoted.

Frontend: MUI + Emotion + Community DataGrid. Two primary tabs (Event and Users). User create/edit uses Dialog forms; deletes use explicit confirmation dialogs. Each Event team page contains points and members together. The operational workspace currently displays permitted points only: no stock or inventory functionality is included in this phase.

API: `/auth/login`, `/auth/logout`, `/auth/me`; `/users`; `/events`; `/events/:id/team`; `/events/:id/points`; `/events/:id/members`; `/events/:id/workspace`. Health/readiness endpoints remain public.

Event metadata includes venue, startDate and endDate (PostgreSQL DATE, API YYYY-MM-DD). dayCount is derived on every read/write response, inclusive of both endpoints, and is never accepted as client-supplied data. Event create/edit requires venue and a valid non-reversed date range. Existing events retain NULL dates until edited; no dates are fabricated during migration. UI uses MUI DatePicker with AdapterDayjs, Thai calendar labels, DD/MM/YYYY Gregorian years, an end-date minimum matching the start date, and a read-only live duration.
