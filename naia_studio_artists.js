// Android studio: a bounded, paged view of NAIA's own local artist packs.
(function () {
  'use strict';
  const styles = `
.ns-art{height:100%;min-height:0;position:relative;container-type:inline-size;color:var(--ink);font-size:14px;background:var(--canvas);isolation:isolate}
.ns-art *{box-sizing:border-box;min-width:0}
.ns-art [hidden]{display:none!important}
.ns-art :is(button,input,select){font:inherit;letter-spacing:inherit;color:inherit;margin:0;max-width:100%;border:1px solid var(--line);background:var(--base);padding:8px;border-radius:10px;min-height:42px}
.ns-art button{display:inline-flex;justify-content:center;align-items:center;gap:6px;cursor:pointer;touch-action:manipulation;line-height:1.35;overflow-wrap:anywhere;word-break:keep-all;-webkit-tap-highlight-color:transparent}
.ns-art button svg{width:17px;height:17px;flex-shrink:0;pointer-events:none}
.ns-art button:disabled{opacity:.42;cursor:default}
.ns-art button:active:not(:disabled){filter:brightness(.9)}
.ns-art button.ghost{color:var(--sub);background:transparent;border-color:transparent}
.ns-art button.active,.ns-art .filters [aria-pressed=true]{background:var(--tint);color:var(--ring);border-color:transparent;font-weight:600}
.ns-art button.main{background:var(--ring);border-color:var(--ring);color:var(--ink-on);font-weight:600}
.ns-art .line{display:flex;align-items:center;gap:7px}
.ns-art .wrap{flex-wrap:wrap}
.ns-art .grow{flex:1}
.ns-art .full{width:100%}
.ns-art .muted{color:var(--sub);font-size:12px;line-height:1.5;overflow-wrap:anywhere;word-break:keep-all}
.ns-art .heading{font-size:16px;font-weight:650}
.ns-art .count{color:var(--ring);background:var(--tint);font-size:12px;border-radius:6px;padding:3px 7px}
.ns-art .shell{height:100%;display:grid;grid-template-columns:clamp(150px,17%,218px) minmax(0,1fr) clamp(286px,29%,390px);grid-template-rows:minmax(0,1fr)}
.ns-art .shell>section,.ns-art .shell>aside{min-height:0;overflow:auto;overscroll-behavior:contain;padding:14px}
.ns-art .filters{background:var(--side);border-right:1px solid var(--line)}
.ns-art .filters button{width:100%;padding:8px;font-size:13px;justify-content:flex-start;text-align:left;border-color:transparent;background:transparent;border-radius:9px}
.ns-art .filters .muted{margin:4px 5px 8px;font-weight:600}
.ns-art .filters hr{border:0;border-top:1px solid var(--line);margin:15px 6px}
.ns-art .top{display:flex;gap:8px;align-items:center;margin-bottom:10px}
.ns-art input[type=search]{width:0;flex:1;font-size:16px;padding:8px 12px}
.ns-art .top select{font-size:13px;width:100%;flex:1}
.ns-art .top .packPicker{display:flex;justify-content:space-between;align-items:center;gap:4px;flex:2;min-width:0;min-height:44px;font-size:13px}
.ns-art .packPicker span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ns-art .packPicker::after{content:'▾';color:var(--ring)}
.ns-art .popup .packRow{display:flex;align-items:center;justify-content:space-between;text-align:left;min-height:46px;padding:9px 12px;gap:8px;overflow-wrap:anywhere}
.ns-art .packRow[aria-pressed=true]{background:var(--tint);border-color:var(--ring);color:var(--ring);font-weight:600}
.ns-art .packRow[aria-pressed=true]::after{content:'✓'}
.ns-art .popup .packSection{font-size:13px;color:var(--sub);font-weight:600}
.ns-art .tool{flex:0 0 40px;font-size:17px;padding:4px}
.ns-art .menu{display:flex;gap:6px;margin:0 0 12px}
.ns-art .menu button{flex:1;font-size:13px;white-space:nowrap;padding:6px 4px}
.ns-art .grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:10px 0 12px}
.ns-art .dense{grid-template-columns:repeat(4,minmax(0,1fr))}
.ns-art .tile{position:relative;border-radius:12px;overflow:hidden;isolation:isolate}
.ns-art .tile.picked{box-shadow:0 0 0 2.5px var(--ring)}
.ns-art .card{position:relative;display:block;border:none;border-radius:inherit;padding:0;width:100%;-webkit-touch-callout:none;user-select:none;touch-action:pan-y}
.ns-art .art{display:grid;width:100%;aspect-ratio:1;position:relative;background:var(--soft);place-items:center;color:var(--sub);font-size:23px;overflow:hidden;border-radius:inherit}
.ns-art .art img{display:block;position:absolute;inset:0;width:100%;height:100%;object-fit:cover;user-select:none;pointer-events:none;-webkit-user-drag:none}
.ns-art .caption{position:absolute;inset:auto 0 0 0;padding:30px 38px 10px 9px;font-size:13px;color:white;text-align:left;background:linear-gradient(transparent,#080915cb);overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-weight:600}
.ns-art .tile button.float{position:absolute;right:0;top:0;width:41px;height:41px;padding:0;color:#fff;border:none;background:none;font-size:20px}
.ns-art .tile button.bottom{top:auto;bottom:0;font-size:19px}
.ns-art .float span,.ns-art .mark{display:grid;place-items:center;background:#18182d87;border-radius:50%;line-height:1;width:27px;height:27px}
.ns-art .marked{color:#ff8ab6}
.ns-art .float.bottom svg{filter:drop-shadow(0 1px 2px #071124)}
.ns-art .mark{position:absolute;top:8px;left:8px;width:23px;height:23px;font-weight:bold;background:var(--ring);color:var(--ink-on);border:1.5px solid var(--ink-on)}
.ns-art .stub{display:flex;flex-direction:column;align-items:center;gap:12px;padding:28px 8px;text-align:center;word-break:keep-all}
.ns-art .pager{justify-content:center;flex-wrap:wrap;gap:4px}
.ns-art .pager input{width:70px;min-height:40px;text-align:center}
.ns-art .pager button{padding:4px 9px}
.ns-art .edit{background:var(--base);border-left:1px solid var(--line)}
.ns-art .mixrow{display:grid;grid-template-columns:40px minmax(0,1fr) 41px 37px;align-items:center;gap:4px;padding:9px 0;border-bottom:1px solid var(--line)}
.ns-art .portrait{padding:0;border:0;min-height:0;width:40px}
.ns-art .mixrow .name{background:none;border:none;text-align:left;justify-content:flex-start;padding:4px;font-weight:600;font-size:13px}
.ns-art .mixrow .line{grid-column:1/-1}
.ns-art .mixrow .tool{font-size:16px}
.ns-art input[type=range]{appearance:auto;min-height:39px;width:100%;padding:0;accent-color:var(--ring);border:none;cursor:grab}
.ns-art .value{font-size:13px;min-height:36px;background:var(--soft);border:0;font-weight:600;padding:6px 10px;flex-shrink:0}
.ns-art .actions{display:grid;grid-template-columns:1fr 1fr;gap:7px;margin-top:12px}
.ns-art .actions button{font-size:13px;padding:8px 3px}
.ns-art .preview{background:var(--side);border:1px solid var(--line);padding:12px;border-radius:10px;margin:12px 0}
.ns-art .code{font:13px/1.6 monospace;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word;margin-top:6px;display:block}
.ns-art .stack{display:grid;gap:9px}
.ns-art .shelf{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.ns-art .shelf .art{border-radius:12px}
.ns-art .shelf strong{overflow-wrap:anywhere}
.ns-art .compare select{width:100%;font-size:13px}
.ns-art .smallOnly,.ns-art .phone{display:none}
.ns-art .layer{position:absolute;inset:0;background:#080a1b92;z-index:5;display:flex;align-items:center;justify-content:center;padding:12px}
.ns-art .popup{width:min(100%,440px);max-height:100%;overscroll-behavior:contain;overflow:auto;background:var(--base);border-radius:16px;padding:15px;display:flex;flex-direction:column;gap:12px}
.ns-art .popup>*{flex-shrink:0}
.ns-art .popup .art{max-width:min(100%,52vh);margin:auto;border-radius:11px}
.ns-art .popup .art img{object-fit:contain}
.ns-art .popup input{font-size:16px}
.ns-art .popup .heading{overflow-wrap:anywhere}
.ns-art .popup .line>button{font-size:13px}
.ns-art .popup .stack input{width:100%}
.ns-art .gallery{background:var(--canvas)}
.ns-art .shell.focus{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) auto}
.ns-art .focus .filters,.ns-art .focus .edit{display:none}
.ns-art .focus .smallOnly,.ns-art .focus .phone{display:flex}
.ns-art .focus .grid{grid-template-columns:repeat(5,minmax(0,1fr))}
.ns-art .focus .dense{grid-template-columns:repeat(6,minmax(0,1fr))}
.ns-art .tray{padding:9px 12px;background:var(--base);border-top:1px solid var(--line)}
@container(max-width:900px){
.ns-art .shell{grid-template-columns:minmax(0,1fr) 266px}
.ns-art .filters{display:none}
.ns-art .smallOnly{display:flex}
.ns-art .shell>section,.ns-art .shell>aside{padding:11px}
}
@container(max-width:680px){
.ns-art .shell{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) auto}
.ns-art .edit,.ns-art .widen{display:none}
.ns-art .phone{display:flex}
.ns-art .grid,.ns-art .focus .grid{grid-template-columns:repeat(2,minmax(0,1fr))}
.ns-art .dense,.ns-art .focus .dense{grid-template-columns:repeat(3,minmax(0,1fr))}
.ns-art .caption{padding-right:34px;font-size:12px}
.ns-art .menu button{font-size:12px}
}
.ns-art .shell.editing{grid-template-columns:1fr;grid-template-rows:minmax(0,1fr)}
.ns-art .editing .gallery,.ns-art .editing .filters,.ns-art .editing .tray{display:none}
.ns-art .editing .edit{display:block;border:none;margin:0 auto;width:min(100%,570px)}
.ns-art .editing .phone{display:flex}
`;
  const esc = value => String(value).replace(/[&<>"']/g, ch =>
    ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[ch]));
  const key = name => name.trim().toLowerCase().replaceAll('_', ' ').replace(/\s+/g, ' ');
  const clean = name => typeof name === 'string' ? name.trim().replace(/^artist:\s*/i, '').trim() : '';
  const valid = name => name && name.length <= 200 && !/[\x00-\x1f,]|::/.test(name);
  const weight = n => Number.isFinite(n) && n >= -10 && n <= 10 ? n : 1;
  const fmt = n => n.toFixed(2);
  const imgUrl = src => typeof src === 'string' && src.length < 2000 &&
    /^\/api\/artist-thumb\/(?:(?:generated|favorite|group|view)-)?image\?/.test(src) ? src : '';
  const copy = rows => rows.map(m => ({...m}));
  function uniqueRows(arr) {
    const rows = [], seen = new Set();
    if (Array.isArray(arr)) for (const raw of arr) {
      const name = clean(raw?.name);
      if (!valid(name) || seen.has(key(name))) continue;
      seen.add(key(name));
      rows.push({name, url:imgUrl(raw.url), w:weight(raw.w), lock:!!raw.lock});
    }
    return rows;
  }
  function fromText(text) {
    return uniqueRows(String(text).split(',').map(raw => {
      const match = raw.match(/^\s*(?:([+-]?(?:\d+(?:\.\d*)?|\.\d+))::\s*)?artist:\s*(.+?)\s*(?:::)?\s*$/i);
      if (!match || (match[1] && !raw.trim().endsWith('::'))) return null;
      return {name:match[2], w:match[1] ? Number(match[1]) : 1};
    }));
  }
  function promptOf(rows) {
    return rows.map(m => {
      const token = 'artist:' + m.name;
      return m.w === 1 ? token : String(m.w)+'::'+token+' ::';
    }).join(', ');
  }
  function button(action, label, cls='', title='', extra='') {
    return '<button type="button" data-act="'+action+'" class="'+cls+'" '+
      (title ? 'aria-label="'+esc(title)+'" ' : '')+extra+'>'+label+'</button>';
  }
  const option = (id,label,selected) => '<option value="'+esc(id)+'"'+(selected?' selected':'')+'>'+esc(label)+'</option>';
  const pic = m => '<span class="art" aria-hidden="true">'+esc(Array.from(m.name)[0].toUpperCase())+
    (m.url ? '<img alt="" draggable="false" decoding="async" data-src="'+esc(m.url)+'">' : '')+'</span>';
  function tool(action, icon, title, extra='', on=false) {
    return button(action,icon,'tool '+(on?'active':'ghost'),title,extra);
  }
  const disabled = flag => flag?'disabled':'';
  const eq = (a,b) => key(a.name) === key(b.name);
  const rand = a => a.splice(Math.floor(Math.random()*a.length),1)[0];
  const hidden = flag => flag?' hidden':'';
  const icons = {
    lock:'M6 10h12v10H6z M8 10V7a4 4 0 0 1 8 0v3 M12 14v2',
    open:'M6 10h12v10H6z M8 10V7a4 4 0 0 1 8 0 M12 14v2',
    zoom:'M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5',
    shuffle:'M3 6h3c5 0 7 12 12 12h3 M3 18h3q2 0 4-3 M14 9q2-3 4-3h3 M18 3l3 3-3 3 M18 15l3 3-3 3',
    dice:'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2 M8 8h.5 M12 12h.5 M16 16h.5'
  };
  const icon = name => '<svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="'+icons[name]+'"/></svg>';
  window.NaiaStudioArtists = function (api) {
    const read = api.read('artist', {}) || {};
    let mix=uniqueRows(read.mix), recent=uniqueRows(read.recent).slice(0,80);
    let saved=(Array.isArray(read.saved)?read.saved:[]).filter(s=>s?.name && typeof s.name==='string')
      .map(s=>({name:s.name,rows:uniqueRows(s.rows)})).filter(s=>s.rows.length);
    let dense=!!read.dense, mode=typeof read.mode==='string'?read.mode:null;
    let minW=read.minW??0.6, maxW=read.maxW??1.35;
    if (![minW,maxW].every(x=>Number.isFinite(x)&&x>=0.05&&x<=2) || minW>maxW) {
      minW=.6;maxW=1.35;
    }
    let root=null, abort, watcher, typedTimer, retryTimer, holdTimer, heldButton, search='';
    let page=0,pages=1,total=0,items=[],filter='all',view='browse',wide=false,editing=false;
    let state=null, busy='', failure='', favorites=new Set(), compared=[0,1], undo=[];
    let focus=null, mutating=false, shuffling=false, stateId=0, listId=0, shuffleId=0, zoomed=null;
    let queued=new Set(), activeImgs=new Set(), fetching={}, rangeStart=false;
    const $=s=>root.querySelector(s);
    const all=s=>[...root.querySelectorAll(s)];
    const store=()=>api.write('artist',{mix,recent,saved,mode,dense,minW,maxW});
    const checkpoint=()=>{undo.push(copy(mix));if(undo.length>20)undo.shift()};
    const touch=m=>{recent=[{name:m.name,url:m.url},...recent.filter(v=>!eq(v,m))].slice(0,80)};
    const prompt=()=>promptOf(mix);
    const summary=()=>mix.length?'작가 '+mix.length+'명 · '+mix.slice(0,2).map(x=>x.name).join(', ')+(mix.length>2?' 외':''):'선택한 작가 없음';

    // Keep only this page in the DOM, and allow at most three concurrent decodes.
    function pump() {
      for (const img of queued) {
        if (activeImgs.size>=3) break;
        queued.delete(img);
        if (root?.contains(img) && !img.hasAttribute('src')) {
          activeImgs.add(img); img.src=img.dataset.src;
        }
      }
    }
    function resolveImage(e) {
      const img=e.target;
      if(!activeImgs.delete(img))return;
      if(e.type==='error')img.hidden=true;
      pump();
    }
    function observe() {
      for(const set of [queued,activeImgs]) for(const img of set) {
        if(!root.contains(img)){set.delete(img);img.removeAttribute('src')}
      }
      watcher?.disconnect();
      for(const img of all('img[data-src]:not([src])')){
        if(watcher)watcher.observe(img);else queued.add(img);
      }
      pump();
    }
    function stop(channel) {
      fetching[channel]?.abort();delete fetching[channel];
    }
    async function request(channel,path,body) {
      stop(channel);
      const c=fetching[channel]=new AbortController();
      const timer=setTimeout(()=>c.abort(),45000);
      try {
        const opts={cache:'no-store',signal:c.signal};
        if(body)Object.assign(opts,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
        const res=await fetch('/api/artist-thumb/'+path,opts);
        const data=await res.json();
        if(!res.ok || !data || data.error)throw Error(data?.error||'HTTP '+res.status);
        return data;
      } finally {
        clearTimeout(timer);
        if(fetching[channel]===c)delete fetching[channel];
      }
    }
    function modes(){return (state?.modes||[]).filter(x=>x && (x.exists??x.available))}
    function filters(){
      const base=[['all','전체 작가'],['favorites','즐겨찾기'],['recent','최근 사용']];
      for(const f of state?.filters||[])if(f.key && !f.separator && !base.some(pair=>pair[0]===f.key))base.push([f.key,f.name||f.key]);
      return base;
    }
    function gotState(data){
      state=data;
      favorites=new Set((state.favorites||[]).filter(n=>typeof n==='string').map(key));
    }
    async function initState(){
      const id=++stateId;
      ++listId;cancelRandom();stop('list');clearTimeout(retryTimer);
      busy='작가 목록 확인 중…';failure='';renderGallery();
      try{
        const next=await request('state','state');
        if(id!==stateId)return;
        gotState(next);
        const installed=modes();
        if(mode===null || (mode && !installed.some(m=>m.key===mode))){
          const hostMode=document.getElementById('artistThumbMode')?.value;
          mode=(installed.find(m=>m.key===hostMode)||installed.find(m=>!m.virtual)||installed[0])?.key || '';
        }
        if(!filters().some(([k])=>k===filter))filter='all';
        renderTools();renderSidebar();load(page);
      } catch(error){
        if(id!==stateId)return;
        busy='';failure='NAIA 작가 목록을 불러오지 못했어요.';renderGallery();
      }
    }
    function queryText(){return clean(search)}
    async function listing(at,random=false){
      const perPage=dense?24:12,channel=random?'random':'list';
      if(filter==='recent'){
        const entries=recent.filter(m=>key(m.name).includes(key(queryText())));
        const total_pages=Math.max(1,Math.ceil(entries.length/perPage));
        const current=Math.min(at,total_pages-1);
        const slice=random?entries:entries.slice(current*perPage,(current+1)*perPage);
        const data=slice.length?await request(channel,'describe',{mode,artists:slice.map(m=>m.name)}):{items:[]};
        return {...data,total:entries.length,total_pages,page:current};
      }
      const params=new URLSearchParams({mode:mode||'',filter,query:queryText(),page:String(at),
        per_page:String(random?Math.min(96,Math.max(16,mix.length*2+2)):perPage),random_sample:random?'1':'0'});
      return request(channel,'list?'+params);
    }
    const readItems=data=>uniqueRows((data.items||[]).filter(i=>i&&(!i.banned||filter==='banned'))
      .map(i=>({name:i.artist,url:i.image_url})));
    function cancelRandom(){++shuffleId;stop('random');shuffling=false}
    async function load(at,attempt=0) {
      const id=++listId;
      clearTimeout(retryTimer);clearTimeout(typedTimer);
      cancelRandom();renderControls();
      if(!state)return;
      busy=attempt?'썸네일 색인 준비 중…':'불러오는 중…';
      failure='';items=[];renderGallery();page=Math.max(0,at);
      try{
        const data=await listing(page);
        if(id!==listId)return;
        items=readItems(data);
        total=Number(data.total)||0;
        page=Number(data.page)||0;
        pages=Math.max(1,Number(data.total_pages)||1);
        busy='';renderGallery();$('.gallery').scrollTop=0;
      }catch(e){
        if(id!==listId)return;
        if(String(e.message).includes('NAIA_INDEX_PREPARING')&&attempt<90) {
          busy='썸네일 색인 준비 중…';renderGallery();
          retryTimer=setTimeout(()=>load(page,attempt+1),Math.min(5000,1600+attempt*500));
          return;
        }
        busy='';failure='목록을 불러오지 못했어요. 팩을 다시 선택하거나 새로고침해 주세요.';renderGallery();
      }
    }
    async function changeFav(m){
      if(mutating||!m)return;
      const generation=stateId;mutating=true;
      try {
        const data=await request('fav','favorite',{artist:m.name,favorite:!favorites.has(key(m.name)),mode:mode||''});
        if(generation!==stateId)return;
        gotState(data);renderSidebar();
        if(zoomed)zoom(zoomed);
        if(filter==='favorites')load(page);else updateTiles();
      }catch(e){if(generation===stateId)api.toast('즐겨찾기를 저장하지 못했어요.')}
      finally{if(generation===stateId)mutating=false}
    }
    async function shuffle() {
      if(shuffling||!state||filter==='banned')return;
      const token=++shuffleId;
      shuffling=true;renderControls();
      try{
        const data=await listing(0,true);
        if(token!==shuffleId)return;
        const pool=readItems(data).filter(m=>!mix.some(v=>eq(m,v)));
        if(!pool.length){api.toast('다른 작가가 없어요. 검색 조건을 바꿔 보세요.');return}
        checkpoint();
        if(!mix.length)while(pool.length&&mix.length<3)mix.push(rand(pool));
        else mix=mix.map(m=>!m.lock&&pool.length?{...rand(pool),w:m.w}:m);
        mix.forEach(touch);commit();
      }catch(e){if(token===shuffleId)api.toast('작가 목록이 준비되면 다시 시도해 주세요.')}
      finally{if(token===shuffleId){shuffling=false;renderControls()}}
    }
    function randomWeights(){
      checkpoint();
      const choices=[];
      for(let i=Math.round(minW*20);i<=Math.round(maxW*20);i++)choices.push(i/20);
      for(const m of mix)if(!m.lock)m.w=rand(choices.filter(x=>x!==m.w))??m.w;
      commit();
    }
    function commit(){
      cancelRandom();store();renderEditor();renderSidebar();updateTiles();observe();
    }
    function toggle(m) {
      if(!m)return;
      const pos=mix.findIndex(v=>eq(m,v));
      if(mix[pos]?.lock){api.toast('잠금을 먼저 풀어 주세요.');return}
      checkpoint();
      if(pos===-1){mix.push({...m,w:1,lock:false});touch(m)}
      else mix.splice(pos,1);
      commit();
    }
    function renderSidebar(){
      $('.filters').innerHTML='<div class="muted">라이브러리</div>'+filters().map(([k,n],i)=>
        button('filter:'+i,esc(n),'','','aria-pressed="'+(filter===k&&view==='browse')+'"')).join('')+
        '<hr><div class="muted">내 조합</div>'+saved.slice(0,5).map((s,i)=>button('load:'+i,esc(s.name))).join('')+
        button('shelf','조합 보관함 ('+saved.length+')','ghost')+'<hr>'+button('import','프롬프트에서 가져오기','ghost');
    }
    // NAIA's global custom select puts its menu on body, underneath a modal
    // dialog. Keep the actual pack choices in this panel's touch layer.
    function choosePack(){
      const rows=modes();
      const group=(title,items)=>!items.length?'':'<div class="packSection">'+title+'</div>'+
        items.map(m=>button('pack',esc(m.label||m.key),'packRow','',
          'data-pack="'+esc(m.key)+'" aria-pressed="'+(mode===m.key)+'"')).join('');
      const v5=rows.filter(m=>m.key.startsWith('NAID5'));
      open('썸네일 팩 선택',
        group('V5 · 통합 보기',v5.filter(m=>m.virtual))+
        group('V5 · 개별 팩',v5.filter(m=>!m.virtual))+
        group('다른 모델',rows.filter(m=>!m.key.startsWith('NAID5')))+
        group('이름으로 찾기',[{key:'',label:'전체 이름 · 팩 없음'}])+
        '<div class="muted">설치한 팩만 표시돼요. 다운로드와 업데이트는 원본 Artists에서 할 수 있어요.</div>');
      $('.popup').scrollTop=0;
    }
    function renderTools(){
      const selected=modes().find(m=>m.key===mode);
      const name=selected?.label||selected?.key||(state?'전체 이름 · 팩 없음':'썸네일 팩 확인 중…');
      const picker=$('[data-act=packs]');
      picker.querySelector('span').textContent=name;
      picker.setAttribute('aria-label','썸네일 팩 선택: '+name);
      picker.disabled=!state;
      $('[data-idx=filter]').innerHTML=filters().map(([k,n])=>option(k,n,k===filter)).join('');
      $('.menu').innerHTML=[['browse','작가 탐색'],['shelf','조합 보관함'],['compare','화풍 비교']]
        .map(([id,name])=>button(id,name,view===id?'active':'','','aria-pressed="'+(view===id)+'"')).join('');
      $('.settings').hidden=view!=='browse';
      $('[data-act="dense"]').textContent=dense?'크게':'작게';
      $('[data-act="wide"]').textContent=wide?'축소':'확대';
    }
    function tile(m,i){
      const picked=mix.some(x=>eq(x,m)), heart=favorites.has(key(m.name));
      return '<div class="tile'+(picked?' picked':'')+'" data-pos="'+i+'">'+
        button('pick',pic(m)+'<span class="caption">'+esc(m.name)+'</span><span class="mark"'+hidden(!picked)+'>✓</span>',
          'card',m.name+' 선택','aria-pressed="'+picked+'"')+
        button('favorite','<span class="'+(heart?'marked':'')+'">'+(heart?'♥':'♡')+'</span>','float',m.name+' 즐겨찾기','aria-pressed="'+heart+'"')+
        button('zoom',icon('zoom'),'float bottom',m.name+' 확대')+'</div>';
    }
    function updateTiles(){
      all('.tile').forEach(t=>{
        const m=items[+t.dataset.pos];if(!m)return;
        const selected=mix.some(x=>eq(x,m)),heart=favorites.has(key(m.name));
        t.classList.toggle('picked',selected);t.querySelector('.mark').hidden=!selected;
        t.querySelector('.card').setAttribute('aria-pressed',selected);
        const f=t.querySelector('[data-act=favorite]');f.setAttribute('aria-pressed',heart);
        f.firstChild.classList.toggle('marked',heart);f.firstChild.textContent=heart?'♥':'♡';
      });
    }
    function shelf(){
      if(!saved.length)return '<div class="stub">아직 저장한 조합이 없어요.</div>';
      return '<div class="shelf">'+saved.map((s,i)=>'<div class="stack">'+pic(s.rows[0])+'<strong>'+esc(s.name)+'</strong>'+
        '<div class="line">'+button('load:'+i,'불러오기','grow')+tool('delete:'+i,'×','조합 삭제: '+s.name)+'</div></div>').join('')+'</div>';
    }
    function compare(){
      if(saved.length<2)return '<div class="stub">비교하려면 작가 조합 두 개를 저장해 주세요.</div>';
      return '<div class="muted">각 조합의 첫 작가 썸네일로 비교합니다.</div><div class="shelf compare">'+
        compared.map((ix,k)=>{
          const s=saved[ix];
          return '<div><select data-native-select aria-label="비교할 조합 '+(k+1)+'" data-idx="compare'+k+'">'+
            saved.map((v,j)=>option(j,v.name,j===ix)).join('')+'</select>'+pic(s.rows[0])+
            '<div class="code">'+esc(promptOf(s.rows))+'</div>'+button('load:'+ix,'이 조합 사용','full')+'</div>';
        }).join('')+'</div>';
    }
    function renderGallery(){
      let html;
      const empty=(msg,retry)=>'<div class="stub" role="status">'+esc(msg)+(retry?button('refresh','다시 불러오기'):'')+'</div>';
      if(view==='shelf')html=shelf();
      else if(view==='compare')html=compare();
      else if(busy||failure)html=empty(busy||failure,!!failure);
      else if(!items.length)html=empty('표시할 작가가 없어요. 다른 분류나 검색어를 선택해 주세요.',false);
      else html='<div class="line wrap"><strong class="grow">'+esc(filters().find(x=>x[0]===filter)?.[1]||'검색 결과')+
        ' · '+total.toLocaleString()+'명</strong><span class="muted">'+(page+1)+' / '+pages.toLocaleString()+'</span></div>'+
        (!mode?'<div class="muted">기본 썸네일은 원본 아티스트 탭에서 팩을 받은 뒤 선택하세요.</div>':'')+
        '<div class="grid'+(dense?' dense':'')+'">'+items.map(tile).join('')+'</div>'+
        (pages>1?'<div class="line pager">'+button('prev','〈','', '이전 페이지',disabled(!page))+
          '<input name="page" type="number" aria-label="페이지" min="1" max="'+pages+'" value="'+(page+1)+'">'+
          button('goto','이동')+button('next','〉','','다음 페이지',disabled(page+1>=pages))+'</div>':'');
      $('.results').innerHTML=html;observe();
    }

    function editorRow(m,i){
      return '<div class="mixrow" data-pos="'+i+'">'+button('detail',pic(m),'portrait',m.name+' 보기')+
        button('number',esc(m.name),'name',m.name+' 가중치 및 순서')+
        tool('lock',icon(m.lock?'lock':'open'),m.name+' 고정','aria-pressed="'+m.lock+'"',m.lock)+
        tool('remove','×',m.name+' 빼기')+'<div class="line">'+
        '<input class="grow" type="range" aria-label="'+esc(m.name)+' 가중치" min="'+Math.min(0,m.w)+'" max="'+Math.max(2,m.w)+'" step=".01" value="'+m.w+'">'+
        button('number',fmt(m.w),'value',m.name+' 가중치 숫자로 편집')+'</div></div>';
    }
    function renderControls(){
      const free=mix.some(m=>!m.lock);
      $('.randomArea').innerHTML='<div class="actions">'+button('shuffle',shuffling?'섞는 중…':icon('shuffle')+'작가 랜덤','','',disabled(!state||filter==='banned'||shuffling||mix.length&&!free))+
        button('weights',icon('dice')+'가중치 랜덤','','',disabled(!free))+'</div>'+
        '<div class="line"><span class="grow muted">잠근 작가는 랜덤에서 유지</span>'+button('bounds',fmt(minW)+' ~ '+fmt(maxW),'ghost muted','가중치 랜덤 범위')+'</div>';
    }
    function renderEditor(){
      $('.edit').innerHTML='<div class="line"><span class="phone">'+tool('back','←','탐색으로 돌아가기')+'</span>'+
        '<span class="heading">작가 믹스</span><span class="count">'+mix.length+'</span><span class="grow"></span>'+
        tool('undo','↶','되돌리기',disabled(!undo.length))+tool('import','⇥','현재 프롬프트에서 작가 가져오기')+'</div>'+
        (mix.length?mix.map(editorRow).join(''):'<div class="stub muted">그림을 누르면 작가가 추가돼요.'+
          button('import','프롬프트에서 가져오기')+'</div>')+
        '<div class="randomArea"></div><div class="preview"><div class="muted">작가 프롬프트</div><span class="code" aria-live="polite">'+esc(prompt()||'—')+'</span></div>'+
        '<div class="stack">'+button('save','조합 저장','','',disabled(!mix.length))+button('apply','프롬프트에 적용','main','',disabled(!mix.length))+'</div>';
      $('.tray').innerHTML='<strong class="grow">작가 믹스 '+mix.length+'명</strong>'+button('edit','믹스 편집','main');
      renderControls();
    }
    function open(title,body){
      if($('.layer').hidden)focus=document.activeElement;
      $('.popup').innerHTML='<div class="line"><strong class="heading grow">'+esc(title)+'</strong>'+tool('close','×','닫기')+'</div>'+body;
      $('.popup').setAttribute('aria-label',title);$('.layer').hidden=false;$('.shell').inert=true;
      $('.popup').querySelector('input, button')?.focus({preventScroll:true});observe();
    }
    function close(){
      $('.layer').hidden=true;$('.popup').replaceChildren();$('.shell').inert=false;zoomed=null;
      if(focus?.isConnected)focus.focus({preventScroll:true});focus=null;observe();
    }
    function zoom(m){
      if(!m)return;
      zoomed=m;
      open(m.name,pic(m)+'<div class="line">'+button('zoomFav',favorites.has(key(m.name))?'♥ 즐겨찾기 해제':'♡ 즐겨찾기','grow')+
        button('zoomPick',mix.some(x=>eq(m,x))?'믹스에서 빼기':'작가 담기','main grow')+'</div>');
    }
    function number(i){
      const m=mix[i];
      open(m.name,'<label class="stack">가중치 (-10 ~ 10)<input name="weight" type="number" step=".01" min="-10" max="10" value="'+fmt(m.w)+'"></label>'+
        '<div class="line">'+button('up:'+i,'위로','grow','',disabled(!i))+button('down:'+i,'아래로','grow','',disabled(i+1===mix.length))+'</div>'+
        button('numberOk:'+i,'적용','main'));
    }
    function input(name){return $('input[name="'+name+'"]')}
    function changeView(next){
      view=next;editing=false;setLayout();renderSidebar();renderTools();renderGallery();$('.gallery').scrollTop=0;
    }
    function setLayout(){
      $('.shell').classList.toggle('focus',wide);
      $('.shell').classList.toggle('editing',editing);
    }
    function applyFilter(value) {
      filter=value;page=0;changeView('browse');load(0);
    }
    function act(b){
      const [name,arg]=b.dataset.act.split(':'),pos=Number(b.closest('[data-pos]')?.dataset.pos??arg);
      const i=pos,m=mix[i];
      switch(name){
        case 'close':close();return;
        case 'edit':case 'back':editing=name==='edit';setLayout();return;
        case 'wide':wide=!wide;setLayout();renderTools();return;
        case 'browse':case 'shelf':case 'compare':changeView(name);return;
        case 'refresh':mutating=false;initState();return;
        case 'packs':choosePack();return;
        case 'pack':{
          const key=b.dataset.pack;
          if(key&&!modes().some(m=>m.key===key)){close();initState();return}
          close();
          if(mode===key)return;
          mode=key;store();renderTools();load(0);return
        }
        case 'dense':{const offset=page*(dense?24:12);dense=!dense;store();renderTools();load(Math.floor(offset/(dense?24:12)));return}
        case 'filter':applyFilter(filters()[i][0]);return;
        case 'prev':case 'next':load(page+(name==='next'?1:-1));return;
        case 'goto':if(input('page').value&&input('page').reportValidity())load(+input('page').value-1);return;
        case 'favorite':changeFav(items[i]);return;
        case 'pick':toggle(items[i]);return;
        case 'zoom':zoom(items[i]);return;
        case 'detail':zoom(m);return;
        case 'zoomFav':changeFav(zoomed);return;
        case 'zoomPick':{const target=zoomed;close();toggle(target);return}
        case 'lock':checkpoint();m.lock=!m.lock;break;
        case 'remove':toggle(m);return;
        case 'number':number(i);return;
        case 'up':case 'down':case 'numberOk':{
          const el=input('weight');
          if(!el.value||!el.reportValidity())return;
          checkpoint();m.w=Number(el.value);
          if(name==='numberOk'){close();break}
          const target=i+(name==='up'?-1:1);
          mix.splice(i,1);mix.splice(target,0,m);commit();number(target);return
        }
        case 'undo':if(undo.length)mix=undo.pop();break;
        case 'shuffle':shuffle();return;
        case 'weights':randomWeights();return;
        case 'bounds':open('가중치 랜덤 범위','<label class="stack">최소<input name="lo" type="number" min=".05" max="2" step=".05" value="'+fmt(minW)+'"></label>'+
          '<label class="stack">최대<input name="hi" type="number" min=".05" max="2" step=".05" value="'+fmt(maxW)+'"></label>'+button('boundsOk','저장','main'));return;
        case 'boundsOk':{
          const a=input('lo'),z=input('hi');
          if(!a.value||!z.value||!a.reportValidity()||!z.reportValidity()||+a.value>+z.value){api.toast('최소와 최대를 확인해 주세요.');return}
          minW=+a.value;maxW=+z.value;close();break
        }
        case 'save':open('작가 조합 저장','<label class="stack">조합 이름<input name="preset" maxlength="48" autocomplete="off"></label>'+
          '<div class="muted">첫 작가의 그림이 대표 이미지로 표시됩니다.</div>'+button('saveOk','저장','main'));return;
        case 'saveOk':{
          const title=input('preset').value.trim();
          if(!title||saved.some(s=>s.name===title)){api.toast('새 조합 이름을 입력해 주세요.');return}
          saved.unshift({name:title,rows:copy(mix)});compared=[0,1];close();changeView('shelf');break
        }
        case 'delete':open('조합 삭제','<strong>'+esc(saved[i].name)+'</strong>'+button('deleteOk:'+i,'삭제','main'));return;
        case 'deleteOk':saved.splice(i,1);compared=[0,1];close();renderGallery();break;
        case 'load':checkpoint();mix=copy(saved[i].rows);mix.forEach(touch);editing=wide||root.clientWidth<=680;setLayout();break;
        case 'import':{
          const rows=fromText(api.prompt());
          if(!rows.length){api.toast('현재 메인 프롬프트에 artist: 태그가 없어요.');return}
          open('작가 가져오기','<div class="code">'+esc(promptOf(rows))+'</div>'+button('importOk','기존 믹스에 추가','main'));return
        }
        case 'importOk':{
          const rows=fromText(api.prompt()).filter(x=>!mix.some(y=>eq(x,y)));
          close();
          if(!rows.length){api.toast('새로 추가할 작가가 없어요.');return}
          checkpoint();
          rows.forEach(x=>{x.url=[...items,...recent].find(y=>eq(x,y))?.url||'';mix.push(x);touch(x)});break
        }
        case 'apply':mix.forEach(touch);store();api.apply('artist',prompt());return;
        default:return;
      }
      commit();
    }
    function mount(el){
      unmount();
      abort=new AbortController();root=document.createElement('div');root.className='ns-art';
      root.innerHTML='<style>'+styles+'</style><div class="shell"><aside class="filters" aria-label="작가 라이브러리"></aside>'+
        '<section class="gallery" aria-label="작가 탐색"><div class="menu"></div><div class="settings">'+
        '<div class="top"><input type="search" aria-label="작가 이름 검색" placeholder="작가 이름 검색" maxlength="180" autocomplete="off">'+
        button('dense','작게')+button('wide','확대','widen','갤러리 크기 전환')+'</div>'+
        '<div class="top">'+button('packs','<span></span>','packPicker','썸네일 팩 선택','aria-haspopup="dialog"')+
        '<select data-native-select data-idx="filter" class="smallOnly" aria-label="작가 분류"></select>'+tool('refresh','↻','썸네일 팩 새로고침')+'</div></div>'+
        '<div class="results"></div></section><aside class="edit" aria-label="작가 믹스"></aside><div class="line tray phone"></div></div>'+
        '<div class="layer" hidden><div class="popup" role="dialog" aria-modal="true"></div></div>';
      el.replaceChildren(root);$('input[type=search]').value=search;
      const on=(type,fn,capture=false)=>root.addEventListener(type,fn,{signal:abort.signal,capture});
      on('load',resolveImage,true);on('error',resolveImage,true);
      if(window.IntersectionObserver)watcher=new IntersectionObserver((entries,source)=>{
        if(source!==watcher)return;
        for(const {isIntersecting,target} of entries){
          if(isIntersecting)queued.add(target);else queued.delete(target);
        }
        pump();
      },{rootMargin:'120px'});
      on('click',e=>{
        if(e.target===$('.layer')){close();return}
        const b=e.target.closest('button[data-act]');
        if(!b||b.disabled)return;if(heldButton===b){heldButton=null;return}act(b);
      });
      on('keydown',e=>{
        if(e.key==='Escape'&&!$('.layer').hidden){e.stopPropagation();e.preventDefault();close()}
        if(e.key==='Enter'&&!e.isComposing&&e.target.matches('input')){
          const b=e.target.name==='page'?$('[data-act=goto]'):e.target.closest('.popup')?.querySelector('.main');
          if(b){e.preventDefault();act(b)}
        }
      });
      on('input',e=>{
        const field=e.target;
        if(field.type==='search'){
          search=field.value;clearTimeout(typedTimer);cancelRandom();++listId;stop('list');clearTimeout(retryTimer);
          if(!e.isComposing)typedTimer=setTimeout(()=>load(0),250);
        }else if(field.type==='range'){
          if(!rangeStart){checkpoint();rangeStart=true;cancelRandom();renderControls()}
          const x=mix[+field.closest('[data-pos]').dataset.pos];x.w=Number(field.value);
          field.nextElementSibling.textContent=fmt(x.w);$('.preview .code').textContent=prompt();$('[data-act=undo]').disabled=false;
        }
      });
      on('compositionend',e=>{
        if(e.target.type==='search'){search=e.target.value;clearTimeout(typedTimer);typedTimer=setTimeout(()=>load(0),250)}
      });
      on('change',e=>{
        const field=e.target, idx=field.dataset.idx;
        if(field.type==='range'){rangeStart=false;store()}
        else if(idx==='filter')applyFilter(field.value);
        else if(idx?.startsWith('compare')){
          const k=+idx.slice(-1),other=1-k;
          if(compared[other]===+field.value)compared[other]=compared[k];
          compared[k]=+field.value;renderGallery();
        }
      });
      let start;
      const release=()=>{clearTimeout(holdTimer);start=null};
      on('pointerdown',e=>{
        heldButton=null;release();
        const b=e.target.closest('[data-act=pick]');if(!b)return;
        const target=items[+b.closest('[data-pos]').dataset.pos];
        start=[e.clientX,e.clientY];
        holdTimer=setTimeout(()=>{if(root.contains(b)){heldButton=b;zoom(target)}},510);
      });
      on('pointermove',e=>{if(start&&Math.hypot(e.clientX-start[0],e.clientY-start[1])>10)release()});
      for(const type of ['pointerup','pointercancel','pointerleave'])on(type,release);
      on('contextmenu',e=>{if(e.target.closest('.card'))e.preventDefault()});
      setLayout();renderSidebar();renderTools();renderEditor();initState();
    }
    function unmount(){
      if(!root)return;
      if(rangeStart)store();
      ++stateId;++listId;cancelRandom();abort.abort();
      for(const channel of Object.keys(fetching))stop(channel);
      clearTimeout(typedTimer);clearTimeout(holdTimer);clearTimeout(retryTimer);
      watcher?.disconnect();watcher=null;queued.clear();activeImgs.clear();
      for(const image of all('img'))image.removeAttribute('src');
      root.remove();root=null;state=null;items=[];zoomed=focus=heldButton=null;editing=mutating=rangeStart=false;
    }
    return {mount,unmount,prompt,summary};
  };
})();
