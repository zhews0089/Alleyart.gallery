// 全站共用設定（API 端點、導覽列項目、頁尾聯絡資訊）
export const SITE_CONFIG = {
  brandName: '巷藝術',
  brandEn: 'ALLEY ART',
  apiUrl:
    'https://script.google.com/macros/s/AKfycbwSAv9YX4CYCIxWIBYOxkR7oQm8gNJPIiEbcQ6CUdJxLSuTnwceRBrGQ0r8wqXunk26/exec',
  navItems: [
    { key: 'index', label: '首頁 / 當期展覽', href: 'index.html' },
    { key: 'exhibitions', label: '過往展覽', href: 'exhibitions.html' },
    { key: 'artists', label: '合作藝術家', href: 'artists.html' },
    { key: 'articles', label: '專文', href: 'articles.html' },
    { key: 'opencall', label: '徵件', href: 'opencall.html' },
  ],
  footer: {
    address: '台北市大安區師大路68巷1號一樓',
    email: 'alleyart@artsharing.me',
    phoneDisplay: '02-2366-0603',
    phoneHref: '0223660603',
    copyright: '© 巷藝術 Alley Art. All rights reserved.',
  },
};
