#!/usr/bin/env node
// Legal House blog covers ("posters").
// Draws one cover per post in content/blog/posts.json, in the theme its
// published date falls on (content/blog/themes.json), and writes:
//   blog/covers/<slug>.jpg        1200x630, for og:image / LinkedIn / WhatsApp previews
//   blog/covers/<slug>-1200.webp  1200x630, article hero and feature card
//   blog/covers/<slug>-640.webp    640x336, cards in the grid
// Only covers that are missing or out of date are drawn; pass --all to redraw every one.
//
// Needs one dev package that Vercel never runs: `npm i --no-save sharp` (or have it on NODE_PATH).
// Text is drawn by sharp's SVG renderer (librsvg + Pango), which shapes Hindi correctly.
// Fonts are in tools/fonts (SIL Open Font Licence) and are loaded through a private fontconfig file.
// Run before tools/build-blog.mjs and commit the images with the pages.

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FONT_DIR = join(ROOT, 'tools/fonts');
// Point fontconfig at our fonts only, before sharp loads.
const fcDir = join(tmpdir(), 'lh-covers-fc');
mkdirSync(join(fcDir, 'cache'), { recursive: true });
writeFileSync(join(fcDir, 'fonts.conf'), `<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig><dir>${FONT_DIR}</dir><cachedir>${join(fcDir, 'cache')}</cachedir></fontconfig>`);
process.env.FONTCONFIG_FILE = join(fcDir, 'fonts.conf');
const require = createRequire(join(process.cwd(), 'x.js'));
const sharp = require('sharp');

const W = 1200, H = 630;
const F = {
  serif: 'Cormorant Garamond',          // English headline (Bold), reference line (SemiBold Italic)
  deva: 'Martel ExtraBold',             // Hindi headline
  devaSm: 'Mukta SemiBold',             // Hindi reference line
  sans: 'DM Sans',                      // labels
};

const themesFile = JSON.parse(readFileSync(join(ROOT, 'content/blog/themes.json'), 'utf8'));
const categories = JSON.parse(readFileSync(join(ROOT, 'content/blog/categories.json'), 'utf8'));
const posts = JSON.parse(readFileSync(join(ROOT, 'content/blog/posts.json'), 'utf8')).filter((p) => !p.draft);

