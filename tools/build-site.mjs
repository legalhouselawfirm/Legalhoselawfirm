// tools/build-site.mjs — production build for legalhouselawfirm.com (run by Vercel).
//
// You keep editing the .jsx files and index.html exactly as before. On every
// deploy this script writes a production copy of the site to dist/ in which:
//   1. every <script type="text/babel" src="X.jsx"> in index.html is compiled
//      ahead of time (same Babel version and settings the browser used), so
//      visitors no longer download the 3 MB in-browser Babel compiler;
//   2. React and ReactDOM are the production builds, served from this site;
//   3. the homepage HTML is pre-filled with the rendered page, so search
//      engines and AI crawlers can read it without running JavaScript.
// If pre-filling fails for any reason, the build still succeeds without it.
//
// Local preview is unchanged: open index.html as before (it still uses Babel).

import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync, cpSync, readdirSync, statSync, rmSync, existsSync } from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(process.env.SITE_ROOT || join(HERE, '..'));
const OUT = join(ROOT, 'dist');
const APP = '_app';

// Never published: build tooling, sources for generated pages, repo files.
const SKIP = new Set(['.git', '.github', 'node_modules', 'dist', '.vercel', 'package.json', 'package-lock.json',
  'vercel.json', 'tools', 'content', 'README.md', '.gitignore', '.vercelignore']);

const hash = (s) => createHash('sha256').update(s).digest('hex').slice(0, 10);

// 1. Copy the site as-is.
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
for (const name of readdirSync(ROOT)) {
  if (SKIP.has(name)) continue;
  cpSync(join(ROOT, name), join(OUT, name), { recursive: true });
}
mkdirSync(join(OUT, APP), { recursive: true });

// 2. Production React, self-hosted.
const vendor = {};
for (const [pkg, file] of [['react', 'umd/react.production.min.js'], ['react-dom', 'umd/react-dom.production.min.js']]) {
  const src = readFileSync(join(dirname(require.resolve(`${pkg}/package.json`)), file), 'utf8');
  const name = `${pkg}.production.min.js`;
  writeFileSync(join(OUT, APP, name), src);
  vendor[pkg] = { src, url: `/${APP}/${name}?v=${hash(src)}` };
}

// 2b. Icons: self-host the Lucide set instead of fetching each one from unpkg "@latest".
let iconBase = null;
try {
  const iconsDir = join(dirname(require.resolve('lucide-static/package.json')), 'icons');
  cpSync(iconsDir, join(OUT, APP, 'icons'), { recursive: true });
  iconBase = `/${APP}/icons/`;
} catch (err) {
  console.warn(`Icons stay on the CDN (lucide-static not installed): ${err.message}`);
}

// 3. Compile the Babel scripts exactly as @babel/standalone does in the browser
//    (presets react + env, the same three plugins).
const Babel = require('@babel/standalone');
const BABEL_OPTS = {
  presets: ['react', 'env'],
  plugins: ['transform-class-properties', 'transform-object-rest-spread', 'transform-flow-strip-types'],
};

let html = readFileSync(join(ROOT, 'index.html'), 'utf8');
const compiled = []; // { file, code } in page order

html = html.replace(/<script\s+type="text\/babel"\s+src="([^"]+)"\s*>\s*<\/script>/g, (tag, src) => {
  const file = src.split('?')[0];
  let code = Babel.transform(readFileSync(join(ROOT, file), 'utf8'), { ...BABEL_OPTS, filename: file }).code;
  if (iconBase) code = code.replace(/https:\/\/unpkg\.com\/lucide-static@[^/]+\/icons\//g, iconBase);
  const outName = file.replace(/\.jsx?$/, '') + '.js';
  writeFileSync(join(OUT, APP, outName), code);
  compiled.push({ file, code });
  return `<script defer src="/${APP}/${outName}?v=${hash(code)}"></script>`;
});
if (!compiled.length) throw new Error('No text/babel scripts found in index.html — nothing to compile.');

