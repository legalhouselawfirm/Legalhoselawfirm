#!/usr/bin/env node
// Legal House blog builder.
// Turns content/blog/posts.json + content/blog/<slug>.html into static,
// crawlable pages under /blog/, plus /blog/feed.xml and /sitemap.xml.
// No dependencies: run `node tools/build-blog.mjs` from the repo root,
// then commit the generated files. Vercel serves them as plain files,
// so no build setting on Vercel needs to change.
//
// The site chrome (top bar, menu, breadcrumbs, labels, footer) is in English
// to match the main site; only the article itself is in the post's language.

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://legalhouselawfirm.com';
const LOGO = `${SITE}/assets/legal-house-logo-full.png`;
const CSS_VERSION = '3';
const BLOG_NAME = 'Blogs';

const posts = JSON.parse(readFileSync(join(ROOT, 'content/blog/posts.json'), 'utf8'))
  .filter((p) => !p.draft)
  .sort((a, b) => (a.published === b.published ? 0 : a.published < b.published ? 1 : -1));
// English versions that mirror a Hindi article are reached through "Read in English"
// and hreflang, so the index, related band and feed list each article once.
const listed = posts.filter((p) => !(p.lang === 'en' && p.alternate));
const authors = JSON.parse(readFileSync(join(ROOT, 'content/blog/authors.json'), 'utf8'));
const categories = JSON.parse(readFileSync(join(ROOT, 'content/blog/categories.json'), 'utf8'));

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const stripTags = (s) => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const url = (p) => `${SITE}/blog/${p.slug}/`;
const fmtDate = (iso) => new Date(iso + 'T00:00:00+05:30').toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });
const jsonLd = (obj) => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`;
const LANG_NAME = { hi: 'Hindi', en: 'English' };
const readMinutes = (p) => Math.max(3, Math.round(stripTags(readFileSync(join(ROOT, 'content/blog', `${p.slug}.html`), 'utf8')).split(' ').length / 180));

// Article-language labels: these sit inside the article, so they follow its language.
const A = {
  hi: { faq: 'अक्सर पूछे जाने वाले प्रश्न', sources: 'स्रोत और संदर्भ', by: 'लेखक', disclaimer: 'यह लेख केवल सामान्य कानूनी जानकारी के लिए है। यह कानूनी सलाह नहीं है और इससे अधिवक्ता-मुवक्किल संबंध नहीं बनता। अपने मामले के तथ्यों पर सलाह के लिए किसी योग्य अधिवक्ता से परामर्श करें। कानून और नियम बदलते रहते हैं; ऊपर दी गई तिथि तक की स्थिति के अनुसार लिखा गया है।' },
  en: { faq: 'Frequently asked questions', sources: 'Sources and references', by: 'By', disclaimer: 'This article is general legal information only. It is not legal advice and does not create an advocate-client relationship. Consult a qualified advocate on the facts of your matter. Laws and rules change; this reflects the position as of the date shown above.' },
};

const PHONES = ['+91 93431 38491', '+91 9893555578'];
const OFFICE_PHONE = '0731 4072188';
const BOOKING = '9893555578';
const EMAIL = 'legalhouselawfirm@gmail.com';
const SOCIAL = {
  instagram: 'https://www.instagram.com/legalhouselawfirm/',
  linkedin: 'https://www.linkedin.com/company/legalhouselawfirm/',
  facebook: 'https://www.facebook.com/profile.php?id=61575837667220',
};
const OFFICES = [
  { name: 'Corporate Office', lines: ['303, City Centre, M.G. Road, South Tukoganj', 'Opposite High Court', 'Indore [M.P.]'], map: 'https://share.google/xqclhGocPGYPE5Mxy' },
  { name: 'Indore Office', lines: ['284, DKN, Scheme No. 74-C', 'Vijay Nagar', 'Indore [M.P.]'], map: 'https://maps.app.goo.gl/udobDCBbnDLohbxv6' },
  { name: 'Delhi Office', lines: ['R-535, 1st Floor', 'New Rajendra Nagar', 'New Delhi'], map: 'https://www.google.com/maps/search/?api=1&query=Legal+House+Advocates+%26+Consultants+New+Rajendra+Nagar+New+Delhi' },
];
// Same menu as the main site, plus Home and Contact so readers can step back into it.
const NAV = [
  { name: 'Home', href: '/' },
  { name: 'About', href: '/#about' },
  { name: 'Area of Expertise', href: '/#expertise' },
  { name: 'Our Team', href: '/#team' },
  { name: 'Our Work', href: '/#testimonials' },
  { name: BLOG_NAME, href: '/blog/', current: true },
  { name: 'Contact', href: '/#location' },
];

const ICON = {
  phone: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.9.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/></svg>',
  mail: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/></svg>',
  pin: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/></svg>',
  menu: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  back: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>',
  search: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  linkedin: '<svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true"><path d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28zM5.34 7.43a2.06 2.06 0 1 1 0-4.13 2.06 2.06 0 0 1 0 4.13zM7.12 20.45H3.56V9h3.56v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0z"/></svg>',
  whatsapp: '<svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true"><path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.61-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.06 2.88 1.21 3.08c.15.2 2.1 3.2 5.08 4.48.71.31 1.26.49 1.7.63.71.22 1.36.19 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35zM12.04 21.8h-.01a9.8 9.8 0 0 1-5-1.37l-.36-.21-3.72.98 1-3.63-.24-.37A9.8 9.8 0 0 1 2.2 12C2.2 6.58 6.6 2.2 12.04 2.2c2.63 0 5.1 1.03 6.96 2.89a9.77 9.77 0 0 1 2.88 6.96c0 5.43-4.41 9.75-9.84 9.75zm8.38-18.13A11.8 11.8 0 0 0 12.04 0C5.5 0 .17 5.33.17 11.88c0 2.09.55 4.14 1.59 5.94L.07 24l6.33-1.66a11.86 11.86 0 0 0 5.63 1.43h.01c6.55 0 11.88-5.33 11.88-11.88 0-3.17-1.24-6.16-3.5-8.4z"/></svg>',
  instagram: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor"/></svg>',
  facebook: '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M14 8V6c0-.9.6-1 1-1h3V1h-4c-4 0-5 3-5 5v2H6v4h3v11h5V12h3.5l.5-4z"/></svg>',
  link: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1.5 1.5"/><path d="M14 11a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1.5-1.5"/></svg>',
};

const FONTS = '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,600;0,700;1,600&family=DM+Sans:wght@400;500;600;700&family=Mukta:wght@400;500;700&display=swap">';

function header() {
  const links = NAV.map((l) => `<a href="${l.href}"${l.current ? ' aria-current="page"' : ''}>${l.name}</a>`).join('');
  return `<a class="skip" href="#main">Skip to content</a>
