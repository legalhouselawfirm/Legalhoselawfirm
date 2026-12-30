#!/usr/bin/env node
// Legal House blog builder.
// Turns content/blog/posts.json + content/blog/<slug>.html into static,
// crawlable pages under /blog/, plus /blog/feed.xml and /sitemap.xml.
// No dependencies: run `node tools/build-blog.mjs` from the repo root,
// then commit the generated files. Vercel serves them as plain files,
// so no build setting on Vercel needs to change.
//
// Every article exists in Hindi and English at its own URL, linked by hreflang.
// /blog/ lists the English articles and /blog/hi/ the Hindi ones; the language
// switch moves between the two versions of the same page. The main-site menu and
// footer stay in English to match the main site; blog labels follow the page.

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://legalhouselawfirm.com';
const LOGO = `${SITE}/assets/legal-house-logo-full.png`;
const CSS_VERSION = '11';
const BLOG_NAME = 'Blogs';

const posts = JSON.parse(readFileSync(join(ROOT, 'content/blog/posts.json'), 'utf8'))
  .filter((p) => !p.draft)
  .sort((a, b) => (a.published === b.published ? 0 : a.published < b.published ? 1 : -1));
// Each language's listing shows its own articles, plus any article not yet
// translated, so nothing disappears while a translation is pending.
const listedIn = (lang) => posts.filter((p) => p.lang === lang || !p.alternate);
const LISTING = { en: '/blog/', hi: '/blog/hi/' };
const altOf = (p) => (p.alternate ? posts.find((o) => o.slug === p.alternate) : null);
const authors = JSON.parse(readFileSync(join(ROOT, 'content/blog/authors.json'), 'utf8'));
const categories = JSON.parse(readFileSync(join(ROOT, 'content/blog/categories.json'), 'utf8'));
// Cover themes rotate by published date (content/blog/themes.json); images come from tools/build-covers.mjs.
const themesFile = JSON.parse(readFileSync(join(ROOT, 'content/blog/themes.json'), 'utf8'));
function themeFor(p) {
  if (p.theme && themesFile.themes[p.theme]) return p.theme;
  const step = Math.floor(Math.floor((Date.parse(p.published) - Date.parse(themesFile.anchor)) / 864e5) / themesFile.rotateEveryDays);
  const n = themesFile.order.length;
  return themesFile.order[((step % n) + n) % n];
}
const hasCover = (p) => existsSync(join(ROOT, 'blog/covers', `${p.slug}-640.webp`));
const coverJpg = (p) => `${SITE}/blog/covers/${p.slug}.jpg`;
// Practice-area pages: one static page per area and language, at its own URL.
const practiceAreas = JSON.parse(readFileSync(join(ROOT, 'content/practice/areas.json'), 'utf8'));
const practicePath = (a, lang) => (lang === 'hi' ? `/practice-areas/hi/${a.slug}/` : `/practice-areas/${a.slug}/`);
const practiceFor = (category) => practiceAreas.find((a) => a.category === category);

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const stripTags = (s) => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const url = (p) => `${SITE}/blog/${p.slug}/`;
const fmtDate = (iso, lang = 'en') => new Date(iso + 'T00:00:00+05:30').toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });
const jsonLd = (obj) => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`;
const LANG_NAME = { hi: 'Hindi', en: 'English' };
const NATIVE = { en: 'English', hi: 'हिन्दी' };
const readMinutes = (p) => Math.max(3, Math.round(stripTags(readFileSync(join(ROOT, 'content/blog', `${p.slug}.html`), 'utf8')).split(' ').length / 180));

// Article-language labels: these sit inside the article, so they follow its language.
const A = {
  hi: { faq: 'अक्सर पूछे जाने वाले प्रश्न', sources: 'स्रोत और संदर्भ', by: 'लेखक', quick: 'संक्षिप्त उत्तर', published: 'प्रकाशित', updated: 'अद्यतन', profile: 'पूरी प्रोफ़ाइल देखें', bars: 'बार सदस्यता', barsTbd: 'बार सदस्यता यहाँ जोड़ी जाएगी', courts: 'न्यायालय', judgment: 'निर्णय पढ़ें', judgmentOpen: 'निर्णय खोलें', call: 'कॉल करें', wa: 'WhatsApp पर संदेश', waText: 'नमस्ते Legal House, मैंने आपका यह लेख पढ़ा है और अपने मामले पर बात करनी है:', disclaimer: 'यह लेख केवल सामान्य कानूनी जानकारी के लिए है। यह कानूनी सलाह नहीं है और इससे अधिवक्ता-मुवक्किल संबंध नहीं बनता। अपने मामले के तथ्यों पर सलाह के लिए किसी योग्य अधिवक्ता से परामर्श करें। कानून और नियम बदलते रहते हैं; ऊपर दी गई तिथि तक की स्थिति के अनुसार लिखा गया है।' },
  en: { faq: 'Frequently asked questions', sources: 'Sources and references', by: 'By', quick: 'Quick answer', published: 'Published', updated: 'Updated', profile: 'View full profile', bars: 'Bar memberships', barsTbd: 'Bar memberships to be added', courts: 'Courts', judgment: 'Read the judgment', judgmentOpen: 'Open the judgment', call: 'Call', wa: 'Message on WhatsApp', waText: 'Hello Legal House, I read your article and would like to discuss my matter:', disclaimer: 'This article is general legal information only. It is not legal advice and does not create an advocate-client relationship. Consult a qualified advocate on the facts of your matter. Laws and rules change; this reflects the position as of the date shown above.' },
};

// Blog labels, in the page's language.
const U = {
  en: {
    blog: 'Blogs', home: 'Home', eyebrow: 'From Our Chambers', min: 'min read', read: 'Read article', updated: 'Updated',
    lede: 'Clear, well-sourced guides on the law that shapes everyday life: land and property, criminal law, and banking and recovery. Every article cites the statute and the court rulings behind it.',
    search: 'Search articles', placeholder: 'Search articles, e.g. partition, anticipatory bail', all: 'All', filter: 'Filter by area of law',
    empty: 'No articles match your search yet. Try another word, or pick a different area of law.',
    ctaEy: 'Have a question of your own?', ctaH: 'Speak with the advocates of Legal House.', contact: 'Contact us', book: 'Book Free Consultation',
    disclaimer: 'These articles are general legal information only. They are not legal advice and do not create an advocate-client relationship. Consult a qualified advocate on the facts of your matter.',
    inArticle: 'In this article', share: 'Share this article', copy: 'Copy link', copied: 'Link copied', talkH: 'Talk to Legal House', talk: 'Questions on a matter of your own? Speak with our advocates.', offices: 'All offices and contact details',
    keep: 'Keep reading', more: 'More from our', seeAll: 'See all articles', back: 'Back to all articles', readIn: 'Read in Hindi', shareQa: 'Share this answer on WhatsApp', next: 'Read next',
    switch: 'Language', title: 'Legal Guides by Expert Lawyers: Property, Criminal and Banking Law | Legal House',
    description: 'Plain-language guides by expert lawyers on Indian land, property, criminal and banking law, each citing the statute and court rulings behind it. By the advocates of Legal House.',
    feed: 'Guides on Indian land, property, criminal, banking and recovery law',
    nudge: 'You chose English.', nudgeGo: 'Read this page in English',
  },
  hi: {
    blog: 'Blogs', home: 'होम', eyebrow: 'Legal House की कलम से', min: 'मिनट', read: 'लेख पढ़ें', updated: 'अद्यतन',
    lede: 'रोज़मर्रा के जीवन से जुड़े कानून पर सरल और प्रमाणिक मार्गदर्शन: भूमि और संपत्ति, आपराधिक कानून, तथा बैंकिंग और वसूली। हर लेख में संबंधित धारा और न्यायालयों के निर्णयों का संदर्भ दिया गया है।',
    search: 'लेख खोजें', placeholder: 'लेख खोजें, जैसे बँटवारा, अग्रिम जमानत', all: 'सभी', filter: 'कानून के क्षेत्र से छाँटें',
    empty: 'आपकी खोज से मेल खाता कोई लेख नहीं मिला। कोई दूसरा शब्द आज़माएँ या कानून का कोई अन्य क्षेत्र चुनें।',
    ctaEy: 'आपका कोई अपना प्रश्न है?', ctaH: 'Legal House के अधिवक्ताओं से बात करें।', contact: 'संपर्क करें', book: 'निःशुल्क परामर्श बुक करें',
    disclaimer: 'ये लेख केवल सामान्य कानूनी जानकारी के लिए हैं। ये कानूनी सलाह नहीं हैं और इनसे अधिवक्ता-मुवक्किल संबंध नहीं बनता। अपने मामले के तथ्यों पर सलाह के लिए किसी योग्य अधिवक्ता से परामर्श करें।',
    inArticle: 'इस लेख में', share: 'यह लेख साझा करें', copy: 'लिंक कॉपी करें', copied: 'लिंक कॉपी हुआ', talkH: 'Legal House से बात करें', talk: 'अपने मामले पर कोई प्रश्न है? हमारे अधिवक्ताओं से बात करें।', offices: 'सभी कार्यालय और संपर्क विवरण',
    keep: 'और पढ़ें', more: 'हमारे', seeAll: 'सभी लेख देखें', back: 'सभी लेखों पर वापस', readIn: 'Read in English', shareQa: 'यह उत्तर WhatsApp पर भेजें', next: 'आगे पढ़ें',
    switch: 'भाषा', title: 'विशेषज्ञ वकीलों के हिंदी लेख: भूमि, संपत्ति, आपराधिक और बैंकिंग कानून | Legal House',
    description: 'भूमि, संपत्ति, आपराधिक और बैंकिंग कानून पर विशेषज्ञ वकीलों के सरल हिंदी लेख, हर लेख में धारा और न्यायालय के निर्णयों के संदर्भ के साथ। Legal House के अधिवक्ताओं द्वारा।',
    feed: 'भारतीय भूमि, संपत्ति, आपराधिक, बैंकिंग और वसूली कानून पर हिंदी लेख',
    nudge: 'आपने हिन्दी चुनी है।', nudgeGo: 'यह पृष्ठ हिन्दी में पढ़ें',
  },
};

// Practice-page labels, in the page's language.
const P = {
  en: { onPage: 'On this page', areas: 'Practice areas', eyebrow: 'Practice Area', expertise: 'Area of Expertise', handle: 'What we handle', forums: 'Courts and forums', guides: 'Guides from our Blogs', faq: 'Frequently asked questions', other: 'Other practice areas', area: 'Practice area', areaLink: 'How Legal House handles these matters', begin: 'How a matter begins', beginText: 'A first consultation covers the facts, the papers you have and the time limits that apply. We then advise on the right forum and the next step, in writing where it helps.', disclaimer: 'This page describes the areas of law in which Legal House practises. It is general information, not legal advice or a solicitation of work.' },
  hi: { onPage: 'इस पृष्ठ पर', areas: 'प्रैक्टिस क्षेत्र', eyebrow: 'प्रैक्टिस क्षेत्र', expertise: 'Area of Expertise', handle: 'हम किन मामलों में कार्य करते हैं', forums: 'न्यायालय और मंच', guides: 'हमारे Blogs से मार्गदर्शन', faq: 'अक्सर पूछे जाने वाले प्रश्न', other: 'अन्य प्रैक्टिस क्षेत्र', area: 'प्रैक्टिस क्षेत्र', areaLink: 'Legal House ऐसे मामलों में कैसे कार्य करता है', begin: 'मामला कैसे शुरू होता है', beginText: 'पहले परामर्श में तथ्यों, आपके पास उपलब्ध कागज़ों और लागू समय-सीमाओं को देखा जाता है। फिर हम सही मंच और अगले कदम पर सलाह देते हैं, जहाँ उपयोगी हो वहाँ लिखित में।', disclaimer: 'यह पृष्ठ उन कानूनी क्षेत्रों का विवरण है जिनमें Legal House प्रैक्टिस करता है। यह सामान्य जानकारी है, कानूनी सलाह या कार्य का आग्रह नहीं।' },
};

const PHONES = ['+91 98935 55578'];
const OFFICE_PHONE = '0731 4072188';
const BOOKING = '9893555578';
const WHATSAPP = '919893555578';
const BOOKING_SHOW = '+91 98935 55578';
// PREVIEW=1 shows where details are still missing (bar memberships).
const PREVIEW = process.env.PREVIEW === '1';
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
  { name: 'Area of Expertise', href: '/#expertise', expertise: true },
  { name: 'Our Team', href: '/#team' },
  { name: 'Our Work', href: '/#testimonials' },
  { name: BLOG_NAME, href: '/blog/', blog: true },
  { name: 'Contact', href: '/#location' },
];

const ICON = {
  chat: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 8.6 8.6 0 0 1-3.8-.9L3 21l1.9-5.2A8.4 8.4 0 0 1 12 3.1a8.4 8.4 0 0 1 9 8.4z"/><path d="M8 11h.01M12 11h.01M16 11h.01"/></svg>',
  close: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>',
  phone: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.9.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/></svg>',
  mail: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/></svg>',
  pin: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/></svg>',
  menu: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  back: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>',
  globe: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>',
  search: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  linkedin: '<svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true"><path d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28zM5.34 7.43a2.06 2.06 0 1 1 0-4.13 2.06 2.06 0 0 1 0 4.13zM7.12 20.45H3.56V9h3.56v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0z"/></svg>',
  whatsapp: '<svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true"><path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.61-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.06 2.88 1.21 3.08c.15.2 2.1 3.2 5.08 4.48.71.31 1.26.49 1.7.63.71.22 1.36.19 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35zM12.04 21.8h-.01a9.8 9.8 0 0 1-5-1.37l-.36-.21-3.72.98 1-3.63-.24-.37A9.8 9.8 0 0 1 2.2 12C2.2 6.58 6.6 2.2 12.04 2.2c2.63 0 5.1 1.03 6.96 2.89a9.77 9.77 0 0 1 2.88 6.96c0 5.43-4.41 9.75-9.84 9.75zm8.38-18.13A11.8 11.8 0 0 0 12.04 0C5.5 0 .17 5.33.17 11.88c0 2.09.55 4.14 1.59 5.94L.07 24l6.33-1.66a11.86 11.86 0 0 0 5.63 1.43h.01c6.55 0 11.88-5.33 11.88-11.88 0-3.17-1.24-6.16-3.5-8.4z"/></svg>',
  instagram: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor"/></svg>',
  facebook: '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M14 8V6c0-.9.6-1 1-1h3V1h-4c-4 0-5 3-5 5v2H6v4h3v11h5V12h3.5l.5-4z"/></svg>',
  doc: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/></svg>',
  link: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1.5 1.5"/><path d="M14 11a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1.5-1.5"/></svg>',
};

const FONTS = '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,600;0,700;1,600&family=DM+Sans:wght@400;500;600;700&family=Mukta:wght@400;500;700&display=swap">';

// The language switch: two links to the two versions of the same page. Each
// version has its own URL, so search engines index both; the choice is also
// remembered in the browser to offer that language on other blog pages.
function langSwitch(lang, hrefs, cls = '') {
  return `<div class="lang-switch${cls ? ` ${cls}` : ''}" role="group" aria-label="Language / भाषा">${ICON.globe}${['en', 'hi'].map((l) => (l === lang
    ? `<a href="${hrefs[l]}" hreflang="${l}" lang="${l}" aria-current="true" data-lang="${l}">${NATIVE[l]}</a>`
    : hrefs[l] ? `<a href="${hrefs[l]}" hreflang="${l}" lang="${l}" data-lang="${l}">${NATIVE[l]}</a>` : '')).join('')}</div>`;
}

function header(lang, hrefs, current = 'blog') {
  const isCur = (l) => (current === 'blog' ? l.blog : current === 'practice' ? l.expertise : false);
  const links = NAV.map((l) => `<a href="${l.blog ? LISTING[lang] : l.href}"${isCur(l) ? ' aria-current="page"' : ''}>${l.name}</a>`).join('');
  return `<a class="skip" href="#main">Skip to content</a>
