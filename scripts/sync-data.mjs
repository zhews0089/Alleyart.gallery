// 同步 Google Apps Script 資料為靜態 JSON，並自動產生：
// 1. sitemap.xml 與 robots.txt
// 2. 每檔展覽獨立靜態頁（exhibitions/{id}/index.html，含專屬 OG 縮圖與 ExhibitionEvent JSON-LD）
// 3. 每位藝術家獨立靜態頁（artists/{id}/index.html，含專屬 OG 縮圖與 Person JSON-LD）
// 4. 更新 index.html（當期展覽）與 opencall.html（徵件）的 OG 與結構化資料
// 用法：node scripts/sync-data.mjs（或加上 --from-local 直接以現有 data/ 重新產出 SEO 檔案）

import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const EXHIBITIONS_DIR = path.join(ROOT_DIR, 'exhibitions');
const ARTISTS_DIR = path.join(ROOT_DIR, 'artists');

const SITE_ORIGIN = 'https://zigongartsharing.co';
const DEFAULT_OG_IMAGE = `${SITE_ORIGIN}/assets/og-cover.png`;
const BRAND_NAME = '巷藝術 Alley Art';
const GALLERY_ADDRESS = '台北市大安區師大路68巷1號一樓';

const API_URL =
  process.env.ALLEY_ART_API_URL ||
  'https://script.google.com/macros/s/AKfycbwSAv9YX4CYCIxWIBYOxkR7oQm8gNJPIiEbcQ6CUdJxLSuTnwceRBrGQ0r8wqXunk26/exec';

const CONCURRENCY = 4;
const MAX_RETRIES = 3;
const FROM_LOCAL = process.argv.includes('--from-local');

