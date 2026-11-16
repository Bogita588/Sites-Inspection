# Email notifications (Mailgun)

Date: 2026-11-16 · Status: accepted

## Decision
Every in-app notification is also emailed, unless the person has switched that category off (My account, default on). One email per event, sent straight away; no digests.

- **The queue is a table.** `notification_deliveries` holds one row per notification to be emailed (unique on `notification_id`), written in the same transaction as the notification. A failed or slow send can never undo or block the change that caused it.
- **Deviation from Rule 12 (pg-boss).** A small in-process worker (every 5 s, `FOR UPDATE SKIP LOCKED`, 5-minute lease) reads the table. It is safe to run on several instances and needs no new dependency or schema. If other jobs (reports, reminders) arrive, this table's logic moves behind the queue abstraction then.
- **Retries:** after 1 min, 5 min, 30 min, 2 h, 12 h; then `failed`. Mailgun 400/404/413/422 are permanent and not retried. 401/403/429/5xx and network errors are retried (a wrong key can be put right).
- **Log-only mode.** If the three `MAILGUN_*` settings are absent (dev, test), rows are marked `skipped` with the reason, never `sent`. Setting some but not all is a startup error.
- **Words are built at send time** from the notification row, so wording fixes apply to unsent mail. The recipient's role on the project at send time chooses the link (Progress for contractor, CoW, PM; Site inspection otherwise). People who have left the project or been disabled are skipped.
- **Links** use `APP_BASE_URL`, else the first `CORS_ORIGINS`.
- **Preferences** (`notification_preferences`, no row = on) are the person's own settings and are not audited.
- The API key is read from the environment only and never appears in logs or stored errors.