<div class="lh-chrome" lang="en">
<div class="lh-top"><div class="wrap"><button type="button" class="lh-chip" data-enquiry aria-haspopup="dialog" aria-controls="lh-enq"><span class="lh-chip-ico" aria-hidden="true">${ICON.chat}</span><span class="lh-chip-t"><span class="q">Facing this issue? </span><b>Speak to our team.</b></span></button><span class="appt"><span class="lbl">Request Appointment:</span><a href="tel:+${WHATSAPP}">${ICON.phone}<span>${BOOKING_SHOW}</span></a></span></div></div>
<header class="lh-bar"><div class="wrap">
  <a href="/" class="brand"><img src="/assets/legal-house-logo-full.png" alt="Legal House — Advocates &amp; Consultants" width="260" height="68"></a>
  <nav class="lh-nav" aria-label="Main">${links}<a class="btn-gold" href="tel:${BOOKING}">${ICON.phone} Book Free Consultation</a></nav>
  <button class="lh-toggle" type="button" aria-label="Open menu" aria-expanded="false" aria-controls="lh-mnav">${ICON.menu}</button>
</div>
<nav class="lh-mnav" id="lh-mnav" aria-label="Main" hidden>${links}<a class="btn-gold" href="tel:${BOOKING}">${ICON.phone} Book Free Consultation</a></nav>
<dialog class="lh-enq" id="lh-enq" aria-labelledby="lh-enq-h"><form method="dialog" class="lh-enq-x-f"><button class="lh-enq-x" aria-label="Close">${ICON.close}</button></form>
  <p class="lh-enq-eb">${ICON.chat} Legal House</p>
  <h2 id="lh-enq-h">Facing this issue? Speak to our team.</h2>
  <p class="lh-enq-sub">Share your name, number and city. Your message opens in WhatsApp, ready to send to our team.</p>
  <form class="lh-enq-f" data-enq-form>
    <label>Your name<input name="n" required autocomplete="name"></label>
    <label>Phone number<input name="p" required type="tel" inputmode="tel" autocomplete="tel"></label>
    <label>City<input name="c" autocomplete="address-level2"></label>
    <label>What is it about? <span>(optional)</span><textarea name="m" rows="3"></textarea></label>
    <button type="submit" class="btn-wa">${ICON.whatsapp} Send on WhatsApp</button>
    <a class="lh-enq-call" href="tel:+${WHATSAPP}">${ICON.phone} Or call ${BOOKING_SHOW}</a>
  </form>
  <p class="lh-enq-note">Sharing your details does not by itself create an advocate and client relationship.</p>
