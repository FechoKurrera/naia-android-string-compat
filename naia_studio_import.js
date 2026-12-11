/* Optional personal CSV/TSV overlay for NAIA Tag Search. No network access,
 * writes to the original dictionary, or executable content in imports. */
(function (global) {
  'use strict';
  const MAX_BYTES = 8 * 1024 * 1024, MAX_ROWS = 150000;
  const categories = new Map([
    ['0','general'],['1','artist'],['3','copyright'],['4','character'],['5','meta'],
    ['일반','general'],['작가','artist'],['작품','copyright'],['캐릭터','character'],['메타','meta'],
    ...['general','artist','copyright','character','meta'].map(x => [x,x])
  ]);
  const tidy = s => String(s || '').trim().replace(/\s+/g, ' ');
  const canonical = s => tidy(s).normalize('NFC').toLowerCase().replace(/[ _]+/g, ' ');
  const compact = s => canonical(s).replaceAll(' ', '');
  const initials = s => s.replace(/[^가-힣ㄱ-ㅎ]/g, '').replace(/[가-힣]/g,
    c => 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'[Math.floor((c.charCodeAt(0)-44032)/588)]);

  // Store compact strings rather than a tree of per-tag JS objects. Only turn
  // matches into native result objects, after applying the active tab and cap.
  function pack(tag, aliases, cat='general', count=0) {
    const words = aliases.map(tidy).filter(Boolean).slice(0,12);
    const names = [tag, ...words].map(compact).join('\t');
    return cat + '\n' + names + '\t' + initials(names) + '\n' + [tag,count,...words].join('\t');
  }
  // Hand-authored search synonyms; no third-party dictionary is bundled.
  const basic = [
    ['best quality','최고 품질','최상 화질'], ['amazing quality','우수 품질'], ['great quality','좋은 품질'],
    ['normal quality','보통 품질'], ['masterpiece','걸작','명작'], ['aesthetic','미학'],
    ['very aesthetic','높은 미학'], ['top aesthetic','최상 미학'],
    ['low complexity','낮은 복잡도'], ['medium complexity','중간 복잡도'],
    ['high complexity','높은 복잡도'], ['ultra complexity','최고 복잡도'],
    ['depthness','명암 강조','입체감'], ['meta:novel era','복고풍','시대감'], ['meta:golden era','현대풍','시대감'],
    ['transparent background','투명 배경','배경 투명'], ['simple background','단순 배경','단색 배경'],
    ['visual novel art','게임 원화','비주얼 노벨'], ['visual novel sprite','게임 스탠딩','스프라이트'],
    ['visual novel cg','이벤트 CG','게임 삽화'], ['visual novel bg','게임 배경'], ['visual novel chibi','게임 치비','꼬마 캐릭터'],
    ['anime coloring','애니 채색'], ['watercolor (medium)','수채화'], ['semi-realistic','반실사'],
    ['monochrome','흑백'], ['soft lighting','부드러운 빛','은은한 조명'], ['backlighting','역광'],
    ['detailed eyes','선명한 눈'], ['full body','전신'], ['upper body','상반신'], ['from front','정면'],
    ...Array.from({length: 37}, (_,i) => ['year '+(2026-i), (2026-i)+'년', '연도','년도'])
  ].map(([tag,...words]) => pack(tag, words));

  function* fields(text, sep) {
    let record = [], word = '', quoted = false;
    for (let i=0; i<=text.length; ++i) {
      const ch = text[i];
      if (word.length > 8192 || record.length > 64) throw Error('열이 너무 길거나 많아요. CSV / TSV 형식을 확인해 주세요.');
      if (quoted) {
        if (ch === '"' && text[i+1] === '"') { word += '"'; ++i; }
        else if (ch === '"') quoted = false;
        else if (ch === undefined) throw Error('닫히지 않은 따옴표가 있어요.');
        else word += ch;
      } else if (ch === '"' && !word.trim()) {
        quoted = true; word = '';
      } else if (ch === sep || ch === '\r' || ch === '\n' || ch === undefined) {
        record.push(word.trim()); word = '';
        if (ch === sep) continue;
        if (ch === '\r' && text[i+1] === '\n') ++i;
        if (record.some(Boolean)) yield record;
        record = [];
      } else word += ch;
    }
  }

  function columns(first) {
    const names = first.map(v => compact(v).replaceAll('-', ''));
    const index = list => names.findIndex(v => list.includes(v));
    const key = index(['tag','tags','tagname','name','english','en','원문','영문','태그','태그명','영어태그']);
    const cat = index(['category','cat','type','class','분류','종류','카테고리']);
    const count = index(['count','postcount','posts','개수','사용량','그림수','빈도']);
    const aliases = ['alias','aliases','translation','translated','translations','ko','kr','kor','kokr','korean','label','keywords','description','desc','한글','번역','한글명','한국어','한국어명','별칭','한글별칭','한글이름','검색어','설명'];
    const labels = names.map((n,i) => aliases.includes(n)?i:-1).filter(i => i>=0);
    if (key>=0 && (cat>=0 || count>=0 || labels.length)) return {key,cat,count,labels,header:true};
    // No header: WebUI translation or Danbooru tag,category,count,aliases.
    if (first.length>=3 && categories.has(first[1].toLowerCase()) && /^\d+$/.test(first[2]))
      return {key:0,cat:1,count:2,labels:[3]};
    return {key:0,cat:-1,count:-1,labels:[1]};
  }

  async function parse(text, alive=()=>true) {
    if (text.length>MAX_BYTES || new TextEncoder().encode(text).length>MAX_BYTES) throw Error('파일이 8MB를 초과해요. 내용을 나눠 주세요.');
    if (text.includes('\0')) throw Error('UTF-8 형식의 CSV 또는 TSV를 선택해 주세요.');
    text = text.replace(/^\uFEFF/,'').trim();
    const sep = text.slice(0,8192).split(/[\r\n]/,1)[0].includes('\t')?'\t':',';
    const rows = [], seen = new Set();
    let spec, skipped=0, duplicates=0, n=0;
    for (const record of fields(text,sep)) {
      if (++n%3000===0) {
        await new Promise(next => setTimeout(next,0));
        if (!alive()) throw Error('가져오기를 취소했어요.');
      }
      if (!spec) { spec = columns(record); if (spec.header) continue; }
      const tag = tidy(record[spec.key]);
      if (!tag || tag.length>160 || /[,\x00-\x1f]/.test(tag) || record.length<2) {++skipped;continue;}
      const code = String(record[spec.cat]||'').toLowerCase();
      const cat = categories.get(code) || 'general';
      const count = Number(record[spec.count] || 0);
      const names = spec.labels.flatMap(i => String(record[i]||'').split(/[,;|]/))
        .map(tidy).filter(v => v && v.length<=160).slice(0,12);
      if (!names.length && spec.cat===-1 && spec.count===-1) {++skipped;continue;}
      const key = canonical(tag);
      if (seen.has(key)) {++duplicates;continue;}
      if (rows.length>=MAX_ROWS) throw Error('한 번에 15만 개까지 가져올 수 있어요.');
      seen.add(key);
      rows.push(pack(tag,names,cat,Number.isSafeInteger(count)&&count>0?count:0));
    }
    if (!rows.length) throw Error('가져올 항목이 없어요. 한 줄에 태그와 한글 뜻을 쉼표나 탭으로 구분해 주세요.');
    return {rows,duplicates,skipped};
  }

  function search(personal, query, tab='all', limit=200) {
    const key = compact(query);
    if (!key || key.length>160 || !['all','character','artist','general'].includes(tab)) return [];
    const cap = Math.max(0,Math.min(200,Math.floor(Number(limit)||0)));
    if (!cap) return [];
    const buckets = [[],[],[]];
    for (const rows of [personal,basic]) {
      for (const record of rows) {
        if (tab!=='all' && !record.startsWith(tab+'\n')) continue;
        const split = record.indexOf('\n')+1;
        const at = record.indexOf(key,split);
        if (at<0) continue;
        const end = record.indexOf('\n',split);
        if (at>=end) continue;
        const first = at===split || record[at-1]==='\t';
        const rank = first ? (['\t','\n'].includes(record[at+key.length])?0:1) : 2;
        if (buckets[rank].length<cap) buckets[rank].push([record,end,rows===basic]);
        if (buckets[0].length===cap) break;
      }
    }
    const out=[], seen=new Set();
    for (const [record,end,own] of buckets.flat()) {
      const [tag,count,...keywords] = record.slice(end+1).split('\t');
      const id=canonical(tag);
      if (seen.has(id)) continue;
      seen.add(id);
      const cat=record.slice(0,record.indexOf('\n'));
      out.push({tag,group:own?'기본 프롬프트':'개인 사전',desc:keywords.join(' · '),keywords,
        cat,category:cat,count:Number(count)});
      if (out.length>=cap) break;
    }
    return out;
  }

  // A single object-store update keeps the previous import intact on failure.
  function transaction(db, rows) {
    return new Promise((resolve,reject) => {
      const tx = db.transaction('personal', rows===undefined?'readonly':'readwrite');
      const store = tx.objectStore('personal');
      const request = rows===undefined ? store.get('v1') : rows.length ? store.put(rows,'v1') : store.delete('v1');
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  }
  function connect() {
    return new Promise((resolve,reject) => {
      const req = global.indexedDB.open('naia-local-dictionary',1);
      req.onupgradeneeded = () => req.result.createObjectStore('personal');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  function factory(api) {
    let rows=[], db=null, disposed=false, dialog=null;
    const ready = (async () => {
      try {
        const conn=await connect();
        if (disposed) { conn.close(); return; }
        db=conn;
        const snapshot=await transaction(db);
        if (!disposed && Array.isArray(snapshot) && snapshot.length<=MAX_ROWS &&
            snapshot.every(r=>typeof r==='string' && r.includes('\n'))) rows=snapshot;
      } catch { db?.close(); db=null; }
    })();
    const number = n => n.toLocaleString('ko-KR');
    function open() {
      if (disposed || dialog) return;
      const pane = dialog = document.createElement('dialog');
      pane.className='ns-personal-import';
      pane.setAttribute('aria-label','개인 사전 가져오기');
      pane.innerHTML=`
        <style>
          dialog.ns-personal-import{z-index:2147483647;box-sizing:border-box;position:fixed;inset:0;margin:auto;width:min(450px,94vw);height:fit-content;max-height:90vh;max-height:90dvh;overflow:auto;overscroll-behavior:contain;background:#22232f;color:#f4f3fc;border:1px solid #47495a;border-radius:16px;padding:18px;box-shadow:0 12px 42px #0005;font:14px/1.5 system-ui,sans-serif;word-break:keep-all;overflow-wrap:anywhere}
          .ns-personal-import::backdrop{background:#0507149c}
          .ns-personal-import form{display:grid;gap:12px;margin:0;min-width:0;grid-template-columns:minmax(0,1fr)}
          .ns-personal-import label{display:grid;gap:5px;font-size:14px;min-width:0}
          .ns-personal-import small{font-size:13px;color:#c1c1d5}
          .ns-personal-import button,.ns-personal-import input,.ns-personal-import textarea{display:block;box-sizing:border-box;min-width:0;max-width:100%;background:#161824;color:inherit;border:1px solid #48495e;border-radius:9px;padding:9px;font:inherit;min-height:43px}
          .ns-personal-import input,.ns-personal-import textarea{width:100%}
          .ns-personal-import button{font-size:14px;touch-action:manipulation;padding-inline:12px}
          .ns-personal-import button:disabled{opacity:.5}
          .ns-personal-import button[type=submit]{background:#b9adff;color:#211c36;font-weight:600}
          .ns-personal-import footer,.ns-personal-import header{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}
          .ns-personal-import [role=status]{color:#c2baff}
          .ns-personal-import [role=alert]{color:#ffafbf}
          .ns-personal-import [hidden]{display:none!important}
        </style>
        <form>
          <header><b>개인 사전 가져오기</b><button type="button" data-close>닫기</button></header>
          <span data-current>개인 사전을 불러오는 중…</span>
          <label>CSV · TSV 파일<input type="file" accept=".csv,.tsv,.txt,text/csv,text/plain,text/tab-separated-values"></label>
          <label>또는 직접 붙여넣기<textarea rows="3" maxlength="8388608" spellcheck="false" placeholder="sunset,노을&#10;blue sky,푸른 하늘"></textarea></label>
          <small>UTF-8 · 최대 8MB, 15만 개. 태그·번역 또는 태그·분류·개수·별칭 순서로 쉼표나 탭으로 구분해요.</small>
          <span role="status" aria-live="polite" hidden></span>
          <span role="alert" hidden></span>
          <footer><button type="button" data-clear disabled>개인 사전 비우기</button><button type="submit" disabled>내용 확인</button></footer>
        </form>`;
      const get=s=>pane.querySelector(s);
      const file=get('input'), paste=get('textarea'), clear=get('[data-clear]'), save=get('[type=submit]');
      const status=get('[role=status]'), error=get('[role=alert]'), close=get('[data-close]');
      const alive=()=>!disposed && dialog===pane;
      let proposed=null, pending=false;
      const message = (text,failed=false) => {
        const target=failed?error:status;
        status.hidden=error.hidden=true;
        if (text) {target.textContent=text;target.hidden=false;}
      };
      function refresh() {
        get('[data-current]').textContent='개인 태그 '+number(rows.length)+'개 · '+(db?'이 기기에만 저장':'저장소를 사용할 수 없어 이 화면을 새로고침할 때까지 유지돼요.');
        clear.disabled=!rows.length || pending;
        save.disabled=paste.disabled=file.disabled=pending;
      }
      function reset() {
        proposed=null;
        message('');
        save.textContent='내용 확인';
        clear.textContent='개인 사전 비우기';
      }
      function finish() {
        if (!alive()) return;
        dialog=null;
        pane.remove();
      }
      ready.then(()=>{ if(alive()) refresh(); });
      close.onclick=finish;
      pane.oncancel=event=>{event.preventDefault();finish();};
      file.onchange=()=>{if(file.files[0])paste.value='';reset();};
      paste.oninput=()=>{file.value='';reset();};
      clear.onclick=()=>{
        if (proposed?.length===0) {reset();return;}
        proposed=[];
        message('개인 태그 '+number(rows.length)+'개를 지울까요? 기존 NAIA 사전과 내 단어는 유지돼요.');
        save.textContent='삭제 확인';
        clear.textContent='취소';
      };
      get('form').onsubmit=async event=>{
        event.preventDefault();
        if(pending || !alive())return;
        pending=true;refresh();
        try {
          if (proposed!==null) {
            const next=proposed;
            close.disabled=true;
            pane.oncancel=e=>e.preventDefault();
            if (db) {
              try { await transaction(db,next); }
              catch { throw Error('저장 공간을 확인해 주세요. 이전 사전은 유지했어요.'); }
            }
            if (!alive())return;
            rows=next;
            finish();
            api.toast(rows.length?'개인 태그 '+number(rows.length)+'개를 가져왔어요.':'개인 사전을 비웠어요.');
            return;
          }
          message('파일을 확인하는 중…');
          const selected=file.files[0];
          let text=paste.value;
          if(selected){
            if(selected.size>MAX_BYTES) throw Error('8MB 이하의 CSV · TSV 파일을 선택해 주세요.');
            try { text=new TextDecoder('utf-8',{fatal:true}).decode(await selected.arrayBuffer()); }
            catch { throw Error('파일을 읽을 수 없어요. UTF-8 인코딩을 확인해 주세요.'); }
          }
          if (!alive())return;
          const result=await parse(text,alive);
          if (!alive())return;
          proposed=result.rows;
          const sample=proposed[0].split('\n')[2].split('\t');
          message('가져올 태그 '+number(proposed.length)+'개 · 중복 '+number(result.duplicates)+'개 · 제외 '+number(result.skipped)+'개. 예: '+sample[0]+(sample[2]?' — '+sample[2]:'')+(rows.length?' · 현재 개인 사전만 교체합니다.':''));
          save.textContent=rows.length?'교체 확인':'가져오기';
        } catch(err) { if(alive())message(err.message||'가져오기에 실패했어요.',true); }
        finally {
          if (alive()) {
            pending=false;close.disabled=false;
            pane.oncancel=e=>{e.preventDefault();finish();};
            refresh();
          }
        }
      };
      document.body.appendChild(pane);
      if (typeof pane.showModal==='function') pane.showModal(); else pane.setAttribute('open','');
    }
    return {open,lookup:(query,tab,limit)=>disposed?[]:search(rows,query,tab,limit),
      dispose(){disposed=true;dialog?.remove();dialog=null;db?.close();db=null;rows=[];}};
  }
  if (typeof module==='object' && module.exports) module.exports={parse,search};
  if (global) global.NaiaStudioImport=factory;
})(typeof window==='object'?window:null);