<div class="lh-chrome" lang="en">
<div class="lh-top"><div class="wrap"><span class="lbl">Request Appointment -</span><a href="tel:${PHONES[0].replace(/\s/g, '')}">${PHONES[0]}</a><span class="sep">;</span><a class="p2" href="tel:${PHONES[1].replace(/\s/g, '')}">${PHONES[1]}</a></div></div>
<header class="lh-bar"><div class="wrap">
  <a href="/" class="brand"><img src="/assets/legal-house-logo-full.png" alt="Legal House — Advocates &amp; Consultants" width="260" height="68"></a>
  <nav class="lh-nav" aria-label="Main">${links}<a class="btn-gold" href="tel:${BOOKING}">${ICON.phone} Book Free Consultation</a></nav>
  <button class="lh-toggle" type="button" aria-label="Open menu" aria-expanded="false" aria-controls="lh-mnav">${ICON.menu}</button>
</div>
<nav class="lh-mnav" id="lh-mnav" aria-label="Main" hidden>${links}<a class="btn-gold" href="tel:${BOOKING}">${ICON.phone} Book Free Consultation</a></nav>
</header>
</div>`;
}

function footer() {
  return `<footer class="lh-foot" lang="en">
  <div class="lh-foot-main"><div class="wrap">
    <div class="foot-head"><h2>Contact Us</h2><div class="divider"></div><p>Whether you're facing a specific legal issue or have questions about your rights and options, we're here to help.</p></div>
    <div class="foot-grid">
      <div><span class="ico">${ICON.phone}</span><h3>Contact Us</h3>${PHONES.map((p) => `<a href="tel:${p.replace(/\s/g, '')}">${p}</a>`).join('')}<a href="tel:${OFFICE_PHONE.replace(/\s/g, '')}">${OFFICE_PHONE}</a></div>
      <div><span class="ico">${ICON.mail}</span><h3>Email</h3><a href="mailto:${EMAIL}">${EMAIL}</a></div>
      <div><span class="ico">${ICON.pin}</span><h3>Office Address</h3>${OFFICES.map((o) => `<div class="office"><p class="oname">${o.name}</p>${o.lines.map((l) => `<p>${l}</p>`).join('')}<a class="dir" href="${o.map}" target="_blank" rel="noopener">${ICON.pin} Get Directions</a></div>`).join('')}</div>
    </div>
  </div></div>
  <div class="lh-foot-bottom"><div class="wrap">
    <img src="/assets/legal-house-logo-full.png" alt="Legal House — Advocates &amp; Consultants" width="122" height="32" loading="lazy">
    <p>© ${new Date().getFullYear()} Legal House. All rights reserved.</p>
    <div class="soc"><a href="${SOCIAL.instagram}" target="_blank" rel="noopener" aria-label="Instagram">${ICON.instagram}</a><a href="${SOCIAL.linkedin}" target="_blank" rel="noopener" aria-label="LinkedIn">${ICON.linkedin}</a><a href="${SOCIAL.facebook}" target="_blank" rel="noopener" aria-label="Facebook">${ICON.facebook}</a></div>
  </div>
  <div class="wrap"><p class="bci">As per the rules of the Bar Council of India, advocates may not advertise or solicit work. The content of this website is for information only and is not an advertisement, solicitation or legal advice.</p></div>
  </div>
