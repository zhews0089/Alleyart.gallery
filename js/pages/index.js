// 首頁：自動呼叫 ?type=exhibition&id=current 呈現當期展覽
import { fetchApi, prefetchCommonData } from '../api.js';
import { createLoadingState, createMessageState, replaceContent } from '../dom.js';
import { renderExhibitionView } from '../exhibition-view.js';
import { initLayout } from '../layout.js';

initLayout('index');

const mainEl = document.getElementById('page-main');

async function loadCurrentExhibition(bypassCache = false) {
  replaceContent(mainEl, createLoadingState('載入當期展覽中…'));

  try {
    const data = await fetchApi(
      { type: 'exhibition', id: 'current' },
      {
        bypassCache,
        onUpdate: (fresh) => renderExhibitionView(mainEl, fresh, { showBackLink: false }),
      }
    );
    renderExhibitionView(mainEl, data, { showBackLink: false });
    prefetchCommonData('exhibition');
  } catch (err) {
    replaceContent(
      mainEl,
      createMessageState(
        '無法載入當期展覽',
        err && err.message ? err.message : '請檢查網路連線後重試。',
        { label: '重新載入', onClick: () => loadCurrentExhibition(true) }
      )
    );
  }
}

loadCurrentExhibition();
