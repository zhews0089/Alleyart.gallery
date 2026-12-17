// 純 DOM 建立與安全資料處理工具（全站避免使用 innerHTML）

/**
 * 建立 DOM 元素並安全地掛載屬性、事件與子節點
 * @param {string} tag
 * @param {Record<string, any>} [attrs]
 * @param {...(Node|string|number|null|undefined|false|Array)} children
 * @returns {HTMLElement}
 */
export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);

  if (attrs && typeof attrs === 'object') {
    for (const [key, value] of Object.entries(attrs)) {
      if (value === null || value === undefined || value === false) continue;

      if (key === 'className') {
        node.className = String(value);
      } else if (key === 'dataset' && typeof value === 'object') {
        for (const [dKey, dVal] of Object.entries(value)) {
          if (dVal !== null && dVal !== undefined) {
            node.dataset[dKey] = String(dVal);
          }
        }
      } else if (key === 'style' && typeof value === 'object') {
        for (const [sKey, sVal] of Object.entries(value)) {
          if (sVal !== null && sVal !== undefined) {
            node.style[sKey] = String(sVal);
          }
        }
      } else if (key.startsWith('on') && typeof value === 'function') {
        node.addEventListener(key.slice(2).toLowerCase(), value);
      } else if (value === true) {
        node.setAttribute(key, '');
      } else {
        node.setAttribute(key, String(value));
      }
    }
  }

  if (tag === 'img') {
    if (!node.getAttribute('referrerpolicy')) {
      node.setAttribute('referrerpolicy', 'no-referrer');
    }
    // 若 Google 雲端縮圖網址偶發載入失敗，自動退回原圖 (=w1600) 重試一次
    node.addEventListener('error', () => {
      const src = node.getAttribute('src') || '';
      if (
        !node.dataset.fallbackTried &&
        /^https:\/\/lh3\.googleusercontent\.com\/d\/.+=[ws]\d+/i.test(src) &&
        !/=w1600$/i.test(src)
      ) {
        node.dataset.fallbackTried = '1';
        node.setAttribute('src', src.replace(/=[ws]\d+(?:-[^&#?]*)?$/i, '=w1600'));
      }
    });
  }

  appendChildren(node, children);
  return node;
}

function appendChildren(parent, children) {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (Array.isArray(child)) {
      appendChildren(parent, child);
    } else if (child instanceof Node) {
      parent.appendChild(child);
    } else {
      parent.appendChild(document.createTextNode(String(child)));
    }
  }
}

/**
 * 清空容器並替換為新節點
 */
export function replaceContent(container, ...nodes) {
  container.textContent = '';
  appendChildren(container, nodes);
}

/**
 * 檢查並清理外部網址，僅允許 http(s) 與站內相對路徑
 */
export function sanitizeUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (/^(https?:\/\/|\/|\.\/|\.\.\/|mailto:|tel:)/i.test(trimmed)) {
    return trimmed;
  }
  return '';
}

/**
 * 針對 Google 雲端圖片連結（lh3.googleusercontent.com）動態套用最適寬度縮圖，
 * 避免小頭像與縮圖下載 w1600 大圖；非 Google 雲端連結則原樣回傳。
 * @param {string} rawUrl
 * @param {number} [maxWidth=800]
 * @returns {string}
 */
export function resizeImageUrl(rawUrl, maxWidth = 800) {
  const url = sanitizeUrl(rawUrl);
  if (!url) return '';
  if (!/^https:\/\/lh3\.googleusercontent\.com\/d\//i.test(url)) {
    return url;
  }
  const width = Math.max(100, Math.min(2000, Math.round(Number(maxWidth) || 800)));
  if (/=[ws]\d+(?:-[^&#?]*)?$/i.test(url)) {
    return url.replace(/=[ws]\d+(?:-[^&#?]*)?$/i, `=w${width}`);
  }
  if (url.includes('=')) {
    return url;
  }
  return `${url}=w${width}`;
}

/**
 * 讀取當前網址查詢參數
 */
export function getQueryParam(name) {
  const params = new URLSearchParams(window.location.search);
  const val = params.get(name);
  return val ? val.trim() : '';
}

/**
 * 將純文字依空行拆分為段落，並保留單一換行（<br>）
 */
export function renderPlainParagraphs(text, className = 'prose-paragraph') {
  const frag = document.createDocumentFragment();
  if (!text || typeof text !== 'string') return frag;

  const normalized = text.replace(/\r\n?/g, '\n').trim();
  if (!normalized) return frag;

  const blocks = normalized.split(/\n{2,}/);
  for (const block of blocks) {
    const p = el('p', { className });
    const lines = block.split('\n');
    lines.forEach((line, idx) => {
      p.appendChild(document.createTextNode(line));
      if (idx < lines.length - 1) {
        p.appendChild(document.createElement('br'));
      }
    });
    frag.appendChild(p);
  }
  return frag;
}

/**
 * 建立共用載入狀態元件
 */
export function createLoadingState(message = '資料載入中…') {
  return el(
    'div',
    { className: 'state-box state-loading', role: 'status', 'aria-live': 'polite' },
    el('div', { className: 'spinner', 'aria-hidden': 'true' }),
    el('p', { className: 'state-text' }, message)
  );
}

/**
 * 建立共用錯誤／空白狀態元件
 */
export function createMessageState(title, detail = '', action = null) {
  const children = [el('p', { className: 'state-title' }, title)];
  if (detail) {
    children.push(el('p', { className: 'state-text' }, detail));
  }
  if (action) {
    if (action.href) {
      children.push(el('a', { className: 'btn btn-secondary', href: action.href }, action.label));
    } else if (typeof action.onClick === 'function') {
      children.push(
        el(
          'button',
          { type: 'button', className: 'btn btn-secondary', onClick: action.onClick },
          action.label
        )
      );
    }
  }
  return el('div', { className: 'state-box state-message' }, children);
}
