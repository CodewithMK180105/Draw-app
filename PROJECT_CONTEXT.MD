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
