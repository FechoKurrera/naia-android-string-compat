import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {test} from 'node:test';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const original = fs.readFileSync(process.argv[3] || new URL('./fixtures/NAIA2.0-v2.0.48-tagAssist.mjs', import.meta.url), 'utf8');
const patched = process.argv[2] ? fs.readFileSync(process.argv[2], 'utf8') : execFileSync('python', ['-c',
  "from pathlib import Path; from naia_autocomplete import patch_asset; print(patch_asset('features/tagAssist.mjs', Path('tests/fixtures/NAIA2.0-v2.0.48-tagAssist.mjs').read_text()), end='')"],
  {cwd: fileURLToPath(new URL('../', import.meta.url)), encoding: 'utf8'});

function fixture(source = patched) {
  let document, now = 1000, serial = 0, updates = 0;
  const timers = new Map(), frames = [], sent = [];
  class Element {
    constructor(tag = 'div') {
      this.tagName = tag.toUpperCase(); this.events = new Map(); this.children = []; this.parentNode = null;
      this.value = ''; this.selectionStart = this.selectionEnd = 0; this.dataset = {}; this.attributes = {};
      this.scrollTop = this.scrollLeft = 0; this.style = {removeProperty() {}, setProperty() {}};
      const classes = new Set();
      this.classList = {add: (...names) => names.forEach(n => classes.add(n)), remove: (...names) => names.forEach(n => classes.delete(n)),
        contains: n => classes.has(n), toggle(n, on) { on ? classes.add(n) : classes.delete(n); }};
    }
    get isConnected() { return document.contains(this); }
    appendChild(el) { el.remove(); el.parentNode = this; this.children.push(el); return el; }
    remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(c => c !== this); this.parentNode = null; }
    contains(el) { return el === this || this.children.some(c => c.contains(el)); }
    setAttribute(k, v) { this.attributes[k] = v; }
    hasAttribute(k) { return k in this.attributes; }
    getAttribute(k) { return this.attributes[k] ?? null; }
    closest(selector) { if (selector.includes('.tag-ac-item') && this.classList.contains('tag-ac-item')) return this; return null; }
    getBoundingClientRect() { return {left: 20, right: 280, top: 100, bottom: 145, width: this.tagName === 'TEXTAREA' ? 0 : 260, height: 45}; }
    setSelectionRange(a, b) { this.selectionStart = a; this.selectionEnd = b; }
    addEventListener(type, fn, options) { const list = this.events.get(type) || []; list.push({fn, capture: options === true || !!options?.capture}); this.events.set(type, list); }
    removeEventListener(type, fn) { this.events.set(type, (this.events.get(type) || []).filter(e => e.fn !== fn)); }
    dispatch(type, fields = {}) {
      const event = {type, target: this, defaultPrevented: false, pointerId: 1, pointerType: 'touch', isPrimary: true,
        clientX: 60, clientY: 120, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, ...fields};
      const chain = []; for (let el = this; el; el = el.parentNode) chain.push(el);
      for (const el of [...chain].reverse()) for (const entry of el.events.get(type) || []) if (entry.capture) entry.fn(event);
      for (const el of chain) for (const entry of el.events.get(type) || []) if (!entry.capture) entry.fn(event);
      return event;
    }
    focus() { if (document.activeElement === this) return; document.activeElement?.blur(); document.activeElement = this; this.dispatch('focus'); }
    blur() { if (document.activeElement !== this) return; document.activeElement = document.body; this.dispatch('blur'); if (this.onNativeBlur) this.onNativeBlur(); }
    set innerHTML(value) {
      for (const el of this.children) el.parentNode = null;
      this.children = [];
      for (const match of value.matchAll(/<div class="(tag-ac-item[^"]*)" data-idx="(\d+)"/g)) {
        const row = new Element(); row.classList.add(...match[1].split(' ')); row.dataset.idx = match[2]; this.appendChild(row);
      }
    }
    querySelectorAll(selector) { return this.children.filter(c => selector === '.tag-ac-item' && c.classList.contains('tag-ac-item')); }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  }
  document = new Element('document'); document.documentElement = new Element('html'); document.body = new Element('body');
  document.appendChild(document.documentElement); document.documentElement.appendChild(document.body); document.activeElement = document.body;
  document.createElement = tag => new Element(tag); document.getElementById = () => null;
  const window = new Element('window');
  Object.assign(window, {innerWidth: 900, innerHeight: 700, navigator: {maxTouchPoints: 5}, matchMedia: () => ({matches: true}),
    setTimeout(fn, delay = 0) { const id = ++serial; timers.set(id, {fn, at: now + delay}); return id; },
    clearTimeout(id) { timers.delete(id); }, requestAnimationFrame(fn) { frames.push(fn); }, getComputedStyle: () => ({})});
  class Clock extends Date { static now() { return now; } }
  const context = {window, document, console, Date: Clock, Set, Map, WeakMap,
    PALETTES: {}, SLIDERS: {}, applyRecommendation() {}, promptTagList: () => [], promptTagSet: () => new Set(), recommendRowsHtml: () => ''};
  // Only unrelated imported rendering/data dependencies are stubbed. All actual
  // autocomplete, IME, token replacement, and listener code executes unchanged.
  const executable = source.replace(/^import .*;\n/gm, '').replace(/^export /gm, '') + '\nthis.createController = createTagAssistController;';
  vm.runInNewContext(executable, context);
  const prompt = new Element('textarea'), negative = new Element('textarea'), tooltip = new Element();
  document.body.appendChild(prompt); document.body.appendChild(negative); document.body.appendChild(tooltip); prompt.focus();
  const controller = context.createController({document, window, navigator: window.navigator, tooltip, promptEdit: prompt, negEdit: negative,
    WebSocket: {OPEN: 1}, getWs: () => ({readyState: 1, send: message => sent.push(JSON.parse(message))}), getMode: () => 'NAI',
    getChunkPanelControl: () => null, getChunkAnchor: () => null, onPromptEdit() { updates++; }, fireModuleOninput() { updates++; },
    escHtml: value => String(value ?? ''), fmtCount: n => String(n), catStyle: () => '', showToast() {}});
  controller.bindDefaultTextareas();
  function advance(ms = 0) {
    const end = now + ms; let count = 0;
    while (true) {
      const due = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
      if (!due) break; assert.ok(++count < 500, 'timer loop'); now = due[1].at; timers.delete(due[0]); due[1].fn();
    }
    now = end;
  }
  function text(value, caret = value.length, target = prompt) { target.value = value; target.setSelectionRange(caret, caret); }
  function type(value, caret) { text(value, caret); prompt.dispatch('input', {isComposing: false}); }
  function results(query = 'sm', tags = ['smile', 'smirk']) { controller.onAutocompleteResult({query, results: tags.map(tag => ({tag, cat: 'general', count: 2}))}); assert.equal(tooltip.children.length, tags.length); return tooltip.children; }
  function compose(base = '', data = 'sm') {
    text(base); prompt.dispatch('compositionstart'); text(base + data); prompt.dispatch('compositionupdate', {data});
  }
  function endComposition(value, data = value) { text(value); prompt.dispatch('compositionend', {data}); }
  return {document, window, prompt, negative, tooltip, controller, advance, text, type, results, compose, endComposition, sent,
    frames() { frames.splice(0).forEach(fn => fn()); }, updates: () => updates};
}

