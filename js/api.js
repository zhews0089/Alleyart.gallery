// Google Apps Script API 串接模組
import { SITE_CONFIG } from './config.js';

const CACHE_PREFIX = 'alley_art_api_v1:';
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 分鐘 sessionStorage 快取，提升跨頁瀏覽速度

/**
 * 呼叫 GAS API 並回傳解析後的 JSON 資料
 * @param {Record<string, string>} params
 * @param {{ bypassCache?: boolean }} [options]
 */
export async function fetchApi(params, options = {}) {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && String(v) !== '') {
      search.set(k, String(v));
    }
  }

  const queryString = search.toString();
  const url = `${SITE_CONFIG.apiUrl}?${queryString}`;
  const cacheKey = `${CACHE_PREFIX}${queryString}`;

  if (!options.bypassCache) {
    try {
      const cachedRaw = sessionStorage.getItem(cacheKey);
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw);
        if (cached && Date.now() - cached.ts < CACHE_TTL_MS && cached.data) {
          return cached.data;
        }
      }
    } catch {
      // 忽略 sessionStorage 無法存取或解析失敗
    }
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 25000);

  try {
    const response = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`伺服器回應錯誤（HTTP ${response.status}）`);
    }

    const data = await response.json();
    if (data && data.error) {
      throw new Error(String(data.error));
    }

    try {
      sessionStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), data }));
    } catch {
      // 忽略快取容量不足
    }

    return data;
  } catch (err) {
    if (err && err.name === 'AbortError') {
      throw new Error('連線逾時，請稍後再試。');
    }
    throw err;
  } finally {
    window.clearTimeout(timeoutId);
  }
}
