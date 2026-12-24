# KeepMyNotes

A collaborative whiteboard for diagrams, notes, Markdown and code. This is a development build. See [progress](PROGRESS.MD), [product context](PROJECT_CONTEXT.MD) and [architecture](TECHNICAL_DECISIONS.MD).

## Run locally

Use Node 22, pnpm 9, PostgreSQL and Cloudinary. Run from the repository root.

1. Run `pnpm install --frozen-lockfile`.
2. If no root `.env` exists, copy `.env.example` to `.env`. Supply the six required values below. Never commit credentials.
3. Run `pnpm dev`. On startup the API applies apps/http-backend/schema.sql. Phase 2.1 adds km_library, km_folders, indexes and a nullable km_boards.trashed_at column. The database role must be able to create tables and indexes and alter km_boards. Restart the API after updating. No Prisma migration is needed for these tables.
4. Open http://localhost:3000. Choose Open workspace to visit /boards. Continue with Google signs in or registers a new account. Try the demo opens a local practice board without sign-in. Old sessions are invalid and existing boards are retained under their original owners.

Create a Google OAuth Web application client in Google Cloud Console. Add http://localhost:3000 to Authorized JavaScript origins. Set GOOGLE_CLIENT_ID in the root .env and restart the API. No client secret is needed.

| Variable | Purpose |
| --- | --- |
| GOOGLE_CLIENT_ID | Google Web client ID |
| DATABASE_URL | PostgreSQL connection string |
| JWT_SECRET | Private signing secret, use at least 32 random bytes |
| CLOUDINARY_CLOUD_NAME | Cloudinary product environment |
| CLOUDINARY_API_KEY | Server upload key |
| CLOUDINARY_API_SECRET | Private server secret |
| WEB_ORIGIN | Optional allowed origin, defaults to http://localhost:3000 |
| NEXT_PUBLIC_API_URL | Optional public Socket.IO endpoint, defaults to http://localhost:3001. Set in apps/web/.env.local before building |

## Organizing boards

Open /boards and choose New folder. Select a folder to create a subfolder or a board inside it. Organize on each board lets you move it, edit comma-separated labels or archive it. Remove subfolders before removing their parent. Removing a folder leaves its boards intact.

- Favorite, pin, labels, folder and archive settings are personal. Recent sorts by last opened. Pin takes priority in other views.
- Shared with me lists invitations you opened since this update. Open an existing link again to add an older invitation.
- Search across accessible boards, including archived boards, by title, folder, label, text, notes, Markdown or code. Trash is searched separately by metadata.
- Delete moves an owned board to Trash and resets both sharing links. Restore retains the saved content. Share new links to invite collaborators again. Delete permanently is available only in Trash and cannot be undone.

## Using a board

Use the canvas tools for shapes, connectors, text, drawing and image paste. Choose Note, Markdown or Code for a card. Select the card with the arrow tool and choose Edit card to reopen the source. Import accepts Markdown, source files and editable .kmn boards. Importing a board replaces the current canvas. Export offers .kmn, PNG and PDF. Wait for Saved before navigating away.

Open Collaborate to see participants and copy an editor or viewer link. Send it to a signed-in Google user. For cross-device sharing deploy the web app and API at reachable HTTPS addresses and configure the Google origin, WEB_ORIGIN and NEXT_PUBLIC_API_URL. Localhost links only work on the same computer. Reset links invalidates both. Uploaded images use Cloudinary. Card previews are generated locally from saved source. Use PNG, JPEG, WebP or GIF under 5 MB. Avoid sensitive information while testing.

## Checks

Run `pnpm --filter web build`, `pnpm --filter web lint` and `node --check apps/http-backend/server.mjs`. With servers running, use `node apps/web/smoke.mjs` for the two-client access test and `node apps/web/browser-test.mjs` for a Chrome workflow. Chrome uses simulated identity and Socket.IO responses. The smoke test verifies rejected authentication and only runs the two-user board test with TEST_OWNER_TOKEN and TEST_EDITOR_TOKEN set to two distinct valid application sessions.

## Markdown diagrams

Import a .md or .markdown file, or paste the source into a Markdown card. Cards support up to 1,000,000 bytes of text. Put diagrams in fenced Mermaid blocks. For example,

```mermaid
flowchart LR
  Web --> API --> Queue[(Redis)]
```

Long previews scroll in the editor. Very tall canvas images are scaled down, and Edit card reopens the full source. Invalid diagrams show a syntax message and the original block.

## Phase 1 pytest suite

Use Python 3.11+, local Chrome and the installed workspace dependencies. From PowerShell at the repository root run

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r tests/requirements.txt
pnpm --filter web build
.\.venv\Scripts\python.exe -m pytest tests -q
```

The suite starts Next.js on localhost port 3188 and a separate Socket.IO process on a temporary loopback port. PostgreSQL runs in memory with PGlite. Google identity and Cloudinary uploads use test fixtures. The standalone browser regression uses simulated socket responses. No production credentials are needed.

## Phase 2.2 canvas organization

Click or drag the minimap to pan. With the minimap focused, use the arrow keys. Select a bookmark to restore its view on refresh. A bookmark URL can contain an invitation key, so use Collaborate to choose the appropriate access level before sharing.

Open Pages and contents in the editor to create or rename a page, bookmark the current view, or link another board. Select objects before creating a group, frame or section. Use the minimap to move around and Fit page to return to the overview. Export each page separately. Restart the API after upgrading so the startup schema adds km_pages and the new board columns.

Visit /#tour to try the sample board bookmarks or /#faq for help with sharing, imports and exports.

## Phase 2.3 collaboration

- Select an object and open **Comments**, or pick an object in the panel. Use **@ Mention** to notify someone who has opened the board. Reply to a discussion or resolve and reopen it. Open an alert to mark it read.
- Under **Collaborate**, follow a participant on your page. Choose **Stop following** to navigate independently.
- Owners can invite a Google email as Viewer, Commenter or Editor. The invite appears under **Shared with me** after Google sign-in. Existing accounts may need to sign out and back in once to register their verified email. Change a role by choosing **Change**, selecting the role and pressing **Invite** again.
- Direct access and link access are independent. To remove both, remove the direct grant and reset shared links. A link reset affects everyone using the links.

Run pnpm install and restart pnpm dev after upgrading. The API applies the schema at startup. For actual invitation emails, configure the root .env with SMTP_URL (an authenticated SMTP connection URL) and MAIL_FROM (your verified sender). Set WEB_ORIGIN to the web address recipients can reach. Keep SMTP credentials on the server. If delivery is disabled or unsuccessful, access is still saved and the dialog shows the delivery status.