export function themeFor(p) {
  if (p.theme && themesFile.themes[p.theme]) return p.theme;
  const days = Math.floor((Date.parse(p.published) - Date.parse(themesFile.anchor)) / 864e5);
  const step = Math.floor(days / themesFile.rotateEveryDays);
  const n = themesFile.order.length;
  return themesFile.order[((step % n) + n) % n];
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const isDeva = (s) => /[\u0900-\u097F]/.test(s);

// Width of one line of text, measured by drawing it and trimming the blank edges.
const widthCache = new Map();
async function measure(text, family, size, extra = '') {
  const key = `${family}|${size}|${extra}|${text}`;
  if (widthCache.has(key)) return widthCache.get(key);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="3000" height="400"><rect width="3000" height="400" fill="#fff"/><text x="10" y="300" font-family="${family}" font-size="${size}" ${extra} fill="#000">${esc(text)}</text></svg>`;
  const { info } = await sharp(Buffer.from(svg)).trim({ threshold: 10 }).toBuffer({ resolveWithObject: true });
  widthCache.set(key, info.width);
  return info.width;
}

// Split a headline into one or two balanced lines and pick the largest size that fits.
async function fitHeadline(text, family, maxW, sizes, extra = '') {
  const words = text.split(/\s+/);
  const options = [[text]];
  for (let i = 1; i < words.length; i++) options.push([words.slice(0, i).join(' '), words.slice(i).join(' ')]);
  for (const size of sizes) {
    let best = null;
    for (const lines of options) {
      const ws = [];
      for (const l of lines) ws.push(await measure(l, family, size, extra));
      if (Math.max(...ws) > maxW) continue;
      // prefer one line; among two-line splits prefer the most balanced
      const score = lines.length === 1 ? -1 : Math.abs(ws[0] - ws[1]);
      if (!best || score < best.score) best = { lines, size, score };
    }
    if (best) return best;
  }
  const size = sizes[sizes.length - 1];
  return { lines: options[options.length > 1 ? Math.ceil(words.length / 2) - 0 : 0] || [text], size };
}

// Background motifs, drawn faintly behind the text.
function pattern(t) {
  const a = t.accent;
  switch (t.pattern) {
    case 'dots':
      return `<pattern id="pt" width="26" height="26" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.3" fill="${a}" opacity=".34"/></pattern><rect width="${W}" height="${H}" fill="url(#pt)" mask="url(#fade)"/>`;
    case 'pinstripe':
      return `<pattern id="pt" width="18" height="18" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="18" stroke="${a}" stroke-width="1" opacity=".16"/></pattern><rect width="${W}" height="${H}" fill="url(#pt)" mask="url(#fade)"/>`;
    case 'arcs': {
      let s = '';
      for (let r = 70; r < 900; r += 34) s += `<circle cx="${W + 40}" cy="${H / 2}" r="${r}" fill="none" stroke="${a}" stroke-width="1" opacity="${(0.22 - r / 6000).toFixed(3)}"/>`;
      return `<g mask="url(#fade)">${s}</g>`;
    }
    case 'ruled': {
      let s = '';
      for (let y = 46; y < H; y += 34) s += `<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="#5B6F8A" stroke-width="1" opacity=".13"/>`;
      return `${s}<line x1="64" y1="0" x2="64" y2="${H}" stroke="#9B2E2E" stroke-width="1.2" opacity=".28"/>`;
    }
    case 'grid':
      return `<pattern id="pt" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="${a}" stroke-width="1" opacity=".13"/></pattern><rect width="${W}" height="${H}" fill="url(#pt)" mask="url(#fade)"/>`;
    default:
      return '';
  }
}

const logoCache = new Map();
async function logoData(color) {
  if (logoCache.has(color)) return logoCache.get(color);
  const src = join(ROOT, 'assets/legal-house-logo-full.png');
  const alpha = await sharp(src).ensureAlpha().extractChannel(3).toBuffer();
  const meta = await sharp(src).metadata();
  const rgb = color.replace('#', '').match(/../g).map((h) => parseInt(h, 16));
  const out = await sharp({ create: { width: meta.width, height: meta.height, channels: 3, background: { r: rgb[0], g: rgb[1], b: rgb[2] } } })
    .joinChannel(alpha).png().toBuffer();
  const v = { uri: `data:image/png;base64,${out.toString('base64')}`, w: meta.width, h: meta.height };
  logoCache.set(color, v);
  return v;
}

export async function coverSvg(p) {
  const t = themesFile.themes[themeFor(p)];
  const lang = p.lang || 'hi';
  const word = p.coverHi || p.short || p.title;
  const deva = isDeva(word);
  const headFamily = deva ? F.deva : F.serif;
  const sizes = deva ? [112, 104, 96, 88, 80, 72, 64] : [128, 120, 112, 104, 96, 88, 80];
  const maxW = 760;
  const headExtra = deva ? '' : 'font-weight="700"';
  const head = await fitHeadline(word, headFamily, maxW, sizes, headExtra);
  const lineH = Math.round(head.size * (deva ? 1.32 : 1.02));
  const ref = p.coverRef || '';
  const refDeva = isDeva(ref);
  const num = (ref.match(/\d{1,4}/) || [''])[0];
  const cat = categories[p.category] ? categories[p.category][lang] : '';
  const catDeva = isDeva(cat);
  const logo = await logoData(t.ink);
  const logoH = 46, logoW = Math.round((logo.w / logo.h) * logoH);

  // vertical rhythm: label, headline block, reference line, centred in the space above the footer
  const blockH = head.lines.length * lineH + (ref ? 64 : 0);
  const top = 150 + Math.max(0, (330 - blockH) / 2);
  const firstBase = top + head.size * (deva ? 0.95 : 0.78);
  const headText = head.lines.map((l, i) => `<text x="96" y="${Math.round(firstBase + i * lineH)}" font-family="${headFamily}" font-size="${head.size}" ${headExtra} fill="${t.ink}"${deva ? '' : ' letter-spacing="-0.5"'}>${esc(l)}</text>`).join('');
  const refY = Math.round(firstBase + (head.lines.length - 1) * lineH + (deva ? 66 : 62));
  const refText = ref ? `<text x="96" y="${refY}" font-family="${refDeva ? F.devaSm : F.serif}" ${refDeva ? '' : 'font-style="italic" font-weight="600"'} font-size="${refDeva ? 30 : 36}" fill="${t.muted}">${esc(ref)}</text>` : '';
  const numText = num ? `<text x="${W - 70}" y="${H - 96}" text-anchor="end" font-family="${F.serif}" font-weight="700" style="font-feature-settings:'lnum'" font-size="${num.length > 3 ? 300 : 380}" clip-path="url(#inner)" fill="${t.accent}" opacity="${t.pattern === 'ruled' ? 0.1 : 0.12}">${num}</text>`
    : `<text x="${W - 90}" y="${H - 110}" text-anchor="end" font-family="${F.serif}" font-weight="700" font-size="420" clip-path="url(#inner)" fill="${t.accent}" opacity=".1">§</text>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
  <radialGradient id="bgg" cx="22%" cy="18%" r="95%"><stop offset="0" stop-color="${t.bg2}"/><stop offset="1" stop-color="${t.bg}"/></radialGradient>
  <linearGradient id="fadeG" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity=".25"/><stop offset=".55" stop-color="#fff" stop-opacity=".7"/><stop offset="1" stop-color="#fff" stop-opacity="1"/></linearGradient>
  <clipPath id="inner"><rect x="38" y="38" width="${W - 76}" height="${H - 76}"/></clipPath>
  <mask id="fade"><rect width="${W}" height="${H}" fill="url(#fadeG)"/></mask>
</defs>
<rect width="${W}" height="${H}" fill="url(#bgg)"/>
${pattern(t)}
${numText}
<rect x="30" y="30" width="${W - 60}" height="${H - 60}" fill="none" stroke="${t.accent}" stroke-opacity=".45" stroke-width="1.5"/>
<rect x="38" y="38" width="${W - 76}" height="${H - 76}" fill="none" stroke="${t.accent}" stroke-opacity=".18" stroke-width="1"/>
<line x1="96" y1="${catDeva ? 124 : 122}" x2="140" y2="${catDeva ? 124 : 122}" stroke="${t.accent}" stroke-width="2"/>
<text x="156" y="130" font-family="${catDeva ? F.devaSm : F.sans}" font-weight="600" font-size="${catDeva ? 25 : 19}" letter-spacing="${catDeva ? 0.5 : 4.5}" fill="${t.accent}">${esc(catDeva ? cat : cat.toUpperCase())}</text>
${headText}
${refText}
<line x1="96" y1="${H - 118}" x2="${W - 96}" y2="${H - 118}" stroke="${t.accent}" stroke-opacity=".35" stroke-width="1"/>
<image x="96" y="${H - 99}" width="${logoW}" height="${logoH}" xlink:href="${logo.uri}"/>
<text x="${W - 96}" y="${H - 68}" text-anchor="end" font-family="${F.sans}" font-weight="500" font-size="18" letter-spacing="2.5" fill="${t.muted}">LEGALHOUSELAWFIRM.COM</text>
</svg>`;
}

const OUT = join(ROOT, 'blog/covers');

export async function drawCover(p, outDir = OUT) {
  mkdirSync(outDir, { recursive: true });
  const svg = await coverSvg(p);
  const png = await sharp(Buffer.from(svg)).png().toBuffer();
  await sharp(png).jpeg({ quality: 84, mozjpeg: true, chromaSubsampling: '4:4:4' }).toFile(join(outDir, `${p.slug}.jpg`));
  await sharp(png).webp({ quality: 82, smartSubsample: true }).toFile(join(outDir, `${p.slug}-1200.webp`));
  await sharp(png).resize(640).webp({ quality: 80, smartSubsample: true }).toFile(join(outDir, `${p.slug}-640.webp`));
  return createHash('sha1').update(svg).digest('hex').slice(0, 10);
}

async function main() {
  const all = process.argv.includes('--all');
  const stampFile = join(OUT, 'stamps.json');
  const stamps = existsSync(stampFile) ? JSON.parse(readFileSync(stampFile, 'utf8')) : {};
  let drawn = 0;
  for (const p of posts) {
    const svg = await coverSvg(p);
    const h = createHash('sha1').update(svg).digest('hex').slice(0, 10);
    if (!all && stamps[p.slug] === h && existsSync(join(OUT, `${p.slug}.jpg`))) continue;
    stamps[p.slug] = await drawCover(p);
    drawn++;
    console.log(`${themeFor(p).padEnd(9)} ${p.slug}`);
  }
  writeFileSync(stampFile, JSON.stringify(stamps, null, 2) + '\n');
  console.log(`covers: ${drawn} drawn, ${posts.length - drawn} up to date`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
