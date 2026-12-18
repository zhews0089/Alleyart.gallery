// 展覽總覽頁：呼叫 ?type=exhibitions_list 依「展出中」「過往」分類顯示海報卡片
import { fetchApi, prefetchCommonData } from '../api.js';
import {
  createLoadingState,
  createMessageState,
  el,
  replaceContent,
  resizeImageUrl,
} from '../dom.js';
import { initLayout } from '../layout.js';

initLayout('exhibitions');

const mainEl = document.getElementById('page-main');

function buildExhibitionCard(item) {
  const posterUrl = resizeImageUrl(item.poster, 800);
  const title = item.title || '未命名展覽';
  const dateDisplay = item.dateDisplay || '';
  const href = item.id ? `exhibitions/${encodeURIComponent(item.id)}/` : 'exhibitions.html';

  const mediaNode = posterUrl
    ? el('img', {
        className: 'exhibition-card-img',
        src: posterUrl,
        alt: `${title} 展覽海報`,
        loading: 'lazy',
        decoding: 'async',
      })
    : el(
        'div',
        { className: 'exhibition-card-placeholder' },
        el('span', { className: 'exhibition-card-placeholder-brand' }, 'ALLEY ART 巷藝術'),
        el('p', { className: 'exhibition-card-placeholder-title' }, title),
        el('span', { className: 'exhibition-card-date' }, dateDisplay)
      );

  return el(
    'a',
    { className: 'exhibition-card', href },
    el('div', { className: 'exhibition-card-media' }, mediaNode),
    el(
      'div',
      { className: 'exhibition-card-meta' },
      el('h3', { className: 'exhibition-card-title' }, title),
      dateDisplay ? el('p', { className: 'exhibition-card-date' }, dateDisplay) : null
    )
  );
}

function buildGroupSection(headingZh, headingEn, items) {
  return el(
    'section',
    { className: 'exhibitions-group' },
    el(
      'h2',
      { className: 'section-heading' },
      headingZh,
      el('span', { className: 'section-heading-en' }, headingEn)
    ),
    el('div', { className: 'exhibitions-grid' }, items.map(buildExhibitionCard))
  );
}

function renderExhibitionsList(data) {
  const items = Array.isArray(data && data.items) ? data.items : [];

  if (items.length === 0) {
    replaceContent(mainEl, createMessageState('目前尚無展覽資料'));
    return;
  }

  const currentItems = [];
  const pastItems = [];

  for (const item of items) {
    if (String(item.status || '').includes('展出中')) {
      currentItems.push(item);
    } else {
      pastItems.push(item);
    }
  }

  // 依時間由新到舊排序（API 預設由舊到新）
  currentItems.reverse();
  pastItems.reverse();

  const sections = [];
  if (currentItems.length > 0) {
    sections.push(buildGroupSection('展出中', 'Current', currentItems));
  }
  if (pastItems.length > 0) {
    sections.push(buildGroupSection('過往', 'Past', pastItems));
  }

  const header = el(
    'header',
    { className: 'page-header' },
    el('p', { className: 'page-eyebrow' }, 'Exhibitions'),
    el('h1', { className: 'page-title' }, '展覽總覽')
  );

  replaceContent(mainEl, el('div', { className: 'page-container' }, header, sections));
}

async function loadExhibitions(bypassCache = false) {
  replaceContent(mainEl, createLoadingState('載入展覽列表中…'));

  try {
    const data = await fetchApi(
      { type: 'exhibitions_list' },
      { bypassCache, onUpdate: renderExhibitionsList }
    );
    renderExhibitionsList(data);
    prefetchCommonData('exhibitions_list');
  } catch (err) {
    replaceContent(
      mainEl,
      createMessageState(
        '無法載入展覽列表',
        err && err.message ? err.message : '請檢查網路連線後重試。',
        { label: '重新載入', onClick: () => loadExhibitions(true) }
      )
    );
  }
}

loadExhibitions();