const GALLERY_ORG_JSONLD = {
  '@type': 'ArtGallery',
  '@id': `${SITE_ORIGIN}/#gallery`,
  name: BRAND_NAME,
  alternateName: '巷藝術',
  url: `${SITE_ORIGIN}/`,
  image: DEFAULT_OG_IMAGE,
  telephone: '+886-2-2366-0603',
  email: 'alleyart@artsharing.me',
  address: {
    '@type': 'PostalAddress',
    streetAddress: '師大路68巷1號一樓',
    addressLocality: '大安區',
    addressRegion: '台北市',
    addressCountry: 'TW',
  },
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function safeJsonLd(obj) {
  return JSON.stringify(obj, null, 2).replace(/<\//g, '<\\/');
}

function makeExcerpt(text, maxLen = 140) {
  const plain = String(text || '')
    .replace(/\r\n?/g, '\n')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
    .replace(/^#{1,3}\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  if (!plain) return '';
  if (plain.length <= maxLen) return plain;
  return `${plain.slice(0, maxLen).trim()}…`;
}

function optimizeOgImage(rawUrl) {
  const url = String(rawUrl || '').trim();
  if (!/^https?:\/\//i.test(url)) return DEFAULT_OG_IMAGE;
  if (/^https:\/\/lh3\.googleusercontent\.com\/d\//i.test(url)) {
    if (/=[ws]\d+(?:-[^&#?]*)?$/i.test(url)) {
      return url.replace(/=[ws]\d+(?:-[^&#?]*)?$/i, '=w1200');
    }
    return url.includes('=') ? url : `${url}=w1200`;
  }
  return url;
}

function parseDateRange(dateDisplay) {
  const matches = String(dateDisplay || '').match(/\d{4}\.\d{1,2}\.\d{1,2}/g);
  if (!matches || matches.length === 0) return {};
  const toIso = (s) => {
    const [y, m, d] = s.split('.');
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  };
  const out = { startDate: toIso(matches[0]) };
  if (matches.length >= 2) out.endDate = toIso(matches[1]);
  return out;
}

async function fetchJson(params, attempt = 1) {
  const search = new URLSearchParams(params);
  const url = `${API_URL}?${search.toString()}`;

  try {
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data && data.error) throw new Error(`API error: ${data.error}`);
    return data;
  } catch (err) {
    if (attempt < MAX_RETRIES) {
      console.warn(`Retry ${attempt}/${MAX_RETRIES - 1} for ${search.toString()}: ${err.message}`);
      await sleep(1200 * attempt);
      return fetchJson(params, attempt + 1);
    }
    throw new Error(`Failed ${search.toString()}: ${err.message}`);
  }
}

async function writeTextIfChanged(filePath, nextContent) {
  try {
    const prevContent = await readFile(filePath, 'utf8');
    if (prevContent === nextContent) return false;
  } catch {
    // 檔案尚未存在
  }
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, nextContent, 'utf8');
  return true;
}

async function writeJsonIfChanged(filePath, data) {
  return writeTextIfChanged(filePath, `${JSON.stringify(data, null, 2)}\n`);
}

async function readLocalJson(filePath) {
  const raw = await readFile(filePath, 'utf8');
  return JSON.parse(raw);
}

async function runPool(items, concurrency, worker) {
  const results = [];
  let cursor = 0;

  async function next() {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx], idx);
    }
  }

  const runners = Array.from({ length: Math.min(concurrency, items.length) }, () => next());
  await Promise.all(runners);
  return results;
}

async function cleanupStaleJson(dirPath, validFilenames) {
  let removed = 0;
  try {
    const entries = await readdir(dirPath);
    for (const name of entries) {
      if (name.endsWith('.json') && !validFilenames.has(name)) {
        await rm(path.join(dirPath, name), { force: true });
        removed++;
      }
    }
  } catch {
    // 忽略
  }
  return removed;
}

async function cleanupStaleDirs(dirPath, validDirNames) {
  let removed = 0;
  try {
    const entries = await readdir(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory() && !validDirNames.has(entry.name)) {
        await rm(path.join(dirPath, entry.name), { recursive: true, force: true });
        removed++;
      }
    }
  } catch {
    // 忽略
  }
  return removed;
}

function buildExhibitionShareHtml(id, data) {
  const exh = (data && data.exhibition) || {};
  const artists = Array.isArray(data && data.artists) ? data.artists : [];

  const titleText = exh.title ? `${exh.title} — ${BRAND_NAME}` : `展覽介紹 — ${BRAND_NAME}`;
  const rawDesc = [exh.dateDisplay, makeExcerpt(exh.statement, 130)].filter(Boolean).join('｜');
  const descText = rawDesc || `${BRAND_NAME} 展覽介紹與策展論述（${GALLERY_ADDRESS}）。`;
  const ogImage = optimizeOgImage(exh.poster);
  const canonicalUrl = `${SITE_ORIGIN}/exhibitions/${encodeURIComponent(id)}/`;
  const dates = parseDateRange(exh.dateDisplay);

  const eventJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ExhibitionEvent',
    name: exh.title || '巷藝術展覽',
    description: descText,
    url: canonicalUrl,
    image: ogImage,
    ...dates,
    location: {
      '@type': 'ArtGallery',
      name: BRAND_NAME,
      address: GALLERY_ORG_JSONLD.address,
    },
    organizer: GALLERY_ORG_JSONLD,
  };

  if (artists.length > 0) {
    eventJsonLd.performer = artists.map((a) => ({
      '@type': 'Person',
      name: a.coreName || a.name || '',
      url: a.id ? `${SITE_ORIGIN}/artists/${encodeURIComponent(a.id)}/` : undefined,
    }));
  }

  const seoStatement = makeExcerpt(exh.statement, 400);

  return `<!DOCTYPE html>
<html lang="zh-Hant">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <base href="../../">
  <title>${escapeHtml(titleText)}</title>
  <meta name="description" content="${escapeHtml(descText)}">
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}">
  <meta property="og:type" content="article">
  <meta property="og:site_name" content="${escapeHtml(BRAND_NAME)}">
  <meta property="og:locale" content="zh_TW">
  <meta property="og:title" content="${escapeHtml(titleText)}">
  <meta property="og:description" content="${escapeHtml(descText)}">
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}">
  <meta property="og:image" content="${escapeHtml(ogImage)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${escapeHtml(titleText)}">
  <meta name="twitter:description" content="${escapeHtml(descText)}">
  <meta name="twitter:image" content="${escapeHtml(ogImage)}">
  <script type="application/ld+json">
${safeJsonLd(eventJsonLd)}
  </script>
  <link rel="icon" type="image/svg+xml" href="assets/favicon.svg">
  <link rel="icon" type="image/png" sizes="64x64" href="assets/favicon.png">
  <link rel="apple-touch-icon" sizes="180x180" href="assets/apple-touch-icon.png">
  <meta name="theme-color" content="#ffffff">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@300;400;500;600&family=Noto+Serif+TC:wght@400;500;600&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="css/reset.css">
  <link rel="stylesheet" href="css/common.css">
  <link rel="stylesheet" href="css/pages.css">
</head>
<body>
  <header id="site-header" class="site-header"></header>
  <main id="page-main" class="site-main" data-exhibition-id="${escapeHtml(id)}">
    <div class="page-container">
      <h1 class="exhibition-title">${escapeHtml(exh.title || '巷藝術展覽')}</h1>
      ${exh.dateDisplay ? `<p class="exhibition-date">${escapeHtml(exh.dateDisplay)}</p>` : ''}
      ${exh.artistsText ? `<p class="exhibition-artists-summary">參展藝術家｜${escapeHtml(exh.artistsText)}</p>` : ''}
      ${seoStatement ? `<p class="prose-paragraph">${escapeHtml(seoStatement)}</p>` : ''}
    </div>
  </main>
  <footer id="site-footer" class="site-footer"></footer>
  <script type="module" src="js/pages/exhibition.js"></script>
</body>
</html>
`;
}

function buildArtistShareHtml(id, data) {
  const artist = (data && data.artist) || {};
  const artworks = Array.isArray(data && data.artworks) ? data.artworks : [];

  const shortName = artist.coreName || artist.name || '合作藝術家';
  const fullName = artist.name || shortName;
  const titleText = `${shortName} — ${BRAND_NAME}`;
  const bioCombined = [artist.bio1, artist.bio2].filter(Boolean).join(' ');
  const descText =
    makeExcerpt(bioCombined, 145) ||
    `${shortName}｜${BRAND_NAME} 合作藝術家簡介、學經歷與精選作品集。`;

  const firstArtworkImg = artworks.find((w) => w && w.image)?.image || '';
  const ogImage = optimizeOgImage(artist.portrait || firstArtworkImg);
  const canonicalUrl = `${SITE_ORIGIN}/artists/${encodeURIComponent(id)}/`;

  const personJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: shortName,
    alternateName: fullName !== shortName ? fullName : undefined,
    description: descText,
    url: canonicalUrl,
    image: ogImage,
    affiliation: GALLERY_ORG_JSONLD,
  };

  return `<!DOCTYPE html>
<html lang="zh-Hant">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <base href="../../">
  <title>${escapeHtml(titleText)}</title>
  <meta name="description" content="${escapeHtml(descText)}">
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}">
  <meta property="og:type" content="profile">
  <meta property="og:site_name" content="${escapeHtml(BRAND_NAME)}">
  <meta property="og:locale" content="zh_TW">
  <meta property="og:title" content="${escapeHtml(titleText)}">
  <meta property="og:description" content="${escapeHtml(descText)}">
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}">
  <meta property="og:image" content="${escapeHtml(ogImage)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${escapeHtml(titleText)}">
  <meta name="twitter:description" content="${escapeHtml(descText)}">
  <meta name="twitter:image" content="${escapeHtml(ogImage)}">
  <script type="application/ld+json">
${safeJsonLd(personJsonLd)}
  </script>
  <link rel="icon" type="image/svg+xml" href="assets/favicon.svg">
  <link rel="icon" type="image/png" sizes="64x64" href="assets/favicon.png">
  <link rel="apple-touch-icon" sizes="180x180" href="assets/apple-touch-icon.png">
  <meta name="theme-color" content="#ffffff">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@300;400;500;600&family=Noto+Serif+TC:wght@400;500;600&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="css/reset.css">
  <link rel="stylesheet" href="css/common.css">
  <link rel="stylesheet" href="css/pages.css">
</head>
<body>
  <header id="site-header" class="site-header"></header>
  <main id="page-main" class="site-main" data-artist-id="${escapeHtml(id)}">
    <div class="page-container">
      <h1 class="artist-name">${escapeHtml(fullName)}</h1>
      ${bioCombined ? `<p class="prose-paragraph">${escapeHtml(makeExcerpt(bioCombined, 400))}</p>` : ''}
    </div>
  </main>
  <footer id="site-footer" class="site-footer"></footer>
  <script type="module" src="js/pages/artist.js"></script>
</body>
</html>
`;
}

async function updateSeoBlockInHtml(filePath, innerSeoBlock) {
  const html = await readFile(filePath, 'utf8');
  const pattern = /<!-- SEO:START -->[\s\S]*?<!-- SEO:END -->/;
  if (!pattern.test(html)) return false;
  const nextHtml = html.replace(
    pattern,
    `<!-- SEO:START -->\n${innerSeoBlock}\n  <!-- SEO:END -->`
  );
  return writeTextIfChanged(filePath, nextHtml);
}

async function syncIndexSeo(currentExhData) {
  const exh = (currentExhData && currentExhData.exhibition) || {};
  const titleText = exh.title ? `${exh.title} — ${BRAND_NAME}` : `${BRAND_NAME} — 當期展覽`;
  const descText =
    [exh.dateDisplay, makeExcerpt(exh.statement, 120)].filter(Boolean).join('｜') ||
    `${BRAND_NAME} 位於${GALLERY_ADDRESS}，致力於推介當代藝術創作與展覽計畫。`;
  const ogImage = optimizeOgImage(exh.poster);
  const dates = parseDateRange(exh.dateDisplay);

  const graph = [GALLERY_ORG_JSONLD];
  if (exh.title) {
    graph.push({
      '@type': 'ExhibitionEvent',
      name: exh.title,
      description: descText,
      url: exh.id ? `${SITE_ORIGIN}/exhibitions/${encodeURIComponent(exh.id)}/` : `${SITE_ORIGIN}/`,
      image: ogImage,
      ...dates,
      location: { '@id': `${SITE_ORIGIN}/#gallery` },
      organizer: { '@id': `${SITE_ORIGIN}/#gallery` },
    });
  }

  const block = [
    `  <title>${escapeHtml(titleText)}</title>`,
    `  <meta name="description" content="${escapeHtml(descText)}">`,
    `  <link rel="canonical" href="${SITE_ORIGIN}/">`,
    `  <meta property="og:type" content="website">`,
    `  <meta property="og:site_name" content="${escapeHtml(BRAND_NAME)}">`,
    `  <meta property="og:locale" content="zh_TW">`,
    `  <meta property="og:title" content="${escapeHtml(titleText)}">`,
    `  <meta property="og:description" content="${escapeHtml(descText)}">`,
    `  <meta property="og:url" content="${SITE_ORIGIN}/">`,
    `  <meta property="og:image" content="${escapeHtml(ogImage)}">`,
    `  <meta name="twitter:card" content="summary_large_image">`,
    `  <meta name="twitter:title" content="${escapeHtml(titleText)}">`,
    `  <meta name="twitter:description" content="${escapeHtml(descText)}">`,
    `  <meta name="twitter:image" content="${escapeHtml(ogImage)}">`,
    `  <script type="application/ld+json">`,
    safeJsonLd({ '@context': 'https://schema.org', '@graph': graph }),
    `  </script>`,
  ].join('\n');

  return updateSeoBlockInHtml(path.join(ROOT_DIR, 'index.html'), block);
}

async function syncOpenCallSeo(opencallData) {
  const post = (opencallData && opencallData.post) || opencallData || {};
  const titleText = post.title ? `徵件：${post.title} — ${BRAND_NAME}` : `徵件公告 — ${BRAND_NAME}`;
  const metaSummary = Array.isArray(post.metaItems)
    ? post.metaItems.map((m) => `${m.label || ''}${m.value || ''}`).join('｜')
    : '';
  const descText =
    makeExcerpt(metaSummary || post.body, 145) ||
    `${BRAND_NAME} 展覽徵件簡章、空間規格與線上申請方式。`;
  const ogImage = optimizeOgImage(post.banner);
  const canonicalUrl = `${SITE_ORIGIN}/opencall.html`;

  const block = [
    `  <title>${escapeHtml(titleText)}</title>`,
    `  <meta name="description" content="${escapeHtml(descText)}">`,
    `  <link rel="canonical" href="${canonicalUrl}">`,
    `  <meta property="og:type" content="website">`,
    `  <meta property="og:site_name" content="${escapeHtml(BRAND_NAME)}">`,
    `  <meta property="og:locale" content="zh_TW">`,
    `  <meta property="og:title" content="${escapeHtml(titleText)}">`,
    `  <meta property="og:description" content="${escapeHtml(descText)}">`,
    `  <meta property="og:url" content="${canonicalUrl}">`,
    `  <meta property="og:image" content="${escapeHtml(ogImage)}">`,
    `  <meta name="twitter:card" content="summary_large_image">`,
    `  <meta name="twitter:title" content="${escapeHtml(titleText)}">`,
    `  <meta name="twitter:description" content="${escapeHtml(descText)}">`,
    `  <meta name="twitter:image" content="${escapeHtml(ogImage)}">`,
  ].join('\n');

  return updateSeoBlockInHtml(path.join(ROOT_DIR, 'opencall.html'), block);
}

function buildSitemapXml(exhIds, artistIds) {
  const urls = [
    { loc: `${SITE_ORIGIN}/`, priority: '1.0', changefreq: 'weekly' },
    { loc: `${SITE_ORIGIN}/exhibitions.html`, priority: '0.9', changefreq: 'weekly' },
    { loc: `${SITE_ORIGIN}/artists.html`, priority: '0.9', changefreq: 'weekly' },
    { loc: `${SITE_ORIGIN}/articles.html`, priority: '0.8', changefreq: 'weekly' },
    { loc: `${SITE_ORIGIN}/opencall.html`, priority: '0.8', changefreq: 'weekly' },
    ...exhIds.map((id) => ({
      loc: `${SITE_ORIGIN}/exhibitions/${encodeURIComponent(id)}/`,
      priority: '0.8',
      changefreq: 'monthly',
    })),
    ...artistIds.map((id) => ({
      loc: `${SITE_ORIGIN}/artists/${encodeURIComponent(id)}/`,
      priority: '0.7',
      changefreq: 'monthly',
    })),
  ];

  const entries = urls
    .map(
      (u) =>
        `  <url>\n    <loc>${escapeXml(u.loc)}</loc>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`;
}

function buildRobotsTxt() {
  return `User-agent: *\nAllow: /\n\nSitemap: ${SITE_ORIGIN}/sitemap.xml\n`;
}

async function sync404SlugMap(artistItems) {
  const map = {};
  for (const item of artistItems) {
    const id = String(item?.id || '').trim();
    if (!id) continue;
    const rawSlug = String(item?.slug || '').trim().replace(/^\/+|\/+$/g, '');
    if (rawSlug) {
      map[rawSlug.toLowerCase()] = id;
    }
    const name = String(item?.name || '').trim();
    if (name && !map[name.toLowerCase()]) {
      map[name.toLowerCase()] = id;
    }
  }

  const filePath = path.join(ROOT_DIR, '404.html');
  const html = await readFile(filePath, 'utf8');
  const pattern = /\/\* SLUG_MAP:START \*\/[\s\S]*?\/\* SLUG_MAP:END \*\//;
  if (!pattern.test(html)) return false;

  const serialized = JSON.stringify(map).replace(/<\//g, '<\\/');
  const nextHtml = html.replace(
    pattern,
    `/* SLUG_MAP:START */\n      var ARTIST_SLUG_MAP = ${serialized};\n      /* SLUG_MAP:END */`
  );
  return writeTextIfChanged(filePath, nextHtml);
}

async function main() {
  console.log(
    FROM_LOCAL
      ? 'Rebuilding SEO & static share pages from local data/...'
      : 'Syncing Alley Art gallery data from Google Apps Script...'
  );

  await mkdir(path.join(DATA_DIR, 'exhibitions'), { recursive: true });
  await mkdir(path.join(DATA_DIR, 'artists'), { recursive: true });
  await mkdir(EXHIBITIONS_DIR, { recursive: true });
  await mkdir(ARTISTS_DIR, { recursive: true });

  let changedDataFiles = 0;
  let changedSeoFiles = 0;

  let currentExh;
  let exhibitionsList;
  let artistsList;
  let articles;
  let opencall;

  if (FROM_LOCAL) {
    [currentExh, exhibitionsList, artistsList, articles, opencall] = await Promise.all([
      readLocalJson(path.join(DATA_DIR, 'exhibition-current.json')),
      readLocalJson(path.join(DATA_DIR, 'exhibitions-list.json')),
      readLocalJson(path.join(DATA_DIR, 'artists-list.json')),
      readLocalJson(path.join(DATA_DIR, 'articles.json')),
      readLocalJson(path.join(DATA_DIR, 'opencall.json')),
    ]);
  } else {
    [currentExh, exhibitionsList, artistsList, articles, opencall] = await Promise.all([
      fetchJson({ type: 'exhibition', id: 'current' }),
      fetchJson({ type: 'exhibitions_list' }),
      fetchJson({ type: 'artists_list' }),
      fetchJson({ type: 'articles' }),
      fetchJson({ type: 'opencall' }),
    ]);

    const topWrites = await Promise.all([
      writeJsonIfChanged(path.join(DATA_DIR, 'exhibition-current.json'), currentExh),
      writeJsonIfChanged(path.join(DATA_DIR, 'exhibitions-list.json'), exhibitionsList),
      writeJsonIfChanged(path.join(DATA_DIR, 'artists-list.json'), artistsList),
      writeJsonIfChanged(path.join(DATA_DIR, 'articles.json'), articles),
      writeJsonIfChanged(path.join(DATA_DIR, 'opencall.json'), opencall),
    ]);
    changedDataFiles += topWrites.filter(Boolean).length;
  }

  // 2. 同步每檔展覽資料 + 產出獨立靜態分享頁 exhibitions/{id}/index.html
  const exhItems = Array.isArray(exhibitionsList?.items) ? exhibitionsList.items : [];
  const exhIds = exhItems.map((x) => String(x.id || '').trim()).filter(Boolean);
  const validExhJson = new Set();
  const validExhDirs = new Set();

  await runPool(exhIds, CONCURRENCY, async (id) => {
    const safeId = encodeURIComponent(id);
    const jsonName = `${safeId}.json`;
    const jsonPath = path.join(DATA_DIR, 'exhibitions', jsonName);
    validExhJson.add(jsonName);
    validExhDirs.add(safeId);

    const data = FROM_LOCAL ? await readLocalJson(jsonPath) : await fetchJson({ type: 'exhibition', id });
    if (!FROM_LOCAL) {
      if (await writeJsonIfChanged(jsonPath, data)) changedDataFiles++;
    }

    const htmlPath = path.join(EXHIBITIONS_DIR, safeId, 'index.html');
    if (await writeTextIfChanged(htmlPath, buildExhibitionShareHtml(id, data))) {
      changedSeoFiles++;
    }
  });

  if (!FROM_LOCAL) {
    changedDataFiles += await cleanupStaleJson(path.join(DATA_DIR, 'exhibitions'), validExhJson);
  }
  changedSeoFiles += await cleanupStaleDirs(EXHIBITIONS_DIR, validExhDirs);

  // 3. 同步每位藝術家資料 + 產出獨立靜態分享頁 artists/{id}/index.html
  const artistItems = Array.isArray(artistsList?.items) ? artistsList.items : [];
  const artistIds = artistItems.map((x) => String(x.id || '').trim()).filter(Boolean);
  const validArtistJson = new Set();
  const validArtistDirs = new Set();

  await runPool(artistIds, CONCURRENCY, async (id) => {
    const safeId = encodeURIComponent(id);
    const jsonName = `${safeId}.json`;
    const jsonPath = path.join(DATA_DIR, 'artists', jsonName);
    validArtistJson.add(jsonName);
    validArtistDirs.add(safeId);

    const data = FROM_LOCAL ? await readLocalJson(jsonPath) : await fetchJson({ type: 'artist', id });
    if (!FROM_LOCAL) {
      if (await writeJsonIfChanged(jsonPath, data)) changedDataFiles++;
    }

    const htmlPath = path.join(ARTISTS_DIR, safeId, 'index.html');
    if (await writeTextIfChanged(htmlPath, buildArtistShareHtml(id, data))) {
      changedSeoFiles++;
    }
  });

  if (!FROM_LOCAL) {
    changedDataFiles += await cleanupStaleJson(path.join(DATA_DIR, 'artists'), validArtistJson);
  }
  changedSeoFiles += await cleanupStaleDirs(ARTISTS_DIR, validArtistDirs);

  // 4. 更新首頁與徵件頁的動態 OG/JSON-LD、404 舊網址對照表，並產出 sitemap.xml 與 robots.txt
  if (await syncIndexSeo(currentExh)) changedSeoFiles++;
  if (await syncOpenCallSeo(opencall)) changedSeoFiles++;
  if (await sync404SlugMap(artistItems)) changedSeoFiles++;
  if (await writeTextIfChanged(path.join(ROOT_DIR, 'sitemap.xml'), buildSitemapXml(exhIds, artistIds))) {
    changedSeoFiles++;
  }
  if (await writeTextIfChanged(path.join(ROOT_DIR, 'robots.txt'), buildRobotsTxt())) {
    changedSeoFiles++;
  }

  // 只有在實際資料有變動時才更新 meta.json
  const metaPath = path.join(DATA_DIR, 'meta.json');
  let metaExists = true;
  try {
    await readFile(metaPath, 'utf8');
  } catch {
    metaExists = false;
  }

  if (changedDataFiles > 0 || !metaExists) {
    await writeJsonIfChanged(metaPath, {
      updatedAt: new Date().toISOString(),
      counts: {
        exhibitions: exhIds.length,
        artists: artistIds.length,
        articles: Array.isArray(articles?.items) ? articles.items.length : 0,
      },
    });
  }

  console.log(
    `Done! Exhibitions: ${exhIds.length}, Artists: ${artistIds.length}, Data updated: ${changedDataFiles}, SEO/Share pages updated: ${changedSeoFiles}`
  );
}

main().catch((err) => {
  console.error('Sync failed:', err);
  process.exit(1);
});
