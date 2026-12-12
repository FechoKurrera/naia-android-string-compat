/* Touch workspace on the v2.0.48 prompt editor. No generation, remote
 * credentials or extension settings are needed to edit a prompt. */
(function installStudio(win, doc) {
  'use strict';
  const field = () => doc.getElementById('promptEdit');
  if (!field() || doc.getElementById('naiaStudio')) return;
  const root = doc.createElement('dialog');
  root.id = 'naiaStudio';
  root.setAttribute('aria-label', '프롬프트 편집');
  const composer = doc.createElement('dialog');
  composer.className = 'ns-composer';
  composer.setAttribute('aria-label', '적용 미리보기');
  const tip = doc.createElement('div');
  tip.id = 'naiaStudioToast';
  tip.hidden = true;
  tip.setAttribute('role', 'status');
  const prefix = 'naia.android.prompts.v1:';
  let tipTimer, current, originalClick = false;
  let artists, base, dictionary, importer;

  function toast(text) {
    clearTimeout(tipTimer);
    (root.querySelector('.ns-dict-layer[open]') || (composer.open ? composer : root.open ? root : doc.body)).append(tip);
    tip.hidden = false;
    tip.textContent = text;
    tipTimer = setTimeout(() => {tip.hidden = true}, 2700);
  }
  function read(key, fallback) {
    try {
      return JSON.parse(win.localStorage.getItem(prefix + key)) ?? fallback;
    } catch (_) { return fallback; }
  }
  function write(key, value) {
    try {
      win.localStorage.setItem(prefix + key, JSON.stringify(value));
      return true;
    } catch (_) {
      toast('기기에 저장하지 못했어요. 저장 공간을 확인하세요.');
      return false;
    }
  }
  function mergeRows(query, tab, rows) {
    if (!query.trim()) return rows;
    try {
      const local = importer.lookup(query, tab, 36);
      if (!local.length) return rows;
      // Preserve the native tag spelling, category, profile and count when a
      // translation and the native search both find the same Danbooru tag.
      const norm = tag => String(tag).normalize('NFC').trim().toLowerCase().replace(/[_\s]+/g,' ');
      const byName = new Map(rows.map(row => [norm(row.tag), row]));
      const extra = new Map();
      for (const row of local) {
        const k = norm(row.tag);
        if (!k || extra.has(k)) continue;
        const host = byName.get(k);
        const words = [...new Set([...(host?.keywords || []), ...(row.keywords || [])])];
        extra.set(k, host ? {...host, group:host.group||row.group, desc:host.desc||row.desc, keywords:words} : row);
      }
      const missing = [...extra].filter(([k]) => !byName.has(k)).map(([,r]) => r);
      const exact = r => norm(r.tag) === norm(query) || r.keywords?.some(w => norm(w) === norm(query));
      const first = missing.filter(exact);
      const rest = missing.filter(r => !exact(r));
      return first.concat(rows.map(r => extra.get(norm(r.tag)) || r), rest);
    } catch (_) { return rows; }
  }

  const style = doc.createElement('style');
  style.textContent = `
  #naiaStudio {
    --ink:#f4f4fc;--sub:#b9bbd0;--line:#383a4d;--base:#1e202b;--side:#1a1c26;
    --canvas:#13151e;--soft:#2b2e3d;--tint:#393453;--ring:#b9acff;--ink-on:#211a3b;
    --muteline:#51546b;--pink:#ff91ac;color-scheme:dark;
    box-sizing:border-box;position:fixed;inset:0;margin:auto;width:min(1540px,98vw);
    height:min(1060px,96vh);height:min(1060px,96dvh);max-width:none;max-height:none;
    padding:0;border:1px solid var(--line);border-radius:16px;overflow:hidden;
    background:var(--base);color:var(--ink);font:14px/1.45 system-ui,sans-serif;
    text-align:left;overscroll-behavior:contain;
  }
  #naiaStudio.ns-light{
    --ink:#252633;--sub:#636579;--line:#dddfeb;--base:#fff;--side:#f7f8fc;
    --canvas:#eff0f7;--soft:#eeeff6;--tint:#eae7ff;--ring:#604bcc;--ink-on:#fff;
    --muteline:#d2d3e0;--pink:#bf345f;color-scheme:light
  }
  #naiaStudio[open]{display:flex;flex-direction:column}
  #naiaStudio:not([open]),#naiaStudio dialog:not([open]),#naiaStudio [hidden],#naiaStudioToast[hidden]{display:none!important}
  #naiaStudio::backdrop,#naiaStudio dialog::backdrop{background:#080918a8}
  #naiaStudio *{box-sizing:border-box}
  #naiaStudio button{touch-action:manipulation;cursor:pointer}
  #naiaStudio button:disabled{cursor:default}
  #naiaStudio .ns-bar{display:flex;align-items:center;gap:6px;flex:none;min-height:57px;padding:5px 13px;
    background:var(--base);border-bottom:1px solid var(--line)}
  #naiaStudio .ns-logo{font:800 19px/1 Arial,sans-serif;letter-spacing:-.7px;color:var(--ring);padding:0 16px 0 3px}
  #naiaStudio .ns-bar button,#naiaStudio .ns-composer button,
  #naiaStudioEntry button{display:inline-flex;align-items:center;justify-content:center;min-height:42px;
    border:0;background:transparent;color:var(--sub);font:600 14px/1.35 system-ui,sans-serif;
    border-radius:9px;padding:6px 12px;white-space:nowrap;touch-action:manipulation;cursor:pointer}
  #naiaStudio .ns-bar button[aria-pressed=true]{color:var(--ring);background:var(--tint)}
  #naiaStudio .ns-bar [data-ui=legacy]{margin-left:auto;font-size:13px}
  #naiaStudio .ns-bar :is([data-ui=theme],[data-ui=close]){width:42px;font-size:21px}
  #naiaStudio .ns-panel{flex:1;min-height:0;min-width:0;overflow:auto;background:var(--canvas);overscroll-behavior:contain}
  #naiaStudio .ns-composer{background:var(--base);color:var(--ink);margin:auto;width:min(600px,94vw);border:1px solid var(--line);
    max-width:none;border-radius:15px;padding:18px;max-height:90vh;max-height:90dvh;overflow:auto}
  #naiaStudio .ns-composer[open]{display:grid;gap:14px}
  #naiaStudio .ns-composer b{font-size:17px}
  #naiaStudio .ns-composer small{font:13px/1.5 system-ui,sans-serif;color:var(--sub)}
  #naiaStudio .ns-composer textarea{font:15px/1.65 system-ui,sans-serif;background:var(--side);color:var(--ink);
    border:1px solid var(--line);border-radius:10px;min-height:122px;width:100%;height:30vh;resize:vertical;
    padding:12px;box-sizing:border-box;white-space:pre-wrap;overflow-wrap:anywhere;user-select:text}
  #naiaStudio .ns-composer .ns-actions{display:flex;gap:9px}
  #naiaStudio .ns-composer button{flex:1;background:var(--soft);color:var(--ink)}
  #naiaStudio .ns-composer [data-write]{color:var(--ink-on);background:var(--ring)}
  #naiaStudio .ns-composer button:disabled{opacity:.5}
  #naiaStudio .ns-composer label{display:flex;align-items:center;gap:9px;min-height:38px;cursor:pointer}
  #naiaStudio .ns-composer input{width:20px;height:20px;accent-color:var(--ring)}
  #naiaStudioEntry{display:flex;align-items:center;gap:6px;flex:none;flex-wrap:wrap;margin:0 0 6px;max-width:100%;min-width:0}
  #naiaStudioEntry button{font-size:13px;min-height:37px;padding:5px 12px;color:#d5cfff;background:#322f51;
    border:1px solid #585382;flex:1 1 auto}
  #naiaStudioEntry button:active{background:#575080}
  #naiaStudioToast{position:fixed;z-index:2147483647;left:50%;bottom:max(20px,env(safe-area-inset-bottom));transform:translateX(-50%);
    padding:11px 16px;color:#fafaff;background:#323445;box-shadow:0 4px 19px #05051766;border:1px solid #55566a;
    width:max-content;max-width:92vw;border-radius:12px;overflow-wrap:anywhere;font:14px/1.4 system-ui,sans-serif;pointer-events:none}
  @media(max-width:720px){
    #naiaStudio{width:100vw;height:100vh;height:100dvh;border:none;border-radius:0}
    #naiaStudio .ns-logo{display:none}
    #naiaStudio .ns-bar{padding:4px 6px;gap:2px;min-height:51px}
    #naiaStudio .ns-bar button{padding:4px 7px;font-size:13px}
    #naiaStudio .ns-bar [data-ui=legacy]{font-size:12px}
  }
  @media(max-width:495px){
    #naiaStudio .ns-bar{display:grid;grid-template-columns:1fr auto auto auto;gap:1px 3px}
    #naiaStudio .ns-logo{display:block;font-size:16px}
    #naiaStudio .ns-bar [data-ui=artist],#naiaStudio .ns-bar [data-ui=base],#naiaStudio .ns-bar [data-ui=dict]{grid-row:2}
    #naiaStudio .ns-bar [data-ui=artist]{grid-column:1}
    #naiaStudio .ns-bar [data-ui=base]{grid-column:2}
    #naiaStudio .ns-bar [data-ui=dict]{grid-column:3/5}
  }
  `;
  doc.head.append(style);
  root.innerHTML = '<nav class="ns-bar" aria-label="프롬프트 작업">' +
    '<span class="ns-logo">NAIA</span><button type="button" data-ui="artist">아티스트</button>' +
    '<button type="button" data-ui="base">기본 프롬프트</button><button type="button" data-ui="dict">단어 사전</button>' +
    '<button type="button" data-ui="legacy">원본 Artists ↗</button>' +
    '<button type="button" data-ui="theme" aria-label="밝기 전환"></button>' +
    '<button type="button" data-ui="close" aria-label="닫기">×</button></nav><div class="ns-panel"></div>';
  const panel = root.querySelector('.ns-panel');
  root.append(composer);
  doc.body.append(root);
  function theme(light) {
    root.classList.toggle('ns-light', light);
    root.querySelector('[data-ui=theme]').textContent = light ? '☾' : '☀';
  }
  theme(read('light', false) === true);

  // Only the exact block previously inserted by this editor in this page is
  // eligible for replacement. A user's own artist tags or prose are never parsed
  // or discarded. If a block was edited or now ambiguous, append instead.
  const last = {artist:'', base:''};
  function compose(text, updates, refresh) {
    let result = text;
    const matched = block => {
      if (!block) return -1;
      const at = result.indexOf(block);
      if (at < 0 || at !== result.lastIndexOf(block)) return -1;
      const before = result.slice(0,at).trimEnd(), after = result.slice(at+block.length).trimStart();
      return (!before || before.endsWith(',')) && (!after || after.startsWith(',')) ? at : -1;
    };
    for (const [group, next] of Object.entries(updates)) {
      if (!next) continue;
      const prior = last[group], at = refresh ? matched(prior) : -1;
      if (at >= 0) {
        result = result.slice(0,at) + next + result.slice(at+prior.length);
      } else if (matched(next) < 0) {
        result += (!result.trim() ? '' : result.trimEnd().endsWith(',') ? ' ' : ', ') + next;
      }
    }
    return result;
  }
  function apply(source, tags, withArtist) {
    const target = field();
    if (!target || target.disabled || target.readOnly || doc.body.classList.contains('interactive-mode')) {
      toast('메인 Prompt를 직접 편집할 수 있을 때 적용해 주세요. Interactive 모드가 켜져 있으면 먼저 꺼 주세요.');
      return;
    }
    const updates = {};
    if (source === 'artist') updates.artist = tags;
    else {
      if (withArtist && artists.prompt()) updates.artist = artists.prompt();
      updates.base = tags;
    }
    if (!tags.trim()) return;
    const original = target.value;
    const append = compose(original, updates, false);
    const next = compose(original, updates, true);
    composer.innerHTML = '<b>메인 프롬프트 미리보기</b><small>기존 문장과 합친 결과예요. 이미지 생성은 별도로 실행해 주세요.</small>' +
      '<label><input type="checkbox" checked>이전에 넣은 조합을 새 조합으로 변경</label>' +
      '<textarea readonly aria-label="적용될 프롬프트"></textarea><small role="status"></small>' +
      '<div class="ns-actions"><button type="button" data-exit>취소</button><button type="button" data-write>적용</button></div>';
    const preview = composer.querySelector('textarea');
    const refresh = composer.querySelector('input');
    const commit = composer.querySelector('[data-write]');
    const status = composer.querySelector('[role=status]');
    refresh.parentElement.hidden = next === append;
    function paint() {
      preview.value = refresh.checked ? next : append;
      commit.disabled = preview.value === original;
      status.textContent = commit.disabled ? '이미 같은 태그가 들어 있어요.' : '';
      status.hidden = !status.textContent;
    }
    refresh.onchange = paint;
    paint();
    composer.querySelector('[data-exit]').onclick = () => composer.close();
    commit.onclick = () => {
      if (field() !== target || target.value !== original || target.disabled || target.readOnly ||
          doc.body.classList.contains('interactive-mode')) {
        status.textContent = '원본 프롬프트가 바뀌었어요. 취소한 뒤 다시 확인해 주세요.';
        status.hidden = false;
        commit.disabled = true;
        return;
      }
      const pos = target.scrollTop;
      target.value = preview.value;
      target.setSelectionRange(target.value.length, target.value.length);
      target.scrollTop = pos;
      // v2.0.48 handles user-authored changes (save, token count, highlight and
      // synchronization) in its input listener. Never send a second WS command.
      target.dispatchEvent(new Event('input', {bubbles:true}));
      for (const [group, value] of Object.entries(updates)) {
        if (value && !original.includes(value)) last[group] = value;
      }
      dismiss();
      toast('메인 프롬프트에 적용했어요.');
    };
    composer.showModal();
  }

  function unmount() {
    if (!current) return;
    const page = current;
    current = null;
    page.unmount();
    panel.replaceChildren();
  }
  function dismiss() {
    dictionary.closeOverlay();
    if (composer.open) composer.close();
    if (root.open) root.close();
    unmount();
  }
  function tab(name) {
    if (name === 'dict') {
      dictionary.open(root);
      return;
    }
    if (name === 'legacy') {
      dismiss();
      const old = doc.querySelector('button[data-right-tab="artists"]');
      if (old) {
        originalClick = true;
        try {old.click()} finally {originalClick = false}
      }
      return;
    }
    if (name === 'theme') {
      theme(!root.classList.contains('ns-light'));
      write('light', root.classList.contains('ns-light'));
      return;
    }
    if (name === 'close') return dismiss();
    const feature = name === 'artist' ? artists : base;
    if (current === feature && root.open) return;
    unmount();
    for (const button of root.querySelectorAll('.ns-bar [data-ui]')) {
      if (['artist','base'].includes(button.dataset.ui))
        button.setAttribute('aria-pressed', String(button.dataset.ui === name));
    }
    if (!root.open) root.showModal();
    current = feature;
    panel.scrollTop = 0;
    try { feature.mount(panel); }
    catch (err) {
      dismiss();
      toast('도구를 열지 못했어요. 화면을 새로고침해 주세요.');
      throw err;
    }
  }
  const api = {
    tab, read, write, toast, apply,
    prompt: () => field()?.value || '',
    artistSummary: () => artists?.summary() || '',
    addWord: (tag, label) => base.addWord(tag,label),
    openImport: () => importer.open()
  };
  artists = win.NaiaStudioArtists(api);
  base = win.NaiaStudioBase(api);
  importer = win.NaiaStudioImport(api);
  dictionary = win.NaiaStudioTags(api);
  win.__naiaStudioSearch = mergeRows;
  // A touch can replace the focused button and leave keyboard focus on body.
  // Keep v2.0.48's global generate/random shortcuts out of both editor dialogs.
  win.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || (!e.ctrlKey && !e.altKey)) return;
    if (!root.open && !doc.querySelector('dialog.ns-personal-import[open]')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
  root.addEventListener('keydown', e => e.stopPropagation());
  root.addEventListener('close', () => {if (!root.open) {dictionary.closeOverlay();unmount()}});
  root.querySelector('.ns-bar').addEventListener('click', e => {
    const control = e.target.closest('button[data-ui]');
    if (control) tab(control.dataset.ui);
  });
  const entry = doc.createElement('div');
  entry.id = 'naiaStudioEntry';
  entry.innerHTML = '<button type="button" data-ui="artist">아티스트</button><button type="button" data-ui="base">기본 프롬프트</button>';
  entry.addEventListener('click', e => {
    const control = e.target.closest('button[data-ui]');
    if (control) tab(control.dataset.ui);
  });
  const anchor = doc.querySelector('#tabPrompt > .prompt-highlight-wrap') || field();
  anchor.before(entry);
  // The original panel remains reachable, including its pack download and
  // thumbnail controls. Only the explicit Artists tab opens the new workspace.
  const button = doc.querySelector('button[data-right-tab="artists"]');
  if (button) {
    button.addEventListener('click', e => {
      if (originalClick || button.disabled) return;
      try { tab('artist'); } catch (_) { return; }
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);
  } else {
    root.querySelector('[data-ui=legacy]').hidden = true;
  }
})(window, document);
