// 單一展覽共用渲染模組（供 index.html 當期展覽 與 exhibition.html 共用）
// 規則：呈現主視覺與論述、參展藝術家圓形頭像（連至 artist.html?id=）與展覽紀錄照網格，不顯示展出作品清單。
import { el, renderPlainParagraphs, replaceContent, resizeImageUrl, sanitizeUrl } from './dom.js';
import { openLightbox } from './lightbox.js';

/**
 * 將展覽 API 回應資料渲染至目標容器
 * @param {HTMLElement} container
 * @param {any} data
 * @param {{ showBackLink?: boolean }} [options]
 */
export function renderExhibitionView(container, data, options = {}) {
  const exh = data && data.exhibition;
  if (!exh) {
    replaceContent(
      container,
      el(
        'div',
        { className: 'state-box' },
        el('p', { className: 'state-title' }, '找不到展覽資料'),
        el('a', { className: 'btn btn-secondary', href: 'exhibitions.html' }, '瀏覽所有展覽')
      )
    );
    return;
  }

  if (exh.title) {
    document.title = `${exh.title} — 巷藝術 Alley Art`;
  }

  const posterFullUrl = sanitizeUrl(exh.poster);
  const posterThumbUrl = resizeImageUrl(exh.poster, 1200);
  const isCurrent = String(exh.status || '').includes('展出中');

  const metaChildren = [];
  if (exh.status) {
    metaChildren.push(
      el(
        'span',
        { className: isCurrent ? 'exhibition-status is-current' : 'exhibition-status' },
        exh.status
      )
    );
  }
  metaChildren.push(el('h1', { className: 'exhibition-title' }, exh.title || '未命名展覽'));
  if (exh.dateDisplay) {
    metaChildren.push(el('p', { className: 'exhibition-date' }, exh.dateDisplay));
  }
  if (exh.artistsText) {
    metaChildren.push(
      el('p', { className: 'exhibition-artists-summary' }, `參展藝術家｜${exh.artistsText}`)
    );
  }

  const metaCol = el('div', { className: 'exhibition-meta-col' }, metaChildren);
  const heroChildren = [];

  if (posterFullUrl) {
    const posterWrap = el(
      'button',
      {
        type: 'button',
        className: 'exhibition-poster-wrap',
        'aria-label': `放大檢視「${exh.title || '展覽'}」主視覺海報`,
        onClick: () =>
          openLightbox({
            src: posterFullUrl,
            title: exh.title || '',
            subtitle: exh.dateDisplay || '',
          }),
      },
      el('img', {
        className: 'exhibition-poster',
        src: posterThumbUrl,
        alt: exh.title ? `${exh.title} 主視覺` : '展覽主視覺',
        decoding: 'async',
        fetchpriority: 'high',
      })
    );
    heroChildren.push(posterWrap);
  }
  heroChildren.push(metaCol);

  const heroSection = el(
    'section',
    { className: posterFullUrl ? 'exhibition-hero' : 'exhibition-hero no-poster' },
    heroChildren
  );

  const sections = [heroSection];

  // 展覽論述
  if (exh.statement && String(exh.statement).trim()) {
    sections.push(
      el(
        'section',
        { className: 'exhibition-section' },
        el(
          'h2',
          { className: 'section-heading' },
          '展覽論述',
          el('span', { className: 'section-heading-en' }, 'Statement')
        ),
        el('div', { className: 'exhibition-statement' }, renderPlainParagraphs(exh.statement))
      )
    );
  }

  // 參展藝術家（圓形頭像，點擊導向 artist.html?id={Artist_ID}）
  const artists = Array.isArray(data.artists) ? data.artists : [];
  if (artists.length > 0) {
    const artistCards = artists.map((artist) => {
      const portraitUrl = resizeImageUrl(artist.portrait, 300);
      const displayName = artist.coreName || artist.name || '藝術家';
      const avatarRing = el(
        'span',
        { className: 'artist-avatar-ring' },
        portraitUrl
          ? el('img', {
              className: 'artist-avatar-img',
              src: portraitUrl,
              alt: displayName,
              loading: 'lazy',
              decoding: 'async',
            })
          : el('span', { className: 'artist-avatar-initial' }, displayName.slice(0, 1))
      );

      const href = artist.id
        ? `artist.html?id=${encodeURIComponent(artist.id)}`
        : 'artists.html';

      return el(
        'a',
        { className: 'artist-avatar-card', href },
        avatarRing,
        el('span', { className: 'artist-avatar-name' }, displayName)
      );
    });

    sections.push(
      el(
        'section',
        { className: 'exhibition-section' },
        el(
          'h2',
          { className: 'section-heading' },
          '參展藝術家',
          el('span', { className: 'section-heading-en' }, 'Artists')
        ),
        el('div', { className: 'exhibition-artists-grid' }, artistCards)
      )
    );
  }

  // 展覽紀錄照網格（不顯示展出作品清單）
  const mediaList = Array.isArray(data.media)
    ? data.media.filter((item) => sanitizeUrl(item && item.image))
    : [];

  if (mediaList.length > 0) {
    const lightboxItems = mediaList.map((item, idx) => ({
      src: sanitizeUrl(item.image),
      title: item.caption || `${exh.title || '展覽'} 展覽紀錄照`,
      subtitle: `${exh.dateDisplay || ''}${item.caption ? '' : ` #${idx + 1}`}`.trim(),
    }));

    const mediaButtons = mediaList.map((item, idx) =>
      el(
        'button',
        {
          type: 'button',
          className: 'media-photo-btn',
          'aria-label': `檢視第 ${idx + 1} 張展覽紀錄照`,
          onClick: () => openLightbox(lightboxItems, idx),
        },
        el('img', {
          className: 'media-photo-img',
          src: resizeImageUrl(item.image, 800),
          alt: item.caption || `${exh.title || '展覽'} 紀錄照 ${idx + 1}`,
          loading: 'lazy',
          decoding: 'async',
        })
      )
    );

    sections.push(
      el(
        'section',
        { className: 'exhibition-section' },
        el(
          'h2',
          { className: 'section-heading' },
          '展覽紀錄',
          el('span', { className: 'section-heading-en' }, 'Installation Views')
        ),
        el('div', { className: 'exhibition-media-grid' }, mediaButtons)
      )
    );
  }

  if (options.showBackLink) {
    sections.push(
      el(
        'div',
        { className: 'exhibition-back-row' },
        el('a', { className: 'btn btn-secondary', href: 'exhibitions.html' }, '← 返回展覽總覽')
      )
    );
  }

  replaceContent(container, el('div', { className: 'page-container' }, sections));
}
