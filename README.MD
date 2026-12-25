# KeepMyNotes

**A collaborative whiteboard for diagrams, notes, code, and live presentations.**

Plan a system on one canvas, put the implementation beside the diagram, and invite teammates to review individual objects. When it’s time to present, the same frames become slides. Each board can contain multiple pages, with its own revision history for each page.

[Quick start](#quick-start) · [Features](#features) · [Architecture](#architecture) · [Configuration](#configuration) · [Testing](#testing) · [Troubleshooting](#troubleshooting) · [Roadmap](#roadmap)

> **Development status** — Implemented through Phase 2.6. The last recorded run passed 153 pytest cases, web lint, and the production build. Tests simulate Google, Cloudinary, and SMTP. Live Cloudinary uploads and email delivery still need verification. See the [verification log](PROGRESS.MD#verification-log).

## Quick start

Run commands from the repository root. Examples use PowerShell.

### Prerequisites

| Dependency | What you need |
| --- | --- |
| Node.js | Use Node **22.13+** on the 22.x line. The bundled PDF renderer requires at least 22.13. |
| pnpm | **9.0.0**, pinned in [package.json](package.json). |
| PostgreSQL | A local database or hosted instance such as Neon. The API role needs permission to create and alter tables, indexes, and views. |
| Google Identity Services | A **Web application** OAuth client for sign-in and registration. |
| Cloudinary | A cloud name, API key, and API secret. The API checks these at startup. |
| Optional services | SMTP for invitation emails. Python 3.11+ and Google Chrome for the [test suite](#testing). |

### 1. Install dependencies

```powershell
node --version
pnpm --version
pnpm install --frozen-lockfile
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

If pnpm is missing and Corepack is available, run `corepack enable` and `corepack prepare pnpm@9.0.0 --activate` first.

### 2. Configure the application

Fill in the root `.env` using the [configuration reference](#configuration). Set the database URL, JWT signing secret, three Cloudinary credentials, and Google client ID. Register `http://localhost:3000` as an authorized JavaScript origin for the Google client.

### 3. Start the development servers

```powershell
pnpm dev
```

| Address | Purpose |
| --- | --- |
| [localhost:3000](http://localhost:3000/) | Homepage, interactive tour, and demo |
| [localhost:3000/boards](http://localhost:3000/boards) | Google sign-in and personal workspace |
| `http://localhost:3001` | Socket.IO API endpoint for the web client |

The API applies [schema.sql](apps/http-backend/schema.sql) before accepting connections. Restart it after schema or environment changes. The active application uses SQL directly and needs no separate Prisma migration or WebSocket process.

### 4. Try your first board

1. Open the [playground](http://localhost:3000/#demo) to draw without signing in. Refreshing clears the demo.
2. For a saved board, choose **Open workspace → Continue with Google → New board**.
3. Press `/`, type `checklist`, and press Enter. Add a task, save the card, and wait for **Saved**.
4. Select the card and create a frame under **Pages and contents**. Choose **Present** to preview the slide.

## Features

| Area | Capabilities |
| --- | --- |
| Workspace | Nested folders, favorites, pinned and recent boards, labels, archive, trash, and search across accessible board content |
| Whiteboard | Freehand drawing, shapes, connectors, text, image paste and resize, undo and redo, light and dark themes |
| Canvas organization | Multiple pages, named frames and sections, collapsible groups, bookmarks, minimap, table of contents, and links between boards |
| Notes | Rich text, highlights, sticky notes, interactive tables, checklists, Markdown with Mermaid diagrams, and LaTeX equations |
| Code | CodeMirror editing with syntax highlighting and configurable indentation for C++, Java, Python, Go, and JavaScript |
| Reuse | Slash commands, built-in presets, personal card templates, and a private library of reusable canvas components |
| Collaboration | Live cursors, presence, viewport following, object comments, threaded replies, mentions, notifications, and resolved discussions |
| Reliability | Automatic saves, named checkpoints, page restoration, board activity, offline edits, and browser crash recovery |
| Presentations | Frame-based slides, fullscreen, slide navigation, live laser pointer, and reduced-motion support |

### Organize and reuse work

- **Search** matches board titles, folders, labels, canvas text, Markdown, notes, and code. Archived boards are included. Trash has a separate metadata search.
- **Organize** moves boards between folders and manages labels or archiving. Favorites, pins, folders, labels, and archive settings are personal. Removing a folder keeps its boards.
- **Pages and contents** opens the page outline. Click or drag the minimap, or focus it and use the arrow keys. Bookmarks restore the saved center and zoom. Links between boards require independent access to the destination.
- **Insert** or `/` opens the tool and template menu. Inside an empty Note, type `/table`, `/checklist`, `/sticky`, or `/equation` and press Enter. Select a saved card and choose **Edit card** to update its contents.
- **Save as template** creates a personal copy. Inserting it on another board creates an independent card. Use **Library** for reusable shapes and groups.

### Import, annotate, and export

| Content | Behavior and limits |
| --- | --- |
| Editable board | Importing `.kmn` replaces the current page after confirmation. Save a checkpoint first. Export each page separately as `.kmn`, PNG, or PDF. |
| Markdown and code | Import `.md`, `.markdown`, `.cpp`, `.cc`, `.h`, `.hpp`, `.java`, `.py`, `.go`, `.js`, `.mjs`, or `.cjs`. Source files and card text support up to 1,000,000 bytes. |
| Images | Paste PNG, JPEG, WebP, or GIF images. Keep files under 5 MB. Image uploads use Cloudinary. |
| PDF | Choose an unlocked PDF up to 50 MB and import up to 10 pages per batch. Only selected page images are uploaded. Annotate them with the pen, text, or shapes. The original PDF stays on your device. |
| Tables and equations | Tables support 100 rows and 20 columns. Enter LaTeX expressions without dollar delimiters. |

PDF backgrounds are locked raster images. An exported PDF captures the annotated canvas. Use `.kmn` to keep editing the individual annotations. Collapsed groups are included in exports and presentations.

## Collaboration and permissions

Open **Collaborate** to invite a Google account, copy a viewer or editor link, or follow another participant on the same page.

| Capability | Viewer | Commenter | Editor | Owner |
| --- | :---: | :---: | :---: | :---: |
| View, navigate, read discussions, and join a presentation | ✓ | ✓ | ✓ | ✓ |
| Comment, mention, reply, resolve, and reopen | — | ✓ | ✓ | ✓ |
| Edit the canvas, create pages, and present live | — | — | ✓ | ✓ |
| Inspect history and save checkpoints | — | — | ✓ | ✓ |
| Restore a page, manage access, and delete the board | — | — | — | ✓ |

**Direct invitations** use the recipient’s verified Google address. The board appears under **Shared with me**. Existing accounts may need to sign out and back in once to register their email. SMTP controls email delivery. The permission remains saved if delivery is disabled or fails.

**Link access** is independent of direct invitations. A copied board or bookmark URL can contain an invitation key. To withdraw both access paths, remove the direct grant and reset the sharing links. Resetting links affects everyone using them.

**Discussions** attach to canvas objects. Open **Comments**, select an object, and use **@ Mention** to notify a participant. The unread count covers the open board. Open an alert to mark it read.

### Present a board

Frames and sections become slides in outline order. Without frames, the whole page becomes one slide. Start with **Present** to rehearse privately. Choose **Go live** to let people on the same page join. One presenter can broadcast per page. Late joiners start on the current slide.

| Shortcut | Action |
| --- | --- |
| `→`, `Page Down`, `Space` | Next slide |
| `←`, `Page Up` | Previous slide |
| `Home` / `End` | First / last slide |
| `L` | Toggle the laser pointer |
| `F` | Toggle fullscreen where supported |
| `Esc` | Close the slide list or exit |

Choose **Stop sharing** to continue privately. Exiting or disconnecting ends the live session. Laser movements leave no marks on the canvas.

### History and offline recovery

- **History → Page versions** shows saved edits. Wait for **Saved**, enter a checkpoint name, and select **Save checkpoint**. **Board activity** shows edits and selected collaboration events across pages.
- **Restore** creates a new revision. Later versions remain available. A conflicting save requires refreshing history before retrying. Restoration covers canvas objects and card data. Discussions, bookmarks, permissions, and other pages stay unchanged.
- **Offline · saved locally** means pending edits reached IndexedDB. Continue working on the already-open page. Reconnecting triggers synchronization. Wait for **Saved** before changing pages or devices.
- **After a crash**, reopen the same board and page online with the same browser profile and Google account. The API checks access before replaying edits. Clearing browser data removes unsynced drafts.
- **Trash** resets sharing links. Restoring a board retains its contents. Permanent deletion also removes its history.

Opening a board, uploading PDFs, commenting, and accessing history require a connection. Unsaved text in an open card dialog is outside the recovery queue.

## Architecture

KeepMyNotes is a pnpm workspace managed by Turborepo. The running application has two services. Next.js serves the interface, and one Node.js process handles authentication, board operations, and live collaboration through Socket.IO.

```mermaid
flowchart LR
    User["Browser"] -->|Pages and assets| Web["Next.js · React"]
    User <-->|Socket.IO over WebSocket| API["Node.js API"]
    User <-->|Unsent edits| IDB[("IndexedDB")]
    User -->|Sign in| Google["Google Identity Services"]
    API -->|Verify identity| Google
    API <-->|SQL| DB[("PostgreSQL")]
    API -->|Upload images| Cloud["Cloudinary"]
    User -->|Retrieve images| Cloud
    API -->|Optional invitations| Mail["SMTP"]
```

### How a change reaches collaborators

1. **Authenticate.** The API verifies the Google credential and issues a seven-day JWT. Board requests check ownership, direct grants, or invitation keys.
2. **Capture.** Excalidraw tracks canvas elements. The browser queues changed elements, their previous values, and any required local image data. Card previews are rendered from the saved source.
3. **Merge and commit.** The API uses Yjs to merge divergent object properties and native text. PostgreSQL checks the page revision and commits the scene and its journal entry together. Unique operation IDs protect retries against duplicate saves.
4. **Synchronize.** Socket.IO forwards page changes to collaborators. Cursors, viewport updates, and laser coordinates are transient. The browser clears acknowledged drafts.

The main page lives in `km_boards` and additional pages in `km_pages`. The journal stores incremental edits, a full snapshot every 30 revisions, and full snapshots for checkpoints and restores. Code cards and nested values merge as whole values. Character-level simultaneous editing inside a code card is not supported.

### Repository map

| Path | Responsibility |
| --- | --- |
| [apps/web/app](apps/web/app) | Next.js App Router, React UI, board editor, and client state |
| [canvas.jsx](apps/web/app/canvas.jsx) · [drafts.js](apps/web/app/drafts.js) | Canvas integration, synchronization, and IndexedDB recovery |
| [apps/http-backend](apps/http-backend) | Node.js and Socket.IO application server, permissions, uploads, and invitations |
| [merge.mjs](apps/http-backend/merge.mjs) · [history.mjs](apps/http-backend/history.mjs) | Yjs merge logic, revision journal, and restore operations |
| [schema.sql](apps/http-backend/schema.sql) | PostgreSQL schema applied at API startup |
| [packages](packages) | Shared packages, UI components, TypeScript and ESLint configuration |
| [tests](tests) | pytest API, collaboration, recovery, and Chrome regression tests |

The [ws-backend workspace](apps/ws-backend) has no development script. The active socket server runs in [http-backend/server.mjs](apps/http-backend/server.mjs).

## Configuration

Use [.env.example](.env.example) as the starting point. Keep credentials out of Git. Only the public browser endpoint belongs in the frontend configuration.

### API settings in the root `.env`

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection string with your provider’s TLS settings |
| `JWT_SECRET` | Yes | Private signing secret. Generate at least 32 random bytes. |
| `CLOUDINARY_CLOUD_NAME` | Yes | Cloudinary product environment name |
| `CLOUDINARY_API_KEY` | Yes | Server upload key |
| `CLOUDINARY_API_SECRET` | Yes | Private Cloudinary secret |
| `GOOGLE_CLIENT_ID` | For sign-in | OAuth Web client ID ending in `.apps.googleusercontent.com` |
| `WEB_ORIGIN` | Optional | Allowed web origin. Defaults to `http://localhost:3000`. |
| `PORT` | Optional | Hosting platform port for HTTP and Socket.IO. On Render, leave this platform-managed and set Health Check Path to `/health`. |
| `API_PORT` | Optional | Used when `PORT` is unset. Defaults to `3001`. |
| `API_HOST` | Optional | Defaults to `0.0.0.0`. Use `127.0.0.1` only for local IPv4 connections. |
| `SMTP_URL` | For email | Authenticated SMTP connection URL. URL-encode special characters in credentials. |
| `MAIL_FROM` | For email | Sender identity authorized by the mail provider |

Generate a signing secret locally and put the output in `JWT_SECRET`.

```powershell
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

For Google sign-in, create a **Web application** client in [Google Cloud Console](https://console.cloud.google.com/). Add the exact web origin to **Authorized JavaScript origins**. The current sign-in flow uses the client ID and requires no Google client secret.

### Browser settings in `apps/web/.env.local`

The browser defaults to `http://localhost:3001`. If the API runs elsewhere, set this before starting Next.js or building the frontend.

```dotenv
NEXT_PUBLIC_API_URL=http://localhost:3001
```

For access from another computer, use reachable HTTPS addresses for both services, configure the public web origin in Google and `WEB_ORIGIN`, and point `NEXT_PUBLIC_API_URL` at the API. The proxy must support WebSocket upgrades. Live rooms and presenter state live in one API process. Plan for shared coordination before scaling to multiple API instances.

## Testing

The isolated suite needs Python 3.11+, Google Chrome, and the installed workspace dependencies. Run these commands from the repository root. The suite can run without production credentials.

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r tests/requirements.txt
pnpm --filter web build
.\.venv\Scripts\python.exe -m pytest tests -q
```

pytest starts a production Next.js server on port `3188` and an isolated API on a temporary loopback port. PGlite supplies an in-memory PostgreSQL database. Fixtures simulate Google identity, Cloudinary, and SMTP. Browser tests use Playwright with installed Chrome. Rebuild the web app after changing frontend code.

| Check | Command |
| --- | --- |
| API tests only | `.\.venv\Scripts\python.exe -m pytest tests --ignore=tests/test_browser.py -q` |
| Browser tests only | `.\.venv\Scripts\python.exe -m pytest tests/test_browser.py -q` |
| Frontend lint | `pnpm --filter web lint` |
| Type checking | `pnpm --filter web check-types` |
| API syntax | `node --check apps/http-backend/server.mjs` |
| Frontend only | `pnpm --filter web dev` |
| API only | `pnpm --filter http-backend dev` |

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| `EADDRINUSE` on port 3001 | Run `Get-NetTCPConnection -LocalPort 3001 -State Listen`. Check the owning process before restarting it. A single `pnpm dev` launches both services. |
| Dashboard stalls or shows a connection error | Confirm the API reports that it is listening. Check the API URL, allowed origin, and WebSocket proxy. The first development request may also compile the route. |
| Google sign-in is unavailable | Check `GOOGLE_CLIENT_ID` and the authorized origin, including protocol and port. Restart the API after editing `.env`. |
| Image or PDF upload fails | Verify all three Cloudinary values belong to one environment and the key permits uploads. Check the file limits above. |
| A teammate has access but received no email | Check `SMTP_URL`, `MAIL_FROM`, and the delivery message under **Collaborate**. Direct access can succeed independently of email delivery. |
| Recovery is paused | Reconnect with the original Google account and browser profile. Verify board access and choose **Retry**. Preserve browser data until edits synchronize. |

## Roadmap

Phase 3 focuses on developer and education tools, including data structure visualizations, isolated code execution, code comparison, and note backlinks. These are planned capabilities.

- [Requirements](REQUIREMENTS.md) — Product scope and milestones
- [Progress](PROGRESS.MD) — Phase checklists, test results, and outstanding integrations
- [Project context](PROJECT_CONTEXT.MD) — Product behavior and constraints
- [Technical decisions](TECHNICAL_DECISIONS.MD) — Architecture and implementation rationale
