import {createServer} from "node:http";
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
const port = Number(env.API_PORT || 3001);
const http=createServer();
const io = new Server(http, {
  cors: { origin },
  allowRequest: (req, done) => done(null, req.headers.origin === origin),
  maxHttpBufferSize: 8000000,
});
http.listen(port,env.API_HOST, () =>
  console.log("KeepMyNotes API listening on " + port),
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
  function leave() {
    if (current) {
      s.leave(current);
      io.to(current).emit("departed", s.id);
    }
    current = null;
  }
  s.on("request", async (message, ack) => {
    const { action, data } = message || {};
    if (typeof ack !== "function") return;
    try {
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
            "insert into km_google_accounts(id,subject) values($1,$2) on conflict(subject) do update set subject=excluded.subject returning id",
            randomUUID(),
            identity.sub,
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
        if (action === "list")
          return {
            name: user.name,
            boards: await query(
              "select id,title,updated from km_boards where owner=$1 order by updated desc",
              user.id,
            ),
          };
        if (action === "create" || action === "rename") {
          check(
            typeof title === "string" && title.trim() && title.length <= 120,
            "Enter a shorter board name",
          );
          if (action === "create")
            return (
              await query(
                "insert into km_boards(id,owner,title) values($1,$2,$3) returning id",
                randomUUID(),
                user.id,
                title.trim(),
              )
            )[0];
          const renamed = await query(
            "update km_boards set title=$1,updated=now() where owner=$2 and id=$3 returning id",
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
          "select owner,title,editor,viewer from km_boards where id=$1",
          id,
        );
        check(b);
        const owner = b.owner === user.id;
        const write = owner || key === b.editor;
        check(write || key === b.viewer);
        if (action === "open") {
          leave();
          current = id;
          s.join(id);
          clearTimeout(s.expiry);
          s.expiry = setTimeout(
            () => s.disconnect(true),
            Math.max(1, user.exp * 1000 - Date.now()),
          );
          const [board] = await query(
            "select scene,files from km_boards where id=$1 and (owner=$2 or editor::text=$3 or viewer::text=$3)",
            id,
            user.id,
            key,
          );
          if (!board) {
            s.leave(id);
            check(false);
          }
          s.data.name = user.name;
          const people = Array.from(
            io.sockets.adapter.rooms.get(id) || [],
            (sid) => ({
              id: sid,
              name: io.sockets.sockets.get(sid)?.data.name,
            }),
          );
          io.to(id).emit("presence", people);
          return {
            ...board,
            people,
            title: b.title,
            name: user.name,
            write,
            links: owner ? { editor: b.editor, viewer: b.viewer } : null,
          };
        }
        check(write);
        if (action === "save") {
          const patch = data.patch;
          check(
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
              ),
            "Unsupported element or link",
          );
          const rows = await query(
            "update km_boards set scene=scene || $1::jsonb,updated=now() where id=$2 and (owner=$3 or editor::text=$4) returning id",
            JSON.stringify(patch),
            id,
            user.id,
            key,
          );
          check(rows.length);
          s.to(id).emit("patch", id, patch);
          return;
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
            "update km_boards set files=files || $1::jsonb where id=$2 and (owner=$3 or editor::text=$4) returning id",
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
        if (action === "revoke" || action === "delete") {
          if (action === "delete") {
            const [removed] = await query(
              "delete from km_boards where id=$1 returning files",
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
      ack({ value: await run() });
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
  s.on("cursor", (p) => {
    if (
      current &&
      s.rooms.has(current) &&
      Number.isFinite(p?.x) &&
      Number.isFinite(p?.y)
    )
      s.volatile.to(current).emit("cursor", s.id, { ...p, name: s.data.name });
  });
  s.on("disconnect", () => {
    leave();
    clearTimeout(s.expiry);
  });
});