</dialog>
</header>
<div class="lang-nudge" data-page-lang="${lang}" hidden><div class="wrap">${['en', 'hi'].filter((l) => l !== lang && hrefs[l]).map((l) => `<span lang="${l}">${U[l].nudge}</span> <a href="${hrefs[l]}" hreflang="${l}" lang="${l}" data-lang="${l}">${U[l].nudgeGo} →</a>`).join('')}<button type="button" class="nudge-x" aria-label="Close">×</button></div></div>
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
  var K='lh-blog-lang',st=null;try{st=localStorage;}catch(e){}
  document.querySelectorAll('a[data-lang]').forEach(function(a){a.addEventListener('click',function(){try{st&&st.setItem(K,a.getAttribute('data-lang'));st&&st.removeItem(K+'-x');}catch(e){}});});
  var nd=document.querySelector('.lang-nudge');
  if(nd&&st){var pref=st.getItem(K),pl=nd.getAttribute('data-page-lang');if(pref&&pref!==pl&&!st.getItem(K+'-x')&&nd.querySelector('a[data-lang="'+pref+'"]'))nd.removeAttribute('hidden');
    var x=nd.querySelector('.nudge-x');if(x)x.addEventListener('click',function(){nd.setAttribute('hidden','');try{st.setItem(K,pl);}catch(e){}});}
  document.querySelectorAll('[data-copy]').forEach(function(b){b.addEventListener('click',function(){var u=b.getAttribute('data-copy');var done=function(){var l=b.querySelector('.lbl');if(l){var o=l.textContent;l.textContent=b.getAttribute('data-copied')||'Link copied';setTimeout(function(){l.textContent=o;},1800);}};if(navigator.clipboard)navigator.clipboard.writeText(u).then(done,done);else done();});});
  var dg=document.getElementById('lh-enq');
  document.querySelectorAll('[data-enquiry]').forEach(function(b){b.addEventListener('click',function(){if(!dg)return;if(dg.showModal)dg.showModal();else dg.setAttribute('open','');var i=dg.querySelector('input');if(i)i.focus();});});
  if(dg){dg.addEventListener('click',function(e){if(e.target===dg)dg.close();});var ef=dg.querySelector('[data-enq-form]');if(ef)ef.addEventListener('submit',function(e){e.preventDefault();var v=function(k){return (ef.elements[k].value||'').trim();};var t='Hi Legal House, I would like to speak to your team.\\nName: '+v('n')+'\\nPhone: '+v('p')+(v('c')?'\\nCity: '+v('c'):'')+(v('m')?'\\nAbout: '+v('m'):'')+'\\nPage: '+document.title+' '+location.href.split('#')[0];window.open('https://wa.me/${WHATSAPP}?text='+encodeURIComponent(t),'_blank','noopener');dg.close();});}
  var q=document.getElementById('q'),chips=document.querySelectorAll('.chip'),cards=document.querySelectorAll('[data-cat]'),empty=document.querySelector('.empty');
  if(cards.length){var cat='all';var run=function(){var s=(q&&q.value||'').trim().toLowerCase(),n=0;cards.forEach(function(c){var ok=(cat==='all'||c.getAttribute('data-cat')===cat)&&(!s||c.getAttribute('data-text').indexOf(s)>-1);c.hidden=!ok;if(ok)n++;});if(empty)empty.hidden=n>0;};
    chips.forEach(function(c){c.addEventListener('click',function(){cat=c.getAttribute('data-filter');chips.forEach(function(x){x.setAttribute('aria-pressed',String(x===c));});run();});});
    if(q)q.addEventListener('input',run);}
})();
</script>`;

// Meta descriptions: whole sentences, kept within about 160 characters.
function metaDesc(t, max = 160) {
  const parts = t.match(/[^.!?।]+[.!?।]+(\s|$)|[^.!?।]+$/g) || [t];
  let out = '';
  for (const s of parts) { if ((out + s).trim().length > max) break; out += s; }
  return (out || parts[0]).trim();
}

function head({ lang, title, description, canonical, type, image, imageAlt, themeColor, extra = '' }) {
  const feed = lang === 'hi' ? `${SITE}/blog/hi/feed.xml` : `${SITE}/blog/feed.xml`;
  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${canonical}">
<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">
<meta name="theme-color" content="${themeColor || '#FAF8F3'}">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<link rel="alternate" type="application/rss+xml" title="Legal House — ${U[lang].blog}" href="${feed}">
<meta property="og:type" content="${type}">
<meta property="og:site_name" content="Legal House">
<meta property="og:locale" content="${lang === 'hi' ? 'hi_IN' : 'en_IN'}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${image || LOGO}">
${image ? `<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(imageAlt || title)}">
<meta name="twitter:image" content="${image}">
<meta name="twitter:image:alt" content="${esc(imageAlt || title)}">` : ''}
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
  const o = { '@type': 'Person', '@id': `${SITE}/#${a.id}`, name: a.nameEn, alternateName: a.nameHi, jobTitle: a.jobTitleEn, worksFor: { '@id': `${SITE}/#firm` }, sameAs: a.sameAs || [] };
  if (a.profileEn) o.url = `${SITE}${a.profileEn}`;
  if (a.photo) o.image = `${SITE}${a.photo}`;
  if (a.areasEn && a.areasEn.length) o.knowsAbout = a.areasEn;
  return o;
}

