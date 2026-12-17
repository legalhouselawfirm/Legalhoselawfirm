#!/usr/bin/env node
// Legal House blog builder.
// Turns content/blog/posts.json + content/blog/<slug>.html into static,
// crawlable pages under /blog/, plus /blog/feed.xml and /sitemap.xml.
// No dependencies: run `node tools/build-blog.mjs` from the repo root,
// then commit the generated files. Vercel serves them as plain files,
// so no build setting on Vercel needs to change.

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://legalhouselawfirm.com';
const LOGO = `${SITE}/assets/legal-house-logo-full.png`;
const CSS_VERSION = '1';

const posts = JSON.parse(readFileSync(join(ROOT, 'content/blog/posts.json'), 'utf8'))
  .filter((p) => !p.draft)
  .sort((a, b) => (a.published < b.published ? 1 : -1));
const authors = JSON.parse(readFileSync(join(ROOT, 'content/blog/authors.json'), 'utf8'));
const categories = JSON.parse(readFileSync(join(ROOT, 'content/blog/categories.json'), 'utf8'));

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const stripTags = (s) => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const url = (p) => `${SITE}/blog/${p.slug}/`;
const fmtDate = (iso, lang) => new Date(iso + 'T00:00:00+05:30').toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });
const jsonLd = (obj) => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`;

const T = {
  hi: { home: 'होम', blog: 'कानूनी जानकारी', toc: 'इस लेख में', updated: 'अद्यतन', published: 'प्रकाशित', min: 'मिनट में पढ़ें', faq: 'अक्सर पूछे जाने वाले प्रश्न', sources: 'स्रोत और संदर्भ', related: 'इन्हें भी पढ़ें', share: 'साझा करें', by: 'लेखक', disclaimer: 'यह लेख केवल सामान्य कानूनी जानकारी के लिए है। यह कानूनी सलाह नहीं है और इससे अधिवक्ता-मुवक्किल संबंध नहीं बनता। अपने मामले के तथ्यों पर सलाह के लिए किसी योग्य अधिवक्ता से परामर्श करें। कानून और नियम बदलते रहते हैं; ऊपर दी गई तिथि तक की स्थिति के अनुसार लिखा गया है।', english: 'Read in English', hindi: 'हिंदी में पढ़ें' },
  en: { home: 'Home', blog: 'Legal Insights', toc: 'In this article', updated: 'Updated', published: 'Published', min: 'min read', faq: 'Frequently asked questions', sources: 'Sources and references', related: 'Also read', share: 'Share', by: 'By', disclaimer: 'This article is general legal information only. It is not legal advice and does not create an advocate-client relationship. Consult a qualified advocate on the facts of your matter. Laws and rules change; this reflects the position as of the date shown above.', english: 'Read in English', hindi: 'हिंदी में पढ़ें' },
};

const FONTS = '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Mukta:wght@400;500;700&family=Playfair+Display:wght@600;700&display=swap">';

function header(lang) {
  const t = T[lang];
  return `<a class="skip" href="#main">${lang === 'hi' ? 'मुख्य सामग्री पर जाएँ' : 'Skip to content'}</a>
<header class="lh-bar"><div class="wrap">
  <a href="/" class="brand"><img src="/assets/legal-house-logo-full.png" alt="Legal House — Advocates &amp; Consultants" width="180" height="47"></a>
  <nav aria-label="Main"><a href="/">${t.home}</a><a href="/blog/" aria-current="page">${t.blog}</a><a href="/#location">${lang === 'hi' ? 'संपर्क' : 'Contact'}</a></nav>
