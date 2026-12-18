// 合作藝術家總覽頁：呼叫 ?type=artists_list，懸停姓名時背景平滑淡入作品預覽圖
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

initLayout('artists');

const mainEl = document.getElementById('page-main');

function createBackgroundStage() {
  const layerA = el('img', { className: 'artists-bg-layer', alt: '', 'aria-hidden': 'true' });
  const layerB = el('img', { className: 'artists-bg-layer', alt: '', 'aria-hidden': 'true' });
  const scrim = el('div', { className: 'artists-bg-scrim', 'aria-hidden': 'true' });
  const stage = el('div', { className: 'artists-bg-stage', 'aria-hidden': 'true' }, layerA, layerB, scrim);

  let activeSlot = 0; // 0 -> layerA, 1 -> layerB
  let currentUrl = '';
  let requestToken = 0;
  const loadedCache = new Set();

  function showImage(rawUrl) {
    const url = sanitizeUrl(rawUrl);
    if (!url) {
      clearImage();
      return;
    }

    if (url === currentUrl && stage.classList.contains('has-active')) {
      return;
    }

    currentUrl = url;
    const token = ++requestToken;

    const applyCrossfade = () => {
      if (token !== requestToken) return;
      const incoming = activeSlot === 0 ? layerB : layerA;
      const outgoing = activeSlot === 0 ? layerA : layerB;
      activeSlot = activeSlot === 0 ? 1 : 0;

      incoming.src = url;
      stage.classList.add('has-active');
      requestAnimationFrame(() => {
        if (token !== requestToken) return;
        incoming.classList.add('is-visible');
        outgoing.classList.remove('is-visible');
      });
    };

    if (loadedCache.has(url)) {
      applyCrossfade();
      return;
    }

    const preloader = new Image();
    preloader.onload = () => {
      loadedCache.add(url);
      applyCrossfade();
    };
    preloader.onerror = () => {
      if (token === requestToken) {
        clearImage();
      }
    };
    preloader.src = url;
  }

  function clearImage() {
    requestToken++;
    currentUrl = '';
    layerA.classList.remove('is-visible');
    layerB.classList.remove('is-visible');
    stage.classList.remove('has-active');
  }

  return { stage, showImage, clearImage };
}

function renderArtistsPage(data) {
  const items = Array.isArray(data && data.items) ? data.items : [];

  if (items.length === 0) {
    replaceContent(mainEl, createMessageState('目前尚無合作藝術家資料'));
    return;
  }

  const bgController = createBackgroundStage();
  const listEl = el('ul', { className: 'artists-directory' });

  const clearHoverState = () => {
    listEl.classList.remove('has-hover');
    const hovered = listEl.querySelectorAll('.artist-list-link.is-hovered');
    hovered.forEach((node) => node.classList.remove('is-hovered'));
    bgController.clearImage();
  };

  items.forEach((artist) => {
    const displayName = artist.name || artist.fullName || '藝術家';
    const previewUrl =
      resizeImageUrl(artist.previewImg, 1200) || resizeImageUrl(artist.portrait, 1200);
    const thumbUrl = resizeImageUrl(artist.portrait, 200) || resizeImageUrl(artist.previewImg, 200);
    const href = artist.id ? `artists/${encodeURIComponent(artist.id)}/` : 'artists.html';

    const linkEl = el(
      'a',
      { className: 'artist-list-link', href },
      el(
        'span',
        { className: 'artist-list-left' },
        thumbUrl
          ? el('img', {
              className: 'artist-list-thumb',
              src: thumbUrl,
              alt: displayName,
              loading: 'lazy',
              decoding: 'async',
            })
          : null,
        el('span', { className: 'artist-list-name' }, displayName)
      ),
      el('span', { className: 'artist-list-arrow', 'aria-hidden': 'true' }, '→')
    );

    const activateHover = () => {
      listEl.classList.add('has-hover');
      const prev = listEl.querySelectorAll('.artist-list-link.is-hovered');
      prev.forEach((node) => node.classList.remove('is-hovered'));
      linkEl.classList.add('is-hovered');
      bgController.showImage(previewUrl);
    };

    linkEl.addEventListener('mouseenter', activateHover);
    linkEl.addEventListener('focus', activateHover);

    listEl.appendChild(el('li', { className: 'artist-list-item' }, linkEl));
  });

  listEl.addEventListener('mouseleave', clearHoverState);
  listEl.addEventListener('focusout', (e) => {
    if (!listEl.contains(e.relatedTarget)) {
      clearHoverState();
    }
  });

  const header = el(
    'header',
    { className: 'page-header' },
    el('p', { className: 'page-eyebrow' }, 'Artists'),
    el('h1', { className: 'page-title' }, '合作藝術家')
  );

  replaceContent(
    mainEl,
    bgController.stage,
    el('div', { className: 'page-container' }, header, listEl)
  );
}

async function loadArtists(bypassCache = false) {
  replaceContent(mainEl, createLoadingState('載入藝術家名錄中…'));

  try {
    const data = await fetchApi(
      { type: 'artists_list' },
      { bypassCache, onUpdate: renderArtistsPage }
    );
    renderArtistsPage(data);
    prefetchCommonData('artists_list');
  } catch (err) {
    replaceContent(
      mainEl,
      createMessageState(
        '無法載入藝術家列表',
        err && err.message ? err.message : '請檢查網路連線後重試。',
        { label: '重新載入', onClick: () => loadArtists(true) }
      )
    );
  }
}

loadArtists();
