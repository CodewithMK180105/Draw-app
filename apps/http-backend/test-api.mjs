// Only launched by pytest. Never read .env or open external connections.
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";
import mail from "nodemailer";
mail.createTransport = () => ({sendMail: async () => ({accepted:["test"]})});
import { OAuth2Client } from "google-auth-library";
import { v2 as cloud } from "cloudinary";
import { randomUUID } from "node:crypto";
const db = new PGlite();
await db.waitReady;
Object.assign(process.env, {
  DATABASE_URL: "postgres://unused",
  JWT_SECRET: randomUUID(),
  GOOGLE_CLIENT_ID: "test-client",
  SMTP_URL: "smtp://localhost",
  MAIL_FROM: "app@example.test",
  CLOUDINARY_API_KEY: "dummy",
  CLOUDINARY_API_SECRET: "dummy",
  CLOUDINARY_CLOUD_NAME: "dummy",
});
pg.Pool = class {
  async query(sql, args) {
    if (!args) return db.exec(sql);
    return db.query(sql, args);
  }
};
OAuth2Client.prototype.verifyIdToken = async ({ idToken, audience }) => {
  if (audience !== "test-client" || !idToken?.startsWith("fixture-"))
    throw Error("Invalid identity");
  return {
    getPayload: () => ({
      sub: idToken,
      email: idToken.slice(8)+"@example.test",
      name: idToken.slice(8),
      email_verified: idToken !== "fixture-unverified",
    }),
  };
};
cloud.uploader.upload = async (data, opts) => ({
  public_id: opts.folder + "/" + randomUUID(),
  format: "png",
  version: 1,
});
cloud.uploader.destroy = async () => ({ result: "ok" });
await import("./server.mjs");
