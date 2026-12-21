# KeepMyNotes

A collaborative whiteboard for diagrams, notes, Markdown and code. This is a development build. See [progress](PROGRESS.MD), [product context](PROJECT_CONTEXT.MD) and [architecture](TECHNICAL_DECISIONS.MD).

## Run locally

Use Node 22, pnpm 9, PostgreSQL and Cloudinary. Run from the repository root.

1. Run `pnpm install --frozen-lockfile`.
2. If no root `.env` exists, copy `.env.example` to `.env`. Supply the six required values below. Never commit credentials.
3. Run `pnpm dev`. The API creates km_google_accounts, legacy km_accounts and km_boards on startup using apps/http-backend/schema.sql. The database role needs table creation privileges. No Prisma migration is needed for these tables.
4. Open http://localhost:3000. Select Open workspace, then Continue with Google. Try the demo opens a local practice board without sign-in. The same action registers a new account. Old sessions are invalid and existing boards are retained under their original owners.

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

## Using a board

Use the canvas tools for shapes, connectors, text, drawing and image paste. Choose Note, Markdown or Code for a card. Select the card with the arrow tool and choose Edit card to reopen the source. Import accepts Markdown, source files and editable .kmn boards. Importing a board replaces the current canvas. Export offers .kmn, PNG and PDF. Wait for Saved before navigating away.

Open Collaborate to see participants and copy an editor or viewer link. Send it to a signed-in Google user. For cross-device sharing deploy the web app and API at reachable HTTPS addresses and configure the Google origin, WEB_ORIGIN and NEXT_PUBLIC_API_URL. Localhost links only work on the same computer. Reset links invalidates both. Uploaded images use Cloudinary. Card previews are generated locally from saved source. Use PNG, JPEG, WebP or GIF under 5 MB. Avoid sensitive information while testing.

## Checks

Run `pnpm --filter web build`, `pnpm --filter web lint` and `node --check apps/http-backend/server.mjs`. With servers running, use `node apps/web/smoke.mjs` for the two-client access test and `node apps/web/browser-test.mjs` for a Chrome workflow. Chrome uses simulated identity and Socket.IO responses. The smoke test verifies rejected authentication and only runs the two-user board test with TEST_OWNER_TOKEN and TEST_EDITOR_TOKEN set to two distinct valid application sessions.
