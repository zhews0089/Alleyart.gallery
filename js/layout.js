// 全站共用導覽列（含 768px 漢堡選單）與頁尾渲染模組
import { SITE_CONFIG } from './config.js';
import { el, replaceContent } from './dom.js';

/**
 * 初始化全站共用的 Header 導覽列與 Footer 頁尾
 * @param {string} activeKey - 'index' | 'exhibitions' | 'artists' | 'articles' | 'opencall'
 */
export function initLayout(activeKey = '') {
  renderHeader(activeKey);
  renderFooter();
}

function renderHeader(activeKey) {
  const headerMount = document.getElementById('site-header');
  if (!headerMount) return;

  let menuOpen = false;

  const brand = el(
    'a',
    { className: 'site-logo', href: 'index.html', 'aria-label': `${SITE_CONFIG.brandName} 首頁` },
    el('span', { className: 'site-logo-zh' }, SITE_CONFIG.brandName),
    el('span', { className: 'site-logo-en' }, SITE_CONFIG.brandEn)
  );

  const navList = el(
    'ul',
    { className: 'site-nav-list' },
    SITE_CONFIG.navItems.map((item) => {
      const isActive = item.key === activeKey;
      return el(
        'li',
        { className: 'site-nav-item' },
        el(
          'a',
          {
            className: isActive ? 'site-nav-link is-active' : 'site-nav-link',
            href: item.href,
            'aria-current': isActive ? 'page' : null,
            onClick: () => closeMenu(),
          },
          item.label
        )
      );
    })
  );

  const nav = el(
    'nav',
    { id: 'site-nav', className: 'site-nav', 'aria-label': '主要導覽' },
    navList
  );

  const toggleBtn = el(
    'button',
    {
      type: 'button',
      className: 'nav-toggle',
      'aria-label': '開啟導覽選單',
      'aria-expanded': 'false',
      'aria-controls': 'site-nav',
      onClick: () => setMenuOpen(!menuOpen),
    },
    el('span', { className: 'nav-toggle-bar', 'aria-hidden': 'true' }),
    el('span', { className: 'nav-toggle-bar', 'aria-hidden': 'true' }),
    el('span', { className: 'nav-toggle-bar', 'aria-hidden': 'true' })
  );

  function setMenuOpen(open) {
    menuOpen = open;
    nav.classList.toggle('is-open', menuOpen);
    toggleBtn.classList.toggle('is-open', menuOpen);
    toggleBtn.setAttribute('aria-expanded', menuOpen ? 'true' : 'false');
    toggleBtn.setAttribute('aria-label', menuOpen ? '關閉導覽選單' : '開啟導覽選單');
    document.body.classList.toggle('nav-menu-open', menuOpen);
  }

  function closeMenu() {
    if (menuOpen) setMenuOpen(false);
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && menuOpen) {
      closeMenu();
      toggleBtn.focus();
    }
  });

  window.addEventListener('resize', () => {
    if (window.innerWidth > 768 && menuOpen) {
      closeMenu();
    }
  });

  const inner = el('div', { className: 'site-header-inner' }, brand, toggleBtn, nav);
  replaceContent(headerMount, inner);
}

function renderFooter() {
  const footerMount = document.getElementById('site-footer');
  if (!footerMount) return;

  const { address, email, phoneDisplay, phoneHref, copyright } = SITE_CONFIG.footer;

  const brandCol = el(
    'div',
    { className: 'footer-brand' },
    el('p', { className: 'footer-logo-zh' }, SITE_CONFIG.brandName),
    el('p', { className: 'footer-logo-en' }, SITE_CONFIG.brandEn)
  );

  const infoCol = el(
    'address',
    { className: 'footer-info' },
    el(
      'p',
      { className: 'footer-info-row' },
      el('span', { className: 'footer-label' }, '地址'),
      el('span', { className: 'footer-value' }, address)
    ),
    el(
      'p',
      { className: 'footer-info-row' },
      el('span', { className: 'footer-label' }, '信箱'),
      el('a', { className: 'footer-link', href: `mailto:${email}` }, email)
    ),
    el(
      'p',
      { className: 'footer-info-row' },
      el('span', { className: 'footer-label' }, '電話'),
      el('a', { className: 'footer-link', href: `tel:${phoneHref}` }, phoneDisplay)
    )
  );

  const topRow = el('div', { className: 'footer-top' }, brandCol, infoCol);
  const bottomRow = el('div', { className: 'footer-bottom' }, el('p', { className: 'footer-copy' }, copyright));

  replaceContent(footerMount, el('div', { className: 'site-footer-inner' }, topRow, bottomRow));
}
