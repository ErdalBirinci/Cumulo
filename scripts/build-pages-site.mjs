/**
 * Builds the GitHub Pages copy of the Cumulo landing page in every supported language.
 *
 * For each locale it opens the rendered page on a running web server, inlines the compiled
 * stylesheet, copies the landing images and icons, strips the Next.js runtime, and rewrites app
 * links (sign in, sign up, privacy) to the live app. The language menu points at the matching
 * static page under site/<locale>/. The English page is also written to site/index.html.
 *
 * Usage:
 *   npm run build
 *   npm run start --workspace cumulo-web &
 *   node scripts/build-pages-site.mjs
 *
 * Env:
 *   PAGES_CAPTURE_URL  server to capture (default http://127.0.0.1:3000)
 *   PAGES_APP_URL      live app for app links (default https://cumulo-web.onrender.com)
 */
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const CAPTURE_URL = process.env.PAGES_CAPTURE_URL ?? "http://127.0.0.1:3000";
const APP_URL = process.env.PAGES_APP_URL ?? "https://cumulo-web.onrender.com";
const SITE_URL = "https://erdalbirinci.github.io/Cumulo";
const LOCALES = ["en", "tr", "de", "es", "fr", "ar"];
// Replaced with "./" for the root page and "../" for the locale pages.
const PREFIX = "__PREFIX__";

const root = process.cwd();
const webDir = path.join(root, "apps/web");
const siteDir = path.join(root, "site");
const chunksDir = path.join(webDir, ".next/static/chunks");

const cssFiles = fs.existsSync(chunksDir)
  ? fs.readdirSync(chunksDir).filter((file) => file.endsWith(".css"))
  : [];
if (cssFiles.length !== 1) {
  console.error(
    `Expected one CSS file in apps/web/.next/static/chunks, found ${cssFiles.length}. Run npm run build first.`,
  );
  process.exit(1);
}
const css = fs.readFileSync(path.join(chunksDir, cssFiles[0]), "utf8");

const themeScript = `<script>(function(){var d=false;try{var t=localStorage.getItem("theme");d=t==="dark"||(!t&&window.matchMedia("(prefers-color-scheme: dark)").matches);}catch(e){}document.documentElement.classList.remove("light","dark");document.documentElement.classList.add(d?"dark":"light");})();</script>`;

