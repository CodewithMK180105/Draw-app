import {copyFileSync} from "node:fs"
// Serve the prebuilt diagram engine on demand, outside the editor bundle.
copyFileSync(new URL("./node_modules/mermaid/dist/mermaid.min.js",import.meta.url),new URL("./public/mermaid.min.js",import.meta.url))
/** @type {import('next').NextConfig} */
const nextConfig = { devIndicators: false };

export default nextConfig;
