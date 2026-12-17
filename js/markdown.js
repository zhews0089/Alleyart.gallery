// 安全 Markdown 解析器（純 DOM createElement + textContent，支援 # / ### / **粗體** / ![alt](url)）
import { el, sanitizeUrl } from './dom.js';

/**
 * 解析行內語法：**粗體** 與行內圖片 ![alt](url)
 * @param {string} text
 * @returns {DocumentFragment}
 */
function parseInline(text) {
  const frag = document.createDocumentFragment();
  if (!text) return frag;

  // 同時支援 ![alt](url) 與 **粗體**
  const tokenRegex = /!\[([^\]]*)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*/g;
  let lastIndex = 0;
  let match;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      frag.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
    }

    if (match[2] !== undefined) {
      // 行內圖片 ![alt](url)
      const imgUrl = sanitizeUrl(match[2]);
      const altText = match[1] || '';
      if (imgUrl) {
        const img = el('img', {
          className: 'md-inline-image',
          src: imgUrl,
          alt: altText,
          loading: 'lazy',
        });
        frag.appendChild(img);
      } else {
        frag.appendChild(document.createTextNode(match[0]));
      }
    } else if (match[3] !== undefined) {
      // **粗體**
      frag.appendChild(el('strong', {}, match[3]));
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    frag.appendChild(document.createTextNode(text.slice(lastIndex)));
  }

  return frag;
}

/**
 * 將 Markdown 文本解析為安全的 DOM DocumentFragment
 * 支援：
 * - # 主標題 -> <h1>
 * - ## 次標題 -> <h2>
 * - ### 小標題 -> <h3>
 * - 單行圖片 ![alt](url) -> <figure><img><figcaption>
 * - **粗體** -> <strong>
 * - 段落與換行 -> <p> 與 <br>
 *
 * @param {string} markdownText
 * @param {{ onImageClick?: (src: string, alt: string) => void }} [options]
 * @returns {DocumentFragment}
 */
export function renderMarkdown(markdownText, options = {}) {
  const frag = document.createDocumentFragment();
  if (!markdownText || typeof markdownText !== 'string') return frag;

  const lines = markdownText.replace(/\r\n?/g, '\n').split('\n');
  let paragraphLines = [];

  const flushParagraph = () => {
    if (paragraphLines.length === 0) return;
    const p = el('p', { className: 'md-p' });
    paragraphLines.forEach((line, idx) => {
      p.appendChild(parseInline(line));
      if (idx < paragraphLines.length - 1) {
        p.appendChild(document.createElement('br'));
      }
    });
    frag.appendChild(p);
    paragraphLines = [];
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    // 空行：結束當前段落
    if (!trimmed) {
      flushParagraph();
      continue;
    }

    // 單行圖片：![alt](url)
    const standaloneImage = trimmed.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/);
    if (standaloneImage) {
      flushParagraph();
      const altText = standaloneImage[1] || '';
      const imgUrl = sanitizeUrl(standaloneImage[2]);
      if (imgUrl) {
        const imgAttrs = {
          className: 'md-image',
          src: imgUrl,
          alt: altText,
          loading: 'lazy',
        };
        if (typeof options.onImageClick === 'function') {
          imgAttrs.className += ' is-zoomable';
          imgAttrs.onClick = () => options.onImageClick(imgUrl, altText);
        }
        const figureChildren = [el('img', imgAttrs)];
        if (altText) {
          figureChildren.push(el('figcaption', { className: 'md-figcaption' }, altText));
        }
        frag.appendChild(el('figure', { className: 'md-figure' }, figureChildren));
      }
      continue;
    }

    // 標題：### / ## / #
    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      flushParagraph();
      const level = headingMatch[1].length;
      const content = headingMatch[2].trim();
      const tag = level === 1 ? 'h1' : level === 2 ? 'h2' : 'h3';
      const heading = el(tag, { className: `md-${tag}` });
      heading.appendChild(parseInline(content));
      frag.appendChild(heading);
      continue;
    }

    // 一般文字行加入目前段落
    paragraphLines.push(trimmed);
  }

  flushParagraph();
  return frag;
}