</footer>`;
}

// Small, dependency-free behaviour: mobile menu, reading progress, copy link, filters.
const SCRIPT = `<script>
(function(){
  var t=document.querySelector('.lh-toggle'),m=document.getElementById('lh-mnav');
  if(t&&m)t.addEventListener('click',function(){var o=m.hasAttribute('hidden');if(o)m.removeAttribute('hidden');else m.setAttribute('hidden','');t.setAttribute('aria-expanded',String(o));});
  var bar=document.querySelector('.progress span'),art=document.querySelector('article');
  if(bar&&art){var f=function(){var r=art.getBoundingClientRect(),h=r.height-innerHeight;var p=h>0?Math.min(1,Math.max(0,-r.top/h)):1;bar.style.transform='scaleX('+p+')';};addEventListener('scroll',f,{passive:true});f();}
  document.querySelectorAll('[data-copy]').forEach(function(b){b.addEventListener('click',function(){var u=b.getAttribute('data-copy');var done=function(){var l=b.querySelector('.lbl');if(l){var o=l.textContent;l.textContent='Link copied';setTimeout(function(){l.textContent=o;},1800);}};if(navigator.clipboard)navigator.clipboard.writeText(u).then(done,done);else done();});});
  var q=document.getElementById('q'),chips=document.querySelectorAll('.chip'),cards=document.querySelectorAll('[data-cat]'),empty=document.querySelector('.empty');
  if(cards.length){var cat='all';var run=function(){var s=(q&&q.value||'').trim().toLowerCase(),n=0;cards.forEach(function(c){var ok=(cat==='all'||c.getAttribute('data-cat')===cat)&&(!s||c.getAttribute('data-text').indexOf(s)>-1);c.hidden=!ok;if(ok)n++;});if(empty)empty.hidden=n>0;};
    chips.forEach(function(c){c.addEventListener('click',function(){cat=c.getAttribute('data-filter');chips.forEach(function(x){x.setAttribute('aria-pressed',String(x===c));});run();});});
    if(q)q.addEventListener('input',run);}
})();
</script>`;

function head({ lang, title, description, canonical, type, image, extra = '' }) {
  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${canonical}">
<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">
<meta name="theme-color" content="#0C1A2E">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="alternate" type="application/rss+xml" title="Legal House — ${BLOG_NAME}" href="${SITE}/blog/feed.xml">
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

// A typographic cover in the firm's navy and gold, since posts have no photos yet.
function cover(p, big = false) {
  const lang = p.lang || 'hi';
  return `<span class="cover${big ? ' big' : ''}" aria-hidden="true"><span class="cv-cat">${esc(categories[p.category].en)}</span><span class="cv-word" lang="${lang}">${esc(p.coverHi || p.short || '')}</span>${p.coverEn ? `<span class="cv-en">${esc(p.coverEn)}</span>` : ''}<span class="cv-mark">Legal House</span></span>`;
}

function card(p, big = false) {
  const lang = p.lang || 'hi';
  const text = [p.title, p.titleEn, p.summaryEn, p.description, categories[p.category].en, ...(p.keywords || [])].join(' ').toLowerCase();
  return `<a class="card${big ? ' feature' : ''}" href="/blog/${p.slug}/" data-cat="${p.category}" data-text="${esc(text)}">
  ${cover(p, big)}
  <span class="card-body">
    <span class="card-meta"><span class="pill">${esc(categories[p.category].en)}</span><span class="pill lang">${p.alternate ? 'In Hindi &amp; English' : `In ${LANG_NAME[lang]}`}</span><span>${readMinutes(p)} min read</span></span>
    <span class="card-title" lang="${lang}">${esc(p.title)}</span>
    ${p.titleEn ? `<span class="card-en">${esc(p.titleEn)}</span>` : ''}
    ${big && p.summaryEn ? `<span class="card-sum">${esc(p.summaryEn)}</span>` : ''}
    <span class="card-foot"><span>${fmtDate(p.updated || p.published)}</span><span class="read">Read article ${ICON.arrow}</span></span>
  </span>
