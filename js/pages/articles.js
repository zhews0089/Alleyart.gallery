// 專文列表與全螢幕閱讀器：呼叫 ?type=articles，兩欄不等高卡片 + 安全 Markdown 解析
import { fetchApi, prefetchCommonData } from '../api.js';
import {
  createLoadingState,
  createMessageState,
  el,
  replaceContent,
  resizeImageUrl,
  sanitizeUrl,
} from '../dom.js';
import { initLayout } from '../layout.js';
import { openLightbox } from '../lightbox.js';
import { renderMarkdown } from '../markdown.js';

initLayout('articles');

const mainEl = document.getElementById('page-main');

let readerOverlay = null;
let readerSheet = null;
let readerTopLabel = null;
let readerContent = null;
let readerOpen = false;
let lastFocusedBeforeReader = null;

function createExcerpt(bodyText, maxLen = 110) {
  if (!bodyText || typeof bodyText !== 'string') return '';
  const plain = bodyText
    .replace(/\r\n?/g, '\n')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
    .replace(/^#{1,3}\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\n+/g, ' ')
    .trim();

  if (plain.length <= maxLen) return plain;
  return `${plain.slice(0, maxLen).trim()}…`;
}

function ensureReaderDom() {
  if (readerOverlay) return;

  readerTopLabel = el('span', { className: 'reader-topbar-label' });
  const closeBtn = el(
    'button',
    {
      type: 'button',
      className: 'reader-close-btn',
      'aria-label': '關閉文章閱讀器',
      onClick: () => closeReader(),
    },
    '關閉 ×'
  );

  const topbar = el('div', { className: 'reader-topbar' }, readerTopLabel, closeBtn);
  readerContent = el('article', { className: 'reader-content' });
  readerSheet = el(
    'div',
    {
      className: 'reader-sheet',
      onClick: (e) => e.stopPropagation(),
    },
    topbar,
    readerContent
  );

  readerOverlay = el(
    'div',
    {
      className: 'reader-overlay',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': '專文閱讀器',
      hidden: true,
      onClick: () => closeReader(),
    },
    readerSheet
  );

  document.body.appendChild(readerOverlay);

  document.addEventListener('keydown', (e) => {
    if (!readerOpen || e.key !== 'Escape') return;
    // 若圖片燈箱正在開啟狀態，先讓燈箱處理 ESC，不關閉下層閱讀器
    if (document.querySelector('.lightbox-overlay.is-open')) return;
    e.preventDefault();
    closeReader();
  });
}

function openReader(article) {
  ensureReaderDom();
  lastFocusedBeforeReader = document.activeElement;

  const category = article.category || '專文';
  const title = article.title || '未命名文章';
  const author = article.author || '';
  const authorBio = article.authorBio || '';
  const coverUrl = sanitizeUrl(article.cover);

  readerTopLabel.textContent = `${category}${author ? `｜${author}` : ''}`;

  const header = el(
    'header',
    { className: 'reader-header' },
    el('span', { className: 'reader-category' }, category),
    el('h1', { className: 'reader-title' }, title),
    author ? el('p', { className: 'reader-author' }, `文／${author}`) : null
  );

  const coverBlock = coverUrl
    ? el(
        'div',
        { className: 'reader-cover-wrap' },
        el('img', {
          className: 'reader-cover',
          src: coverUrl,
          alt: title,
          onClick: () => openLightbox({ src: coverUrl, title }),
        })
      )
    : null;

  const bodyBlock = el(
    'div',
    { className: 'markdown-body' },
    renderMarkdown(article.body || '', {
      onImageClick: (src, alt) => openLightbox({ src, title: alt || title }),
    })
  );

  const bioBlock = authorBio
    ? el(
        'aside',
        { className: 'reader-author-bio' },
        el('p', { className: 'reader-author-bio-label' }, '關於作者'),
        el('p', { className: 'reader-author-bio-text' }, authorBio)
      )
    : null;

  replaceContent(readerContent, header, coverBlock, bodyBlock, bioBlock);

  readerOverlay.hidden = false;
  readerSheet.scrollTop = 0;
  requestAnimationFrame(() => {
    readerOverlay.classList.add('is-open');
  });

  readerOpen = true;
  document.body.classList.add('no-scroll');
}

function closeReader() {
  if (!readerOpen || !readerOverlay) return;
  readerOpen = false;
  readerOverlay.classList.remove('is-open');
  document.body.classList.remove('no-scroll');

  window.setTimeout(() => {
    if (!readerOpen && readerOverlay) {
      readerOverlay.hidden = true;
    }
  }, 240);

  if (lastFocusedBeforeReader && typeof lastFocusedBeforeReader.focus === 'function') {
    lastFocusedBeforeReader.focus();
  }
}

function buildArticleCard(article) {
  const coverUrl = resizeImageUrl(article.cover, 900);
  const category = article.category || '專文';
  const title = article.title || '未命名專文';
  const author = article.author || '';
  const excerpt = createExcerpt(article.body || '', 115);

  const coverBlock = coverUrl
    ? el(
        'div',
        { className: 'article-card-cover-wrap' },
        el('img', {
          className: 'article-card-cover',
          src: coverUrl,
          alt: title,
          loading: 'lazy',
          decoding: 'async',
        })
      )
    : null;

  const metaRow = el(
    'div',
    { className: 'article-card-meta' },
    el('span', { className: 'article-card-category' }, category),
    author ? el('span', {}, `文／${author}`) : null
  );

  const cardBody = el(
    'div',
    { className: 'article-card-body' },
    metaRow,
    el('h2', { className: 'article-card-title' }, title),
    excerpt ? el('p', { className: 'article-card-excerpt' }, excerpt) : null,
    el('span', { className: 'article-card-cta' }, '閱讀全文 →')
  );

  return el(
    'article',
    { className: 'article-card' },
    el(
      'button',
      {
        type: 'button',
        className: 'article-card-trigger',
        onClick: () => openReader(article),
      },
      coverBlock,
      cardBody
    )
  );
}

function renderArticlesPage(data) {
  const items = Array.isArray(data && data.items) ? data.items : [];

  if (items.length === 0) {
    replaceContent(mainEl, createMessageState('目前尚無專文'));
    return;
  }

  const header = el(
    'header',
    { className: 'page-header' },
    el('p', { className: 'page-eyebrow' }, 'Articles'),
    el('h1', { className: 'page-title' }, '專文')
  );

  const grid = el('div', { className: 'articles-masonry' }, items.map(buildArticleCard));
  replaceContent(mainEl, el('div', { className: 'page-container' }, header, grid));
}

async function loadArticles(bypassCache = false) {
  replaceContent(mainEl, createLoadingState('載入專文列表中…'));

  try {
    const data = await fetchApi(
      { type: 'articles' },
      { bypassCache, onUpdate: renderArticlesPage }
    );
    renderArticlesPage(data);
    prefetchCommonData('articles');
  } catch (err) {
    replaceContent(
      mainEl,
      createMessageState(
        '無法載入專文列表',
        err && err.message ? err.message : '請檢查網路連線後重試。',
        { label: '重新載入', onClick: () => loadArticles(true) }
      )
    );
  }
}

loadArticles();
