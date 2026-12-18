// 單一展覽頁：讀取網址 ?id= 呼叫 ?type=exhibition&id={id}
import { fetchApi, prefetchCommonData } from '../api.js';
import { createLoadingState, createMessageState, getQueryParam, replaceContent } from '../dom.js';
import { renderExhibitionView } from '../exhibition-view.js';
import { initLayout } from '../layout.js';

initLayout('exhibitions');

const mainEl = document.getElementById('page-main');
const exhibitionId = getQueryParam('id') || (mainEl && mainEl.dataset.exhibitionId) || '';

async function loadExhibition(bypassCache = false) {
  if (!exhibitionId) {
    replaceContent(
      mainEl,
      createMessageState('未指定展覽編號', '請從展覽總覽頁面選擇欲瀏覽的展覽。', {
        label: '前往展覽總覽',
        href: 'exhibitions.html',
      })
    );
    return;
  }

  replaceContent(mainEl, createLoadingState('載入展覽內容中…'));

  try {
    const data = await fetchApi(
      { type: 'exhibition', id: exhibitionId },
      {
        bypassCache,
        onUpdate: (fresh) => renderExhibitionView(mainEl, fresh, { showBackLink: true }),
      }
    );
    renderExhibitionView(mainEl, data, { showBackLink: true });
    prefetchCommonData('exhibition');
  } catch (err) {
    replaceContent(
      mainEl,
      createMessageState(
        '無法載入展覽資料',
        err && err.message ? err.message : '請稍後再試或返回展覽總覽。',
        { label: '重新載入', onClick: () => loadExhibition(true) }
      )
    );
  }
}

loadExhibition();
