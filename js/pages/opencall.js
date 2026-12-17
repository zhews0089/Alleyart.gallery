// 徵件公告頁：呼叫 ?type=opencall，滿版貼頂 Banner、900px 內縮閱讀區、灰底資訊框與多顆主次按鈕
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

initLayout('opencall');

const mainEl = document.getElementById('page-main');

// 徵件下載檔改由站內靜態檔案提供，避免 Google 雲端權限與 .skp / .xlsx 預覽失敗
const LOCAL_OPENCALL_FILES = {
  平面圖: {
    url: './downloads/floor-plan.png',
    downloadName: '',
  },
  立體圖: {
    url: './downloads/3d-model.skp',
    downloadName: '巷藝術-空間立體圖.skp',
  },
  作品清單範本: {
    url: './downloads/artwork-list-template.xlsx',
    downloadName: '巷藝術-作品清單範本.xlsx',
  },
};

function resolveButtonTarget(btn) {
  const label = String((btn && btn.label) || '').trim();
  const rawUrl = sanitizeUrl(btn && btn.url);
  const localFile = LOCAL_OPENCALL_FILES[label];

  if (localFile && (!rawUrl || /https?:\/\/(drive|docs)\.google\.com\//i.test(rawUrl))) {
    return {
      url: localFile.url,
      downloadName: localFile.downloadName,
    };
  }

  return {
    url: rawUrl,
    downloadName: '',
  };
}

function renderOpenCallPage(data) {
  const post = (data && data.post) || data;

  if (!post || (!post.title && !post.body)) {
    replaceContent(mainEl, createMessageState('目前尚無徵件公告'));
    return;
  }

  if (post.title) {
    document.title = `徵件：${post.title} — 巷藝術 Alley Art`;
  }

  const bannerUrl = resizeImageUrl(post.banner, 1400);
  const bannerBlock = bannerUrl
    ? el(
        'div',
        { className: 'opencall-banner-wrap' },
        el('img', {
          className: 'opencall-banner',
          src: bannerUrl,
          alt: post.title || '巷藝術徵件主視覺',
          decoding: 'async',
          fetchpriority: 'high',
        })
      )
    : null;

  // 灰底資訊框
  const metaItems = Array.isArray(post.metaItems) ? post.metaItems : [];
  const metaBox =
    metaItems.length > 0
      ? el(
          'div',
          { className: 'opencall-meta-box' },
          metaItems.map((item) =>
            el(
              'p',
              { className: 'opencall-meta-row' },
              item.label ? el('span', { className: 'opencall-meta-label' }, item.label) : null,
              item.value ? el('span', { className: 'opencall-meta-value' }, item.value) : null
            )
          )
        )
      : null;

  // 多顆主次按鈕（第一顆深色，其餘灰色）
  const buttons = Array.isArray(post.buttons)
    ? post.buttons
        .map((btn) => ({
          label: (btn && btn.label) || '查看詳情',
          ...resolveButtonTarget(btn),
        }))
        .filter((btn) => Boolean(btn.url))
    : [];

  const actionsBlock =
    buttons.length > 0
      ? el(
          'div',
          { className: 'opencall-actions' },
          buttons.map((btn, idx) => {
            const linkAttrs = {
              className: idx === 0 ? 'btn btn-primary' : 'btn btn-secondary',
              href: btn.url,
            };
            if (btn.downloadName) {
              linkAttrs.download = btn.downloadName;
            } else {
              linkAttrs.target = '_blank';
              linkAttrs.rel = 'noopener noreferrer';
            }
            return el('a', linkAttrs, btn.label);
          })
        )
      : null;

  // Markdown 內文
  const bodyBlock = post.body
    ? el(
        'div',
        { className: 'markdown-body' },
        renderMarkdown(post.body, {
          onImageClick: (src, alt) => openLightbox({ src, title: alt || post.title || '' }),
        })
      )
    : null;

  const readingArea = el(
    'article',
    { className: 'opencall-container' },
    el('p', { className: 'opencall-eyebrow' }, 'Open Call'),
    post.title ? el('h1', { className: 'opencall-title' }, post.title) : null,
    metaBox,
    actionsBlock,
    bodyBlock
  );

  replaceContent(mainEl, bannerBlock, readingArea);
}

async function loadOpenCall(bypassCache = false) {
  replaceContent(mainEl, createLoadingState('載入徵件公告中…'));

  try {
    const data = await fetchApi(
      { type: 'opencall' },
      { bypassCache, onUpdate: renderOpenCallPage }
    );
    renderOpenCallPage(data);
    prefetchCommonData('opencall');
  } catch (err) {
    replaceContent(
      mainEl,
      createMessageState(
        '無法載入徵件公告',
        err && err.message ? err.message : '請檢查網路連線後重試。',
        { label: '重新載入', onClick: () => loadOpenCall(true) }
      )
    );
  }
}

loadOpenCall();