</div></header>`;
}

function footer(lang) {
  return `<footer class="lh-foot"><div class="wrap">
  <p class="fname">Legal House — Advocates &amp; Consultants</p>
  <p>303, City Centre, M.G. Road, Opposite High Court, Indore (M.P.) 452001 · R-535, 1st Floor, New Rajendra Nagar, New Delhi</p>
  <p><a href="mailto:legalhouselawfirm@gmail.com">legalhouselawfirm@gmail.com</a> · <a href="https://www.linkedin.com/company/legalhouselawfirm/">LinkedIn</a> · <a href="https://www.instagram.com/legalhouselawfirm/">Instagram</a></p>
  <p class="bci">${lang === 'hi' ? 'बार काउंसिल ऑफ इंडिया के नियमों के अनुसार अधिवक्ता विज्ञापन या कार्य-याचना नहीं कर सकते। इस वेबसाइट की सामग्री केवल जानकारी के लिए है और इसे विज्ञापन, याचना या कानूनी सलाह न माना जाए।' : 'As per the rules of the Bar Council of India, advocates may not advertise or solicit work. The content of this website is for information only and is not an advertisement, solicitation or legal advice.'}</p>
  <p>© ${new Date().getFullYear()} Legal House</p>
</div></footer>`;
}

function head({ lang, title, description, canonical, type, image, extra = '' }) {
  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${canonical}">
<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">
<meta name="theme-color" content="#0C1A2E">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="alternate" type="application/rss+xml" title="Legal House — कानूनी जानकारी" href="${SITE}/blog/feed.xml">
<meta property="og:type" content="${type}">
<meta property="og:site_name" content="Legal House">
<meta property="og:locale" content="${lang === 'hi' ? 'hi_IN' : 'en_IN'}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${image || LOGO}">
<meta name="twitter:card" content="summary_large_image">
${extra}
${FONTS}
<link rel="stylesheet" href="/blog/blog.css?v=${CSS_VERSION}">
</head>`;
}

function publisher() {
  return { '@type': 'LegalService', '@id': `${SITE}/#firm`, name: 'Legal House — Advocates & Consultants', url: `${SITE}/`, logo: { '@type': 'ImageObject', url: LOGO } };
}

function personLd(a) {
  return { '@type': 'Person', '@id': `${SITE}/#${a.id}`, name: a.nameEn, alternateName: a.nameHi, jobTitle: a.jobTitleEn, worksFor: { '@id': `${SITE}/#firm` }, sameAs: a.sameAs || [] };
}