const authorName = (a, lang) => (lang === 'hi' ? a.nameHi : a.nameEn);
const authorPhoto = (a, size, cls) => (a.photo ? `<img class="${cls}" src="${a.photo}" alt="${esc(a.nameEn)}" width="${size}" height="${size}" loading="lazy">` : `<span class="${cls} ab-mono" aria-hidden="true">${esc(a.nameEn.replace(/^Adv\.\s*/, '').split(' ').map((w) => w[0]).slice(0, 2).join(''))}</span>`);
const authorProfile = (a, lang) => (lang === 'hi' ? a.profileHi : a.profileEn);

// The help box: what is urgent in this kind of matter, and how to reach an advocate.
function helpBox(p, lang, cls = 'help-box') {
  if (!p.help) return '';
  const a = A[lang];
  const wa = `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(`${a.waText} ${p.title}`)}`;
  const btns = `<div class="hb-btns"><a class="btn-gold" href="tel:+${WHATSAPP}">${ICON.phone} ${a.call} ${BOOKING_SHOW}</a><a class="btn-wa" href="${wa}" rel="noopener" target="_blank">${ICON.whatsapp} ${a.wa}</a></div>`;
  // In the sidebar the buttons come straight under the title, so they stay in view (Jerry, 28 Dec 2026).
  if (cls.includes('help-side')) return `<aside class="${cls}" aria-label="${esc(p.help.title)}"><p class="hb-h">${esc(p.help.title)}</p>${btns}<p class="hb-note">${esc(p.help.text)}</p></aside>`;
  return `<aside class="${cls}" aria-label="${esc(p.help.title)}"><p class="hb-h">${esc(p.help.title)}</p><p>${esc(p.help.text)}</p>${btns}</aside>`;
}

// Mobile: a slim bar with Call and WhatsApp that stays at the bottom of the screen on article pages.
function mobileBar(p, lang) {
  const a = A[lang];
  const wa = `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(p.waText || `${a.waText} ${p.title}`)}`;
  return `<nav class="mbar" aria-label="${lang === 'hi' ? 'संपर्क' : 'Contact'}"><a class="mb-call" href="tel:+${WHATSAPP}">${ICON.phone}<span>${a.call}</span></a><a class="mb-wa" href="${wa}" rel="noopener" target="_blank">${ICON.whatsapp}<span>WhatsApp</span></a></nav>`;
}

// Author details: bar memberships, with a placeholder only in a preview build. The enrolment number is not shown (Jerry, 21 Dec 2026).
function authorFacts(au, lang) {
  const a = A[lang];
  const rows = [];
  const courts = lang === 'hi' ? au.courtsHi : au.courtsEn;
  if (courts && courts.length) rows.push(`<li><span>${a.courts}</span> ${esc(courts.join(', '))}</li>`);
  if (au.barMemberships && au.barMemberships.length) rows.push(`<li><span>${a.bars}</span> ${esc(au.barMemberships.join(', '))}</li>`);
  else if (PREVIEW) rows.push(`<li class="tbd"><span>${a.bars}</span> ${a.barsTbd}</li>`);
  return rows.length ? `<ul class="ab-facts">${rows.join('')}</ul>` : '';
}

// The post's poster (tools/build-covers.mjs), in the theme of its published date.
// Decorative here (alt=""): the title is right beside it as text.
// eager = the first image on the page (the index's feature card), loaded at once for LCP.
function cover(p, big = false, eager = false) {
  const lang = p.lang || 'hi';
  if (hasCover(p)) {
    const b = `/blog/covers/${p.slug}`;
    const sizes = big ? '(max-width: 860px) 100vw, 640px' : '(max-width: 640px) 100vw, (max-width: 1100px) 50vw, 400px';
    return `<span class="cover-img${big ? ' big' : ''} t-${themeFor(p)}"><img src="${b}-640.webp" srcset="${b}-640.webp 640w, ${b}-1200.webp 1200w" sizes="${sizes}" width="1200" height="630" alt="" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async"></span>`;
  }
  return `<span class="cover${big ? ' big' : ''}" aria-hidden="true"><span class="cv-cat" lang="${lang}">${esc(categories[p.category][lang])}</span><span class="cv-word" lang="${lang}">${esc(p.coverHi || p.short || '')}</span>${p.coverEn ? `<span class="cv-en">${esc(p.coverEn)}</span>` : ''}<span class="cv-mark">Legal House</span></span>`;
}

// ui = the language of the page the card sits on.
function card(p, ui, big = false, eager = false) {
  const lang = p.lang || 'hi';
  const u = U[ui];
  const text = [p.title, p.titleEn, p.summaryEn, p.description, categories[p.category].en, categories[p.category].hi, ...(p.keywords || [])].join(' ').toLowerCase();
  const sum = ui === 'en' ? (lang === 'en' ? p.description : p.summaryEn) : p.description;
  return `<a class="card${big ? ' feature' : ''}" href="/blog/${p.slug}/" data-cat="${p.category}" data-text="${esc(text)}">
  ${cover(p, big, eager)}
  <span class="card-body">
    <span class="card-meta"><span class="pill" lang="${ui}">${esc(categories[p.category][ui])}</span>${lang !== ui ? `<span class="pill lang">In ${LANG_NAME[lang]}</span>` : ''}<span lang="${ui}">${readMinutes(p)} ${u.min}</span></span>
    <span class="card-title" lang="${lang}">${esc(p.title)}</span>
    ${lang !== ui && ui === 'en' && p.titleEn ? `<span class="card-en">${esc(p.titleEn)}</span>` : ''}
    ${big && sum ? `<span class="card-sum" lang="${ui === 'en' && lang !== 'en' ? 'en' : lang}">${esc(sum)}</span>` : ''}
    <span class="card-foot" lang="${ui}"><span>${fmtDate(p.updated || p.published, ui)}</span><span class="read">${u.read} ${ICON.arrow}</span></span>
  </span>
</a>`;
}

