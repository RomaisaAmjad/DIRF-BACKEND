Module 4 → Module 6 Handoff Notes (Phase 3 Groundwork)

Purpose: Phase 3 will combine pairs of Phase 2 modules into new dashboard-style modules — Module 6 is expected to consume alert data from Module 4. This note exists so whoever builds Module 6 doesn't have to reverse-engineer Module 4's API from scratch.

1. What Module 6 can call
Method	Endpoint	Returns
GET	/api/alerts?userId=<id>	All alerts for a user, newest first
GET	/api/alerts/unread?userId=<id>	Only unread alerts
GET	/api/alerts/stats?userId=<id>	Counts: total, critical, high, unread
PATCH	/api/alerts/:alertId/read	Marks a specific alert as read

All responses are wrapped as { success: true, data: ... } on success, or { success: false, error: "..." } on failure.

2. Field reference
Field	Meaning
decision	DENY or BORDERLINE — the original Module 2 outcome that triggered this alert. (Routine ALLOW never creates an alert, so it never appears here.)
severity	CRITICAL (from DENY) or HIGH (from BORDERLINE) — use this for coloring/sorting, not decision directly.
message	Human-readable description of the event.
is_read	Whether the user has acknowledged this alert.
created_at	When the alert was generated.
user_id	The identity subject the alert belongs to.
3. Ideas for what Module 6 might show

These are just starting ideas, not requirements — Module 6's owner should decide the actual design:

A severity breakdown (e.g. a small donut or bar: how many CRITICAL vs. HIGH alerts) using /api/alerts/stats.
A trend over time — alert counts per day/week — would need a small new endpoint grouping by date, since the current API doesn't do this yet.
An unread badge or count in a main navigation area, reusable across pages, backed by /api/alerts/unread.
4. Known limitations to be aware of
There is currently no real logged-in user wired into the alert UI — a fixed test userId is used as a placeholder until authentication is connected. Module 6 will likely need the same placeholder until then.
/api/alerts/stats returns counts for one user only; there's no cross-user/admin-level aggregation yet.
No pagination yet on /api/alerts — fine for now with low alert volume, but worth revisiting if this grows.