function buildPost(p) {
  const lang = p.lang || 'hi';
  const t = T[lang];
  const body = readFileSync(join(ROOT, 'content/blog', `${p.slug}.html`), 'utf8');
  const author = authors[p.author];
  const words = stripTags(body).split(' ').length;
  const minutes = Math.max(3, Math.round(words / 180));
  const toc = [...body.matchAll(/<h2 id="([^"]+)">([\s\S]*?)<\/h2>/g)].map((m) => `<li><a href="#${m[1]}">${m[2]}</a></li>`).join('');
  const cat = categories[p.category];
  const related = posts.filter((o) => o.slug !== p.slug && o.category === p.category).slice(0, 3);
  const alt = p.alternate ? posts.find((o) => o.slug === p.alternate) : null;

  const hreflang = [`<link rel="alternate" hreflang="${lang}" href="${url(p)}">`];
  if (alt) hreflang.push(`<link rel="alternate" hreflang="${alt.lang}" href="${url(alt)}">`);
  hreflang.push(`<link rel="alternate" hreflang="x-default" href="${url(lang === 'en' || !alt ? p : alt)}">`);

  const ld = [
    jsonLd({
      '@context': 'https://schema.org', '@type': 'BlogPosting', headline: p.title, description: p.description,
      inLanguage: lang, datePublished: p.published, dateModified: p.updated || p.published,
      mainEntityOfPage: url(p), url: url(p), image: [LOGO], keywords: (p.keywords || []).join(', '),
      articleSection: cat[lang], author: personLd(author), publisher: publisher(),
      about: (p.about || []).map((name) => ({ '@type': 'Thing', name })),
    }),
    jsonLd({
      '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: t.home, item: `${SITE}/` },
        { '@type': 'ListItem', position: 2, name: t.blog, item: `${SITE}/blog/` },
        { '@type': 'ListItem', position: 3, name: p.short || p.title, item: url(p) },
      ],
    }),
  ];
  if (p.faqs && p.faqs.length) {
    ld.push(jsonLd({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: p.faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }));
  }

  const extra = [
    ...hreflang,
    `<meta property="article:published_time" content="${p.published}">`,
    `<meta property="article:modified_time" content="${p.updated || p.published}">`,
    `<meta property="article:section" content="${esc(cat[lang])}">`,
    ...ld,
  ].join('\n');

  const faqHtml = p.faqs && p.faqs.length ? `<section class="faq" aria-labelledby="faq"><h2 id="faq">${t.faq}</h2>${p.faqs.map((f) => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}</section>` : '';
  const srcHtml = p.sources && p.sources.length ? `<section class="sources" aria-labelledby="sources"><h2 id="sources">${t.sources}</h2><ol>${p.sources.map((s) => `<li>${s.url ? `<a href="${esc(s.url)}" rel="noopener" target="_blank">${esc(s.label)}</a>` : esc(s.label)}</li>`).join('')}</ol></section>` : '';
  const relHtml = related.length ? `<aside class="related"><h2>${t.related}</h2><ul>${related.map((r) => `<li><a href="/blog/${r.slug}/">${esc(r.title)}</a></li>`).join('')}</ul></aside>` : '';
  const shareText = encodeURIComponent(`${p.title} ${url(p)}`);

  return `${head({ lang, title: `${p.seoTitle || p.title} | Legal House`, description: p.description, canonical: url(p), type: 'article', extra })}
<body>
${header(lang)}
<main id="main" class="wrap post">
  <nav class="crumbs" aria-label="Breadcrumb"><a href="/">${t.home}</a> › <a href="/blog/">${t.blog}</a> › <span>${esc(cat[lang])}</span></nav>
  <article>
    <header class="post-head">
      <p class="kicker">${esc(cat[lang])}</p>
      <h1>${esc(p.title)}</h1>
      <p class="dek">${esc(p.description)}</p>
      <p class="meta">${t.by} <strong>${esc(lang === 'hi' ? author.nameHi : author.nameEn)}</strong>, ${esc(lang === 'hi' ? author.jobTitleHi : author.jobTitleEn)} · ${t.updated}: <time datetime="${p.updated || p.published}">${fmtDate(p.updated || p.published, lang)}</time> · ${minutes} ${t.min}${alt ? ` · <a href="/blog/${alt.slug}/" hreflang="${alt.lang}">${alt.lang === 'en' ? t.english : t.hindi}</a>` : ''}</p>
    </header>
    ${toc ? `<nav class="toc" aria-label="${t.toc}"><p>${t.toc}</p><ol>${toc}<li><a href="#faq">${t.faq}</a></li></ol></nav>` : ''}
    <div class="prose">
${body}
    </div>
    ${faqHtml}
    ${srcHtml}
    <section class="author-box">
      <p class="ab-name">${esc(lang === 'hi' ? author.nameHi : author.nameEn)}</p>
      <p>${esc(lang === 'hi' ? author.bioHi : author.bioEn)}</p>
    </section>
    <p class="disclaimer">${t.disclaimer}</p>
    <p class="share">${t.share}: <a href="https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url(p))}" rel="noopener" target="_blank">LinkedIn</a> · <a href="https://wa.me/?text=${shareText}" rel="noopener" target="_blank">WhatsApp</a></p>
  </article>
  ${relHtml}
</main>
${footer(lang)}
</body>
</html>
`;
}

