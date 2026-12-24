import { copyFileSync, cpSync, mkdirSync } from "node:fs";
const pdf = new URL("./node_modules/pdfjs-dist/", import.meta.url);
const dest = new URL("./public/pdfjs/", import.meta.url);
mkdirSync(dest, { recursive: true });
for (const name of ["pdf.min.mjs", "pdf.worker.min.mjs"])
  copyFileSync(new URL("build/" + name, pdf), new URL(name, dest));
for (const dir of ["cmaps", "standard_fonts", "wasm"])
  cpSync(new URL(dir, pdf), new URL(dir, dest), { recursive: true });
// Serve the prebuilt diagram engine on demand, outside the editor bundle.
copyFileSync(
  new URL("./node_modules/mermaid/dist/mermaid.min.js", import.meta.url),
  new URL("./public/mermaid.min.js", import.meta.url),
);
/** @type {import('next').NextConfig} */
const nextConfig = { devIndicators: false };

export default nextConfig;
