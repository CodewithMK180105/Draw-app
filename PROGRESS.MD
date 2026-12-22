# KeepMyNotes progress

Phase 1 is in development. The local build runs. Cloudinary upload access is blocked. Check items only after verification. Record test evidence and remaining limitations with each milestone.

## Verification log

- [x] Production web build and lint completed. Pytest passed 64 cases in 67.09 seconds, including 54 API and 10 browser cases. Covered separate sessions, permissions, concurrent edits to distinct elements, reconnect, uploads with a simulated provider, drawing history, imports, export, theme persistence at four widths and route migration.
- [x] Updated the homepage, sign-in experience and searchable dashboard. Kept compatibility with older invitation URLs.
- [ ] Separately verify live Google and Cloudinary integration, simultaneous changes to the same object, stylus input and large-board performance.

- [x] Verify a Markdown card taller than 8,000 pixels with a Mermaid flowchart, full source after simulated reload, three exports and a React flushSync console check.
- [x] Check the interactive feature showcase at desktop and mobile widths.

- [x] Add responsive homepage, page-turn sketchbook, interactive practice board, workspace navigation and redesigned editor controls. Verify page turn, drawing, undo, reset and editor entry with the Chrome test.

- [x] Add Google-only login, reject guest and password access, expose live participants and role links, and add accessible dropdowns.
- [x] Verify CodeMirror indentation and compact exports for five languages with simulated participants.
- [ ] Confirm live Google login and two-account sharing with configured OAuth client.

### Earlier checks before Google-only sign-in

- [x] Chrome guest regression with native prompts and confirmations disabled. In-page create, open, rename and delete passed.

- [x] Production web build with TypeScript, ESLint and server syntax checks.
- [x] Neon initialization and two Socket.IO clients. Verified private access, viewer denial, editor writes, live delivery, persisted reload and link revocation.
- [x] Chrome guest flow. Created and deleted a board, saved Markdown, a bold note and all five code languages, reopened the board and verified seven generated previews in the editable export plus PNG and PDF downloads.
- [ ] Cloudinary ping succeeded but authenticated uploads returned 403 for missing create permission. Retest upload, paste, resize, reload and cleanup with an authorized key.
- [ ] Test account registration, import, simultaneous edits, undo isolation, reconnect, keyboard and touch workflows and large-board performance. Existing tests do not establish full release readiness.

## Baseline

- [x] Inspect web, HTTP, WebSocket, shared packages and Prisma schema.
- [x] Document initial scope, setup, risks and proposed decisions.

## Phase 1 — Collaborative editor MVP

### 1.1 Foundation and security

- [ ] Rotate exposed database credentials and invalidate old signing keys. Remove credential and token comments from source.
- [ ] Require server configuration at startup and configure Turbo environment forwarding.
- [ ] Verify a fresh installation and startup of the web and unified API services.
- [ ] Define a verified migration for legacy board owners if needed.
- [x] Add private boards, membership and revocable sharing links. Enforce owner, editor and viewer permissions on the unified Socket.IO service.
- [ ] Validate socket messages, fix leave and disconnect cleanup and test unauthorized access.

### 1.2 First shared board

- [x] Create a dashboard with board creation, listing, opening, renaming and deletion.
- [ ] Validate rendering and synchronization choices with two users moving and editing an object.
- [ ] Implement infinite canvas, zoom, pan, selection, moving, resizing and deletion.
- [ ] Synchronize edits, selections and named live cursors. Handle conflicts and reconnects.
- [ ] Persist board updates, show save status and recover after reload or restart.
- [ ] Implement per-user undo and redo.

### 1.3 Content tools

- [ ] Format selected text by font, size, weight, bold, italic, underline, text color and highlight color.
- [ ] Add rectangles, ellipses, diamonds, lines, arrows and flowchart shapes with labels, fills and stroke controls.
- [ ] Keep smart connectors attached through movement and resizing.
- [ ] Add freehand drawing, thickness controls, highlighter and eraser.
- [ ] Upload, paste and resize images with aspect ratio preservation.
- [ ] Upload, edit and safely preview Markdown with tables, lists and fenced code.
- [ ] Upload, paste and collaboratively edit highlighted C++, Java, Python, Go and JavaScript files.

### 1.4 Experience and release checks

- [ ] Add contextual toolbar, keyboard shortcuts, visible focus, light and dark themes and touch navigation.
- [x] Export native boards with embedded assets, PNG and PDF.
- [ ] Verify native import and round-trip fidelity.
- [ ] Verify two independent browsers converge after simultaneous edits, undo and reconnection.
- [x] Verify a viewer cannot write and a revoked guest loses access.
- [ ] Compare restored and exported boards with original text, images, code and connectors.
- [ ] Run lint, type checks, builds and automated tests. Record browser and performance results.

## Phase 2 — Productivity and collaboration

- [ ] Frames, pages, folders, tags and global search.
- [ ] Comments, mentions, notifications and advanced sharing.
- [ ] Version history, recovery and offline editing.
- [ ] PDF annotation, tables, checklists and templates.
- [ ] Presentation mode and presenter controls.

## Phase 3 — Developer and education tools

- [ ] Mermaid diagrams and LaTeX equations.
- [ ] Data structures and algorithm animations.
- [ ] Isolated code execution, test cases and code comparison.
- [ ] Reusable components, note links and backlinks.

## Phase 4 — Advanced features

- [ ] Optional AI assistance and handwriting recognition.
- [ ] Voice and video collaboration.
- [ ] Advanced presentation tools.
- [ ] Third-party integrations and plugin support.
