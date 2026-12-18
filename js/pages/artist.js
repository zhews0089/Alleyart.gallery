// 個別藝術家頁：讀取 ?id= 呼叫 ?type=artist&id={id}，左側 Sticky 頭像、右側簡介與學經歷、下方 4 欄瀑布流作品
import { fetchApi, prefetchCommonData } from '../api.js';
import {
  createLoadingState,
  createMessageState,
  el,
  getQueryParam,
  renderPlainParagraphs,
  replaceContent,
  resizeImageUrl,
  sanitizeUrl,
} from '../dom.js';
import { initLayout } from '../layout.js';
import { openLightbox } from '../lightbox.js';

initLayout('artists');

const mainEl = document.getElementById('page-main');
const artistId = getQueryParam('id') || (mainEl && mainEl.dataset.artistId) || '';

function buildCvBlock(title, items) {
  if (!Array.isArray(items)) return null;
  const cleaned = items.map((s) => String(s || '').trim()).filter(Boolean);
  if (cleaned.length === 0) return null;

  return el(
    'div',
    { className: 'artist-cv-block' },
    el('h2', { className: 'artist-cv-title' }, title),
    el(
      'ul',
      { className: 'artist-cv-list' },
      cleaned.map((line) => el('li', {}, line))
    )
  );
}

function formatArtworkDetails(work) {
  const parts = [work.medium, work.dimensions, work.year]
    .map((v) => String(v || '').trim())
    .filter(Boolean);
  return parts.join('｜');
}

function renderArtistPage(data) {
  const artist = data && data.artist;

  if (!artist) {
    replaceContent(
      mainEl,
      createMessageState('找不到該位藝術家的資料', '', {
        label: '返回合作藝術家',
        href: 'artists.html',
      })
    );
    return;
  }

  const displayName = artist.name || artist.coreName || '藝術家';
  document.title = `${artist.coreName || displayName} — 巷藝術 Alley Art`;

  const portraitUrl = resizeImageUrl(artist.portrait, 900);
  const portraitCol = el(
    'aside',
    { className: 'artist-portrait-col' },
    el(
      'div',
      { className: 'artist-portrait-frame' },
      portraitUrl
        ? el('img', {
            className: 'artist-portrait-img',
            src: portraitUrl,
            alt: `${displayName} 藝術家肖像`,
            decoding: 'async',
            fetchpriority: 'high',
          })
        : el('div', { className: 'exhibition-card-placeholder' }, el('span', {}, displayName))
    )
  );

  const bioText = [artist.bio1, artist.bio2]
    .map((b) => String(b || '').trim())
    .filter(Boolean)
    .join('\n\n');

  const cvBlocks = [
    buildCvBlock('學歷', artist.education),
    buildCvBlock('個展', artist.soloExh),
    buildCvBlock('聯展', artist.groupExh),
    buildCvBlock('駐村', artist.residency),
    buildCvBlock('經歷 / 獎項', artist.awards),
  ].filter(Boolean);

  const infoCol = el(
    'div',
    { className: 'artist-info-col' },
    el('h1', { className: 'artist-name' }, displayName),
    bioText ? el('div', { className: 'artist-bio' }, renderPlainParagraphs(bioText)) : null,
    cvBlocks.length > 0 ? el('div', { className: 'artist-cv-sections' }, cvBlocks) : null
  );

  const profileSection = el('section', { className: 'artist-profile' }, portraitCol, infoCol);
  const sections = [profileSection];

  // 4 欄作品瀑布流（列表載入 w800 縮圖，點開燈箱顯示原圖）
  const artworks = Array.isArray(data.artworks)
    ? data.artworks.filter((w) => sanitizeUrl(w && w.image))
    : [];

  if (artworks.length > 0) {
    const lightboxItems = artworks.map((work) => ({
      src: sanitizeUrl(work.image),
      title: work.title || '',
      subtitle: formatArtworkDetails(work),
    }));

    const masonryCards = artworks.map((work, idx) => {
      const details = formatArtworkDetails(work);
      return el(
        'article',
        { className: 'artwork-card' },
        el(
          'button',
          {
            type: 'button',
            className: 'artwork-image-btn',
            'aria-label': `放大檢視作品「${work.title || `作品 ${idx + 1}`}」`,
            onClick: () => openLightbox(lightboxItems, idx),
          },
          el('img', {
            className: 'artwork-image',
            src: resizeImageUrl(work.image, 800),
            alt: work.title || `${displayName} 作品 ${idx + 1}`,
            loading: 'lazy',
            decoding: 'async',
          })
        ),
        el(
          'div',
          { className: 'artwork-meta' },
          work.title ? el('h3', { className: 'artwork-title' }, work.title) : null,
          details ? el('p', { className: 'artwork-details' }, details) : null
        )
      );
    });

    sections.push(
      el(
        'section',
        { className: 'artist-artworks-section' },
        el(
          'h2',
          { className: 'section-heading' },
          '作品集',
          el('span', { className: 'section-heading-en' }, 'Selected Works')
        ),
        el('div', { className: 'artworks-masonry' }, masonryCards)
      )
    );
  }

  sections.push(
    el(
      'div',
      { className: 'exhibition-back-row' },
      el('a', { className: 'btn btn-secondary', href: 'artists.html' }, '← 返回合作藝術家')
    )
  );

  replaceContent(mainEl, el('div', { className: 'page-container' }, sections));
}

async function loadArtist(bypassCache = false) {
  if (!artistId) {
    replaceContent(
      mainEl,
      createMessageState('未指定藝術家編號', '請從合作藝術家名錄選擇欲瀏覽的藝術家。', {
        label: '前往合作藝術家',
        href: 'artists.html',
      })
    );
    return;
  }

  replaceContent(mainEl, createLoadingState('載入藝術家資料中…'));

  try {
    const data = await fetchApi(
      { type: 'artist', id: artistId },
      { bypassCache, onUpdate: renderArtistPage }
    );
    renderArtistPage(data);
    prefetchCommonData('artist');
  } catch (err) {
    replaceContent(
      mainEl,
      createMessageState(
        '無法載入藝術家資料',
        err && err.message ? err.message : '請稍後再試或返回藝術家名錄。',
        { label: '重新載入', onClick: () => loadArtist(true) }
      )
    );
  }
}

loadArtist();