function buildPost(p) {
  const lang = p.lang || 'hi';
  const a = A[lang];
  const u = U[lang];
  const body = readFileSync(join(ROOT, 'content/blog', `${p.slug}.html`), 'utf8').replace(/<div class="keybox">\s*<p>[^<]*<\/p>/, `<div class="keybox"><p class="qa-h">${A[lang].quick}</p>`);
  const author = authors[p.author];
  const minutes = readMinutes(p);
  const kb = body.match(/<div class="keybox">([\s\S]*?)<\/div>/);
  const kbPoints = kb ? [...kb[1].matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => '• ' + m[1].replace(/<[^>]+>/g, '').trim()) : [];
  const qaText = `${p.title}\n\n${kbPoints.join('\n')}\n\n${SITE}/blog/${p.slug}/`;
  const qaShare = `<a class="qa-share" href="https://wa.me/?text=${encodeURIComponent(qaText)}" rel="noopener" target="_blank">${ICON.whatsapp} ${U[lang].shareQa}</a>`;
  const headings = [...body.matchAll(/<h2 id="([^"]+)">([\s\S]*?)<\/h2>/g)];
  const toc = headings.map((m) => `<li><a href="#${m[1]}">${m[2]}</a></li>`).join('') + (p.faqs && p.faqs.length ? `<li><a href="#faq">${a.faq}</a></li>` : '');
  const cat = categories[p.category];
  const others = listedIn(lang).filter((o) => o.slug !== p.slug && o.slug !== p.alternate);
  const related = [...others.filter((o) => o.category === p.category), ...others.filter((o) => o.category !== p.category)].slice(0, 3);
  const nextLinks = (list) => list.map((o) => `<li><a href="/blog/${o.slug}/">${esc(o.title)}</a></li>`).join('');
  const readNext = (cls, list) => list.length ? `<aside class="read-next ${cls}" aria-label="${u.next}"><p class="rn-h">${u.next}</p><ul>${nextLinks(list)}</ul></aside>` : '';
  const alt = altOf(p);
  const pa = practiceFor(p.category);
  const hrefs = { [lang]: `/blog/${p.slug}/` };
  if (alt) hrefs[alt.lang] = `/blog/${alt.slug}/`;

  const hreflang = [`<link rel="alternate" hreflang="${lang}" href="${url(p)}">`];
  if (alt) hreflang.push(`<link rel="alternate" hreflang="${alt.lang}" href="${url(alt)}">`);
  hreflang.push(`<link rel="alternate" hreflang="x-default" href="${url(lang === 'en' || !alt ? p : alt)}">`);

  const ld = [
    jsonLd({
      '@context': 'https://schema.org', '@type': 'BlogPosting', headline: p.title, alternativeHeadline: p.titleEn, description: p.description,
      inLanguage: lang, datePublished: p.published, dateModified: p.updated || p.published,
      mainEntityOfPage: url(p), url: url(p), image: hasCover(p) ? [{ '@type': 'ImageObject', url: coverJpg(p), width: 1200, height: 630 }] : [LOGO], keywords: (p.keywords || []).join(', '),
      articleSection: cat[lang], author: personLd(author), publisher: publisher(),
      about: (p.about || []).map((name) => ({ '@type': 'Thing', name })),
    }),
    jsonLd({
      '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE}/` },
        { '@type': 'ListItem', position: 2, name: u.blog, item: `${SITE}${LISTING[lang]}` },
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
  const judgHtml = p.judgments && p.judgments.length ? p.judgments.map((j) => `<a class="judgment" href="${esc(j.url)}" rel="noopener" target="_blank"><span class="jd-icon">${ICON.doc}</span><span><span class="jd-k">${a.judgment}</span><span class="jd-t">${esc(j.label)}</span><span class="jd-o">${a.judgmentOpen}${/\.pdf(\?|$)/i.test(j.url) ? ' (PDF)' : ''} ${ICON.arrow}</span></span></a>`).join('') : '';
  const shareText = encodeURIComponent(`${p.title} ${url(p)}`);
  const share = `<div class="share" lang="${lang}"><p class="side-h">${u.share}</p><div class="share-row">
    <a href="https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url(p))}" rel="noopener" target="_blank" aria-label="Share on LinkedIn">${ICON.linkedin}<span class="lbl">LinkedIn</span></a>
    <a href="https://wa.me/?text=${shareText}" rel="noopener" target="_blank" aria-label="Share on WhatsApp">${ICON.whatsapp}<span class="lbl">WhatsApp</span></a>
    <button type="button" data-copy="${url(p)}" data-copied="${u.copied}">${ICON.link}<span class="lbl">${u.copy}</span></button>
  </div></div>`;
  const relHtml = related.length ? `<section class="more" lang="${lang}"><div class="wrap"><div class="more-head"><p class="eyebrow">${u.keep}</p><h2>${u.more} <em>${u.blog}</em></h2></div><div class="cards">${related.map((r) => card(r, lang)).join('')}</div><p class="all"><a class="btn-line" href="${LISTING[lang]}">${u.seeAll} ${ICON.arrow}</a></p></div></section>` : '';

  const th = themeFor(p);
  return `${head({ lang, title: `${p.seoTitle || p.title} | Legal House`, description: p.description, canonical: url(p), type: 'article', image: hasCover(p) ? coverJpg(p) : '', imageAlt: p.title, themeColor: themesFile.themes[th].bg, extra })}
<body class="is-post has-mbar t-${th}">
${header(lang, hrefs)}
<div class="progress" aria-hidden="true"><span></span></div>
<main id="main">
  <div class="post-hero"><div class="wrap">
    <div class="hero-row"><nav class="crumbs" aria-label="Breadcrumb"><a href="/">${u.home}</a><span>›</span><a href="${LISTING[lang]}">${u.blog}</a><span>›</span><span aria-current="page">${esc(cat[lang])}</span></nav>${alt ? langSwitch(lang, hrefs, 'hero') : ''}</div>
    <div class="hero-grid">
      <div class="hero-text">
        <div class="post-tags">${pa ? `<a class="pill" href="${practicePath(pa, lang)}">${esc(cat[lang])}</a>` : `<span class="pill">${esc(cat[lang])}</span>`}<span>${minutes} ${u.min}</span></div>
        <h1>${esc(p.title)}</h1>
      </div>
      ${hasCover(p) ? `<figure class="hero-cover t-${th}"><img src="/blog/covers/${p.slug}-1200.webp" srcset="/blog/covers/${p.slug}-640.webp 640w, /blog/covers/${p.slug}-1200.webp 1200w" sizes="(max-width: 1080px) 100vw, 520px" width="1200" height="630" alt="${esc(p.title)}" fetchpriority="high" decoding="async"></figure>` : ''}
    </div>
  </div></div>
  <div class="wrap post-layout">
    <article>
      <header class="post-head">
        <p class="dek">${esc(p.description)}</p>
        <div class="byline">${authorPhoto(author, 44, 'bl-photo')}<div><p class="bl-name">${a.by} ${authorProfile(author, lang) ? `<a href="${authorProfile(author, lang)}" rel="author">${esc(authorName(author, lang))}</a>` : `<strong>${esc(authorName(author, lang))}</strong>`}</p><p class="bl-dates">${a.published} <time datetime="${p.published}">${fmtDate(p.published, lang)}</time>${p.updated && p.updated !== p.published ? ` · ${a.updated} <time datetime="${p.updated}">${fmtDate(p.updated, lang)}</time>` : ` · ${a.updated} <time datetime="${p.published}">${fmtDate(p.published, lang)}</time>`}${alt ? ` · <a href="/blog/${alt.slug}/" hreflang="${alt.lang}" lang="en">Read in ${LANG_NAME[alt.lang]}</a>` : ''}</p></div></div>
      </header>
      ${toc ? `<details class="toc toc-inline"><summary>${u.inArticle}</summary><ol>${toc}</ol></details>` : ''}
      <div class="prose">
${body.replace(/(<div class="keybox">[\s\S]*?<\/div>)/, `$1\n${qaShare}\n${readNext('rn-top', related.slice(0, 1))}`)}
      </div>
      ${judgHtml}
      ${helpBox(p, lang)}
      ${faqHtml}
      ${readNext('rn-end', related.slice(1, 3))}
      ${srcHtml}
      ${pa ? `<a class="practice-link" href="${practicePath(pa, lang)}"><span class="pl-k">${P[lang].area}</span><span class="pl-t">${esc(pa[lang].title)}</span><span class="pl-d">${P[lang].areaLink} ${ICON.arrow}</span></a>` : ''}
      <section class="author-box">
        ${authorPhoto(author, 96, 'ab-photo')}
        <div><p class="ab-name">${authorProfile(author, lang) ? `<a href="${authorProfile(author, lang)}">${esc(authorName(author, lang))}</a>` : esc(authorName(author, lang))}</p><p class="ab-title">${esc(lang === 'hi' ? author.jobTitleHi : author.jobTitleEn)} · Legal House</p>${authorFacts(author, lang)}<p>${esc(lang === 'hi' ? author.bioHi : author.bioEn)}</p>${authorProfile(author, lang) ? `<a class="ab-more" href="${authorProfile(author, lang)}">${a.profile} ${ICON.arrow}</a>` : ''}</div>
      </section>
      <p class="disclaimer">${a.disclaimer}</p>
      <div class="share-end">${share}</div>
      <p class="back"><a href="${LISTING[lang]}">${ICON.back} ${u.back}</a></p>
    </article>
    <aside class="side">
      ${p.help ? helpBox(p, lang, 'side-card help-side') : `<div class="side-card"><p class="side-h">${u.talkH}</p><p>${u.talk}</p><a class="btn-gold" href="tel:${BOOKING}">${ICON.phone} ${u.book}</a>${pa ? `<a class="side-link" href="${practicePath(pa, lang)}">${esc(pa[lang].title)} ${ICON.arrow}</a>` : ''}<a class="side-link" href="/#location">${u.offices} ${ICON.arrow}</a></div>`}
      ${toc ? `<nav class="toc" aria-label="${u.inArticle}"><p class="side-h">${u.inArticle}</p><ol>${toc}</ol></nav>` : ''}
      ${share}
    </aside>
  </div>
  ${relHtml}
</main>
${footer()}
${mobileBar(p, lang)}
${SCRIPT}
</body>
</html>
`;
}

function buildIndex(lang) {
  const u = U[lang];
  const list = listedIn(lang);
  const canonical = `${SITE}${LISTING[lang]}`;
  const used = Object.entries(categories).filter(([k]) => list.some((p) => p.category === k));
  const [first, ...rest] = list;
  const chips = `<button type="button" class="chip" data-filter="all" aria-pressed="true">${u.all} <span>${list.length}</span></button>${used.map(([k, c]) => `<button type="button" class="chip" data-filter="${k}" aria-pressed="false">${esc(c[lang])} <span>${list.filter((p) => p.category === k).length}</span></button>`).join('')}`;
  const hrefs = { en: LISTING.en, hi: LISTING.hi };
  const extra = [
    `<link rel="alternate" hreflang="en" href="${SITE}${LISTING.en}">`,
    `<link rel="alternate" hreflang="hi" href="${SITE}${LISTING.hi}">`,
    `<link rel="alternate" hreflang="x-default" href="${SITE}${LISTING.en}">`,
    jsonLd({
      '@context': 'https://schema.org', '@type': 'Blog', name: `Legal House — ${u.blog}`, url: canonical, inLanguage: lang, publisher: publisher(),
      blogPost: list.map((p) => ({ '@type': 'BlogPosting', headline: p.title, url: url(p), datePublished: p.published, inLanguage: p.lang })),
    }),
    jsonLd({
      '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: u.home, item: `${SITE}/` },
        { '@type': 'ListItem', position: 2, name: u.blog, item: canonical },
      ],
    }),
  ].join('\n');
  return `${head({ lang, title: u.title, description: u.description, canonical, type: 'website', themeColor: '#0C1A2E', extra })}
<body class="is-index">
${header(lang, hrefs)}
<main id="main">
  <section class="index-hero"><div class="wrap">
    <nav class="crumbs" aria-label="Breadcrumb"><a href="/">${u.home}</a><span>›</span><span aria-current="page">${u.blog}</span></nav>
    <p class="eyebrow">${u.eyebrow}</p>
    <h1>${u.blog}</h1>
    <div class="divider"></div>
    <p class="lede">${u.lede}</p>
    ${langSwitch(lang, hrefs, 'big')}
    <div class="tools">
      <label class="search">${ICON.search}<span class="sr">${u.search}</span><input id="q" type="search" placeholder="${u.placeholder}" autocomplete="off"></label>
    </div>
  </div></section>
  <section class="index-body"><div class="wrap">
    <div class="chips" role="toolbar" aria-label="${u.filter}">${chips}</div>
    ${first ? `<div class="feature-wrap">${card(first, lang, true, true)}</div>` : ''}
    ${rest.length ? `<div class="cards">${rest.map((p) => card(p, lang)).join('')}</div>` : ''}
    <p class="empty" hidden>${u.empty}</p>
    <div class="index-cta"><div><p class="eyebrow">${u.ctaEy}</p><p class="cta-h">${u.ctaH}</p></div><div class="cta-btns"><a class="btn-gold" href="tel:${BOOKING}">${ICON.phone} ${u.book}</a><a class="btn-line light" href="/#location">${u.contact} ${ICON.arrow}</a></div></div>
    <p class="practice-row"><span>${P[lang].areas}:</span>${practiceAreas.map((a) => `<a href="${practicePath(a, lang)}">${esc(a[lang].title)} ${ICON.arrow}</a>`).join('')}</p>
    <p class="disclaimer">${u.disclaimer}</p>
  </div></section>
</main>
${footer()}
${SCRIPT}
</body>
</html>
`;
}

function buildPractice(area, lang) {
  const d = area[lang];
  const pl = P[lang];
  const u = U[lang];
  const canonical = `${SITE}${practicePath(area, lang)}`;
  const hrefs = { en: practicePath(area, 'en'), hi: practicePath(area, 'hi') };
  const guides = posts.filter((p) => p.category === area.category && p.lang === lang);
  const others = practiceAreas.filter((a) => a.key !== area.key);
  const cat = categories[area.category];
  const ld = [
    jsonLd({
      '@context': 'https://schema.org', '@type': 'Service', '@id': `${canonical}#service`, name: d.title, serviceType: cat.en,
      description: d.description, url: canonical, inLanguage: lang, provider: { ...publisher(), telephone: '+91-98935-55578', email: EMAIL,
        address: { '@type': 'PostalAddress', streetAddress: '303, City Centre, MG Road, Opposite High Court', addressLocality: 'Indore', addressRegion: 'Madhya Pradesh', postalCode: '452001', addressCountry: 'IN' } },
      areaServed: { '@type': 'Country', name: 'India' },
      hasOfferCatalog: { '@type': 'OfferCatalog', name: d.title, itemListElement: d.services.map((s) => ({ '@type': 'Offer', itemOffered: { '@type': 'Service', name: s.title, description: s.desc } })) },
    }),
    jsonLd({
      '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: u.home, item: `${SITE}/` },
        { '@type': 'ListItem', position: 2, name: pl.expertise, item: `${SITE}/#expertise` },
        { '@type': 'ListItem', position: 3, name: d.title, item: canonical },
      ],
    }),
    jsonLd({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: d.faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }),
  ];
  const extra = [
    `<link rel="alternate" hreflang="en" href="${SITE}${hrefs.en}">`,
    `<link rel="alternate" hreflang="hi" href="${SITE}${hrefs.hi}">`,
    `<link rel="alternate" hreflang="x-default" href="${SITE}${hrefs.en}">`,
    ...ld,
  ].join('\n');
  const toc = [['handle', pl.handle], ['forums', pl.forums], ['begin', pl.begin], ...(guides.length ? [['guides', pl.guides]] : []), ['faq', pl.faq]]
    .map(([id, t]) => `<li><a href="#${id}">${t}</a></li>`).join('');
  return `${head({ lang, title: `${d.seoTitle} | Legal House`, description: d.description, canonical, type: 'website', extra })}
<body class="is-post is-practice has-mbar">
${header(lang, hrefs, 'practice')}
<main id="main">
  <div class="post-hero"><div class="wrap">
    <div class="hero-row"><nav class="crumbs" aria-label="Breadcrumb"><a href="/">${u.home}</a><span>›</span><a href="/#expertise">${pl.expertise}</a><span>›</span><span aria-current="page">${esc(d.short)}</span></nav>${langSwitch(lang, hrefs, 'hero')}</div>
    <p class="eyebrow">${pl.eyebrow}</p>
    <h1>${esc(d.title)}</h1>
  </div></div>
  <div class="wrap post-layout">
    <article>
      <header class="post-head"><p class="dek">${esc(d.description)}</p></header>
      <details class="toc toc-inline"><summary>${pl.onPage}</summary><ol>${toc}</ol></details>
      <div class="prose">
        ${d.intro.map((t) => `<p>${esc(t)}</p>`).join('\n        ')}
        <h2 id="handle">${pl.handle}</h2>
        <ul class="svc-grid">${d.services.map((s) => `<li><h3>${esc(s.title)}</h3><p>${esc(s.desc)}</p></li>`).join('')}</ul>
        <h2 id="forums">${pl.forums}</h2>
        <ul>${d.forums.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
        <h2 id="begin">${pl.begin}</h2>
        <p>${pl.beginText}</p>
      </div>
      ${guides.length ? `<section class="guides" aria-labelledby="guides"><h2 id="guides">${pl.guides}</h2><div class="cards">${guides.map((g) => card(g, lang)).join('')}</div></section>` : ''}
      <section class="faq" aria-labelledby="faq"><h2 id="faq">${pl.faq}</h2>${d.faqs.map((f) => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}</section>
      <div class="index-cta"><div><p class="eyebrow">${u.ctaEy}</p><p class="cta-h">${u.ctaH}</p></div><div class="cta-btns"><a class="btn-gold" href="tel:${BOOKING}">${ICON.phone} ${u.book}</a><a class="btn-line light" href="/#location">${u.contact} ${ICON.arrow}</a></div></div>
      <p class="disclaimer">${pl.disclaimer}</p>
    </article>
    <aside class="side">
      <nav class="toc" aria-label="${pl.onPage}"><p class="side-h">${pl.onPage}</p><ol>${toc}</ol></nav>
      <div class="side-card"><p class="side-h">${u.talkH}</p><p>${u.talk}</p><a class="btn-gold" href="tel:${BOOKING}">${ICON.phone} ${u.book}</a>${others.map((a) => `<a class="side-link" href="${practicePath(a, lang)}">${esc(a[lang].title)} ${ICON.arrow}</a>`).join('')}<a class="side-link" href="${LISTING[lang]}">${u.blog} ${ICON.arrow}</a><a class="side-link" href="/#location">${u.offices} ${ICON.arrow}</a></div>
    </aside>
  </div>
</main>
${footer()}
${mobileBar({ waText: lang === 'hi' ? `नमस्ते Legal House, मुझे ${d.title} से जुड़े मामले पर बात करनी है।` : `Hello Legal House, I would like to discuss a matter about ${d.title}.` }, lang)}
${SCRIPT}
</body>
</html>
`;
}

// Author profile page: who writes the articles, with the details readers and
// search engines look for (photo, courts, practice) and the articles.
const AU = {
  en: { about: 'About', crumb: 'Our Team', eyebrow: 'Author', practice: 'Practice', courts: 'Courts', offices: 'Offices', officesText: 'Indore and New Delhi; matters across India', articles: 'Articles by', follow: 'Profiles', disclaimer: 'This page gives information about an advocate of Legal House. It is not an advertisement or a solicitation of work.' },
  hi: { about: 'परिचय', crumb: 'Our Team', eyebrow: 'लेखक', practice: 'प्रैक्टिस', courts: 'न्यायालय', offices: 'कार्यालय', officesText: 'इंदौर और नई दिल्ली; पूरे भारत के मामले', articles: 'लेख:', follow: 'प्रोफ़ाइल', disclaimer: 'यह पृष्ठ Legal House के एक अधिवक्ता की जानकारी देता है। यह विज्ञापन या कार्य का आग्रह नहीं है।' },
};
function buildAuthor(au, lang) {
  const t = AU[lang];
  const a = A[lang];
  const u = U[lang];
  const hrefs = { en: au.profileEn, hi: au.profileHi };
  const canonical = `${SITE}${hrefs[lang]}`;
  const name = authorName(au, lang);
  const mine = posts.filter((p) => p.author === au.id && (p.lang || 'hi') === lang);
  const ld = [
    jsonLd({ '@context': 'https://schema.org', '@type': 'ProfilePage', url: canonical, inLanguage: lang, mainEntity: personLd(au) }),
    jsonLd({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: u.home, item: `${SITE}/` },
      { '@type': 'ListItem', position: 2, name: t.crumb, item: `${SITE}/#team` },
      { '@type': 'ListItem', position: 3, name, item: canonical },
    ] }),
  ];
  const extra = [
    `<link rel="alternate" hreflang="en" href="${SITE}${hrefs.en}">`,
    `<link rel="alternate" hreflang="hi" href="${SITE}${hrefs.hi}">`,
    `<link rel="alternate" hreflang="x-default" href="${SITE}${hrefs.en}">`,
    ...ld,
  ].join('\n');
  const bare = name.replace(/^(Adv\.|अधिवक्ता)\s*/, '');
  const title = lang === 'hi' ? `${bare}, ${au.jobTitleHi}` : `${bare}, ${au.jobTitleEn}`;
  const bio = lang === 'hi' ? au.aboutHi : au.aboutEn;
  const areas = lang === 'hi' ? au.areasHi : au.areasEn;
  const courts = lang === 'hi' ? au.courtsHi : au.courtsEn;
  // Rows with nothing to show are left out, so a new associate's page has no empty labels.
  const facts = [
    courts && courts.length ? [t.courts, esc(courts.join(', '))] : null,
    areas && areas.length ? [t.practice, esc(areas.join(', '))] : null,
    [t.offices, t.officesText],
    au.barMemberships && au.barMemberships.length ? [a.bars, esc(au.barMemberships.join(', '))] : PREVIEW ? [a.bars, `<span class="tbd">${a.barsTbd}</span>`] : null,
  ].filter(Boolean);
  const links = (au.sameAs || []).map((h) => `<a href="${h}" rel="noopener me" target="_blank">${h.includes('linkedin') ? `${ICON.linkedin} LinkedIn` : h.includes('instagram') ? `${ICON.instagram} Instagram` : h}</a>`).join('');
  return `${head({ lang, title: `${title} | Legal House`, description: metaDesc(bio[0]), canonical, type: 'profile', extra })}
<body class="is-post is-author has-mbar">
${header(lang, hrefs, 'about')}
<main id="main">
  <div class="post-hero"><div class="wrap">
    <div class="hero-row"><nav class="crumbs" aria-label="Breadcrumb"><a href="/">${u.home}</a><span>›</span><a href="/#team">${t.crumb}</a><span>›</span><span aria-current="page">${esc(name)}</span></nav>${langSwitch(lang, hrefs, 'hero')}</div>
    <div class="au-hero">${authorPhoto(au, 140, 'au-photo')}<div><p class="eyebrow">${t.eyebrow}</p><h1>${esc(name)}</h1><p class="au-title">${esc(lang === 'hi' ? au.jobTitleHi : au.jobTitleEn)} · Legal House</p></div></div>
  </div></div>
  <div class="wrap post-layout">
    <article>
      <dl class="au-facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
      <div class="prose">
        <h2 id="about">${t.about}</h2>
        ${bio.map((x) => `<p>${esc(x)}</p>`).join('\n        ')}
      </div>
      ${links ? `<div class="au-links"><p class="side-h">${t.follow}</p>${links}</div>` : ''}
      ${mine.length ? `<section class="guides" aria-labelledby="articles"><h2 id="articles">${lang === 'hi' ? `${esc(name)} के ${t.articles.replace(':', '')}` : `${t.articles} ${esc(name)}`}</h2><div class="cards">${mine.map((g) => card(g, lang)).join('')}</div></section>` : ''}
      <p class="disclaimer">${t.disclaimer}</p>
    </article>
    <aside class="side">
      <div class="side-card"><p class="side-h">${u.talkH}</p><p>${u.talk}</p><a class="btn-gold" href="tel:${BOOKING}">${ICON.phone} ${u.book}</a>${practiceAreas.map((x) => `<a class="side-link" href="${practicePath(x, lang)}">${esc(x[lang].title)} ${ICON.arrow}</a>`).join('')}<a class="side-link" href="${LISTING[lang]}">${u.blog} ${ICON.arrow}</a></div>
    </aside>
  </div>
</main>
${footer()}
${mobileBar({ waText: lang === 'hi' ? 'नमस्ते Legal House, मुझे अपने मामले पर बात करनी है।' : 'Hello Legal House, I would like to discuss my matter.' }, lang)}
${SCRIPT}
</body>
</html>
`;
}

