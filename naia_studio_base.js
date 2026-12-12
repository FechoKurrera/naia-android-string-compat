/* NAIA Android · basic prompts. Selecting, saving and randomizing affect only
 * this draft. Only the shared composer can write to the main prompt. */
(function (global) {
  'use strict';

  const KEY = 'base-v1';
  const options = {
    quality: [['보통', 'normal quality'], ['좋음', 'great quality'], ['우수', 'amazing quality'], ['최고', 'best quality']],
    beauty: [['기본', 'aesthetic'], ['높음', 'very aesthetic'], ['최상', 'top aesthetic'], ['걸작', 'masterpiece']],
    complexity: [['낮음', 'low complexity'], ['중간', 'medium complexity'], ['높음', 'high complexity'], ['최고', 'ultra complexity']],
    style: [['애니 채색', 'anime coloring'], ['반실사', 'semi-realistic'], ['수채화', 'watercolor (medium)'], ['흑백', 'monochrome']],
    game: [['스탠딩', 'visual novel sprite'], ['이벤트 CG', 'visual novel cg'], ['배경', 'visual novel bg'], ['치비', 'visual novel chibi'], ['게임 원화', 'visual novel art']],
    era: [['복고풍', 'meta:novel era'], ['현대풍', 'meta:golden era']],
    depth: [['명암 강조', 'depthness']],
    alpha: [['투명 배경', 'transparent background']]
  };
  const norm = s => s.trim().replace(/[\s_]+/g, ' ').toLowerCase();
  const lookup = new Map();
  for (const [group, values] of Object.entries(options)) {
    for (const [, tag] of values) lookup.set(norm(tag), {group, tag});
  }
  function canonical(value) {
    const key = norm(value);
    if (/^year [1-9]\d{3}$/.test(key)) return {group: 'year', tag: key};
    return lookup.get(key) || {group: 'mine', tag: value.trim()};
  }
  const row = (tag, lock = false, weight = 1) => ({tag, lock, weight});
  const recipes = [
    {name: '캐릭터 원화', rows: [row('year 2024', true), row('best quality', true), row('masterpiece'),
      row('high complexity'), row('anime coloring'), row('depthness'), row('soft lighting', false, 1.15)]},
    {name: '게임 스탠딩', rows: [row('year 2025', true), row('best quality', true), row('top aesthetic'),
      row('medium complexity'), row('anime coloring'), row('visual novel sprite', true), row('transparent background', true)]},
    {name: '이벤트 CG', rows: [row('year 2024', true), row('amazing quality'), row('masterpiece'),
      row('high complexity'), row('semi-realistic'), row('visual novel cg', true), row('backlighting')]},
    {name: '배경 일러스트', rows: [row('year 2023', true), row('best quality'), row('top aesthetic'),
      row('ultra complexity'), row('watercolor (medium)'), row('visual novel bg', true)]}
  ];
  const starters = [['부드러운 빛', 'soft lighting'], ['역광', 'backlighting'], ['선명한 눈', 'detailed eyes'],
    ['정면', 'from front'], ['단색 배경', 'simple background']];
  const isYear = n => Number.isInteger(n) && n >= 1000 && n <= 9999;
  const valid = s => typeof s === 'string' && s.trim() && s.length <= 512;
  const array = a => Array.isArray(a) ? a : [];
  const copy = rows => rows.map(m => ({...m}));
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const escape = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
  const fmt = w => Number(w).toFixed(2);
  const text = m => m.weight === 1 ? m.tag : fmt(m.weight) + '::' + m.tag + ' ::';
  const v5 = '<span class="version">V5</span>';

  // Read only known fields. Presets reference actual tag names, never indices
  // into the editable dictionary, so library edits cannot retarget a preset.
  function restoredRows(rows) {
    const used = new Set();
    return array(rows).flatMap(m => {
      if (!valid(m?.tag)) return [];
      const {tag, group} = canonical(m.tag);
      const key = group === 'year' || group === 'mine' ? 'tag:'+norm(tag) : 'group:'+group;
      if (used.has(key)) return [];
      used.add(key);
      const w = m.weight;
      return [row(tag, m.lock === true, Number.isFinite(w) && w >= .05 && w <= 2 ? w : 1)];
    });
  }

  global.NaiaStudioBase = function (api) {
    const saved = api.read(KEY, {}) || {};
    const presets = recipes.concat(array(saved.presets).filter(p => valid(p?.name) && Array.isArray(p.rows))
      .map(p => ({name: p.name, rows: restoredRows(p.rows)})));
    let current = presets.findIndex(p => p.name === saved.active);
    if (current < 0) current = 0;
    let rows = Array.isArray(saved.rows) ? restoredRows(saved.rows) : copy(presets[current].rows);
    let artist = saved.artist !== false;
    const years = new Set([2022, 2023, 2024, 2025, 2026, ...array(saved.years).filter(isYear)]);
    const words = new Map();
    function remember(tag, label, hidden = false) {
      const value = canonical(tag).tag;
      words.set(norm(value), {tag: value, label: valid(label) ? label.trim() : value, hidden});
    }
    for (const [label, tag] of starters) remember(tag, label);
    for (const word of array(saved.words)) {
      if (valid(word?.tag)) remember(word.tag, word.label, word.hidden === true);
    }
    const undo = [];
    let host, content, dialog, edit = false, more = hasExtras(), oldScroll = 0;
    let page = 0, filter = '';
    const perPage = 24;
    const prompt = () => rows.map(text).join(', ');
    const selected = tag => rows.find(m => norm(m.tag) === norm(tag));
    const members = group => rows.filter(m => canonical(m.tag).group === group);
    const groupLocked = group => {
      const items = members(group);
      return items.length && items.every(m => m.lock);
    };
    const changed = () => JSON.stringify(rows) !== JSON.stringify(presets[current].rows);
    const find = selector => host.querySelector(selector);

    function save() {
      const record = {active: presets[current].name, rows: copy(rows), artist,
        presets: presets.slice(recipes.length), words: [...words.values()], years: [...years]};
      try { return api.write(KEY, record) !== false; }
      catch (_) { api.toast('기기에 저장하지 못했습니다. 저장 공간을 확인하세요.'); return false; }
    }
    function addWord(tag, koreanLabel) {
      if (!valid(tag)) throw new TypeError('태그 형식을 확인하세요.');
      const key = norm(tag), old = words.get(key);
      if (old && !old.hidden) return false;
      remember(tag, old?.label || koreanLabel);
      if (!save()) {
        if (old) words.set(key, old); else words.delete(key);
        throw new Error('내 단어를 저장하지 못했습니다.');
      }
      page = Math.floor(([...words.values()].filter(w => !w.hidden).length - 1) / perPage);
      filter = '';
      if (host) render();
      return true;
    }
    function checkpoint() {
      undo.push({current, rows: copy(rows)});
      if (undo.length > 30) undo.shift();
    }
    function hasExtras() {
      return rows.some(m => ['visual novel chibi', 'visual novel art'].includes(m.tag) || canonical(m.tag).group === 'era');
    }
    function toggle(tag) {
      const value = canonical(tag), {group} = value;
      const active = selected(value.tag);
      if (active) { rows.splice(rows.indexOf(active), 1); return; }
      if (group === 'year') years.add(+value.tag.slice(5));
      const previous = members(group)[0];
      if (previous && !['mine', 'year'].includes(group)) previous.tag = value.tag;
      else {
        const locked = group === 'year' && !!groupLocked(group);
        const order = ['year', ...Object.keys(options), 'mine'];
        const at = rows.findIndex(m => order.indexOf(canonical(m.tag).group) > order.indexOf(group));
        rows.splice(at < 0 ? rows.length : at, 0, row(value.tag, locked));
      }
    }
    function choices(group) {
      if (group === 'year') return [...years].sort((a,b) => a-b).map(n => [n, 'year ' + n]);
      if (group === 'mine') return [...words.values()].filter(w => !w.hidden && canonical(w.tag).group === 'mine')
        .map(w => [w.label, w.tag]);
      return options[group];
    }
    function alternatives(group) {
      return choices(group).map(x => x[1]).filter(tag => !selected(tag));
    }
    function randomize(group) {
      const candidates = alternatives(group);
      for (const m of members(group)) {
        if (m.lock || !candidates.length) continue;
        m.tag = candidates.splice(Math.floor(Math.random() * candidates.length), 1)[0];
      }
    }
    function load(index) {
      checkpoint();
      current = index;
      rows = copy(presets[current].rows);
      more = hasExtras();
      edit = false;
      closeDialog();
      host.scrollTop = 0;
    }
    const visibleWords = () => [...words.values()].filter(w => !w.hidden && (!filter || norm(w.tag+' '+w.label).includes(norm(filter))));
    const shuffleGroups = () => [...new Set(rows.filter(m => !m.lock).map(m => canonical(m.tag).group))]
      .filter(group => alternatives(group).length);

    const glyph = {add:'＋', back:'←', reset:'⟲', undo:'↶', close:'×', options:'☷', open:'↗︎', next:'›', prev:'‹'};
    function button(action, body, cls = '', label = '', checked, disabled = false) {
      const active = checked == null ? '' : ' aria-pressed="' + !!checked + '"';
      const title = label ? ' aria-label="' + escape(label) + '" title="' + escape(label) + '"' : '';
      return `<button type="button" data-act="${action}" class="${cls}"${title}${active}${disabled ? ' disabled' : ''}>${body}</button>`;
    }
    function icon(action, symbol, label, pressed, disabled) {
      const lock = ['lock', 'unlock'].includes(symbol);
      const image = lock
        ? `<span class="padlock ${symbol}" aria-hidden="true"></span>`
        : `<span aria-hidden="true">${glyph[symbol]}</span>`;
      return button(action, image, 'ico', label, pressed, disabled);
    }
    const swatch = i => `<span class="art art${i}" aria-hidden="true"></span>`;
    function choice(group, id, label, tag) {
      const isStyle = group === 'style';
      const on = !!selected(tag);
      const content = isStyle ? swatch(id) + '<span>' + escape(label) + '</span>' +
        (on ? '<span class="tick" aria-hidden="true">✓</span>' : '') : escape(label);
      return button('pick:' + group + ':' + id, content, isStyle ? 'card' : 'choice', label+' · '+tag, on);
    }
    const groupChoices = group => choices(group).map(([label, tag], i) =>
      choice(group, group === 'year' ? label : i, label, tag)).join('');
    function rail() {
      const entries = presets.map((p, i) => button('bpreset:'+i,
        (i < recipes.length ? swatch([0,3,1,2][i]) : '☆') + '<span>' + escape(p.name) + '</span>',
        'preset', p.name, current === i));
      return `<aside class="rail" aria-label="기본 프리셋">
        <div class="tiny">추천 프리셋</div>${entries.slice(0,recipes.length).join('')}
        <div class="tiny section">내 프리셋${icon('bmanage','options','내 프리셋 관리')}</div>
        ${entries.slice(recipes.length).join('') || '<span class="hint">저장한 프리셋이 없습니다.</span>'}
        <div class="mix"><div class="tiny">작가 믹스${icon('artist','open','작가 탐색 열기')}</div>
          <div class="mixtext">${escape(api.artistSummary() || '선택한 작가 없음')}</div>
          ${button('bartist',artist?'✓ 작가 포함':'+ 작가 제외','outline','작가 믹스 포함',artist)}
        </div>
      </aside>`;
    }
    function field(group, label) {
      const extra = group === 'year' ? icon('byear','add','다른 연도 직접 추가') : '';
      const head = escape(label) + (group === 'complexity' ? v5 : '') +
        (groupLocked(group) ? '<span class="padlock lock" aria-label="고정"></span>' : '');
      return `<div class="field"><div>${head}</div><div class="choices">${groupChoices(group)}${extra}</div></div>`;
    }
    function wordButtons() {
      const list = visibleWords();
      const pages = Math.max(1, Math.ceil(list.length / perPage));
      page = Math.min(pages - 1, Math.max(0, page));
      const items = list.slice(page * perPage, (page + 1) * perPage).map((w,i) =>
        choice('mine', i, w.label, w.tag)).join('');
      const pager = pages === 1 ? '' : '<div class="pager">' +
        icon('previous','prev','이전 단어',null,!page) + (page+1)+' / '+pages +
        icon('next','next','다음 단어',null,page===pages-1) + '</div>';
      return '<div class="choices">' + (items || '<span class="hint">표시할 단어가 없습니다.</span>') + '</div>' + pager;
    }

    function panels() {
      const select = presets.map((p,i) => `<option value="${i}"${i===current?' selected':''}>${escape(p.name)}${i===current&&changed()?' · 수정됨':''}</option>`).join('');
      const game = options.game.map(([label,tag],i) => choice('game',i,label,tag));
      const search = words.size > perPage ? `<input type="search" aria-label="내 단어 검색" placeholder="내 단어 검색" value="${escape(filter)}" id="bpSearch">` : '';
      return `<section class="fields" aria-label="기본 태그 선택">
        <div class="head"><b class="wide">${escape(presets[current].name)}</b>${changed()?'<small class="wide">수정됨</small>':''}
          <select data-native-select id="bpSelect" class="narrow" aria-label="기본 프리셋 선택">${select}<option value="manage">내 프리셋 관리</option></select>
          ${icon('bundo','undo','되돌리기',null,!undo.length)}
          ${button('bshuffle','⤨ 태그 랜덤','outline','잠기지 않은 태그를 같은 분류에서 변경',null,!shuffleGroups().length)}
        </div>
        <div class="panel"><div class="head"><b>화풍</b>${button('bstyle','⚄ 화풍 랜덤','link','화풍만 변경',null,groupLocked('style'))}</div>
          <div class="swatches">${groupChoices('style')}</div></div>
        <div class="panel scales">${field('year','연도')}${field('quality','품질')}${field('beauty','미학')}${field('complexity','복잡도')}</div>
        <div class="panel"><div class="head"><b>게임 · 효과 ${v5}</b>${button('bmore',more?'접기 ︿':'더보기 ﹀','link','V5 추가 태그',more)}</div>
          <div class="choices game">${game.slice(0,3).join('')}${groupChoices('depth')}${groupChoices('alpha')}
            ${more ? game.slice(3).join('') + groupChoices('era') : ''}</div></div>
        <div class="panel"><div class="head"><b>내 단어</b>${icon('bcmanage','options','내 단어 관리')}
          ${button('dict','사전','link','단어사전 열기')}${button('badd','＋ 단어 등록','link')}</div>
          ${search}<div class="word-list">${wordButtons()}</div></div>
      </section>`;
    }
    function rowHtml(m,i) {
      return `<div class="tagrow">
        ${button('bw:'+i,escape(m.tag),'tagname',m.tag+' 가중치 조정')}
        ${button('bw:'+i,fmt(m.weight),'weight'+(m.weight===1?'':' changed'),m.tag+' 가중치 '+fmt(m.weight))}
        ${icon('block:'+i,m.lock?'lock':'unlock',m.tag+(m.lock?' 고정 해제':' 고정'),m.lock)}
        ${icon('bdrop:'+i,'close',m.tag+' 제거')}</div>`;
    }
    function editor() {
      const n = rows.length;
      const preview = rows.map(m => m.weight===1 ? escape(m.tag) :
        '<em>'+fmt(m.weight)+'::</em>'+escape(m.tag)+'<em> ::</em>').join(', ');
      return `<aside class="editor" aria-label="기본 프롬프트 편집">
        <div class="head"><span class="mobile">${icon('bback','back','기본 태그로 돌아가기')}</span>
          <b>선택한 태그 <span class="version">${n}</span></b>${icon('breset','reset','프리셋 원래 값으로 복원',null,!changed())}</div>
        <div>${rows.map(rowHtml).join('') || '<span class="hint">선택한 태그가 없습니다.</span>'}</div>
        <div class="head"><small>잠근 태그는 랜덤에서 유지</small>${button('bweights','⚄ 가중치 랜덤','link','잠그지 않은 가중치 변경',null,!rows.some(m=>!m.lock))}</div>
        <div class="preview"><div class="head"><small>기본 프롬프트</small>${icon('bfull','open','기본 프롬프트 크게 보기')}</div>
          <div class="baseText" aria-live="polite">${preview || '—'}</div></div>
        <div class="foot">
          ${button('bartist',artist?'✓ 작가 믹스 포함':'＋ 작가 믹스 제외','outline narrow','작가 믹스 포함',artist)}
          ${button('bsave','☆ 프리셋 저장','outline','기본 프리셋 저장',null,!n)}
          ${button('bapply','↗ 프롬프트에 적용','primary','기본 프롬프트 적용 미리보기',null,!n)}
        </div></aside>
        <div class="tray mobile"><div>선택한 태그 ${n}개<small>${escape(rows.slice(0,2).map(m => m.tag).join(', '))}${n>2?' …':''}</small></div>
          ${button('btray','편집 · 적용','primary')}</div>`;
    }
    function render() {
      if (!host) return;
      const scroll = host.scrollTop;
      const focused = host.ownerDocument.activeElement;
      const action = host.contains(focused) && focused.dataset.act;
      content.classList.toggle('editing', edit);
      content.innerHTML = rail() + panels() + editor();
      if (action && !dialog.open) {
        const target = [...content.querySelectorAll('button')].find(b => b.dataset.act === action && b.offsetWidth);
        target?.focus({preventScroll:true});
      }
      host.scrollTop = scroll;
    }
    function closeDialog() {
      if (dialog.open) dialog.close();
      dialog.replaceChildren();
    }
    function show(title, html, action, label) {
      const controls = action ? '<div class="buttons">'+button('close','취소','outline')+button(action,label,'primary')+'</div>' : '';
      dialog.innerHTML = `<div class="head"><b>${escape(title)}</b>${icon('close','close','닫기')}</div>
        ${html}<div class="error" role="alert"></div>${controls}`;
      dialog.setAttribute('aria-label',title);
      if (!dialog.open) dialog.showModal();
      dialog.scrollTop = 0;
    }
    const error = s => { find('.error').textContent = s; };
    function changeWeight(index) {
      const m = rows[index];
      show('가중치 조절', `<div class="preview">${escape(m.tag)}</div>
        <div class="numeric"><input id="bpSlider" aria-label="가중치" type="range" min=".05" max="2" step=".05" value="${fmt(m.weight)}">
        <input id="bpVal" aria-label="가중치 직접 입력" type="number" min=".05" max="2" step=".05" inputmode="decimal" value="${fmt(m.weight)}"></div>`,
        'bwok:'+index, '적용');
    }
    function manageWords() {
      const entries = [...words.values()].map((w,i) =>
        `<div class="head entry"><span>${escape(w.label)}<small>${escape(w.tag)}</small></span>
        ${button('bhide:'+i,w.hidden?'표시':'숨기기','outline')}</div>`).join('');
      const position = dialog.scrollTop;
      show('내 단어 관리',entries+button('badd','＋ 단어 등록','primary'));
      dialog.scrollTop = position;
    }
    function managePresets() {
      const entries = presets.slice(recipes.length).map((p,i) => {
        const index = i + recipes.length;
        return `<div class="head entry">${button('bpreset:'+index,escape(p.name),'tagname')}
        ${icon('bdelete:'+index,'close',p.name+' 프리셋 삭제')}</div>`;
      }).join('');
      show('내 프리셋',entries || '<span class="hint">저장한 프리셋이 없습니다.</span>');
    }
    function act(action) {
      const [key,v,id] = action.split(':'), i = Number(v);
      switch (key) {
        case 'close': closeDialog(); return;
        case 'artist': case 'dict': api.tab(key); return;
        case 'bapply': api.apply('base', prompt(), artist); return;
        case 'bfull': show('기본 프롬프트','<div class="preview baseText">'+escape(prompt() || '—')+'</div>'); return;
        case 'pick': {
          const tag = v==='year' ? 'year '+id : v==='mine' ? visibleWords()[page*perPage+Number(id)]?.tag : options[v]?.[id]?.[1];
          if (!tag) return;
          checkpoint(); toggle(tag); break;
        }
        case 'bmore': more = !more; render(); return;
        case 'previous': case 'next': page += key==='next'?1:-1; render(); return;
        case 'btray': oldScroll=host.scrollTop; edit=true; render(); host.scrollTop=0; return;
        case 'bback': edit=false; render(); host.scrollTop=oldScroll; return;
        case 'bartist': artist = !artist; break;
        case 'bundo': {
          const state = undo.pop();
          if (state) { rows = state.rows; current = state.current; }
          break;
        }
        case 'bpreset': load(i); break;
        case 'breset': load(current); break;
        case 'bshuffle': checkpoint(); shuffleGroups().forEach(randomize); break;
        case 'bstyle':
          if (groupLocked('style')) return;
          checkpoint();
          if (members('style').length) randomize('style'); else toggle(pick(options.style)[1]);
          break;
        case 'bweights':
          checkpoint();
          for (const m of rows) {
            if (m.lock) continue;
            m.weight = pick(Array.from({length:13}, (_,i)=>(i+14)/20).filter(w => w!==m.weight));
          }
          break;
        case 'bdrop': checkpoint(); rows.splice(i,1); break;
        case 'block': checkpoint(); rows[i].lock = !rows[i].lock; break;
        case 'bw': changeWeight(i); return;
        case 'bwok': {
          const field = find('#bpVal');
          if (!field.value || !field.checkValidity()) return error('0.05~2.00 사이에서 0.05 단위로 입력하세요.');
          checkpoint(); rows[i].weight = +field.value; closeDialog(); break;
        }
        case 'byear':
          show('연도 추가','<label>연도 4자리<input id="bpYear" type="number" inputmode="numeric" min="1000" max="9999" placeholder="예: 2014"></label>','byearok','추가');
          return;
        case 'byearok': {
          const year = +find('#bpYear').value;
          if (!isYear(year)) return error('네 자리 숫자로 입력하세요.');
          const tag = 'year '+year;
          if (!selected(tag)) { checkpoint(); toggle(tag); }
          closeDialog(); break;
        }
        case 'badd':
          show('내 단어 등록','<label>표시할 이름<input id="bpKo" maxlength="32" placeholder="예: 저녁 노을" autocomplete="off"></label>'+
            '<label>프롬프트에 넣을 태그<input id="bpEn" maxlength="128" placeholder="예: sunset" autocomplete="off"></label>','baddok','등록하고 선택');
          return;
        case 'baddok': {
          const tag = find('#bpEn').value.trim(), label = find('#bpKo').value.trim();
          if (!tag || !label) return error('표시할 이름과 태그를 입력하세요.');
          const old = words.get(norm(tag));
          if (!old && [...words.values()].some(w => w.label===label)) return error('이미 사용 중인 이름입니다.');
          remember(tag, old?.label || label);
          if (!selected(tag)) { checkpoint(); toggle(tag); }
          filter=''; page=Math.floor((visibleWords().length-1)/perPage); closeDialog(); break;
        }
        case 'bcmanage': manageWords(); return;
        case 'bhide': {
          const w = [...words.values()][i];
          w.hidden = !w.hidden;
          save(); render(); manageWords(); return;
        }
        case 'bsave':
          show('기본 프리셋 저장',`<label>프리셋 이름<input id="bpName" maxlength="32" placeholder="예: 게임 원화 A" autocomplete="off"></label>
            <div class="preview baseText">${escape(prompt())}</div>
            <small>태그, 가중치, 잠금 상태를 저장합니다. 작가 믹스는 별도로 유지됩니다.</small>`,'bsaveok','저장');
          return;
        case 'bsaveok': {
          const name = find('#bpName').value.trim();
          if (!name || presets.some(p => p.name===name)) return error('새 프리셋 이름을 입력하세요.');
          const previous = current;
          current = presets.push({name, rows: copy(rows)}) - 1;
          if (!save()) {
            presets.pop(); current = previous; return error('저장 공간을 확인하세요.');
          }
          closeDialog(); render(); api.toast('기본 프리셋을 저장했습니다.'); return;
        }
        case 'bmanage': managePresets(); return;
        case 'bdelete':
          show('프리셋 삭제','<div class="preview">'+escape(presets[i].name)+'</div>','bdeleteok:'+i,'삭제');
          return;
        case 'bdeleteok':
          if (i<recipes.length || i>=presets.length) return;
          presets.splice(i,1);
          if (current===i) current=0; else if (current>i) current--;
          undo.length=0; closeDialog(); break;
        default: return;
      }
      if (hasExtras()) more = true;
      save(); render();
    }
    function unmount() {
      if (!host) return;
      closeDialog(); host.remove();
      host=content=dialog=null;
    }
    function mount(el) {
      unmount(); edit=false;
      host=el.ownerDocument.createElement('div');
      host.className='ns-base';
      host.innerHTML='<style>'+CSS+'</style><div class="layout"></div><dialog class="detail"></dialog>';
      el.replaceChildren(host);
      content=find('.layout'); dialog=find('.detail');
      host.addEventListener('click', e => {
        const target = e.target.closest('button[data-act]');
        if (target && !target.disabled) act(target.dataset.act);
      });
      host.addEventListener('change', e => {
        if (e.target.id!=='bpSelect') return;
        if (e.target.value==='manage') { e.target.value=current; managePresets(); }
        else act('bpreset:'+e.target.value);
      });
      host.addEventListener('input', e => {
        const field=e.target;
        if (field.id==='bpSearch') {
          filter=field.value; page=0; find('.word-list').innerHTML=wordButtons();
        }
        if (field.id==='bpSlider') find('#bpVal').value=fmt(field.value);
        if (field.id==='bpVal' && field.value && field.checkValidity()) find('#bpSlider').value=field.value;
      });
      host.addEventListener('keydown', e => {
        if (!dialog.open) return;
        if (e.key==='Escape') { e.stopPropagation(); return; }
        if (e.key==='Enter' && !e.isComposing && e.target.matches('#bpYear,#bpName,#bpEn,#bpVal')) {
          e.preventDefault(); e.stopPropagation(); find('.detail .primary')?.click();
        }
      });
      render();
    }
    return {mount, unmount, prompt, addWord, summary: () => presets[current].name+' · '+rows.length+'개'};
  };

  const CSS = `
.ns-base{width:100%;height:100%;min-height:0;overflow:auto;overscroll-behavior:contain;container-type:inline-size;background:var(--canvas);color:var(--ink);font:14px/1.45 -apple-system,BlinkMacSystemFont,"Noto Sans KR",sans-serif;word-break:keep-all;overflow-wrap:anywhere}
.ns-base *{box-sizing:border-box;min-width:0}
.ns-base :is(button,input,select){font:inherit;color:inherit;letter-spacing:inherit;margin:0;max-width:100%;border-radius:9px;border:1px solid var(--line);background:var(--base);padding:7px 10px;min-height:42px}
.ns-base button{border-color:transparent;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;background:transparent;line-height:1.3;touch-action:manipulation;font-size:13px;padding:6px 9px;white-space:normal;overflow-wrap:anywhere}
.ns-base button:disabled{cursor:default;opacity:.38}
.ns-base button:enabled:active{filter:brightness(.89)}
.ns-base button.ico{width:40px;padding:0;font:19px/1 sans-serif;color:var(--sub);flex-shrink:0}
.ns-base button.outline{background:var(--base);border-color:var(--line)}
.ns-base button.primary{background:var(--ring);color:var(--ink-on);font-weight:600;min-height:45px}
.ns-base button.link{color:var(--ring);font-weight:500;min-height:37px;padding:4px 5px}
.ns-base button[aria-pressed=true]{background:var(--tint);color:var(--ring);font-weight:600}
.ns-base :is(input,select){font-size:16px;accent-color:var(--ring)}
.ns-base small,.ns-base .hint{display:block;color:var(--sub);font-size:12px;line-height:1.4}
.ns-base .version{display:inline-block;background:var(--tint);color:var(--ring);font-size:11px;font-weight:650;vertical-align:middle;border-radius:5px;padding:2px 5px}
.ns-base .layout{min-height:100%;display:grid;grid-template-columns:17.5% minmax(0,1fr) minmax(278px,30%);align-items:stretch}
.ns-base :is(.fields,.rail,.editor){padding:15px;display:flex;flex-direction:column;gap:11px;margin:0;position:static;width:auto;height:auto;overflow:visible;border:0}
.ns-base .rail{padding:16px 10px 12px;background:var(--side);border-right:1px solid var(--line);gap:5px}
.ns-base .rail .hint{padding:5px}
.ns-base .tiny{display:flex;align-items:center;justify-content:space-between;color:var(--sub);font-size:12px;font-weight:600;padding-left:6px;min-height:25px}
.ns-base .section{border-top:1px solid var(--line);padding-top:10px;margin-top:13px}
.ns-base button.preset{justify-content:flex-start;text-align:left;gap:8px;padding:6px}
.ns-base .art{display:block;flex-shrink:0;aspect-ratio:1.6;width:100%;background-color:var(--soft)}
.ns-base .art0{background:radial-gradient(circle at 72% 37%,#fff6c5 0 13%,transparent 14%),linear-gradient(148deg,transparent 55%,#595695 56% 70%,#383467 71%),linear-gradient(25deg,#ffe693 15%,#ff9e7b 47%,#bc8fe7 77%,#88afe5)}
.ns-base .art1{background:radial-gradient(ellipse at 65% 5%,#eff7ff 0%,#aacdd9 13%,transparent 38%),radial-gradient(ellipse at 30% 70%,#8288af 0%,#3d466a 47%,#182743 89%)}
.ns-base .art2{background:radial-gradient(ellipse at 22% 30%,#a1d9c5 5%,transparent 53%),radial-gradient(ellipse at 76% 17%,#ffe9b7 4%,transparent 62%),radial-gradient(ellipse at 74% 90%,#f99a9e 5%,transparent 53%),#f8e7da}
.ns-base .art3{background:linear-gradient(135deg,#efefed 0 30%,#bcbcca 30% 42%,#848694 42% 55%,#515563 55% 67%,#292e3a 67%)}
.ns-base .preset .art{width:32px;aspect-ratio:1;border-radius:8px}
.ns-base .mix{margin-top:auto;padding-top:14px}
.ns-base .mixtext{padding:4px 6px 13px;font-size:13px}
.ns-base .mix button.outline{width:100%}
.ns-base .head{display:flex;align-items:center;gap:6px}
.ns-base .head>b,.ns-base .head>small,.ns-base .head>select,.ns-base .head.entry>span{flex:1}
.ns-base .head>b{font-size:15px;letter-spacing:-.35px}
.ns-base .fields>.head>b,.ns-base .editor>.head:first-child>b{font-size:17px}
.ns-base .fields>.head>select{font-size:14px}
.ns-base .fields>.head>button,.ns-base .head>.link{flex-shrink:0}
.ns-base .panel,.ns-base .preview{padding:9px 13px 13px;background:var(--base);border:1px solid var(--line);border-radius:13px}
.ns-base .panel>.head{margin-bottom:8px}
.ns-base .swatches{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px}
.ns-base button.card{border:0;display:flex;flex-direction:column;gap:0;padding:0 0 8px;background:var(--soft);color:var(--ink);position:relative;border-radius:10px;overflow:hidden}
.ns-base .card .art{margin-bottom:7px}
.ns-base .swatches button[aria-pressed=true]{box-shadow:0 0 0 2px var(--ring);color:var(--ring);background:var(--tint)}
.ns-base .tick{position:absolute;left:6px;top:6px;display:grid;place-items:center;border-radius:50%;background:var(--ring);color:var(--ink-on);width:22px;height:22px;border:1.5px solid var(--ink-on);font-weight:700}
.ns-base .scales{padding-block:4px}
.ns-base .field{display:grid;grid-template-columns:77px minmax(0,1fr);gap:5px;align-items:center;padding:8px 0}
.ns-base .field+.field{border-top:1px solid var(--line)}
.ns-base .field>div:first-child{display:flex;align-items:center;gap:4px;flex-wrap:wrap;font-weight:600}
.ns-base .field .padlock{color:var(--ring);transform:scale(.8)}
.ns-base .choices{display:flex;align-items:stretch;flex-wrap:wrap;gap:6px}
.ns-base button.choice,.ns-base .choices .ico{color:var(--sub);background:var(--side);border:1px solid var(--line);padding:5px 9px}
.ns-base .choices .choice[aria-pressed=true]{border-color:var(--ring);background:var(--tint);color:var(--ring)}
.ns-base .field .choice{flex:1 1 44px;padding:5px 2px}
.ns-base .game .choice{flex:1 0 auto}
.ns-base #bpSearch{width:100%;margin-bottom:9px}
.ns-base .pager{display:flex;align-items:center;justify-content:center;gap:8px;font-size:12px;color:var(--sub);padding-top:7px}
.ns-base .editor{border-left:1px solid var(--line);background:var(--base)}
.ns-base .tagrow{display:grid;align-items:center;grid-template-columns:minmax(0,1fr) 46px 41px 39px;gap:1px;border-bottom:1px solid var(--line);padding:3px 0}
.ns-base .tagrow .ico{width:100%}
.ns-base button.tagname{justify-content:flex-start;padding:5px 0;text-align:left;font-weight:550}
.ns-base button.weight{background:var(--soft);font-size:12px;font-variant-numeric:tabular-nums;padding:3px;font-weight:600}
.ns-base button.changed{background:var(--tint);color:var(--ring)}
.ns-base .padlock{display:block;position:relative;margin-top:5px;width:14px;height:11px;border:1.5px solid;border-radius:3px;flex-shrink:0}
.ns-base .padlock::before{content:"";position:absolute;left:50%;transform:translateX(-50%);bottom:100%;width:6px;height:7px;border:1.5px solid;border-bottom:none;border-radius:5px 5px 0 0}
.ns-base .padlock.unlock::before{left:83%;height:8px;clip-path:polygon(0 0,100% 0,100% 72%,48% 72%,48% 100%,0 100%)}
.ns-base .padlock::after{content:"";position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:2px;height:4px;background:currentColor;border-radius:2px}
.ns-base .preview{background:var(--side);padding:10px 12px 13px;overflow-wrap:anywhere;user-select:text}
.ns-base .baseText{font:13px/1.66 monospace;word-break:normal;overflow-wrap:anywhere;white-space:pre-wrap}
.ns-base .baseText em{color:var(--ring);font-style:normal}
.ns-base .foot{display:grid;gap:9px;margin-top:auto}
.ns-base .detail{position:fixed;padding:15px;border:1px solid var(--line);background:var(--base);color:var(--ink);border-radius:15px;box-shadow:0 18px 45px #13152640;max-height:85dvh;overflow:auto;width:min(420px,94vw);margin:auto}
.ns-base .detail[open]{display:flex;flex-direction:column;gap:12px}
.ns-base .detail>*{flex-shrink:0}
.ns-base .detail::backdrop{background:#10132588}
.ns-base .detail label{display:grid;gap:5px;font-size:13px}
.ns-base .entry{border-bottom:1px solid var(--line);padding-bottom:5px;overflow-wrap:anywhere}
.ns-base .entry>button:last-child{flex-shrink:0}
.ns-base .entry .tagname{flex:1}
.ns-base .buttons,.ns-base .numeric{display:flex;gap:8px}
.ns-base .buttons button,.ns-base .numeric input[type=range]{flex:1}
.ns-base #bpVal{width:87px}
.ns-base .error{color:#d75062;font-size:13px}
.ns-base .error:empty,.ns-base .narrow,.ns-base .mobile{display:none}
@media(hover:hover){
 .ns-base button:enabled:not(.primary):hover{background:var(--tint);color:var(--ring)}
}
@container(max-width:880px){
 .ns-base .layout{grid-template-columns:minmax(0,1fr) 260px}
 .ns-base .rail,.ns-base .wide{display:none}
 .ns-base .narrow{display:flex}
 .ns-base .fields,.ns-base .editor{padding:11px}
 .ns-base .panel{padding-inline:10px}
 .ns-base .swatches,.ns-base .choices{gap:5px}
 .ns-base .field{grid-template-columns:73px minmax(0,1fr)}
}
@container(max-width:660px){
 .ns-base .layout{grid-template-columns:minmax(0,1fr);grid-template-rows:1fr auto}
 .ns-base .editor,.ns-base .layout.editing .fields,.ns-base .layout.editing .tray{display:none}
 .ns-base .layout.editing .editor,.ns-base .mobile{display:flex}
 .ns-base .tray{align-self:end;position:sticky;bottom:0;background:var(--base);border-top:1px solid var(--line);padding:10px 13px;justify-content:space-between;align-items:center;gap:8px}
 .ns-base .tray button{flex-shrink:0}
 .ns-base .field{display:flex;flex-direction:column;align-items:stretch;gap:6px}
 .ns-base .fields>.head select{padding-inline:5px}
 .ns-base .fields{gap:8px}
}
@container(max-width:380px){
 .ns-base .head button,.ns-base button.card{font-size:12px;padding-inline:3px}
 .ns-base .head button.ico{width:34px;font-size:18px}
 .ns-base .choices{gap:4px}
 .ns-base .field .choice{flex-basis:38px;font-size:12px}
 .ns-base .fields{padding:8px}
 .ns-base .swatches button.card{padding-inline:0}
}
`;
})(window);
