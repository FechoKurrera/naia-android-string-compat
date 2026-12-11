"""Pinned NAIA v2.0.48 autocomplete tap adapter; never changes files on disk.

Only the verified source blocks below are accepted. Native composition events
remain authoritative: a tap may request blur, but never fabricates committed text.
"""
from __future__ import annotations

_MARKER = "// naia-android-autocomplete-v1"
_PATH = "features/tagAssist.mjs"

_HELPERS = r'''
  // naia-android-autocomplete-v1
  let naiaAcGesture = null;
  let naiaAcPending = null;
  let naiaAcTimeout = null;
  let naiaAcCommitTimer = null;
  let naiaAcMouseUntil = 0;

  function naiaAcHoldsBlur(textarea) {
    return naiaAcGesture?.target === textarea || naiaAcPending?.target === textarea;
  }
  function naiaAcInvalidateSettle(target) {
    const state = getImeState(target);
    if (!state) return;
    state.naiaSettleVersion = (state.naiaSettleVersion || 0) + 1;
    window.clearTimeout(state.settleTimer);
    window.clearTimeout(state.stableTimer);
    state.settleTimer = state.stableTimer = null;
  }
  function naiaAcCancel(closeBlurred = false) {
    const target = naiaAcPending?.target || naiaAcGesture?.target;
    naiaAcGesture = naiaAcPending = null;
    window.clearTimeout(naiaAcTimeout);
    window.clearTimeout(naiaAcCommitTimer);
    naiaAcTimeout = naiaAcCommitTimer = null;
    if (closeBlurred && target && document.activeElement !== target
        && !tagTooltip.contains(document.activeElement)) hideAutocomplete();
  }
  function naiaAcArmTimeout() {
    window.clearTimeout(naiaAcTimeout);
    naiaAcTimeout = window.setTimeout(() => naiaAcCancel(true), 1500);
  }
  function naiaAcCommit() {
    naiaAcCommitTimer = null;
    const choice = naiaAcPending;
    if (!choice || isImeComposing(choice.target)) return;
    const {target, row} = choice;
    const active = document.activeElement;
    const info = getActiveTokenInfo(target);
    const valid = target.isConnected && info && !info.caretOutsideTag
      && target.selectionStart === target.selectionEnd
      && (active === target || active === document.body || active === document.documentElement
          || tagTooltip.contains(active))
      && target.value.slice(0, info.start) === choice.before
      && target.value.slice(info.end) === choice.after
      && (choice.composing || (info.raw === choice.raw && target.selectionStart === choice.caret));
    if (!valid) { naiaAcCancel(true); return; }
    naiaAcInvalidateSettle(target);
    const state = getImeState(target);
    if (state) { state.active = false; state.data = ''; }
    naiaAcCancel();
    selectAutocompleteRow(row, target, {manual: true});
  }
  function naiaAcAfterComposition(target) {
    if (!naiaAcHoldsBlur(target)) return false;
    naiaAcInvalidateSettle(target);
    if (naiaAcPending) {
      window.clearTimeout(naiaAcCommitTimer);
      // Native final input can arrive in a later task. It flushes this fallback.
      naiaAcCommitTimer = window.setTimeout(naiaAcCommit, 50);
    }
    return true;
  }
  function naiaAcAfterInput(target) {
    if (naiaAcPending?.target !== target || isImeComposing(target)) return;
    window.clearTimeout(naiaAcCommitTimer);
    naiaAcCommitTimer = window.setTimeout(naiaAcCommit, 0);
  }
  function naiaBindAutocompleteTap(el, row) {
    el.addEventListener('pointerdown', event => {
      if (event.pointerType === 'mouse') { naiaAcMouseUntil = 0; return; }
      if (!['touch', 'pen'].includes(event.pointerType)) return;
      naiaAcMouseUntil = Date.now() + 900;
      if (naiaAcGesture || event.isPrimary === false) { naiaAcCancel(true); return; }
      naiaAcCancel();
      const target = acTarget || promptEdit;
      const override = compositionTextOverride(target);
      const value = override?.text ?? target.value;
      const info = getActiveTokenInfo(target, override);
      if (!info || !canSelectAutocomplete(row, {manual: true})) return;
      naiaAcGesture = {row, target, id: event.pointerId, x: event.clientX, y: event.clientY,
        rect: el.getBoundingClientRect(), started: Date.now(), composing: isImeComposing(target),
        before: value.slice(0, info.start), after: value.slice(info.end), raw: info.raw,
        caret: target.selectionStart};
      naiaAcInvalidateSettle(target);
      naiaAcArmTimeout();
      // Do not cancel pointerdown: native scrolling and IME commitment must work.
    });
    el.addEventListener('mousedown', event => {
      event.preventDefault();
      if (Date.now() < naiaAcMouseUntil || event.sourceCapabilities?.firesTouchEvents) return;
      selectAutocompleteRow(row, acTarget || promptEdit, {manual: true});
    });
  }
  document.addEventListener('pointerdown', event => {
    if (naiaAcGesture && event.pointerId !== naiaAcGesture.id) naiaAcCancel(true);
    if (naiaAcPending && !tagTooltip.contains(event.target)) naiaAcCancel(true);
  }, true);
  document.addEventListener('pointermove', event => {
    const g = naiaAcGesture;
    if (!g || event.pointerId !== g.id) return;
    if (Math.hypot(event.clientX - g.x, event.clientY - g.y) > 10
        || event.clientX < g.rect.left || event.clientX > g.rect.right
        || event.clientY < g.rect.top || event.clientY > g.rect.bottom) naiaAcCancel(true);
  }, true);
  document.addEventListener('pointerup', event => {
    if (['touch', 'pen'].includes(event.pointerType)) naiaAcMouseUntil = Date.now() + 900;
    const g = naiaAcGesture;
    if (!g || event.pointerId !== g.id) return;
    if (Date.now() - g.started > 700 || Math.hypot(event.clientX - g.x, event.clientY - g.y) > 10
        || event.clientX < g.rect.left || event.clientX > g.rect.right
        || event.clientY < g.rect.top || event.clientY > g.rect.bottom) {
      naiaAcCancel(true); return;
    }
    event.preventDefault();
    naiaAcGesture = null;
    naiaAcPending = g;
    naiaAcArmTimeout();
    if (isImeComposing(g.target)) {
      // Ask the native editor to commit; never dispatch a fake compositionend.
      g.target.blur();
      if (!isImeComposing(g.target)) naiaAcAfterComposition(g.target);
    } else if (g.composing) {
      naiaAcAfterComposition(g.target);
    } else {
      naiaAcCommit();
    }
  }, true);
  document.addEventListener('pointercancel', event => {
    if (event.pointerId === naiaAcGesture?.id) naiaAcCancel(true);
  }, true);
  tagTooltip.addEventListener('scroll', () => naiaAcCancel(true), true);
  tagTooltip.addEventListener('contextmenu', () => naiaAcCancel(true), true);
  window.addEventListener('blur', () => naiaAcCancel(true));

'''