function buildIndex() {
  const lang = 'hi';
  const title = 'कानूनी जानकारी | Legal Insights — भूमि, संपत्ति, आपराधिक और कॉर्पोरेट कानून';
  const description = 'संपत्ति, जमीन, नामांतरण, सीमांकन, आपराधिक और कॉर्पोरेट कानून पर सरल हिंदी में भरोसेमंद लेख — धाराओं और फैसलों के संदर्भ सहित। Legal House के अधिवक्ताओं द्वारा।';
  const groups = Object.entries(categories).map(([key, c]) => {
    const list = posts.filter((p) => p.category === key);
    if (!list.length) return '';
    return `<section class="cat" id="${key}"><h2>${esc(c.hi)} <span>${esc(c.en)}</span></h2><div class="cards">${list.map((p) => `<a class="card" href="/blog/${p.slug}/" hreflang="${p.lang}"><span class="kicker">${esc(categories[p.category][p.lang])}</span><h3>${esc(p.title)}</h3><p>${esc(p.description)}</p><span class="date">${fmtDate(p.updated || p.published, p.lang)}</span></a>`).join('')}</div></section>`;
  }).join('');
  const ld = jsonLd({
    '@context': 'https://schema.org', '@type': 'Blog', name: 'Legal House — कानूनी जानकारी', url: `${SITE}/blog/`, inLanguage: ['hi', 'en'], publisher: publisher(),
    blogPost: posts.map((p) => ({ '@type': 'BlogPosting', headline: p.title, url: url(p), datePublished: p.published })),
  });
  return `${head({ lang, title, description, canonical: `${SITE}/blog/`, type: 'website', extra: ld })}
<body>
${header(lang)}
<main id="main" class="wrap">
  <header class="index-head">
    <p class="kicker">Legal House</p>
    <h1>कानूनी जानकारी <span>Legal Insights</span></h1>
    <p class="dek">भूमि, संपत्ति, आपराधिक और कॉर्पोरेट कानून पर सरल भाषा में लेख — हर बात के साथ कानून की धारा और न्यायालय के फैसले का संदर्भ।</p>
    <nav class="cat-nav" aria-label="Categories">${Object.entries(categories).filter(([k]) => posts.some((p) => p.category === k)).map(([k, c]) => `<a href="#${k}">${esc(c.hi)}</a>`).join('')}</nav>
  </header>
  ${groups}
  <p class="disclaimer">${T.hi.disclaimer}</p>
</main>
${footer(lang)}
</body>
</html>
`;
}

function buildFeed() {
  const items = posts.map((p) => `<item><title>${esc(p.title)}</title><link>${url(p)}</link><guid isPermaLink="true">${url(p)}</guid><pubDate>${new Date(p.published + 'T09:00:00+05:30').toUTCString()}</pubDate><description>${esc(p.description)}</description></item>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<title>Legal House — कानूनी जानकारी</title><link>${SITE}/blog/</link><description>भूमि, संपत्ति, आपराधिक और कॉर्पोरेट कानून पर लेख</description><language>hi</language>
${items}
</channel></rss>
`;
}

function buildSitemap() {
  const today = new Date().toISOString().slice(0, 10);
  const latest = posts.length ? posts.map((p) => p.updated || p.published).sort().pop() : today;
  const entries = [
    { loc: `${SITE}/`, lastmod: today },
    { loc: `${SITE}/blog/`, lastmod: latest },
    ...posts.map((p) => {
      const alt = p.alternate ? posts.find((o) => o.slug === p.alternate) : null;
      return { loc: url(p), lastmod: p.updated || p.published, alts: alt ? [[p.lang, url(p)], [alt.lang, url(alt)]] : null };
    }),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${entries.map((e) => `  <url>\n    <loc>${e.loc}</loc>\n    <lastmod>${e.lastmod}</lastmod>${e.alts ? e.alts.map(([l, h]) => `\n    <xhtml:link rel="alternate" hreflang="${l}" href="${h}"/>`).join('') : ''}\n  </url>`).join('\n')}
</urlset>
`;
}

for (const p of posts) {
  const dir = join(ROOT, 'blog', p.slug);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.html'), buildPost(p));
}
writeFileSync(join(ROOT, 'blog/index.html'), buildIndex());
writeFileSync(join(ROOT, 'blog/feed.xml'), buildFeed());
writeFileSync(join(ROOT, 'sitemap.xml'), buildSitemap());
console.log(`Built ${posts.length} post(s), blog index, feed and sitemap.`);
