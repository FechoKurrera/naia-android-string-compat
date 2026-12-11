import importlib.util
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import types
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT.parent / "source" / "NAIA2.0"
spec = importlib.util.spec_from_file_location("folder_adapter_test", ROOT / "naia_folder_open.py")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class FolderOpenTests(unittest.TestCase):
    def test_canonical_primary_directory_only(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary) / "primary"
            root.mkdir()
            images = root / "Images 한글"
            images.mkdir()
            value = module.document_uri(images, root)
            self.assertIn("primary%3AImages%20", value)
            self.assertNotIn("file://", value)
            self.assertIsNone(module.document_uri(root / "missing", root))
            self.assertFalse((root / "missing").exists())
            outside = Path(temporary) / "private"
            outside.mkdir()
            (root / "escape").symlink_to(outside, target_is_directory=True)
            self.assertIsNone(module.document_uri(root / "escape", root))
            (root / "Android" / "data").mkdir(parents=True)
            self.assertIsNone(module.document_uri(root / "Android" / "data", root))
            file = root / "file.png"
            file.write_bytes(b"not directory")
            self.assertIsNone(module.document_uri(file, root))

    def test_native_opens_without_provider_grant_or_package_visibility(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            folder = root / "images"
            folder.mkdir()
            events, fail = [], set()
            def launch(intent):
                events.append(intent)
                if intent.action in fail:
                    raise RuntimeError("activity unavailable")
            app = types.SimpleNamespace(startActivity=launch)
            class Intent:
                ACTION_VIEW, ACTION_OPEN_DOCUMENT = "view", "open_document"
                CATEGORY_OPENABLE = "openable"
                FLAG_ACTIVITY_NEW_TASK = 0x10000000
                def __init__(self, action): self.action, self.extras = action, {}
                def setDataAndType(self, uri, mime): self.uri, self.mime = uri, mime
                def addFlags(self, flags): self.flags = flags
                def addCategory(self, value): self.category = value
                def setType(self, mime): self.mime = mime
                def putExtra(self, key, value): self.extras[key] = value
                def resolveActivity(self, manager): raise AssertionError("package visibility preflight must not block launch")
            classes = {
                "com.chaquo.python.Python": types.SimpleNamespace(getPlatform=lambda: types.SimpleNamespace(getApplication=lambda: app)),
                "android.os.Environment": types.SimpleNamespace(getExternalStorageDirectory=lambda: types.SimpleNamespace(getCanonicalPath=lambda: str(root))),
                "android.net.Uri": types.SimpleNamespace(parse=lambda value: value),
                "android.content.Intent": Intent,
            }
            with patch.dict(sys.modules, {"java": types.SimpleNamespace(jclass=lambda key: classes[key])}):
                self.assertEqual(module.open_native_folder(folder), {"opened": True, "mode": "folder"})
                self.assertEqual(events[-1].flags, Intent.FLAG_ACTIVITY_NEW_TASK)
                self.assertIn("primary%3Aimages", events[-1].uri)
                fail.add("view")
                self.assertEqual(module.open_native_folder(folder), {"opened": True, "mode": "file_browser"})
                self.assertIn("primary%3Aimages", events[-1].extras["android.provider.extra.INITIAL_URI"])
                self.assertEqual(events[-1].mime, "image/*")
                fail.add("open_document")
                self.assertFalse(module.open_native_folder(folder)["opened"])
                self.assertNotIn("activity unavailable", str(module.open_native_folder(folder)))

    def test_saved_image_location_hook_uses_validated_target_and_restores(self):
        previous = lambda target: "desktop"
        routes = types.ModuleType("app.backend.server.result_display_routes")
        routes._open_location_target = previous
        server = types.ModuleType("app.backend.server")
        server.result_display_routes = routes
        packages = {"app": types.ModuleType("app"), "app.backend": types.ModuleType("app.backend"),
                    "app.backend.server": server, "app.backend.server.result_display_routes": routes}
        with patch.dict(sys.modules, packages):
            seen = []
            indexer = types.SimpleNamespace(platform=object(), folder_for=lambda path: seen.append(path) or Path("/public/NAIA"))
            with patch.object(module, "open_native_folder", return_value={"opened": True}) as native:
                undo = module.install_location_hook(indexer)
                self.assertEqual(routes._open_location_target(Path("/private/saved.png")), Path("/public/NAIA"))
                self.assertEqual(seen, [Path("/private/saved.png")])
                native.assert_called_once_with(Path("/public/NAIA"))
                undo()
                self.assertIs(routes._open_location_target, previous)
            with patch.object(module, "open_native_folder", return_value={"opened": False}):
                undo = module.install_location_hook(indexer)
                with self.assertRaisesRegex(RuntimeError, "파일 앱"):
                    routes._open_location_target(Path("/private/saved.png"))
                undo()
            undo = module.install_location_hook(indexer, enabled=lambda: False)
            self.assertEqual(routes._open_location_target("ignored"), "desktop")
            undo()

    def test_exact_upstream_patch_and_syntax(self):
        for name in ("resultHistory.mjs", "artistThumbTab.mjs"):
            source = (SOURCE / "app/web/remote/js/features" / name).read_text()
            result = module.patch_asset("features/" + name, source)
            self.assertEqual(module.patch_asset("features/" + name, result), result)
            self.assertNotIn("fetch('/api/history/open-folder'", result)
            self.assertNotIn("fetch('/api/artist-thumb/open-folder'", result)
            with tempfile.TemporaryDirectory() as temporary:
                file = Path(temporary) / name
                file.write_text(result)
                subprocess.run(["node", "--check", str(file)], check=True, capture_output=True)
        with self.assertRaises(RuntimeError):
            module.patch_asset("features/resultHistory.mjs", "unsupported")

    def test_executed_javascript_native_and_readonly_fallback(self):
        script = r'''
const assert=require('node:assert/strict'), vm=require('node:vm');
const source=SOURCE;
class El {
 constructor(tag){this.tag=tag;this.children=[];this.style={};this.events={};this.hidden=false;this.open=false;this.attrs={};}
 append(...items){this.children.push(...items);for(const x of items)x.parent=this;}
 setAttribute(k,v){this.attrs[k]=v;}
 removeAttribute(k){delete this[k];delete this.attrs[k];}
 replaceChildren(...items){this.children=items;}
 addEventListener(k,cb){this.events[k]=cb;}
 showModal(){this.open=true;}
 close(){this.open=false;this.events.close?.();}
 remove(){this.removed=true;}
 focus(){}
}
function setup(native){
 const elements=[],pages=[],toast=[];
 const document={createElement(tag){const el=new El(tag);elements.push(el);return el;},body:new El('body')};
 const context={document,window:{naiaAndroidTools:{openFolderNative:native}},showToast:(...x)=>toast.push(x),
 URLSearchParams,AbortController,Promise,setTimeout,clearTimeout,encodeURIComponent,
 fetch:async url=>{pages.push(url);const page=Number(new URL(url,'http://localhost').searchParams.get('page'));return {ok:true,json:async()=>({total:25,images:Array.from({length:page?1:24},(_,i)=>({rel_path:'folder/'+(page*24+i)+'.png',filename:'image'}))})};}};
 vm.createContext(context);vm.runInContext(source,context);return {context,elements,pages,toast};
}
async function settle(){await new Promise(r=>setImmediate(r));}
(async()=>{
 const native=setup(async()=>({opened:true}));await vm.runInContext('openFolder()',native.context);assert.equal(native.pages.length,0);assert.equal(native.elements.length,0);assert.equal(native.toast.length,1);
 const fallback=setup(async()=>({opened:false}));await vm.runInContext('openFolder()',fallback.context);await settle();assert.equal(fallback.pages.length,1);assert.match(fallback.pages[0],/scope=disk/);assert.match(fallback.pages[0],/per_page=24/);
 const dialog=fallback.elements.find(x=>x.tag==='dialog');assert.equal(dialog.open,true);assert.equal(fallback.elements.filter(x=>x.tag==='img'&&x.loading==='lazy').length,24);
 const next=fallback.elements.find(x=>x.textContent==='다음');assert.equal(next.disabled,false);await next.onclick();assert.match(fallback.pages[1],/page=1/);assert.equal(next.disabled,true);
 const cell=fallback.elements.filter(x=>x.tag==='button'&&x.children[0]?.tag==='img').at(-1);cell.onclick();const preview=fallback.elements.find(x=>x.alt==='저장된 이미지 크게 보기');assert.equal(preview.src,'/api/viewer/image/folder/24.png');assert.equal(cell.parent.style.display,'none');assert.equal(next.parent.style.display,'none');
 fallback.elements.find(x=>x.textContent==='목록으로').onclick();assert.equal(cell.parent.style.display,'grid');assert.equal(next.parent.style.display,'flex');cell.onclick();
 fallback.elements.find(x=>x.textContent==='닫기').onclick();assert.equal(dialog.removed,true);assert.equal(preview.src,undefined);
 const thrown=setup(async()=>{throw new Error('native unavailable')});await vm.runInContext('openFolder()',thrown.context);await settle();assert.equal(thrown.pages.length,1);
 const artist={window:{naiaAndroidTools:{openFolderNative:async()=>false}},openingFolder:false,loadPage:async(...x)=>artist.loaded=x,showToast:(...x)=>artist.toast=x,Promise,setTimeout,clearTimeout};vm.createContext(artist);vm.runInContext(ARTIST,artist);await vm.runInContext('openThumbnailFolder()',artist);assert.equal(artist.loaded[0],0);assert.equal(artist.openingFolder,false);assert.match(artist.toast[0],/앱 안에서/);
})().catch(e=>{console.error(e);process.exitCode=1});
'''.replace("SOURCE", json.dumps(module._NATIVE + module._SAVED)).replace("ARTIST", json.dumps(module._NATIVE + module._ARTIST))
        result = subprocess.run(["node", "-e", script], text=True, capture_output=True)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)


if __name__ == "__main__":
    unittest.main()
