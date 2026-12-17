// 徵件公告頁：呼叫 ?type=opencall，滿版貼頂 Banner、900px 內縮閱讀區、灰底資訊框與多顆主次按鈕
import { fetchApi } from '../api.js';
import { createLoadingState, createMessageState, el, replaceContent, sanitizeUrl } from '../dom.js';
import { initLayout } from '../layout.js';
import { openLightbox } from '../lightbox.js';
import { renderMarkdown } from '../markdown.js';

initLayout('opencall');

const mainEl = document.getElementById('page-main');

async function loadOpenCall(bypassCache = false) {
  replaceContent(mainEl, createLoadingState('載入徵件公告中…'));

  try {
    const data = await fetchApi({ type: 'opencall' }, { bypassCache });
    const post = (data && data.post) || data;

    if (!post || (!post.title && !post.body)) {
      replaceContent(mainEl, createMessageState('目前尚無徵件公告'));
      return;
    }

    if (post.title) {
      document.title = `徵件：${post.title} — 巷藝術 Alley Art`;
    }

    const bannerUrl = sanitizeUrl(post.banner);
    const bannerBlock = bannerUrl
      ? el(
          'div',
          { className: 'opencall-banner-wrap' },
          el('img', {
            className: 'opencall-banner',
            src: bannerUrl,
            alt: post.title || '巷藝術徵件主視覺',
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
      ? post.buttons.filter((b) => b && sanitizeUrl(b.url))
      : [];

    const actionsBlock =
      buttons.length > 0
        ? el(
            'div',
            { className: 'opencall-actions' },
            buttons.map((btn, idx) =>
              el(
                'a',
                {
                  className: idx === 0 ? 'btn btn-primary' : 'btn btn-secondary',
                  href: sanitizeUrl(btn.url),
                  target: '_blank',
                  rel: 'noopener noreferrer',
                },
                btn.label || '查看詳情'
              )
            )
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
