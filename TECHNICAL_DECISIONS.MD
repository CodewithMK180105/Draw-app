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

## Phase 2.1 workspace organization

The PostgreSQL library has one row per user and board. Opening an invitation remembers its role key. List, thumbnail and content search queries check the stored key against the current board keys. Trash rotates the keys and forces participants out. Restore keeps the replacement keys. There is no automatic purge schedule.

Folder parents are set at creation. Deleting a leaf clears folder assignments through a foreign key. Tags are normalized lowercase strings. Text search scans active JSONB scene elements, excluding deleted objects. Browser thumbnails render saved scenes on demand without recording a board visit. This trades server-side thumbnail infrastructure for browser work and scene transfer. Measure large libraries before adding a search index or thumbnail cache.

## Phase 2.2 canvas organization

Minimap drags use pointer capture and the inverse screen transform from pointer-down so viewport resizing during a drag cannot shift the coordinate mapping. Same-page bookmarks replace the current history entry without remounting the editor.

Keep the main scene in km_boards for backward compatibility. Additional scenes live in km_pages. Opening a page by query parameter reloads the editor to isolate undo history. Scene patches and cursors follow page membership while assets and contents are shared across the board. Bookmarks store viewport coordinates and zoom. Board links store the target ID and label without an invitation key. Group collapse is temporary and local. Editable export includes hidden elements on the active page.

The public tour uses a local illustration and CSS transforms to demonstrate bookmark navigation without accessing private boards. Reduced-motion preferences disable the zoom transition.

The board detail route owns the editor. Visible nonempty previews load their renderers on demand. Session listing and login configuration allow six seconds for an API response. Writes retain the longer timeout.

## Phase 2.3 collaboration

- Store direct email permissions separately from bearer links. Resolve direct access against the verified Google identity and recheck board permissions on requests. Invitations contain the board route without an editor or viewer key.
- Keep threads attached to element IDs so moves preserve discussion history. Emit board-specific invalidation events and fetch authorized thread data and personal alerts. Viewport updates are ephemeral and page-scoped.
- The client sends the previous values of changed objects alongside its patch. For divergent versions the API forks two Yjs documents from this common state, merges object properties with Y.Map and native text with Y.Text, then validates the result. A PostgreSQL row revision check retries concurrent commits. The canonical scene remains JSON for compatibility. Same-property scalar changes have one winner. Code cards and nested data are whole values. There is no offline replica or character-level coediting inside the code editor.

## Phase 2.4 advanced note-taking

- PDF.js runs in the browser on demand. Next.js copies the matching worker, character maps, fonts and WebAssembly assets into the ignored public/pdfjs directory. Page rasters are limited to 1,800 pixels on the longest side. Each selected page uses the existing authenticated image path. Annotation objects remain separate for editing.
- KaTeX renders untrusted math with constrained macro expansion. Card snapshots embed fonts for equations. Table and checklist data use the existing card metadata and preview pipeline.
- Personal templates are rows scoped to the authenticated Google account. Saving strips the source object ID. The account Library stores reusable vector components separately with a 4 MB limit. Neither collection is broadcast to board participants.

## Phase 2.5 data reliability

- A page revision replaces the PostgreSQL row transaction ID for optimistic concurrency. A single SQL statement writes the scene, increments the revision and journals the edit. The first write includes the old scene. Every thirtieth revision, each named checkpoint and each restore store a full snapshot. Intervening entries contain element changes. Permanent board deletion cascades to the journal. There is no automatic history expiry.
- A restore reconstructs from the nearest snapshot, marks later additions deleted and advances element versions. It appends a new revision while retaining later work. The API checks ownership and rejects a stale expected revision. Secondary activity entries are best effort and carry no scene payload.
- Browser IndexedDB holds pending edits scoped by account, board and page. Each batch carries its original element values for the existing Yjs merge. A per-tab Web Lock protects active drafts where supported. Unique operation IDs make retries safe after a lost acknowledgement. Recovery stores no session or invitation tokens. The queue is local browser storage and is not a replacement for server backups.

## Phase 2.6 presentations

- Use Excalidraw frame exports rendered locally in a separate presentation overlay. Only the frame ID and normalized laser coordinates travel over the existing socket. The original editor stays mounted with editing disabled. The server checks page membership, edit permission and presenter ownership.
- Keep live state on the presenting socket. Slide changes are acknowledged. Laser events are transient, limited by animation frames on the client and a short server interval. Late joiners query the current presentation. The presenter leaving releases the page.
- Bound slide rendering to 1,920 pixels on the long edge. Cache the active slide and at most two adjacent slides, prefetch the next likely slide, and invalidate on scene or file changes. Initialize canvas synchronization maps and personal Library serialization once per mount to avoid rebuilding them during control updates.