test('original controller reproduces visible candidates refused during composition', () => {
  const f = fixture(original); f.compose(); const [row] = f.results(); row.dispatch('mousedown');
  assert.equal(f.prompt.value, 'sm'); assert.equal(f.updates(), 0);
});

test('touch inserts once; compatibility mouse cannot insert a second candidate', () => {
  const f = fixture(); f.type('sm'); const [row] = f.results();
  assert.equal(row.dispatch('pointerdown').defaultPrevented, false); row.dispatch('pointerup');
  assert.equal(f.prompt.value, 'smile'); assert.equal(f.updates(), 1);
  row.dispatch('mousedown', {sourceCapabilities: {firesTouchEvents: true}}); row.dispatch('click');
  assert.equal(f.updates(), 1); assert.equal(f.document.activeElement, f.prompt);
});

test('real mouse, ArrowDown, Enter/Tab, Escape and Ctrl+Enter retain behavior', () => {
  for (const action of ['mouse', 'Enter', 'Tab']) {
    const f = fixture(); f.type('sm'); const [row] = f.results();
    if (action === 'mouse') { row.dispatch('pointerdown', {pointerType: 'mouse'}); row.dispatch('mousedown'); }
    else { f.prompt.dispatch('keydown', {key: 'ArrowDown'}); f.prompt.dispatch('keydown', {key: action}); }
    assert.equal(f.prompt.value, action === 'mouse' ? 'smile' : 'smirk'); assert.equal(f.updates(), 1);
  }
  for (const fields of [{key: 'Escape'}, {key: 'Enter', ctrlKey: true}]) {
    const f = fixture(); f.type('sm'); f.results(); const e = f.prompt.dispatch('keydown', fields);
    assert.equal(f.prompt.value, 'sm'); assert.equal(f.tooltip.classList.contains('open'), false);
    if (fields.ctrlKey) assert.equal(e.defaultPrevented, false);
  }
});

test('active IME waits for real compositionend and reads final native input', () => {
  const f = fixture(); f.compose('sky, ', '스마'); const [row] = f.results('스마');
  row.dispatch('pointerdown'); row.dispatch('pointerup'); f.advance(250);
  assert.equal(f.updates(), 0); assert.equal(f.tooltip.classList.contains('open'), true);
  f.endComposition('sky, 스마일', '스마일');
  f.text('sky, 스마일'); f.prompt.dispatch('input', {isComposing: false}); f.advance();
  assert.equal(f.prompt.value, 'sky, smile'); assert.equal(f.updates(), 1);
  f.frames(); f.advance(100); assert.equal(f.tooltip.classList.contains('open'), false);
});

