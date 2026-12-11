"""Offline touch test against NAIA's original Tag Search popup."""
import hashlib
import os
from pathlib import Path
import unittest

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    sync_playwright = None


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT.parent / "source/NAIA2.0/app/web/remote/js/features/tagSearchPopup.mjs"


@unittest.skipUnless(sync_playwright, "optional Playwright not installed")
class TagDictionaryTest(unittest.TestCase):
    def test_touch_insert_copy_and_save_are_independent(self):
        with sync_playwright() as playwright:
            binary = os.environ.get("NAIA_CHROMIUM") or playwright.chromium.executable_path
            if not Path(binary).is_file():
                self.skipTest("optional Chromium not installed; set NAIA_CHROMIUM")
            popup = SOURCE.read_text(encoding="utf-8")
            self.assertEqual(hashlib.sha256(popup.encode()).hexdigest(),
                             "7140a6a3a2ae65e8b0d71c84dc87dedb20332da68fa2877b9bc38925698f617e")
            browser = playwright.chromium.launch(executable_path=binary)
            page = browser.new_page(has_touch=True, viewport={"width": 390, "height": 760})
            page.set_default_timeout(3000)
            errors = []
            page.on("pageerror", lambda exc: errors.append(str(exc)))
            page.route("**/*", lambda route: route.abort())
            page.set_content('<button id="tagSearchBtn">Tag</button>'
                             '<div class="tagsearch-popup memo-popup" hidden>'
                             '<div class="tagsearch-desc"></div></div>')
            page.add_script_tag(content=popup.replace("export function", "function"))
            page.add_script_tag(path=str(ROOT / "naia_studio_tags.js"))
            page.evaluate("""() => {
                window.log = [];
                const win = {
                    innerWidth, innerHeight, requestAnimationFrame: cb => cb(),
                    addEventListener() {}, removeEventListener() {},
                    navigator: {clipboard: {writeText: async tag => log.push(['copy', tag])}}
                };
                window.up = createTagSearchPopup({
                    document, window: win, onInsertTag: tag => log.push(['insert', tag])
                });
                document.getElementById('tagSearchBtn').onclick = () =>
                    up.isOpen() ? up.close() : up.open();
                window.api = {toast() {}, addWord(tag, name) {
                    log.push(['saved', tag, name]);
                    return true;
                }};
                window.hook = NaiaStudioTags(api);
                hook.open();
                up.onResult({results: [
                    {tag:'soft lighting', keywords:['light','부드러운 빛']}, {tag:'solo'}
                ]});
            }""")
            self.assertEqual(page.locator(".ns-dictionary").count(), 1)
            save = page.locator(".ns-save-tag")
            self.assertEqual(save.count(), 1)
            page.locator('[data-act="insert"]').tap()
            page.locator('[data-act="copy"]').tap()
            save.tap()
            page.locator('[data-index="1"]').tap()
            save.tap()
            self.assertEqual(page.evaluate("log"), [
                ["insert", "soft lighting"], ["copy", "soft lighting"],
                ["saved", "soft lighting", "부드러운 빛"], ["saved", "solo", "solo"],
            ])
            self.assertTrue(page.evaluate("hook.open() && up.isOpen()"))
            page.evaluate("up.onResult({results:[]})")
            self.assertEqual(save.count(), 0)
            page.evaluate("up.onResult({results:[{tag:'other'}]}); hook.dispose()")
            self.assertEqual(save.count(), 0)
            self.assertEqual(page.locator(".ns-import-tags").count(), 0)
            page.evaluate("api.openImport = () => log.push('import'); "
                          "window.hook = NaiaStudioTags(api); up.close(); hook.open()")
            self.assertEqual(save.count(), 1)
            page.locator(".ns-import-tags").tap()
            self.assertEqual(page.evaluate("log.at(-1)"), "import")
            page.evaluate("hook.dispose()")
            self.assertEqual(page.locator(".ns-import-tags").count(), 0)
            self.assertEqual(errors, [])
            browser.close()