function buildFeed(lang) {
  const items = listedIn(lang).filter((p) => p.lang === lang).map((p) => `<item><title>${esc(p.title)}</title><link>${url(p)}</link><guid isPermaLink="true">${url(p)}</guid><pubDate>${new Date(p.published + 'T09:00:00+05:30').toUTCString()}</pubDate><description>${esc(p.description)}</description></item>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<title>Legal House — ${U[lang].blog}</title><link>${SITE}${LISTING[lang]}</link><description>${esc(U[lang].feed)}</description><language>${lang}</language>
${items}
</channel></rss>
`;
}

function buildSitemap() {
  const today = new Date().toISOString().slice(0, 10);
  const latest = posts.length ? posts.map((p) => p.updated || p.published).sort().pop() : today;
  const entries = [
    { loc: `${SITE}/`, lastmod: today },
    ...['en', 'hi'].map((l) => ({ loc: `${SITE}${LISTING[l]}`, lastmod: latest, alts: [['en', `${SITE}${LISTING.en}`], ['hi', `${SITE}${LISTING.hi}`], ['x-default', `${SITE}${LISTING.en}`]] })),
    ...practiceAreas.flatMap((a) => ['en', 'hi'].map((l) => ({ loc: `${SITE}${practicePath(a, l)}`, lastmod: latest, alts: [['en', `${SITE}${practicePath(a, 'en')}`], ['hi', `${SITE}${practicePath(a, 'hi')}`], ['x-default', `${SITE}${practicePath(a, 'en')}`]] }))),
    ...Object.values(authors).filter((au) => au.profileEn && au.profileHi).flatMap((au) => ['en', 'hi'].map((l) => ({ loc: `${SITE}${l === 'en' ? au.profileEn : au.profileHi}`, lastmod: latest, alts: [['en', `${SITE}${au.profileEn}`], ['hi', `${SITE}${au.profileHi}`], ['x-default', `${SITE}${au.profileEn}`]] }))),
    ...posts.map((p) => {
      const alt = altOf(p);
      const en = p.lang === 'en' ? p : alt;
      return { loc: url(p), lastmod: p.updated || p.published, alts: alt ? [[p.lang, url(p)], [alt.lang, url(alt)], ['x-default', url(en)]] : null };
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
mkdirSync(join(ROOT, 'blog/hi'), { recursive: true });
writeFileSync(join(ROOT, 'blog/index.html'), buildIndex('en'));
writeFileSync(join(ROOT, 'blog/hi/index.html'), buildIndex('hi'));
writeFileSync(join(ROOT, 'blog/feed.xml'), buildFeed('en'));
writeFileSync(join(ROOT, 'blog/hi/feed.xml'), buildFeed('hi'));
for (const a of practiceAreas) {
  for (const l of ['en', 'hi']) {
    const dir = join(ROOT, practicePath(a, l));
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'index.html'), buildPractice(a, l));
  }
}
for (const au of Object.values(authors)) {
  if (!au.profileEn || !au.profileHi) continue;
  for (const l of ['en', 'hi']) {
    const dir = join(ROOT, l === 'en' ? au.profileEn : au.profileHi);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'index.html'), buildAuthor(au, l));
  }
}
writeFileSync(join(ROOT, 'sitemap.xml'), buildSitemap());
console.log(`Built ${posts.length} post(s), ${practiceAreas.length * 2} practice page(s), English and Hindi listings, feeds and sitemap.`);
