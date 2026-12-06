// Usage: node landing/set-domain.mjs https://www.example.com
// Replaces the __SITE_URL__ placeholder in the files below with your real domain (no trailing slash).
// Canonical, og:url, og:image, JSON-LD ids, robots.txt and sitemap.xml all need an absolute URL.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const arg = process.argv[2];
if (!arg || !/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}$/i.test(arg)) {
  console.error("Give the site origin, e.g. node landing/set-domain.mjs https://www.example.com");
  process.exit(1);
}
const dir = dirname(fileURLToPath(import.meta.url));
let n = 0;
for (const f of ["index.html", "robots.txt", "sitemap.xml"]) {
  const p = join(dir, f);
  const s = readFileSync(p, "utf8");
  n += (s.match(/__SITE_URL__/g) || []).length;
  writeFileSync(p, s.replaceAll("__SITE_URL__", arg));
}
console.log("Replaced " + n + " placeholders with " + arg);
