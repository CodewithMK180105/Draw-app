import { history } from "./history.mjs";
import { grants, discuss } from "./discussion.mjs";
import { saveScene } from "./merge.mjs";
import { contents, changeContents } from "./pages.mjs";
import {
  listLibrary,
  searchContent,
  folderAction,
  organize,
} from "./library.mjs";
import { createServer } from "node:http";
import { Server } from "socket.io";
import pg from "pg";
import { v2 as cloud } from "cloudinary";
import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";
import { OAuth2Client } from "google-auth-library";
const google = new OAuth2Client();
import { readFileSync } from "node:fs";
const env = process.env;
for (const key of [
  "DATABASE_URL",
  "JWT_SECRET",
  "CLOUDINARY_CLOUD_NAME",
  "CLOUDINARY_API_KEY",
  "CLOUDINARY_API_SECRET",
])
  if (!env[key]?.trim()) throw Error("Missing " + key);
if (env.JWT_SECRET.length < 32) throw Error("Short JWT_SECRET");
cloud.config({
  cloud_name: env.CLOUDINARY_CLOUD_NAME,
  api_key: env.CLOUDINARY_API_KEY,
  api_secret: env.CLOUDINARY_API_SECRET,
  secure: true,
});
const pool = new pg.Pool({ connectionString: env.DATABASE_URL });
const query = async (sql, ...args) => (await pool.query(sql, args)).rows;
await pool.query(
  readFileSync(new URL("./schema.sql", import.meta.url), "utf8"),
);
const origin = env.WEB_ORIGIN || "http://localhost:3000";
const port = Number(env.PORT || env.API_PORT || 3001);
const host = env.API_HOST || "0.0.0.0";
const http = createServer((req, res) => {
  const healthy = req.url === "/health" && ["GET", "HEAD"].includes(req.method);
  res.writeHead(healthy ? 200 : 404, { "Content-Type": "text/plain" });
  res.end(healthy ? "OK" : "Not found");
});
const io = new Server(http, {
  cors: { origin },
  allowRequest: (req, done) => done(null, req.headers.origin === origin),
  maxHttpBufferSize: 8000000,
});
http.listen(port, host, () =>
  console.log(`KeepMyNotes API listening on ${host}:${port}`),
);

const attempts = new Map();
setInterval(() => attempts.clear(), 60000);
const sign = (id, name) =>
  jwt.sign({ id, name, provider: "google" }, env.JWT_SECRET, {
    expiresIn: "7d",
  });
