// 標準全螢幕 position: fixed 燈箱（支援 ESC 與背景點擊關閉、多圖左右切換）
import { el, sanitizeUrl } from './dom.js';

let overlayEl = null;
let imgEl = null;
let captionTitleEl = null;
let captionSubEl = null;
let counterEl = null;
let prevBtnEl = null;
let nextBtnEl = null;

let items = [];
let currentIndex = 0;
let isOpen = false;
let previousActiveElement = null;

function ensureLightboxDom() {
  if (overlayEl) return;

  imgEl = el('img', { className: 'lightbox-image', alt: '' });
  captionTitleEl = el('p', { className: 'lightbox-caption-title' });
  captionSubEl = el('p', { className: 'lightbox-caption-sub' });
  counterEl = el('span', { className: 'lightbox-counter' });

  prevBtnEl = el(
    'button',
    {
      type: 'button',
      className: 'lightbox-nav lightbox-prev',
      'aria-label': '上一張圖片',
      onClick: (e) => {
        e.stopPropagation();
        stepImage(-1);
      },
    },
    '‹'
  );

  nextBtnEl = el(
    'button',
    {
      type: 'button',
      className: 'lightbox-nav lightbox-next',
      'aria-label': '下一張圖片',
      onClick: (e) => {
        e.stopPropagation();
        stepImage(1);
      },
    },
    '›'
  );

  const closeBtn = el(
    'button',
    {
      type: 'button',
      className: 'lightbox-close',
      'aria-label': '關閉燈箱',
      onClick: (e) => {
        e.stopPropagation();
        closeLightbox();
      },
    },
    '×'
  );

  const figure = el(
    'figure',
    {
      className: 'lightbox-stage',
      onClick: (e) => e.stopPropagation(),
    },
    el('div', { className: 'lightbox-image-wrap' }, imgEl),
    el(
      'figcaption',
      { className: 'lightbox-caption' },
      captionTitleEl,
      captionSubEl,
      counterEl
    )
  );

  overlayEl = el(
    'div',
    {
      className: 'lightbox-overlay',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': '圖片檢視燈箱',
      hidden: true,
      onClick: () => closeLightbox(),
    },
    closeBtn,
    prevBtnEl,
    figure,
    nextBtnEl
  );

  document.body.appendChild(overlayEl);

  document.addEventListener('keydown', (e) => {
    if (!isOpen) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      closeLightbox();
    } else if (e.key === 'ArrowLeft' && items.length > 1) {
      e.preventDefault();
      stepImage(-1);
    } else if (e.key === 'ArrowRight' && items.length > 1) {
      e.preventDefault();
      stepImage(1);
    }
  });
}

function updateDisplay() {
  const current = items[currentIndex];
  if (!current) return;

  imgEl.src = current.src;
  imgEl.alt = current.title || current.alt || '';

  const titleText = current.title || current.alt || '';
  const subText = current.subtitle || '';

  captionTitleEl.textContent = titleText;
  captionTitleEl.hidden = !titleText;

  captionSubEl.textContent = subText;
  captionSubEl.hidden = !subText;

  const hasMultiple = items.length > 1;
  prevBtnEl.hidden = !hasMultiple;
  nextBtnEl.hidden = !hasMultiple;
  counterEl.textContent = hasMultiple ? `${currentIndex + 1} / ${items.length}` : '';
  counterEl.hidden = !hasMultiple;
}

function stepImage(delta) {
  if (items.length <= 1) return;
  currentIndex = (currentIndex + delta + items.length) % items.length;
  updateDisplay();
}

/**
 * 開啟全螢幕燈箱
 * @param {Array<{ src: string, title?: string, subtitle?: string, alt?: string }> | { src: string, title?: string, subtitle?: string, alt?: string }} mediaInput
 * @param {number} [startIndex=0]
 */
export function openLightbox(mediaInput, startIndex = 0) {
  const list = Array.isArray(mediaInput) ? mediaInput : [mediaInput];
  const valid = list
    .map((item) => ({
      src: sanitizeUrl(item && item.src),
      title: (item && item.title) || '',
      subtitle: (item && item.subtitle) || '',
      alt: (item && item.alt) || '',
    }))
    .filter((item) => Boolean(item.src));

  if (valid.length === 0) return;

  ensureLightboxDom();
  items = valid;
  currentIndex = Math.max(0, Math.min(startIndex, valid.length - 1));
  previousActiveElement = document.activeElement;

  updateDisplay();
  overlayEl.hidden = false;
  requestAnimationFrame(() => {
    overlayEl.classList.add('is-open');
  });

  isOpen = true;
  document.body.classList.add('no-scroll');
}

export function closeLightbox() {
  if (!isOpen || !overlayEl) return;
  isOpen = false;
  overlayEl.classList.remove('is-open');
  document.body.classList.remove('no-scroll');

  window.setTimeout(() => {
    if (!isOpen && overlayEl) {
      overlayEl.hidden = true;
      imgEl.removeAttribute('src');
    }
  }, 200);

  if (previousActiveElement && typeof previousActiveElement.focus === 'function') {
    previousActiveElement.focus();
  }
}