test('composition ending during pointerdown survives row rerender and delayed release', () => {
  const f = fixture(); f.compose(); const [row] = f.results(); row.dispatch('pointerdown');
  f.prompt.blur(); f.endComposition('sm'); f.prompt.dispatch('input', {isComposing: false});
  f.results('sm', ['smirk', 'smile']); f.advance(250);
  f.document.dispatch('pointerup'); f.advance(50);
  assert.equal(f.prompt.value, 'smile'); assert.equal(f.updates(), 1);
});

test('final native input in a later task settles before selection', () => {
  const f = fixture(); f.compose('sky, ', '스마'); const [row] = f.results('스마');
  row.dispatch('pointerdown'); row.dispatch('pointerup'); f.endComposition('sky, 스마', '스마일');
  f.advance(); assert.equal(f.updates(), 0);
  f.text('sky, 스마일'); f.prompt.dispatch('input', {isComposing: false}); f.advance();
  assert.equal(f.prompt.value, 'sky, smile'); assert.equal(f.updates(), 1);
  f.advance(100); assert.equal(f.updates(), 1);
});

test('a preexisting composition settle RAF cannot reopen after a tap', () => {
  const f = fixture(); f.compose(); f.results(); f.endComposition('sm');
  const [row] = f.results(); row.dispatch('pointerdown'); row.dispatch('pointerup'); f.advance();
  assert.equal(f.prompt.value, 'smile'); f.frames(); f.advance(1000);
  assert.equal(f.tooltip.classList.contains('open'), false);
  assert.equal(f.sent.filter(m => m.type === 'autocomplete' && m.query === 'smile').length, 0);
});

test('scroll, out-and-back motion, cancel and long press never insert', () => {
  for (const action of ['scroll', 'move', 'cancel', 'long', 'verylong', 'context', 'multitouch']) {
    const f = fixture(); f.type('sm'); const [row] = f.results(); row.dispatch('pointerdown'); f.prompt.blur();
    f.advance(210);
    if (action === 'scroll') f.tooltip.dispatch('scroll');
    if (action === 'move') { row.dispatch('pointermove', {clientX: 85}); row.dispatch('pointermove'); }
    if (action === 'cancel') row.dispatch('pointercancel');
    if (action === 'context') row.dispatch('contextmenu');
    if (action === 'long') f.advance(600);
    if (action === 'verylong') f.advance(1600);
    if (action === 'multitouch') row.dispatch('pointerdown', {pointerId: 2, isPrimary: false});
    row.dispatch('pointerup'); row.dispatch('mousedown');
    assert.equal(f.updates(), 0, action); assert.equal(f.prompt.value, 'sm');
    assert.equal(f.tooltip.classList.contains('open'), false, action);
  }
});

test('pending IME choice cancels on focus change, surrounding changes, and missing compositionend', () => {
  for (const action of ['focus', 'surrounding', 'timeout']) {
    const f = fixture(); f.compose('sky, '); const [row] = f.results(); row.dispatch('pointerdown'); row.dispatch('pointerup');
    if (action === 'focus') { f.negative.focus(); f.endComposition('sky, sm'); }
    if (action === 'surrounding') f.endComposition('ocean, sm');
    if (action === 'timeout') f.advance(1600);
    f.advance(); assert.equal(f.updates(), 0, action);
    assert.equal(f.prompt.value, action === 'surrounding' ? 'ocean, sm' : 'sky, sm');
  }
});

test('release outside the row cancels even when no pointermove was delivered', () => {
  const f = fixture(); f.type('sm'); const [row] = f.results();
  row.dispatch('pointerdown', {clientX: 278}); row.dispatch('pointerup', {clientX: 285}); row.dispatch('mousedown');
  assert.equal(f.prompt.value, 'sm'); assert.equal(f.updates(), 0);
});

test('explicit mouse pointerdown after a touch permits immediate hybrid-device mouse use', () => {
  const f = fixture(); f.type('sm'); let [row] = f.results(); row.dispatch('pointerdown'); row.dispatch('pointercancel');
  [row] = f.results(); row.dispatch('pointerdown', {pointerType: 'mouse'}); row.dispatch('mousedown');
  assert.equal(f.prompt.value, 'smile'); assert.equal(f.updates(), 1);
});

test('weighted token and neighboring lines survive; pen taps use the same route', () => {
  const f = fixture(); f.type('sky, 1.2::sm::, blue\nclouds', 12); const [row] = f.results();
  row.dispatch('pointerdown', {pointerType: 'pen'}); row.dispatch('pointerup', {pointerType: 'pen'});
  assert.equal(f.prompt.value, 'sky, 1.2::smile::, blue\nclouds'); assert.equal(f.updates(), 1);
});
