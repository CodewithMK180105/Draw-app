# Technical decisions

## Implemented in Phase 1

- Next.js loads the Excalidraw React library client-side. Its drawing tools, local history, file format and canvas export provide the editing foundation. jsPDF wraps the exported canvas for PDF.
- Markdown uses react-markdown with GFM and raw HTML disabled. CodeMirror handles editing and indentation. Highlight.js formats the five supported code languages. Cards store editable source as custom data and regenerate a local PNG preview so they move, resize and export like other objects. Code never executes.
- A single Socket.IO service on port 3001 replaces the prototype Express routes and separate chat process. Sharing checks run on the server. Google Identity Services supplies ID tokens verified by google-auth-library against GOOGLE_CLIENT_ID. The Google subject maps to a stable UUID. Signed seven-day sessions require a Google provider claim. No automatic linking to previous password or guest accounts.
- The pg driver and additive SQL schema keep board updates separate from the legacy Prisma tables. Each save merges changed elements into JSONB by ID. Deleted elements are retained for history. Remote updates bypass local undo capture. Cursors are ephemeral.
- Cloudinary authenticated assets and signed delivery URLs are used from development onward. Only the API reads the root environment. Do not expose signing or upload secrets in public build variables.

## Limitations and follow-up

- Concurrent changes to the same object can conflict. Evaluate Yjs for character-level editing and conflict resolution. Pending changes are in memory and can be lost on forced refresh.
- Board roles are bearer links. Copied signed asset URLs can outlive board access. Board deletion attempts asset cleanup. Add orphan cleanup and upload quotas before public deployment.
- Single-server presence requires an adapter before scaling horizontally. Validate performance, input limits and recovery under load.
- Legacy database credentials and signing keys must be rotated independently of source cleanup. Review the old plaintext records before migrating any users.
The root page renders the public homepage. Next.js serves /boards and /boards/[id]. The homepage translates old hash URLs. Only the invitation key stays in a fragment so it is omitted from HTTP route requests. The demo uses local pointer events and SVG, with no persisted user data. Page-turn and sketch animations respect reduced motion.
Mermaid loads from the installed package on demand. Next copies its browser distribution to the ignored public directory. Strict rendering produces an SVG image. Card snapshots wait for diagram decoding and use an adaptive pixel ratio. Offscreen React roots signal readiness through a DOM ref without synchronous flushing.
