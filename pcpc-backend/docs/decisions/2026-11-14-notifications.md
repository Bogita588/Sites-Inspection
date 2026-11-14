# In-app notifications (and the plan for email)

| | |
|---|---|
| **Date** | 14 November 2026 |
| **Status** | Decided by the product owner (design approved). Drop 7 builds the in-app part. |

## Decision
- A `notifications` table is each person's inbox. One row per person per event.
- `notifyInstruction(tx, notice)` is called **inside the transaction of the change**, exactly like `recordAudit`. If the change rolls back, so do the messages. There is no event-bus class: a direct call keeps it simple and atomic.
- Who is told what lives in one config file (`notifications.rules.ts`). The person who acted is never told about their own action; a draft is never announced; each person gets one message per event even when two rules name them; only people still on the project are told, and only they can read them.
- Reads are always scoped to the signed-in user (`/me/notifications`). The bell polls every 60 seconds.

## Deviation from Engineering Rule 8 and Rule 12
Rule 8 suggested an in-process domain event bus and Rule 12 suggested pg-boss for background jobs. For in-app messages neither is needed. For **email (Drop 8)** the plan is a `notification_deliveries` table used as the queue (retry with backoff, then marked failed), sent through Mailgun's HTTPS API using `fetch` (no new package; the server's outbound SMTP is often blocked). pg-boss is deferred until there is a second kind of background job. Record a follow-up ADR in Drop 8.