_PATCHES = (
    ("  function renderAutocomplete() {", _HELPERS + "  function renderAutocomplete() {"),
    ("""      el.addEventListener('mousedown', e => {
        e.preventDefault();
        selectAutocomplete(+el.dataset.idx, {manual: true});
      });""", "      naiaBindAutocompleteTap(el, acResults[+el.dataset.idx]);"),
    ("""  function selectAutocomplete(idx, options = {}) {
    const r = acResults[idx];
    if (!r) return;
    if (!canSelectAutocomplete(r, options)) return;
    const target = acTarget || promptEdit;
    if (isImeComposing(target)) return;""", """  function selectAutocomplete(idx, options = {}) {
    selectAutocompleteRow(acResults[idx], acTarget || promptEdit, options);
  }

  function selectAutocompleteRow(r, target, options = {}) {
    if (!r) return;
    if (!canSelectAutocomplete(r, options)) return;
    if (isImeComposing(target)) return;"""),
    ("  function hideAutocomplete() {\n    acMode = false;",
     "  function hideAutocomplete() {\n    naiaAcCancel();\n    acMode = false;"),
    ("""        if (document.activeElement !== textarea && !tagTooltip.contains(document.activeElement)
            && !(slashEntry && slashEntry.el.contains(document.activeElement))) {""",
     """        if (!naiaAcHoldsBlur(textarea) && document.activeElement !== textarea && !tagTooltip.contains(document.activeElement)
            && !(slashEntry && slashEntry.el.contains(document.activeElement))) {"""),
    ("""      scheduleCompositionAutocomplete({force: true});
      scheduleCompositionSettle();""", """      if (naiaAcAfterComposition(textarea)) return;
      scheduleCompositionAutocomplete({force: true});
      scheduleCompositionSettle();"""),
    ("""      if (textarea === promptEdit && maybeOpenSlashEntryOnInput(textarea, e)) return;
      scheduleAutocomplete({target: textarea});""", """      if (textarea === promptEdit && maybeOpenSlashEntryOnInput(textarea, e)) return;
      naiaAcAfterInput(textarea);
      scheduleAutocomplete({target: textarea});"""),
    ("""    function scheduleCompositionSettle() {
      if (imeState.settleTimer) window.clearTimeout(imeState.settleTimer);
      const settle = () => {
        imeState.settleTimer = null;""", """    function scheduleCompositionSettle() {
      if (imeState.settleTimer) window.clearTimeout(imeState.settleTimer);
      const version = imeState.naiaSettleVersion = (imeState.naiaSettleVersion || 0) + 1;
      const settle = () => {
        if (version !== imeState.naiaSettleVersion) return;
        imeState.settleTimer = null;"""),
    ("""        requestFrame(() => {
          imeState.settleTimer = window.setTimeout(settle, 50);
        });""", """        requestFrame(() => {
          if (version !== imeState.naiaSettleVersion) return;
          imeState.settleTimer = window.setTimeout(settle, 50);
        });"""),
)


def patch_asset(path, text):
    """Adapt the known asset in memory; reject changed/missing/duplicate anchors."""
    if str(path).replace("\\", "/") != _PATH:
        return text
    if _MARKER in text:
        if any(text.count(new) != 1 for _old, new in _PATCHES):
            raise RuntimeError("NAIA 자동완성 패치가 변경되거나 불완전합니다.")
        return text
    # Validate every anchor before changing any of the response.
    if any(text.count(old) != 1 for old, _new in _PATCHES):
        raise RuntimeError("지원하지 않는 NAIA 자동완성 화면입니다 (v2.0.48 필요).")
    for old, new in _PATCHES:
        text = text.replace(old, new, 1)
    return text
