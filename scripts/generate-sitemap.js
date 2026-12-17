// Membuat sitemap.xml dari halaman HTML yang ada di repo ini.
// Pakai: node scripts/generate-sitemap.js   (jalankan dari akar repo; juga cocok sebagai Build command Cloudflare Pages)
// Yang TIDAK dimasukkan: /wp-json/, /author/, /cms/, /wp-content/, halaman paginasi (/page/N/),
// halaman noindex, halaman redirect (meta refresh / "Redirecting"), halaman kosong, dan halaman
// yang canonical-nya mengarah ke URL lain.
// Sitemap lama peninggalan WordPress (sitemap_index.xml, *-sitemap*.xml, main-sitemap.xsl) dihapus.
const fs = require("fs");
const path = require("path");

const DOMAIN = process.env.SITE_DOMAIN || "indonesiayanwoo.com";
const ORIGIN = "https://" + DOMAIN;
const ROOT = process.cwd();

const SKIP_DIRS = new Set([
  ".git", ".github", "node_modules", "cms", "_cms", "wp-json", "wp-admin", "wp-content",
  "wp-includes", "author", "cdn-cgi", "handoff", "reports", "scripts", "feed", "comments", "tag",
]);
const SKIP_FILES = new Set(["404.html", "500.html"]);
const LEGACY = [/^sitemap_index\.xml$/, /^wp-sitemap.*\.xml$/, /^[\w-]+-sitemap\d*\.xml$/, /^main-sitemap\.xsl$/, /^sitemap\.xsl$/];

function walk(dir, out) {
  out = out || [];
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const st = fs.statSync(full);
    if (st.isDirectory()) {
      if (!SKIP_DIRS.has(name)) walk(full, out);
    } else if (name.endsWith(".html") && !SKIP_FILES.has(name)) {
      out.push(full);
    }
  }
  return out;
}

function urlPath(file) {
  let p = "/" + path.relative(ROOT, file).split(path.sep).join("/");
  if (p.endsWith("/index.html")) p = p.slice(0, -"index.html".length);
  else if (p === "/index.html") p = "/";
  else p = p.slice(0, -".html".length); // Cloudflare Pages menayangkan /nama tanpa .html
  return p;
}

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const strip = (s) => s.replace(/\.html$/, "").replace(/\/$/, "");

const entries = [];
for (const file of walk(ROOT)) {
  const html = fs.readFileSync(file, "utf8");
  if (html.trim().length < 200) continue; // file kosong
  const head = html.slice(0, 20000);
  if (/<meta[^>]+name=["']robots["'][^>]*noindex/i.test(head)) continue;
  if (/<meta[^>]+http-equiv=["']refresh["']/i.test(head)) continue;
  const t = head.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (t && t[1].trim().toLowerCase().startsWith("redirecting")) continue;

  let p = urlPath(file);
  if (/\/page\/\d+\/?$/.test(p)) continue; // paginasi arsip

  const canon = head.match(/<link[^>]+rel=["']canonical["'][^>]*href=["']([^"']+)["']/i)
    || head.match(/<link[^>]+href=["']([^"']+)["'][^>]*rel=["']canonical["']/i);
  if (canon) {
    try {
      const u = new URL(canon[1], ORIGIN);
      if (u.host.replace(/^www\./, "") !== DOMAIN) continue; // canonical ke situs lain
      if (strip(u.pathname) !== strip(p)) continue; // canonical ke halaman lain
      p = u.pathname;
    } catch (e) { /* abaikan canonical rusak */ }
  }

  const mod = html.match(/article:modified_time["'][^>]*content=["'](\d{4}-\d{2}-\d{2})/i)
    || html.match(/"dateModified"\s*:\s*"(\d{4}-\d{2}-\d{2})/);
  entries.push({ loc: ORIGIN + p, lastmod: mod ? mod[1] : null });
}

const seen = new Set();
const unique = entries.filter((e) => !seen.has(e.loc) && seen.add(e.loc)).sort((a, b) => a.loc.localeCompare(b.loc));
if (unique.length > 50000) throw new Error("Lebih dari 50.000 URL: pecah menjadi beberapa sitemap.");

const lines = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'];
for (const e of unique) {
  lines.push("  <url>", "    <loc>" + esc(e.loc) + "</loc>");
  if (e.lastmod) lines.push("    <lastmod>" + e.lastmod + "</lastmod>");
  lines.push("  </url>");
}
lines.push("</urlset>", "");
fs.writeFileSync(path.join(ROOT, "sitemap.xml"), lines.join("\n"));

for (const name of fs.readdirSync(ROOT)) {
  if (name !== "sitemap.xml" && LEGACY.some((re) => re.test(name))) {
    fs.unlinkSync(path.join(ROOT, name));
    console.log("dihapus (sitemap lama):", name);
  }
}
console.log("sitemap.xml: " + unique.length + " URL untuk " + DOMAIN);