</a>`;
}

function buildPost(p) {
  const lang = p.lang || 'hi';
  const a = A[lang];
  const body = readFileSync(join(ROOT, 'content/blog', `${p.slug}.html`), 'utf8');
  const author = authors[p.author];
  const minutes = readMinutes(p);
  const headings = [...body.matchAll(/<h2 id="([^"]+)">([\s\S]*?)<\/h2>/g)];
  const toc = headings.map((m) => `<li><a href="#${m[1]}">${m[2]}</a></li>`).join('') + (p.faqs && p.faqs.length ? `<li><a href="#faq">${a.faq}</a></li>` : '');
  const cat = categories[p.category];
  const others = listed.filter((o) => o.slug !== p.slug && o.slug !== p.alternate);
  const related = [...others.filter((o) => o.category === p.category), ...others.filter((o) => o.category !== p.category)].slice(0, 3);
  const alt = p.alternate ? posts.find((o) => o.slug === p.alternate) : null;

  const hreflang = [`<link rel="alternate" hreflang="${lang}" href="${url(p)}">`];
  if (alt) hreflang.push(`<link rel="alternate" hreflang="${alt.lang}" href="${url(alt)}">`);
  hreflang.push(`<link rel="alternate" hreflang="x-default" href="${url(lang === 'en' || !alt ? p : alt)}">`);

  const ld = [
    jsonLd({
      '@context': 'https://schema.org', '@type': 'BlogPosting', headline: p.title, alternativeHeadline: p.titleEn, description: p.description,
      inLanguage: lang, datePublished: p.published, dateModified: p.updated || p.published,
      mainEntityOfPage: url(p), url: url(p), image: [LOGO], keywords: (p.keywords || []).join(', '),
      articleSection: cat[lang], author: personLd(author), publisher: publisher(),
      about: (p.about || []).map((name) => ({ '@type': 'Thing', name })),
    }),
    jsonLd({
      '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE}/` },
        { '@type': 'ListItem', position: 2, name: BLOG_NAME, item: `${SITE}/blog/` },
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

  const faqHtml = p.faqs && p.faqs.length ? `<section class="faq" aria-labelledby="faq"><h2 id="faq">${a.faq}</h2>${p.faqs.map((f) => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}</section>` : '';
  const srcHtml = p.sources && p.sources.length ? `<section class="sources" aria-labelledby="sources"><h2 id="sources">${a.sources}</h2><ol>${p.sources.map((s) => `<li>${s.url ? `<a href="${esc(s.url)}" rel="noopener" target="_blank">${esc(s.label)}</a>` : esc(s.label)}</li>`).join('')}</ol></section>` : '';
  const shareText = encodeURIComponent(`${p.title} ${url(p)}`);
  const share = `<div class="share" lang="en"><p class="side-h">Share this article</p><div class="share-row">
    <a href="https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url(p))}" rel="noopener" target="_blank" aria-label="Share on LinkedIn">${ICON.linkedin}<span class="lbl">LinkedIn</span></a>
    <a href="https://wa.me/?text=${shareText}" rel="noopener" target="_blank" aria-label="Share on WhatsApp">${ICON.whatsapp}<span class="lbl">WhatsApp</span></a>
    <button type="button" data-copy="${url(p)}">${ICON.link}<span class="lbl">Copy link</span></button>
  </div></div>`;
  const relHtml = related.length ? `<section class="more" lang="en"><div class="wrap"><div class="more-head"><p class="eyebrow">Keep reading</p><h2>More from our <em>${BLOG_NAME}</em></h2></div><div class="cards">${related.map((r) => card(r)).join('')}</div><p class="all"><a class="btn-line" href="/blog/">See all ${BLOG_NAME} ${ICON.arrow}</a></p></div></section>` : '';

  return `${head({ lang, title: `${p.seoTitle || p.title} | Legal House`, description: p.description, canonical: url(p), type: 'article', extra })}
<body class="is-post">
${header()}
<div class="progress" aria-hidden="true"><span></span></div>
<main id="main">
  <div class="post-hero"><div class="wrap">
    <nav class="crumbs" aria-label="Breadcrumb" lang="en"><a href="/">Home</a><span>›</span><a href="/blog/">${BLOG_NAME}</a><span>›</span><span aria-current="page">${esc(cat.en)}</span></nav>
    <div class="post-tags" lang="en"><span class="pill">${esc(cat.en)}</span><span class="pill lang">In ${LANG_NAME[lang]}</span><span>${minutes} min read</span><span>Updated ${fmtDate(p.updated || p.published)}</span></div>
    <h1>${esc(p.title)}</h1>
    ${p.titleEn ? `<p class="post-en" lang="en">${esc(p.titleEn)}</p>` : ''}
  </div></div>
  <div class="wrap post-layout">
    <article>
      <header class="post-head">
        <p class="dek">${esc(p.description)}</p>
        <p class="meta">${a.by} <strong>${esc(lang === 'hi' ? author.nameHi : author.nameEn)}</strong>, ${esc(lang === 'hi' ? author.jobTitleHi : author.jobTitleEn)}${alt ? ` · <a href="/blog/${alt.slug}/" hreflang="${alt.lang}" lang="en">Read in ${LANG_NAME[alt.lang]}</a>` : ''}</p>
      </header>
      ${toc ? `<nav class="toc toc-inline" aria-label="In this article"><p lang="en">In this article</p><ol>${toc}</ol></nav>` : ''}
      <div class="prose">
${body}
      </div>
      ${faqHtml}
      ${srcHtml}
      <section class="author-box">
        <span class="ab-mono" aria-hidden="true">${esc((author.nameEn || 'LH').split(' ').map((w) => w[0]).slice(0, 2).join(''))}</span>
        <div><p class="ab-name">${esc(lang === 'hi' ? author.nameHi : author.nameEn)}</p><p>${esc(lang === 'hi' ? author.bioHi : author.bioEn)}</p></div>
      </section>
      <p class="disclaimer">${a.disclaimer}</p>
      <div class="share-end">${share}</div>
      <p class="back" lang="en"><a href="/blog/">${ICON.back} Back to all ${BLOG_NAME}</a></p>
    </article>
    <aside class="side" lang="en">
      ${toc ? `<nav class="toc" aria-label="In this article"><p class="side-h">In this article</p><ol>${toc}</ol></nav>` : ''}
      ${share}
      <div class="side-card"><p class="side-h">Talk to Legal House</p><p>Questions on a matter of your own? Speak with our advocates.</p><a class="btn-gold" href="tel:${BOOKING}">${ICON.phone} Book Free Consultation</a><a class="side-link" href="/#location">All offices and contact details ${ICON.arrow}</a></div>
    </aside>
  </div>
  ${relHtml}
</main>
${footer()}
${SCRIPT}
</body>
</html>
`;
}