const runtimeScript = `<script>
(function () {
  var rootEl = document.documentElement;
  var toggle = document.querySelector("[data-theme-toggle]");
  if (toggle) {
    toggle.addEventListener("click", function () {
      var dark = !rootEl.classList.contains("dark");
      rootEl.classList.remove("light", "dark");
      rootEl.classList.add(dark ? "dark" : "light");
      try { localStorage.setItem("theme", dark ? "dark" : "light"); } catch (e) {}
    });
  }
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("${PREFIX}sw.js").catch(function () {});
    });
  }
})();
</script>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });

async function capture(locale) {
  const response = await page.goto(`${CAPTURE_URL}/${locale}`, {
    waitUntil: "networkidle",
    timeout: 60_000,
  });
  if (!response || response.status() !== 200) {
    throw new Error(`Capture failed: ${CAPTURE_URL}/${locale} answered ${response?.status()}`);
  }

  await page.evaluate((prefix) => {
    // The theme script below picks the class; do not bake next-themes' capture-time state in.
    document.documentElement.classList.remove("light", "dark");
    document.documentElement.removeAttribute("style");

    // Images: use the original files instead of the Next image optimizer.
    for (const img of document.querySelectorAll("img")) {
      const raw = img.getAttribute("src") ?? "";
      let target = null;
      if (raw.startsWith("/_next/image")) {
        target = new URL(raw, location.origin).searchParams.get("url");
      } else if (raw.startsWith("/landing/")) {
        target = raw;
      }
      if (target) img.setAttribute("src", target);
      img.removeAttribute("srcset");
      img.removeAttribute("srcSet");
    }

    // Mark the theme toggle for the runtime script; its label differs per language.
    for (const button of document.querySelectorAll("header button")) {
      if (button.querySelector("svg.lucide-sun, svg.lucide-moon")) {
        button.setAttribute("data-theme-toggle", "");
      }
    }

    // Language menu: links to the static page of each language instead of JS-only buttons.
    for (const button of document.querySelectorAll("header details button[lang]")) {
      const lang = button.getAttribute("lang");
      if (!lang) continue;
      const link = document.createElement("a");
      link.setAttribute("href", `${prefix}${lang}/`);
      for (const attribute of button.attributes) {
        if (attribute.name === "disabled" || attribute.name === "type") continue;
        link.setAttribute(attribute.name, attribute.value);
      }
      link.innerHTML = button.innerHTML;
      button.replaceWith(link);
    }

    // No Next.js runtime on the static copy.
    for (const element of document.querySelectorAll(
      'script, link[rel="preload"][as="script"], link[rel="preload"][as="image"], link[rel="stylesheet"]',
    )) {
      element.remove();
    }
  }, PREFIX);

  let html = await page.content();

  // Strip any script or preload tags that were not part of the DOM query (for example in comments).
  html = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<link\b[^>]*\brel="preload"[^>]*>/gi, "")
    .replace(/<link\b[^>]*\brel="stylesheet"[^>]*>/gi, "");

  const replaceAll = (search, replacement) => {
    html = html.split(search).join(replacement);
  };

  // Public assets live under the /Cumulo/ sub-path on GitHub Pages.
  replaceAll('href="/manifest.webmanifest"', `href="${PREFIX}manifest.webmanifest"`);
  replaceAll('href="/icon.svg', `href="${PREFIX}icon.svg`);
  replaceAll('href="/icons/', `href="${PREFIX}icons/`);
  replaceAll('src="/landing/', `src="${PREFIX}landing/`);
  replaceAll("http://localhost:3000/landing/", `${SITE_URL}/landing/`);
  replaceAll("http://localhost:3000", APP_URL);
  html = html.replace(
    /href="\/(en|tr|de|es|fr|ar)(?=["/#?])/g,
    (_match, lang) => `href="${APP_URL}/${lang}`,
  );

  const leftovers = [
    ...html.matchAll(/(?:src|href|srcSet|imageSrcSet)="[^"]*(?:\/_next\/|localhost:3000)[^"]*"/gi),
  ];
  if (leftovers.length > 0) {
    throw new Error(
      `Unexpected references remain in ${locale}: ${leftovers
        .slice(0, 5)
        .map((match) => match[0])
        .join(", ")}`,
    );
  }

  // Same look as the app: the compiled stylesheet inline, plus a tiny theme script that mirrors
  // next-themes (class attribute, default from the operating system).
  html = html.replace("</head>", () => `<style>${css}</style>${themeScript}</head>`);
  html = html.replace("</body>", () => `${runtimeScript}</body>`);
  return html;
}

const pages = new Map();
for (const locale of LOCALES) {
  pages.set(locale, await capture(locale));
  console.log(`captured /${locale}`);
}
await browser.close();

// Copy the assets the pages and the manifest refer to.
const publicDir = path.join(webDir, "public");
for (const dir of ["landing", "icons"]) {
  const from = path.join(publicDir, dir);
  const to = path.join(siteDir, dir);
  fs.mkdirSync(to, { recursive: true });
  for (const file of fs.readdirSync(from)) {
    fs.copyFileSync(path.join(from, file), path.join(to, file));
  }
}
fs.copyFileSync(path.join(webDir, "src/app/icon.svg"), path.join(siteDir, "icon.svg"));
fs.copyFileSync(path.join(publicDir, "favicon.ico"), path.join(siteDir, "favicon.ico"));
fs.rmSync(path.join(siteDir, "assets"), { recursive: true, force: true });

fs.mkdirSync(siteDir, { recursive: true });
const outputs = [["site/index.html", pages.get("en").replaceAll(PREFIX, "./")]];
for (const locale of LOCALES) {
  fs.mkdirSync(path.join(siteDir, locale), { recursive: true });
  outputs.push([`site/${locale}/index.html`, pages.get(locale).replaceAll(PREFIX, "../")]);
}

for (const [file, content] of outputs) {
  if (content.includes(PREFIX)) {
    throw new Error(`Unresolved ${PREFIX} in ${file}`);
  }
  fs.writeFileSync(path.join(root, file), content);
}
console.log(
  `Wrote ${outputs.length} pages (${LOCALES.join(", ")}) with inline CSS ${cssFiles[0]}`,
);
