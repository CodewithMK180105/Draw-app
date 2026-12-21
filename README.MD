# KeepMyNotes

A collaborative whiteboard for diagrams, notes, Markdown and code. This is a development build. See [progress](PROGRESS.MD), [product context](PROJECT_CONTEXT.MD) and [architecture](TECHNICAL_DECISIONS.MD).

## Run locally

Use Node 22, pnpm 9, PostgreSQL and Cloudinary. Run from the repository root.

1. Run `pnpm install --frozen-lockfile`.
2. If no root `.env` exists, copy `.env.example` to `.env`. Supply the five server values below. Never commit credentials.
3. Run `pnpm dev`. The API creates km_accounts and km_boards on startup using apps/http-backend/schema.sql. The database role needs table creation privileges. No Prisma migration is needed for these tables.
4. Open http://localhost:3000. Create an account or continue as a guest. Guest access expires after seven days or on sign-out. Export before leaving a guest account.

| Variable | Purpose |
| --- | --- |
| DATABASE_URL | PostgreSQL connection string |
| JWT_SECRET | Private signing secret, use at least 32 random bytes |
| CLOUDINARY_CLOUD_NAME | Cloudinary product environment |
| CLOUDINARY_API_KEY | Server upload key |
| CLOUDINARY_API_SECRET | Private server secret |
| WEB_ORIGIN | Optional allowed origin, defaults to http://localhost:3000 |
| NEXT_PUBLIC_API_URL | Optional public Socket.IO endpoint, defaults to http://localhost:3001. Set in apps/web/.env.local before building |

## Using a board

Use the canvas tools for shapes, connectors, text, drawing and image paste. Choose Note, Markdown or Code for a card. Select the card with the arrow tool and choose Edit card to reopen the source. Import accepts Markdown, source files and editable .kmn boards. Importing a board replaces the current canvas. Export offers .kmn, PNG and PDF. Wait for Saved before navigating away.

Share copies a viewer or editor link. Anyone holding it receives the corresponding permission. Reset links invalidates both. Uploaded images use Cloudinary. Card previews are generated locally from saved source. Use PNG, JPEG, WebP or GIF under 5 MB. Avoid sensitive information while testing.

## Checks

Run `pnpm --filter web build`, `pnpm --filter web lint` and `node --check apps/http-backend/server.mjs`. With servers running, use `node apps/web/smoke.mjs` for the two-client access test and `node apps/web/browser-test.mjs` for a Chrome workflow. Both use temporary boards on the configured database. The browser test reopens Markdown and checks three downloads.