function buildIndex() {
  const title = `${BLOG_NAME} | Legal House — Land, Property, Criminal and Corporate Law`;
  const description = 'Clear, well-sourced guides on Indian land, property, criminal and corporate law, written by the advocates of Legal House. Each article cites the statute and the court rulings behind it.';
  const used = Object.entries(categories).filter(([k]) => listed.some((p) => p.category === k));
  const [first, ...rest] = listed;
  const chips = `<button type="button" class="chip" data-filter="all" aria-pressed="true">All <span>${listed.length}</span></button>${used.map(([k, c]) => `<button type="button" class="chip" data-filter="${k}" aria-pressed="false">${esc(c.en)} <span>${listed.filter((p) => p.category === k).length}</span></button>`).join('')}`;
  const ld = jsonLd({
    '@context': 'https://schema.org', '@type': 'Blog', name: `Legal House — ${BLOG_NAME}`, url: `${SITE}/blog/`, inLanguage: ['en', 'hi'], publisher: publisher(),
    blogPost: posts.map((p) => ({ '@type': 'BlogPosting', headline: p.title, alternativeHeadline: p.titleEn, url: url(p), datePublished: p.published, inLanguage: p.lang })),
  });
  return `${head({ lang: 'en', title, description, canonical: `${SITE}/blog/`, type: 'website', extra: ld })}
<body class="is-index">
${header()}
<main id="main">
  <section class="index-hero"><div class="wrap">
    <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a><span>›</span><span aria-current="page">${BLOG_NAME}</span></nav>
    <p class="eyebrow">From Our Chambers</p>
    <h1>${BLOG_NAME}</h1>
    <div class="divider"></div>
    <p class="lede">Clear, well-sourced guides on the law that shapes everyday life: land and property, criminal and corporate law. Every article cites the statute and the court rulings behind it.</p>
    <div class="tools">
      <label class="search">${ICON.search}<span class="sr">Search articles</span><input id="q" type="search" placeholder="Search articles, e.g. partition, anticipatory bail" autocomplete="off"></label>
    </div>
  </div></section>
  <section class="index-body"><div class="wrap">
    <div class="chips" role="toolbar" aria-label="Filter by area of law">${chips}</div>
    ${first ? `<div class="feature-wrap">${card(first, true)}</div>` : ''}
    ${rest.length ? `<div class="cards">${rest.map((p) => card(p)).join('')}</div>` : ''}
    <p class="empty" hidden>No articles match your search yet. Try another word, or pick a different area of law.</p>
    <div class="index-cta"><div><p class="eyebrow">Have a question of your own?</p><p class="cta-h">Speak with the advocates of Legal House.</p></div><div class="cta-btns"><a class="btn-gold" href="tel:${BOOKING}">${ICON.phone} Book Free Consultation</a><a class="btn-line light" href="/#location">Contact us ${ICON.arrow}</a></div></div>
    <p class="disclaimer">These articles are general legal information only. They are not legal advice and do not create an advocate-client relationship. Consult a qualified advocate on the facts of your matter.</p>
  </div></section>
</main>
${footer()}
${SCRIPT}
</body>
</html>
`;
}

function buildFeed() {
  const items = listed.map((p) => `<item><title>${esc(p.title)}</title><link>${url(p)}</link><guid isPermaLink="true">${url(p)}</guid><pubDate>${new Date(p.published + 'T09:00:00+05:30').toUTCString()}</pubDate><description>${esc(p.description)}</description></item>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<title>Legal House — ${BLOG_NAME}</title><link>${SITE}/blog/</link><description>Guides on Indian land, property, criminal and corporate law</description><language>hi</language>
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