// Swap the CDN development React for the self-hosted production build; drop Babel.
const before = html;
html = html
  .replace(/<script[^>]+unpkg\.com\/react@[^"]*\/umd\/react\.development\.js"[^>]*><\/script>/, `<script defer src="${vendor.react.url}"></script>`)
  .replace(/<script[^>]+unpkg\.com\/react-dom@[^"]*\/umd\/react-dom\.development\.js"[^>]*><\/script>/, `<script defer src="${vendor['react-dom'].url}"></script>`)
  .replace(/<script[^>]+unpkg\.com\/@babel\/standalone[^"]*"[^>]*><\/script>\s*/, '');
if (html === before || /babel\.min\.js|react\.development\.js|react-dom\.development\.js/.test(html)) {
  throw new Error('Could not swap the React/Babel script tags in index.html — check their format.');
}

// 4. Pre-fill #root with the rendered homepage (best effort).
try {
  const store = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear() }; };
  const noop = () => {};
  const el = () => ({ style: {}, classList: { add: noop, remove: noop, contains: () => false, toggle: noop }, setAttribute: noop, getAttribute: () => null, appendChild: noop, removeChild: noop, addEventListener: noop, removeEventListener: noop, querySelector: () => null, querySelectorAll: () => [] });
  const React = require('react');
  const ReactDOMServer = require('react-dom/server');
  let rootElement = null;
  const sandbox = {
    React,
    ReactDOM: { createRoot: () => ({ render: (e) => { rootElement = e; }, unmount: noop }), render: (e) => { rootElement = e; } },
    console: { log: noop, info: noop, warn: noop, error: noop, debug: noop },
    setTimeout: () => 0, clearTimeout: noop, setInterval: () => 0, clearInterval: noop,
    requestAnimationFrame: () => 0, cancelAnimationFrame: noop,
    sessionStorage: store(), localStorage: store(),
    location: { href: 'https://legalhouselawfirm.com/', pathname: '/', search: '', hash: '', origin: 'https://legalhouselawfirm.com', host: 'legalhouselawfirm.com' },
    history: { pushState: noop, replaceState: noop, back: noop, state: null },
    navigator: { userAgent: 'prerender', language: 'en-IN', clipboard: { writeText: async () => {} } },
    innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1, scrollY: 0, pageYOffset: 0,
    matchMedia: () => ({ matches: false, addEventListener: noop, removeEventListener: noop, addListener: noop, removeListener: noop }),
    addEventListener: noop, removeEventListener: noop, scrollTo: noop, open: noop,
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    IntersectionObserver: class { observe() {} unobserve() {} disconnect() {} },
    ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
    URL, URLSearchParams, Date, Math, JSON, Promise, encodeURIComponent, decodeURIComponent,
  };
  sandbox.document = { getElementById: () => el(), querySelector: () => null, querySelectorAll: () => [], createElement: el, addEventListener: noop, removeEventListener: noop, body: el(), documentElement: el(), head: el(), title: '' };
  sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  // data.js and every other plain script on the page, then the compiled components, in page order.
  const plain = [...readFileSync(join(ROOT, 'index.html'), 'utf8').matchAll(/<script\s+src="([^"]+)"\s*><\/script>/g)]
    .map((m) => m[1].split('?')[0]).filter((s) => !/^https?:/.test(s));
  for (const s of plain) vm.runInContext(readFileSync(join(ROOT, s), 'utf8'), ctx, { filename: s });
  for (const { file, code } of compiled) vm.runInContext(code, ctx, { filename: file });
  if (!rootElement) throw new Error('App did not call createRoot().render()');
  const markup = ReactDOMServer.renderToString(rootElement);
  if (markup.length < 2000) throw new Error(`Rendered markup suspiciously small (${markup.length} chars)`);
  html = html.replace(/<div id="root"><\/div>/, `<div id="root">${markup}</div>`);
  console.log(`Pre-filled homepage: ${markup.length.toLocaleString()} characters of HTML.`);
} catch (err) {
  console.warn(`Homepage pre-fill skipped (site still works, just without pre-filled HTML): ${err.message}`);
}

// The page language, for search engines and screen readers.
html = html.replace(/<html(?![^>]*\blang=)([^>]*)>/i, '<html lang="en"$1>');

writeFileSync(join(OUT, 'index.html'), html);

// 5. Vercel Web Analytics on every published page (cookie-free, so no consent banner needed).
const ANALYTICS = '<script>window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };</script>\n<script defer src="/_vercel/insights/script.js"></script>\n';
let tagged = 0;
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { walk(p); continue; }
    if (!name.endsWith('.html') || name.startsWith('index-print')) continue;
    const page = readFileSync(p, 'utf8');
    if (page.includes('/_vercel/insights/script.js') || !page.includes('</head>')) continue;
    writeFileSync(p, page.replace('</head>', `${ANALYTICS}</head>`));
    tagged++;
  }
};
walk(OUT);
console.log(`Analytics added to ${tagged} page(s).`);

// 6. IndexNow: on live deploys, tell Bing (also Yandex, Seznam, Naver) about pages
//    added or changed in the last two days, so new blogs are crawled within minutes.
const INDEXNOW_KEY = '535f57cc96623cf8ccfdd36d19e639eb';
writeFileSync(join(OUT, `${INDEXNOW_KEY}.txt`), INDEXNOW_KEY);
if (process.env.VERCEL_ENV === 'production') {
  try {
    const sitemap = readFileSync(join(OUT, 'sitemap.xml'), 'utf8');
    const cutoff = Date.now() - 2 * 86400000;
    const urls = [...sitemap.matchAll(/<url>([\s\S]*?)<\/url>/g)]
      .map((m) => ({ loc: (m[1].match(/<loc>([^<]+)/) || [])[1], lastmod: (m[1].match(/<lastmod>([^<]+)/) || [])[1] }))
      .filter((u) => u.loc && (!u.lastmod || Date.parse(u.lastmod) >= cutoff))
      .map((u) => u.loc.trim());
    if (urls.length) {
      const res = await fetch('https://api.indexnow.org/indexnow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ host: 'legalhouselawfirm.com', key: INDEXNOW_KEY, keyLocation: `https://legalhouselawfirm.com/${INDEXNOW_KEY}.txt`, urlList: urls.slice(0, 10000) }),
        signal: AbortSignal.timeout(8000),
      });
      console.log(`IndexNow: notified ${urls.length} URL(s), response ${res.status}.`);
    } else {
      console.log('IndexNow: no recently changed URLs to notify.');
    }
  } catch (err) {
    console.warn(`IndexNow ping skipped (site unaffected): ${err.message}`);
  }
}
console.log(`Compiled ${compiled.length} script(s); production React in place; output in ${relative(ROOT, OUT)}/.`);
