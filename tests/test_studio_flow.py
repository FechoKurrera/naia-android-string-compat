"""Browser contract for the bundled editor against pinned NAIA markup.

All network requests are intercepted. No credentials or generation backend.
"""
import os
from pathlib import Path
import re
import sys
import unittest
from urllib.parse import parse_qs, urlparse

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    sync_playwright = None

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT.parent / "source/NAIA2.0/app/web/remote"
sys.path.insert(0, str(ROOT))
import naia_tools_ui as ui


@unittest.skipUnless(sync_playwright, "optional Playwright not installed")
class StudioFlow(unittest.TestCase):
    def test_prompt_dictionary_and_artist_workflow(self):
        with sync_playwright() as pl:
            binary = os.environ.get('NAIA_CHROMIUM') or pl.chromium.executable_path
            if not Path(binary).is_file():
                self.skipTest('set NAIA_CHROMIUM for the browser contract')
            shell = re.sub(r'<script\b.*?</script>', '', (WEB/'index.html').read_text(), flags=re.S)
            shell = re.sub(r'<link\b[^>]*>', '', shell)
            css = WEB/'style.css'
            if css.exists():
                shell = shell.replace('</head>', '<style>'+css.read_text()+'</style></head>')
            scripts = re.findall(r'<script>(.*?)</script>', ui._injection('http://localhost:1234/'), re.S)
            editor = next(s for s in scripts if 'function installStudio' in s)
            popup = ui._patch_dictionary((WEB/'js/features/tagSearchPopup.mjs').read_text())
            selects = (WEB/'js/features/customSelects.mjs').read_text()
            self.assertIn('win.__naiaStudioSearch', popup)
            self.assertEqual(ui._patch_dictionary(popup), popup)
            browser = pl.chromium.launch(executable_path=binary)
            errors, unexpected = [], []

            def serve(route):
                path = urlparse(route.request.url).path
                if path == '/':
                    route.fulfill(body=shell, content_type='text/html; charset=utf-8')
                elif path == '/api/artist-thumb/state':
                    route.fulfill(json={'modes':[
                        {'key':'NAID5-ALL','label':'NAID5 ALL','exists':True,'virtual':True},
                        {'key':'NAID5-6333-165','exists':True},
                        {'key':'NAID5-164-84','exists':True},
                        {'key':'NAID5-49-WIP','exists':False}
                    ], 'filters':[], 'favorites':[]})
                elif path == '/api/artist-thumb/list':
                    mode = parse_qs(urlparse(route.request.url).query).get('mode',[''])[0]
                    label = {'NAID5-164-84':'sample','NAID5-ALL':'all'}.get(mode,'initial')
                    route.fulfill(json={'items':[{'artist':label+str(i)} for i in range(12)],
                                        'page':0,'total':12,'total_pages':1})
                else:
                    if '/api/' in path:
                        unexpected.append(path)
                    route.abort()

            for width, height in [(1200,800),(390,800),(320,690)]:
                page = browser.new_page(viewport={'width':width,'height':height},has_touch=True)
                page.route('**/*', serve)
                page.on('pageerror', lambda e: errors.append(str(e)))
                page.set_default_timeout(3000)
                page.goto('http://localhost:8621/')
                page.evaluate("""() => {
                    window.inputs=0; window.legacy=0; window.shortcut=0;
                    document.querySelector('#promptEdit').value='solo, blue hair';
                    document.querySelector('#promptEdit').addEventListener('input',()=>inputs++);
                    document.querySelector('[data-right-tab="artists"]').onclick=()=>legacy++;
                    document.addEventListener('keydown',e=>{if(e.ctrlKey && e.key==='Enter')shortcut++});
                }""")
                page.add_script_tag(content=popup.replace("export function","function"))
                page.add_script_tag(content=selects.replace("export function","function"))
                page.evaluate("""() => {
                    window.dropdowns = createCustomSelectController({document,window});
                    dropdowns.start();
                }""")
                page.add_script_tag(content=editor)
                page.evaluate("""() => {
                  window.tagPopup=createTagSearchPopup({document});
                  document.querySelector('#tagSearchBtn').onclick=async()=>{
                    await Promise.resolve();
                    if(tagPopup.isOpen()) tagPopup.close(); else tagPopup.open();
                  };
                  document.querySelector('#naiaStudioEntry [data-ui=artist]').click();
                }""")
                def tap(selector):
                    page.locator(selector+':visible').first.tap()
                def act(name):
                    tap('#naiaStudio [data-act="'+name+'"]')
                def tab(name):
                    tap('#naiaStudio [data-ui="'+name+'"]')
                def snap(name):
                    if os.environ.get('NAIA_TEST_SHOTS'):
                        page.screenshot(path=str(Path(os.environ['NAIA_TEST_SHOTS'])/f'studio-{width}-{name}.png'))
                    self.assertTrue(page.locator('.ns-panel').evaluate('el=>el.scrollWidth<=el.clientWidth+1'))
                def value():
                    return page.locator('#promptEdit').input_value()

                page.locator('.ns-art [data-act=pick]').first.wait_for()
                act('packs')
                self.assertEqual(page.locator('.packRow').count(),4)
                self.assertEqual(page.locator('[data-pack="NAID5-49-WIP"]').count(),0)
                snap('packs')
                tap('[data-pack="NAID5-ALL"]')
                page.locator('.ns-art .caption',has_text='all0').wait_for()
                act('packs')
                tap('[data-pack="NAID5-164-84"]')
                page.locator('.ns-art .caption',has_text='sample0').wait_for()
                act('pick')
                snap('artists')
                page.evaluate("""() => {
                    window.gallery=document.querySelector('.ns-art .gallery');
                    gallery.scrollTop=110;
                    window.galleryPos=gallery.scrollTop;
                }""")
                for close in ('x','escape','cancel'):
                    tab('dict')
                    sheet = page.locator('#naiaStudio[open] .ns-dict-layer[open] .ns-dictionary')
                    sheet.wait_for()
                    if close == 'x':
                        snap('dictionary')
                        tap('.ns-dict-layer .tagsearch-x')
                    elif close == 'escape':
                        page.locator('.tagsearch-input').press('Escape')
                    else:
                        page.locator('.ns-dict-layer .tagsearch-x').focus()
                        page.keyboard.press('Escape')
                    sheet.wait_for(state='detached')
                    self.assertTrue(page.evaluate("""() => naiaStudio.open && !tagPopup.isOpen() &&
                        gallery === document.querySelector('.ns-art .gallery') && gallery.scrollTop===galleryPos &&
                        !!gallery.querySelector('[data-act=pick][aria-pressed=true]')"""))
                self.assertEqual(page.locator('#naiaStudio .custom-select').count(),0)
                tab('base')
                page.evaluate('dropdowns.scan()')
                self.assertEqual(page.locator('#naiaStudio .custom-select').count(),0)
                act('pick:year:2025')
                act('bshuffle')
                snap('base')
                if width < 600:
                    act('btray')
                page.keyboard.press('Control+Enter')
                self.assertEqual(page.evaluate('shortcut'),0)
                act('bapply')
                self.assertEqual(page.evaluate('inputs'),0)
                merged = page.locator('.ns-composer textarea').input_value()
                for token in ('solo, blue hair','year 2024','year 2025','artist:sample0'):
                    self.assertIn(token,merged)
                tap('[data-write]')
                self.assertEqual(value(),merged)
                self.assertEqual(page.evaluate('inputs'),1)
                page.evaluate("document.querySelector('#naiaStudioEntry [data-ui=base]').click()")
                act('pick:year:2025')
                if width < 600:
                    act('btray')
                act('bapply')
                candidate = page.locator('.ns-composer textarea').input_value()
                self.assertEqual(candidate.count('year 2024'),1)
                self.assertEqual(candidate.count('artist:sample0'),1)
                self.assertNotIn('year 2025',candidate)
                page.evaluate("document.querySelector('#promptEdit').value += ', glasses'")
                tap('[data-write]')
                self.assertTrue(value().endswith(', glasses'))
                tap('[data-exit]')
                tab('dict')
                page.locator('.ns-dict-layer[open] .tagsearch-input').wait_for()
                page.evaluate("""tagPopup.onResult({tab:'all',query:'스탠딩',results:[]})""")
                content = page.locator('.tagsearch-desc-tag').inner_text()
                self.assertEqual(content,'visual novel sprite')
                tap('.ns-save-tag')
                self.assertTrue(page.evaluate("""JSON.parse(localStorage.getItem('naia.android.prompts.v1:base-v1'))
                    .words.some(w=>w.tag==='visual novel sprite')"""))
                tap('.ns-dict-layer .tagsearch-x')
                self.assertTrue(page.locator('#naiaStudio[open] .ns-base').is_visible())
                tab('close')
                page.evaluate("document.querySelector('#tagSearchBtn').click()")
                page.locator('body > .ns-dictionary').wait_for()
                self.assertEqual(page.locator('.ns-save-tag').count(),1)
                tap('body > .ns-dictionary .tagsearch-x')
                page.evaluate("document.querySelector('button[data-right-tab=artists]').click()")
                tab('legacy')
                self.assertEqual(page.evaluate('legacy'),1)
                self.assertEqual(page.evaluate('inputs'),1)
                page.close()
            self.assertEqual(errors,[])
            self.assertEqual(unexpected,[])
            browser.close()
