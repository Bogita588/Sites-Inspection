# Guest pages for the outside parties

Date: 2026-12-01 · Status: accepted

## Decision
The contractor, the client, the beneficiary and the clerk of works work through a **guest page** per inspection and person, with no account. PLENG staff (project manager, consultants, Project Lead, ICT administrator) use the app.

- **One link, one person, one inspection.** The project manager makes a page for a named contact on the project. The link is shown once; only its SHA-256 hash is stored (`guest_pages`). Making a new page for the same person withdraws the old one. A page works for 60 days and the project manager can extend it by 60 days or withdraw it.
- **Reading needs nothing; acting needs a code.** Anyone with the link can read what their side may see and download the inspection PDF. To act (mark done, reply, suggest, add files, verify) the person asks for a six-digit code emailed to the address on their account (10 minutes, five tries, three codes an hour), which gives a one-hour pass sent in the `x-link-pass` header. The helpers are shared with the older per-instruction email links.
- **The same rules as the app.** A guest acts as the project member they are, through the same service functions (`transitionInstruction`, `addInstructionResponse`, `createSuggestion`, `registerAttachment`), so permissions, visibility, notifications and audit are the app's own. The audit entry records the channel as `guest_page`.
- **What each audience may do.** Contractor: report an instruction done, add files, reply or ask a question, suggest. Clerk of works: add a photo and verify or send back work reported done (the app's own evidence rule applies), suggest. Client and beneficiary: suggest and add files to their own suggestion until it is decided. A guest suggestion is PLENG-only (`internal`) until the project manager decides it.
- **Rate limits are counted per page**, not per visitor address: behind the web app every guest arrives from the same address.
- **Schema.** `guest_pages`, `guest_page_codes`, and `suggestions.submitted_via_page_id`. The audience check allows `contractor`, `client`, `beneficiary`, `clerk` (migrations 0050 and 0051).
- **Local development only.** With no mail service, `NODE_ENV=development` shows the code on screen. Never in production or tests. Production needs Mailgun configured and email switched on in Settings, or nobody can act on a page.

## Not done
Photos on the contractor's "mark done" are optional. A "via guest page" badge on the project manager's side, and emailing the link from the app, are not built (the project manager copies the link).
