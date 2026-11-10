# Administration, accounts and documents

## Where things are

| Screen | Path | Needs |
|---|---|---|
| Administration hub | `/administration` | any platform role (ICT administrator) |
| People: invite, reset password, disable/enable | `/administration/users` | `user:view` (view), `user:manage` (act) |
| Organisations | `/administration/organisations` | `user:view`, `user:manage` |
| New project | button on `/projects` | `project:create` |
| Add organisation / person to a project, end membership | `/projects/:id/team` | `project:manage_members` (end); platform `user:view` as well (add) |
| My account, change password | `/account` | everyone |
| Documents | `/projects/:id/documents` | `document:view`; add `document:upload`; approve/reject `document:manage` |

## Rules worth knowing

* **Only an administrator can pick people and organisations.** The server lets a project manager
  manage members on their project but refuses to list all users and organisations (403), so
  "Add person" and "Add organisation" are shown only with a platform-wide `user:view`
  (`hasSystemPermission`). Project managers can still end memberships. Change this on the backend
  first if PLENG wants project managers to add people.
* **Invitation and reset links are shown once.** The backend returns the token a single time, and
  PCPC sends no email yet, so the administrator copies the link and sends it. Links are built in
  the browser from the address in use. An expired invitation cannot be re-sent (no endpoint): create
  the person again.
* **Changing a password signs the person out everywhere**, this device included. The account page
  signs out, does a full page load to `/login?passwordChanged=1`, and the sign-in page explains why.
* **A disabled or invited person cannot be disabled or reset** (the server refuses). The screens
  only offer the actions that apply to each status.
* **Documents:** the approved revision is the one in force. A new revision does not replace it
  until approved. A revision cannot be approved without its file. Uploads accept PDF, Word, Excel,
  text and images up to 25 MB. **CAD files (.dwg) are not accepted: export drawings to PDF.**
  Files are private; each Download asks the server for a short-lived link.
* **Dialogs** (`components/ui/Modal.tsx`) are bottom sheets on phones. They close with Escape or
  the close button, never by tapping the dim background (so a long form is not lost), and keep
  keyboard focus inside.
* **Forms stay open when a save fails**, with everything typed, and a toast says why
  (`lib/use-save.ts`). A save that only half worked (for example the document saved but the file
  did not upload) says exactly what is missing.

## Not built (decisions for later)

Project editing (no backend endpoint), resending invitations, email delivery, audit log viewer,
role matrix screen, deleting documents.
