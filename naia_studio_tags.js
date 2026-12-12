// NAIA v2.0.48 creates Tag Search lazily, including when opened from Fast Search.
// Its other popups share the tagsearch-* CSS, but not the category tabs.
window.NaiaStudioTags = function NaiaStudioTags(api) {
  let popup = null;
  let description = null;
  let disposed = false;
  let owner = null, layer = null, waitTimer = null;
  const style = document.createElement('style');
  style.textContent = `
    #naiaStudio .ns-dict-layer {
      position:fixed; inset:0; margin:auto; padding:0; border:0; border-radius:13px;
      width:min(620px,calc(100vw - 16px)); height:min(460px,calc(100vh - 24px));
      height:min(460px,calc(100dvh - 24px)); max-width:none; max-height:none;
      background:#12131e; color:var(--text-primary,#eee); color-scheme:dark; overflow:hidden;
    }
    #naiaStudio .ns-dict-layer .tagsearch-popup.ns-dictionary {
      position:relative; inset:auto!important; width:100%; height:100%; border-radius:inherit;
    }
    #naiaStudio .ns-dict-layer .tagsearch-head { min-height:44px; }
    #naiaStudio .ns-dict-layer .tagsearch-x { min-width:42px; min-height:42px; }
    #naiaStudio .ns-dict-layer .tagsearch-desc { overflow:auto; overscroll-behavior:contain; }
    .tagsearch-popup.ns-dictionary .tagsearch-searchrow { display:flex; align-items:center; gap:6px; }
    .tagsearch-popup.ns-dictionary .tagsearch-input { min-width:0; flex:1; }
    .tagsearch-popup.ns-dictionary .ns-import-tags {
      flex:0 0 78px; max-width:78px; box-sizing:border-box; padding:0 2px;
      height:38px; font-size:12px; touch-action:manipulation;
    }
    .tagsearch-popup.ns-dictionary .tagsearch-desc-actions { flex-wrap:wrap; }
    .tagsearch-popup.ns-dictionary .tagsearch-desc-actions .tagsearch-act {
      height:auto; min-height:40px; max-width:100%; padding:6px 9px;
      font-size:12px; line-height:1.4; word-break:keep-all; touch-action:manipulation;
    }
    .tagsearch-popup.ns-dictionary .ns-save-tag { color:#d4cafe; border-color:#9988df; }
    @media(max-width:520px) {
      .tagsearch-popup.ns-dictionary .tagsearch-left { flex-basis:46%; }
      .tagsearch-popup.ns-dictionary .tagsearch-tabs { display:grid; grid-template-columns:1fr 1fr; }
      .tagsearch-popup.ns-dictionary .tagsearch-tab { height:34px; padding:0 2px; }
      .tagsearch-popup.ns-dictionary .tagsearch-desc { padding:9px; }
      .tagsearch-popup.ns-dictionary .tagsearch-desc-actions .tagsearch-act { flex:1 1 100%; }
    }
  `;

  // Only the description's immediate children are replaced by renderDesc().
  // No observation of result lists, thumbnails, input events or network traffic.
  function decorate() {
    const name = description.querySelector('.tagsearch-desc-tag');
    const actions = description.querySelector('.tagsearch-desc-actions');
    if (!name || !actions || actions.querySelector('.ns-save-tag') ||
        !actions.querySelector('[data-act="insert"]') || !actions.querySelector('[data-act="copy"]')) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'tagsearch-act ns-save-tag';
    button.textContent = '★ 내 단어';
    button.setAttribute('aria-label', name.textContent.trim() + ' 내 단어에 저장');
    // No data-act: the host's insert, copy and double-click handlers stay intact.
    button.addEventListener('click', () => {
      if (disposed || !button.isConnected || !description?.contains(name)) return;
      const tag = name.textContent.trim();
      if (!tag) return;
      const label = Array.from(description.querySelectorAll('.tagsearch-kw'))
        .map(el => el.textContent.trim()).find(s => /[가-힣]/.test(s) && s.length <= 24);
      try {
        const added = api.addWord(tag, label || tag);
        api.toast(added ? '기본 프롬프트 → 내 단어에 저장했어요.' : '이미 내 단어에 있어요.');
      } catch {
        api.toast('내 단어를 저장하지 못했어요.');
      }
    });
    actions.appendChild(button);
  }

  const results = new MutationObserver(decorate);
  // Reuse the host's one live popup, including its search, insert and copy
  // listeners. A body-level popup would be inert behind the studio's dialog.
  const visibility = new MutationObserver(syncOverlay);
  function closeOverlay() {
    clearTimeout(waitTimer);
    owner = null;
    const dialog = layer;
    layer = null;
    if (!dialog) return;
    if (popup && dialog.contains(popup)) {
      if (popup.style.display !== 'none') popup.querySelector('.tagsearch-x')?.click();
      document.body.appendChild(popup);
    }
    if (dialog.open) dialog.close();
    dialog.remove();
  }
  function syncOverlay() {
    if (!owner || !popup) return;
    if (!owner.open || !popup.isConnected) {closeOverlay();return;}
    if (popup.style.display === 'none') {
      if (layer) closeOverlay();
      return;
    }
    if (layer) return;
    clearTimeout(waitTimer);
    const dialog = document.createElement('dialog');
    layer = dialog;
    dialog.className = 'ns-dict-layer';
    dialog.setAttribute('aria-label', '단어 사전');
    dialog.addEventListener('cancel', event => {
      event.preventDefault();
      if (layer === dialog) closeOverlay();
    });
    dialog.addEventListener('close', () => { if (layer === dialog) closeOverlay(); });
    dialog.addEventListener('click', event => {
      if (event.target === dialog && layer === dialog) closeOverlay();
    });
    owner.appendChild(dialog);
    dialog.appendChild(popup);
    dialog.showModal();
    popup.querySelector('.tagsearch-input')?.focus({preventScroll:true});
  }
  function detach() {
    if (layer) closeOverlay();
    visibility.disconnect();
    results.disconnect();
    popup?.querySelector('.ns-import-tags')?.remove();
    description?.querySelector('.ns-save-tag')?.remove();
    popup?.classList.remove('ns-dictionary');
    popup = description = null;
  }
  function attach(node) {
    if (!node.classList?.contains('tagsearch-popup') || !node.querySelector('.tagsearch-tabs')) return;
    const box = node.querySelector('.tagsearch-desc');
    if (!box || description === box) return;
    detach();
    popup = node;
    description = box;
    popup.classList.add('ns-dictionary');
    const search = popup.querySelector('.tagsearch-searchrow');
    if (search && typeof api.openImport === 'function') {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'tagsearch-act ns-import-tags';
      button.textContent = '사전 추가';
      button.addEventListener('click', () => api.openImport?.());
      search.appendChild(button);
    }
    results.observe(description, {childList: true});
    visibility.observe(popup, {attributes:true, attributeFilter:['style']});
    decorate();
    syncOverlay();
  }
  const roots = new MutationObserver(records => {
    if (popup && !popup.isConnected) detach();
    for (const record of records) {
      for (const node of record.addedNodes) if (node.isConnected) attach(node);
    }
  });
  document.head.appendChild(style);
  roots.observe(document.body, {childList: true});
  document.querySelectorAll('body > .tagsearch-popup').forEach(attach);

  function open(studio) {
    if (disposed) return false;
    if (studio?.open) {
      if (owner) return true;
      owner = studio;
      // The host awaits the lazy module before it builds or reopens the popup.
      waitTimer = setTimeout(() => {
        if (owner && !layer) {closeOverlay();api.toast('사전을 준비하지 못했어요. 다시 열어 주세요.');}
      }, 5000);
    }
    if (popup?.isConnected && popup.style.display !== 'none') {
      syncOverlay();
      popup.querySelector('.tagsearch-input')?.focus();
      return true;
    }
    const trigger = document.getElementById('tagSearchBtn');
    if (!trigger || trigger.disabled) {
      closeOverlay();
      api.toast('기존 Tag 검색을 열 수 없어요.');
      return false;
    }
    trigger.click();
    syncOverlay();
    return true;
  }
  function dispose() {
    disposed = true;
    closeOverlay();
    roots.disconnect();
    detach();
    style.remove();
  }
  return {open, closeOverlay, dispose};
};