const check = (ok, message = "Access denied") => {
  if (!ok) throw new Error(message, { cause: "public" });
};
io.on("connection", (s) => {
  let current;
  function onPage(id, page, event, ...args) {
    for (const sid of io.sockets.adapter.rooms.get(id) || []) {
      const peer = io.sockets.sockets.get(sid);
      if (peer && peer !== s && peer.data.page === page) {
        if (event === "cursor" || event === "laser")
          peer.volatile.emit(event, ...args);
        else peer.emit(event, ...args);
      }
    }
  }
  function leave() {
    if (current) {
      s.data.slide = null;
      s.leave(current);
      io.to(current).emit("departed", s.id);
    }
    current = null;
  }
  s.on("request", async (message, ack) => {
    const { action, data } = message || {};
    if (typeof ack !== "function") return;
    try {
      let actor;
      const run = async () => {
        const { token, id, key, title } = data;

        if (action === "config")
          return { clientId: env.GOOGLE_CLIENT_ID || "" };
        if (action === "google") {
          check(env.GOOGLE_CLIENT_ID, "Configure GOOGLE_CLIENT_ID on the API.");
          const ip = s.handshake.address;
          attempts.set(ip, (attempts.get(ip) || 0) + 1);
          check(attempts.get(ip) <= 30, "Try again in a minute");
          const ticket = await google
            .verifyIdToken({
              idToken: data.credential,
              audience: env.GOOGLE_CLIENT_ID,
            })
            .catch(() => null);
          const identity = ticket?.getPayload();
          check(
            identity?.sub && identity.email_verified,
            "Google sign-in failed. Please try again.",
          );
          const [account] = await query(
            "insert into km_google_accounts(id,subject,email,display_name) values($1,$2,$3,$4) on conflict(subject) do update set email=excluded.email,display_name=excluded.display_name returning id",
            randomUUID(),
            identity.sub,
            identity.email?.toLowerCase(),
            identity.name || identity.email.split("@")[0],
          );
          return sign(
            account.id,
            identity.name || identity.email.split("@")[0],
          );
        }
        let user;
        try {
          user = jwt.verify(token, env.JWT_SECRET, { algorithms: ["HS256"] });
        } catch {}
        check(
          user?.id && user.provider === "google",
          "Session expired. Continue with Google.",
        );
        actor = user.id;
        if (action === "list") return listLibrary(query, user);
        if (action === "saveComponents") {
          const { items } = data;
          check(
            Array.isArray(items) &&
              items.every(
                (item) =>
                  typeof item?.id === "string" &&
                  Array.isArray(item.elements) &&
                  item.elements.length > 0 &&
                  item.elements.every(
                    (e) =>
                      typeof e?.id === "string" &&
                      typeof e.type === "string" &&
                      !e.fileId &&
                      (!e.link || /^https?:\/\//i.test(e.link)),
                  ),
              ),
            "Use shapes and text in library components.",
          );
          const json = JSON.stringify(items);
          check(Buffer.byteLength(json) <= 4000000, "Library limit is 4 MB.");
          await query(
            "update km_google_accounts set components=$1 where id=$2",
            json,
            user.id,
          );
          return;
        }
        if (action === "templates")
          return query(
            "select id,title,card from km_templates where member=$1 order by lower(title)",
            user.id,
          );
        if (action === "saveTemplate") {
          const card = data.card;
          check(
            typeof title === "string" && title.trim() && title.length <= 80,
            "Enter a template name up to 80 characters.",
          );
          check(
            typeof card?.text === "string" &&
              card.text.trim() &&
              typeof card.lang === "string" &&
              Buffer.byteLength(JSON.stringify(card)) <= 1000000,
            "Choose a nonempty card up to 1 MB.",
          );
          const [created] = await query(
            "insert into km_templates(id,member,title,card) values($1,$2,$3,$4) returning id",
            randomUUID(),
            user.id,
            title.trim(),
            JSON.stringify({ ...card, id: undefined }),
          );
          return created;
        }
        if (action === "deleteTemplate") {
          check(
            (
              await query(
                "delete from km_templates where member=$1 and id=$2 returning id",
                user.id,
                id,
              )
            ).length,
          );
          return;
        }
        if (action === "search")
          return searchContent(query, user.id, data.term, check);
        if (["newFolder", "renameFolder", "removeFolder"].includes(action))
          return folderAction(query, user.id, action, data, check);
        if (action === "organize")
          return organize(query, user.id, id, data, check);
        if (action === "preview") {
          const [row] = await query(
            "select scene,files from km_boards b where b.id=$1 and (owner=$2 or (trashed_at is null and (exists(select 1 from km_library where member=$2 and board=b.id and access_key in (b.editor,b.viewer)) or exists(select 1 from km_direct where member=$2 and board=b.id))))",
            id,
            user.id,
          );
          check(row);
          return row;
        }
        if (action === "create" || action === "rename") {
          check(
            typeof title === "string" && title.trim() && title.length <= 120,
            "Enter a shorter board name",
          );
          if (action === "create") {
            const [created] = await query(
              `with created as (
insert into km_boards(id,owner,title)
select $1::uuid,$2::uuid,$3::text where $4::uuid is null or exists(select 1 from km_folders where id=$4 and member=$2)
returning id,owner)
insert into km_library(member,board,folder) select owner,id,$4 from created returning board as id`,
              randomUUID(),
              user.id,
              title.trim(),
              data.folder ?? null,
            );
            check(created, "Folder unavailable");
            return created;
          }
          const renamed = await query(
            "update km_boards set title=$1,updated=now() where owner=$2 and id=$3 and trashed_at is null returning id",
            title.trim(),
            user.id,
            id,
          );
          check(renamed.length);
          return renamed[0];
        }
        if (action === "leave") {
          leave();
          current = null;
          return;
        }
        check(typeof id === "string" && /^[a-f0-9-]{36}$/.test(id));
        const [b] = await query(
          "select owner,title,editor,viewer,trashed_at,(select permission from km_direct where member=$2 and board=$1) as permission from km_boards where id=$1",
          id,
          user.id,
        );
        check(b);
        const owner = b.owner === user.id;
        if (action === "restore") {
          check(owner && b.trashed_at);
          await query(
            "update km_boards set trashed_at=null, updated=now() where id=$1 and owner=$2",
            id,
            user.id,
          );
          return;
        }
        if (action === "purge") check(owner && b.trashed_at);
        else check(!b.trashed_at);
        if (action === "trash" || action === "delete") {
          check(owner);
          await query(
            "update km_boards set trashed_at=now(),editor=gen_random_uuid(),viewer=gen_random_uuid() where id=$1 and owner=$2",
            id,
            user.id,
          );
          io.to(id).emit("closed", id);
          io.in(id).socketsLeave(id);
          return;
        }
        const direct = !key && b.permission;
        const write = owner || key === b.editor || direct === "editor";
        check(write || key === b.viewer || direct);
        const comment = write || direct === "commenter";
        if (["permissions", "invite", "uninvite"].includes(action)) {
          check(owner);
          const result = await grants(query, check, action, data, origin, user);
          if (action !== "permissions") {
            for (const sid of io.sockets.adapter.rooms.get(id) || []) {
              const peer = io.sockets.sockets.get(sid);
              if (
                peer?.data.direct &&
                peer.data.email === data.email.trim().toLowerCase()
              ) {
                peer.emit("closed", id);
                peer.leave(id);
                io.to(id).emit("departed", peer.id);
              }
            }
          }
          return result;
        }
        if (action === "trash" || action === "delete") check(owner);
        const page = data.page ?? "main";
        check(
          page === "main" ||
            (typeof page === "string" && /^[a-f0-9-]{36}$/.test(page)),
          "Invalid page",
        );
        if (action === "open") {
          const pages = await contents(query, id);
          check(
            pages.some((p) => p.id === page),
            "Page not found",
          );
          s.data.page = page;
          s.data.canPresent = write;
          s.data.direct = !!direct;
          s.data.email = direct
            ? (
                await query(
                  "select email from km_google_accounts where id=$1",
                  user.id,
                )
              )[0]?.email
            : null;
          leave();
          current = id;
          s.join(id);
          clearTimeout(s.expiry);
          s.expiry = setTimeout(
            () => s.disconnect(true),
            Math.max(1, user.exp * 1000 - Date.now()),
          );
          const [board] = await query(
            "select (select components from km_google_accounts where id=$2) as components,case when $4::text='main' then scene else (select scene from km_pages where board=$1 and id::text=$4) end as scene,files from km_boards where id=$1 and trashed_at is null and (owner=$2 or editor::text=$3 or viewer::text=$3 or exists(select 1 from km_direct where board=$1 and member=$2))",
            id,
            user.id,
            key,
            page,
          );
          if (!board) {
            s.leave(id);
            check(false);
          }
          await query(
            "insert into km_library(member,board,access_key,opened) values($1,$2,$3,now()) on conflict(member,board) do update set access_key=excluded.access_key,opened=now()",
            user.id,
            id,
            owner || direct ? null : key,
          );
          s.data.name = user.name;
          const people = Array.from(
            io.sockets.adapter.rooms.get(id) || [],
            (sid) => ({
              id: sid,
              name: io.sockets.sockets.get(sid)?.data.name,
              page: io.sockets.sockets.get(sid)?.data.page,
            }),
          );
          io.to(id).emit("presence", people);
          s.emit("presentation", presenter());
          return {
            ...board,
            accountId: user.id,
            page,
            pages,
            comment,
            people,
            title: b.title,
            name: user.name,
            write,
            links: owner ? { editor: b.editor, viewer: b.viewer } : null,
          };
        }
        if (["discussion", "comment", "resolve", "readAlert"].includes(action))
          return discuss(
            query,
            check,
            user,
            action,
            data,
            page,
            b.owner,
            comment,
            () => io.to(id).emit("discussionChanged", id),
          );
        check(write);
        if (["history", "checkpoint", "restoreVersion"].includes(action)) {
          const result = await history(
            query,
            check,
            user,
            action,
            data,
            page,
            owner,
          );
          if (result.patch) onPage(id, page, "patch", id, result.patch);
          return result;
        }
        if (
          [
            "newPage",
            "renamePage",
            "bookmark",
            "boardLink",
            "removeEntry",
          ].includes(action)
        ) {
          const changed = await changeContents(
            query,
            check,
            user,
            action,
            data,
            page,
          );
          const pages = await contents(query, id);
          io.to(id).emit("contents", id, pages);
          return { id: changed, pages };
        }
        if (action === "save") {
          const patch = data.patch;
          const valid = (patch) =>
            patch &&
            typeof patch === "object" &&
            !Array.isArray(patch) &&
            Object.entries(patch).every(
              ([k, v]) =>
                /^[\w-]{1,100}$/.test(k) &&
                v.id === k &&
                Number.isSafeInteger(v.version) &&
                v.version >= 0 &&
                [
                  "rectangle",
                  "ellipse",
                  "diamond",
                  "arrow",
                  "line",
                  "freedraw",
                  "text",
                  "image",
                  "frame",
                ].includes(v.type) &&
                (!v.link || /^https?:\/\//i.test(v.link)),
            );
          check(
            !data.operation ||
              (typeof data.operation === "string" &&
                /^[0-9a-f-]{36}$/.test(data.operation)),
          );
          check(valid(patch), "Unsupported element or link");
          const merged = await saveScene(
            query,
            check,
            id,
            page,
            user.id,
            key,
            patch,
            data.base,
            valid,
            data.operation,
          );
          onPage(id, page, "patch", id, merged);
          return { patch: merged };
        }
        if (action === "upload") {
          const f = data.file;
          check(
            /^[\w-]{1,100}$/.test(f.id) &&
              /^data:image\/(png|jpeg|webp|gif);base64,/.test(f.dataURL),
            "Use PNG, JPEG, WebP or GIF",
          );
          const asset = await cloud.uploader.upload(f.dataURL, {
            folder: "keepmynotes/" + id,
            type: "authenticated",
            allowed_formats: ["png", "jpg", "jpeg", "webp", "gif"],
          });
          const file = {
            publicId: asset.public_id,
            id: f.id,
            mimeType: f.mimeType,
            created: Date.now(),
            dataURL: cloud.url(asset.public_id, {
              type: "authenticated",
              format: asset.format,
              sign_url: true,
              secure: true,
              version: asset.version,
            }),
          };
          const updated = await query(
            "update km_boards set files=files || $1::jsonb where id=$2 and trashed_at is null and (owner=$3 or editor::text=$4 or exists(select 1 from km_direct where board=$2 and member=$3 and permission='editor')) returning id",
            JSON.stringify({ [f.id]: file }),
            id,
            user.id,
            key,
          );
          if (!updated.length) {
            await cloud.uploader.destroy(asset.public_id, {
              type: "authenticated",
            });
            check(false);
          }
          s.to(id).emit("file", id, file);
          return file;
        }
        check(owner);
        if (action === "revoke" || action === "purge") {
          if (action === "purge") {
            const [removed] = await query(
              "delete from km_boards where id=$1 and trashed_at is not null returning files",
              id,
            );
            for (const file of Object.values(removed?.files || {})) {
              if (file.publicId)
                cloud.uploader
                  .destroy(file.publicId, {
                    type: "authenticated",
                    invalidate: true,
                  })
                  .catch(() => console.warn("Cloudinary cleanup failed"));
            }
          } else
            await query(
              "update km_boards set editor=gen_random_uuid(),viewer=gen_random_uuid() where id=$1",
              id,
            );
          io.to(id).emit("closed", id);
          io.in(id).socketsLeave(id);
          return;
        }
        check(false);
      };
      const value = await run();
      if (
        [
          "newPage",
          "renamePage",
          "bookmark",
          "boardLink",
          "removeEntry",
          "comment",
          "resolve",
          "rename",
          "invite",
          "uninvite",
          "revoke",
        ].includes(action)
      ) {
        const page = action === "newPage" ? value.id : data.page || "main";
        await query(
          "insert into km_versions(board,page,revision,actor,kind) values($1,$2,0,$3,$4)",
          data.id,
          page,
          actor,
          action,
        ).catch(() => console.warn("Activity entry unavailable"));
      }
      ack({ value });
    } catch (e) {
      ack({
        error:
          e.http_code === 403 && action === "upload"
            ? "Cloudinary denied upload. Check create permission."
            : e.cause === "public"
              ? e.message
              : e.name?.includes("Token")
                ? "Session expired. Sign in again."
                : "Request failed. Check server configuration and file size.",
      });
    }
  });
  function presenter() {
    for (const sid of io.sockets.adapter.rooms.get(current) || []) {
      const peer = io.sockets.sockets.get(sid);
      if (peer?.data.page === s.data.page && peer.data.slide)
        return { id: sid, name: peer.data.name, slide: peer.data.slide };
    }
    return null;
  }
  s.on("presentation", (slide, ack) => {
    if (typeof ack !== "function") return;
    if (!current || !s.rooms.has(current))
      return ack({ error: "Open a board first." });
    const active = presenter();
    if (slide === undefined || slide === null) return ack({ active });
    if (!s.data.canPresent) return ack({ error: "Editing access required." });
    if (active && active.id !== s.id)
      return ack({ error: "Another participant is presenting." });
    if (
      slide !== false &&
      (typeof slide !== "string" || !/^[\w-]{1,100}$/.test(slide))
    )
      return ack({ error: "Invalid slide." });
    s.data.slide = slide || null;
    const next = presenter();
    onPage(current, s.data.page, "presentation", next);
    ack({ active: next });
  });
  s.on("laser", (p) => {
    if (!current || !s.rooms.has(current) || !s.data.slide) return;
    if (p === null)
      return onPage(current, s.data.page, "laser", s.id, s.data.slide, null);
    if (![p?.x, p?.y].every((n) => Number.isFinite(n) && n >= 0 && n <= 1))
      return;
    const now = Date.now();
    if (now - (s.data.laserTime || 0) < 15) return;
    s.data.laserTime = now;
    onPage(current, s.data.page, "laser", s.id, s.data.slide, {
      x: p.x,
      y: p.y,
    });
  });
  s.on("viewport", (v) => {
    if (
      current &&
      s.rooms.has(current) &&
      [v?.x, v?.y, v?.zoom].every(Number.isFinite) &&
      v.zoom >= 0.1 &&
      v.zoom <= 30
    )
      onPage(current, s.data.page, "viewport", s.id, {
        x: v.x,
        y: v.y,
        zoom: v.zoom,
      });
  });
  s.on("cursor", (p) => {
    if (
      current &&
      s.rooms.has(current) &&
      Number.isFinite(p?.x) &&
      Number.isFinite(p?.y)
    )
      onPage(current, s.data.page, "cursor", s.id, { ...p, name: s.data.name });
  });
  s.on("disconnect", () => {
    leave();
    clearTimeout(s.expiry);
  });
});
