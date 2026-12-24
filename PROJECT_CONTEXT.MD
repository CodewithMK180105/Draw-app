# Project context

KeepMyNotes lets students, teachers and developers explain a concept with formatted notes, diagrams, screenshots and editable code on one shared board.

## Phase 1 user journey

After Google sign-in, an owner creates a private board from the dashboard, imports Markdown and source files, draws a diagram and pastes an image. An invited Google user edits alongside the owner. Both see cursors and changes. Each can undo their own edits. A viewer can inspect the board without changing it. Reopening the board restores saved content. The owner can export a portable copy.

## Product boundaries

- Support C++, Java, Python, Go and JavaScript as editable, highlighted text. Execution belongs to Phase 3.
- Keep formatting controls contextual and preserve canvas space. Keyboard shortcuts must respect text and code input focus.
- Prioritize desktop editing, accessible keyboard controls and usable touch navigation. Test light and dark modes.
- Reconnect and recover pending edits in Phase 1. Full offline editing and version history follow in Phase 2.
- Proposed performance targets include smooth panning at 60 FPS, collaboration latency under 200 ms and 20 to 50 editors per board. Define devices, network and board sizes before treating these as release commitments.

## Repository map

- apps/web hosts the Next.js dashboard and Excalidraw editor.
- apps/http-backend runs the account, board, Cloudinary and live collaboration service.
- apps/ws-backend is retired from the development pipeline.
- packages/db retains legacy Prisma models and migrations for users, rooms and chats.
- packages/common and packages/backend-common hold shared validation and server configuration.

## Maintenance

Update [progress](PROGRESS.MD) as work is verified, [decisions](TECHNICAL_DECISIONS.MD) when architecture changes and [setup](README.MD) whenever commands or environment requirements change. Revise this file when product scope changes.
The public homepage includes an interactive sketchbook and a temporary practice board. Open workspace leads to the dashboard or Google sign-in. Invitation links open the shared board directly after authentication.
The interactive feature showcase uses the Orbit example across notes, diagrams, code and collaboration. Markdown cards support Mermaid diagrams and retain full editable text independently of the scaled canvas preview.

The homepage, dashboard, Google login and canvas share the system theme until a user selects a preference. Board search and sorting are local to the dashboard.

## Phase 2.1 workspace

A user can organize both owned and shared boards without affecting other members. Board owners control trash, recovery and permanent deletion. The dashboard loads thumbnails for visible boards from saved content.

## Phase 2.2 canvas organization

Bookmark navigation retains the current invitation and page. Selecting a saved view updates the URL so a reload restores its center and zoom.

Existing boards open on Page 1. The contents panel lists pages, shared bookmarks and board links, with frames, sections and groups for the active page. Viewers can navigate and fold groups locally. Editors can change the outline. A link requires independent access to its destination. Dashboard sorting and folder moves use the same themed dropdown.

The public homepage includes an interactive launch board tour and a keyboard-accessible FAQ. Neither requires sign-in.

## Phase 2.3 collaboration

Object discussions are scoped to a board and page. Signed-in viewers read them. Commenters can start, reply, resolve and reopen discussions while the canvas remains read-only. Owners manage email grants. Editors can also modify the scene. In-app alerts cover new discussions for owners, mentions and replies for participants. The comments button shows the unread count for the open board. Follow mode tracks the center and zoom of one participant on the same page.

The API now stores the verified Google email and display name at login. Only the owner receives the email grant list. SMTP delivery is optional. Automated tests substitute Google, Cloudinary and the mail transport.

## Phase 2.4 advanced note-taking

Insert and slash commands share a searchable catalog of note tools and personal templates. A saved card retains structured fields for editing and plain text for board search. Tables and checklists are interactive in Edit card. The board shows the rendered result. An inserted template belongs to the destination board and is independent of the private original.

PDF annotation uses the existing drawing and collaboration features over locked page images. Import requires working Cloudinary uploads. The original PDF and its text layer are not stored. The canvas Library saves shape components independently of board permissions.

## Phase 2.5 data reliability

Page revisions and named checkpoints are available to owners and editors through History. Only owners can roll back a canvas. The board activity view collects edits and selected collaboration events across pages. It is intended for everyday project tracking.

Offline editing covers canvas changes on an already loaded page. Pending changes and needed local image data remain in the browser until the API acknowledges them. The normal sign-in and board access checks also apply to recovery after a crash. Offline startup and draft recovery across devices are outside this implementation.

## Phase 2.6 presentations

All board participants can preview the current page. Owners and editors can present it live to people on the same page who choose to join. The audience follows slide IDs, so screen sizes can differ. Joining a presentation does not grant edit access. Frames and sections define the deck. A nonempty page without frames becomes a single overview slide. Empty pages show setup instructions.

The presentation overlay leaves canvas edits, selection and history intact. Existing page access and collaboration rules still apply. An ended or disconnected session must be started again. Fullscreen depends on browser support. Reduced-motion preferences disable slide animation.
