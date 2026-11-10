# Inspection screens (site visits, observations, instructions, defects)

The four screens came from a Google AI Studio prototype and were integrated onto the real API.
This note explains how they fit together, so they stay correct when anyone (a person or an AI tool)
changes them.

## Layers (data flows left to right)

    API  ->  lib/queries.ts  ->  lib/adapters.ts  ->  components/inspection/*View.tsx
    IDs      raw Api* records    names, references    presentational screens
             (types/api.ts)      (types/view.ts)

* **types/api.ts** mirrors what the backend returns: records hold IDs, never names. Do not add a field
  here that the backend does not send.
* **types/view.ts** is what the screens are written against (names, references). Only
  `lib/adapters.ts` may build these from API records.
* **lib/inspection-data.ts** loads the lists and the detail of the one open record, and applies the adapters.
* **components/inspection/*View.tsx** are presentational. They receive data and save handlers as props,
  never call the network, and decide what to show with `canDo(session, permission, projectId)`.
* **app/(app)/projects/[projectId]/<screen>/page.tsx** wires a view to the hooks. A page may only
  read from `useInspectionData`, and must save through `useSave` (toast + rethrow on failure).

## Rules that keep it correct

1. A screen type must never differ silently from the API. If a screen needs a name, add it to the
   adapter and the adapter test, with the exact shape the backend returns.
2. Save handlers return a promise. A view closes or clears its form only after the promise resolves.
   On failure the page has already shown why, and the form keeps everything typed.
3. Permissions come from the real session. The server enforces every permission; the screens only
   hide buttons.
4. Photos go through the three-step upload in `lib/queries.ts` (`uploadEvidence`): register, send to
   storage, confirm. Photos are private; `AttachmentImage` asks for a short-lived link each time.

## Known limits (decide before changing)

* The backend stores no photo caption or inspection stage, so the screens do not offer them.
* Lists load the newest 200 records per type and filter on the device.
* Disciplines are optional and default to "not specified". A wrong default is worse than none.
* The visit request form does not choose attendees: the office does that when approving.

## Browser uploads need CORS on the storage service

Photos are sent straight from the browser to storage with a short-lived link, so the storage
service must allow it. For local development, start s3rver with the file `dev/s3-cors.xml`
from the backend:

    npx s3rver -d .local-s3 -a 127.0.0.1 -p 9000 --configure-bucket pcpc-files dev/s3-cors.xml

For a real bucket (S3, R2) add an equivalent CORS rule allowing `PUT` and `GET` from the app's
origin. If a Content-Security-Policy is added to the frontend later, it must allow the storage
origin in `connect-src` and `img-src`.
