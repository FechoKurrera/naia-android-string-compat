import importlib.util
import json
from pathlib import Path
import sys
import tempfile
import threading
import time
import types
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("media_index_test", ROOT / "naia_media_store.py")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class Platform:
    def __init__(self, root):
        self.primary_root = root / "shared"
        self.primary_root.mkdir()
        self.private_root = root / "private"
        self.private_root.mkdir()
        self.shared_roots, self.private_roots = [self.primary_root], [self.private_root]
        self.scanned, self.exports, self.rows = [], [], {}

    def scan(self, path, mime):
        self.scanned.append((Path(path), mime))
        return "content://media/external_primary/images/media/1"

    def publish(self, path, name, mime, fingerprint):
        if name not in self.rows:
            destination = self.primary_root / "Pictures/NAIA" / name
            destination.parent.mkdir(parents=True, exist_ok=True)
            destination.write_bytes(Path(path).read_bytes())
            self.exports.append((Path(path), destination))
            self.rows[name] = ("content://media/external_primary/images/media/" + str(len(self.rows) + 2), destination)
        return self.rows[name]


class MediaTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary.name)
        self.platform = Platform(self.root)
        self.indexers = []

    def tearDown(self):
        for indexer in self.indexers:
            indexer.close()
            indexer._thread.join(timeout=2)
        self.temporary.cleanup()

    def indexer(self):
        item = module.MediaIndexer(self.root / "state", platform=self.platform)
        self.indexers.append(item)
        return item

    def image(self, private=False, name="saved.PNG"):
        path = (self.platform.private_root if private else self.platform.primary_root) / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(b"\x89PNG\r\n\x1a\noriginal bytes with Comment and stealth metadata")
        return path

    def test_public_scan_preserves_original_and_creates_no_gallery_copy(self):
        indexer, path = self.indexer(), self.image()
        original = path.read_bytes()
        self.assertEqual(indexer.ensure_visible(path), path)
        self.assertEqual(self.platform.scanned, [(path, "image/png")])
        self.assertEqual(self.platform.exports, [])
        self.assertEqual(path.read_bytes(), original)
        self.assertEqual(indexer.status()["scanned"], 1)

    def test_private_copy_preserves_metadata_and_survives_restart_without_duplicate(self):
        path, indexer = self.image(True), self.indexer()
        destination = indexer.ensure_visible(path)
        self.assertEqual(destination.read_bytes(), path.read_bytes())
        self.assertEqual(destination.parent, self.platform.primary_root / "Pictures/NAIA")
        self.assertEqual(indexer.folder_for(path), destination.parent)
        indexer.close()
        new = self.indexer()
        self.assertEqual(new.ensure_visible(path), destination)
        self.assertEqual(len(self.platform.exports), 1)
        self.assertIn(str(path), json.loads((self.root / "state/media-index.json").read_text()))

    def test_hidden_or_nomedia_shared_files_do_not_get_exported_elsewhere(self):
        path, indexer = self.image(name="hidden/pic.png"), self.indexer()
        (path.parent / ".nomedia").touch()
        with self.assertRaisesRegex(ValueError, "nomedia"):
            indexer.ensure_visible(path)
        self.assertEqual(self.platform.exports, [])
        self.assertEqual(self.platform.scanned, [])
        self.assertEqual(indexer.folder_for(path), path.parent)
        self.assertEqual(indexer.status()["state"], "error")

    def test_unknown_storage_does_not_get_copied(self):
        path, indexer = self.root / "other.png", self.indexer()
        path.write_bytes(b"image")
        with self.assertRaisesRegex(ValueError, "확인되지"):
            indexer.ensure_visible(path)
        self.assertEqual(self.platform.exports, [])

    def test_secondary_public_volume_scanned_in_place(self):
        secondary = self.root / "sdcard"
        secondary.mkdir()
        self.platform.shared_roots.append(secondary)
        path = secondary / "pic.webp"
        path.write_bytes(b"WEBP")
        indexer = self.indexer()
        self.assertEqual(indexer.ensure_visible(path), path)
        self.assertEqual(self.platform.exports, [])

    def test_save_hook_schedules_only_successful_saves_and_restores(self):
        path = self.image()
        class Service:
            def _save_history_item_to_directory(self, succeed=True):
                if not succeed:
                    raise OSError("disk full")
                return path
            def quicksave_item(self):
                return {"path": str(path), "mode": "copy"}
        service = Service()
        indexer = self.indexer()
        context = types.SimpleNamespace(_save_service=lambda: service)
        with patch.object(indexer, "submit") as submit:
            indexer.attach(context)
            self.assertEqual(service._save_history_item_to_directory(), path)
            self.assertEqual(service.quicksave_item()["mode"], "copy")
            self.assertEqual(submit.call_count, 2)
            with self.assertRaises(OSError):
                service._save_history_item_to_directory(False)
            self.assertEqual(submit.call_count, 2)
            indexer.close()
            self.assertNotIn("quicksave_item", service.__dict__)
            self.assertNotIn("_save_history_item_to_directory", service.__dict__)

    def test_actual_upstream_save_helper_and_quicksave_are_hooked(self):
        # Execute the pinned helper unchanged with minimal dependencies. Verify
        # real byte write/mark_saved happens before the extension is notified.
        source = (ROOT.parent / "source/NAIA2.0/core/headless_save_service.py").read_text()
        import ast
        tree = ast.parse(source)
        cls = next(n for n in tree.body if isinstance(n, ast.ClassDef) and n.name == "HeadlessSaveService")
        keep = {"_save_history_item_to_directory", "quicksave_item", "_remember_quicksave"}
        cls.body = [n for n in cls.body if isinstance(n, ast.FunctionDef) and n.name in keep]
        namespace = {"Path": Path, "Any": object, "result_images": types.SimpleNamespace(history_item_png_payload=lambda item, **_: (item.png_bytes, None))}
        exec(compile(ast.Module(body=[cls], type_ignores=[]), "pinned_headless_save_service.py", "exec"), namespace)
        service = namespace["HeadlessSaveService"]()
        saved, notices = [], []
        service.context = types.SimpleNamespace(auto_save_state={"save_as_webp": False}, _coerce_bool=bool,
            save_remote_ui_state=lambda: None, result_store=types.SimpleNamespace(mark_saved=lambda item, path: saved.append(path)))
        service._classification_subfolder_for_item = lambda _: None
        service.next_save_filename = lambda item, ext: "actual." + ext
        service.unique_output_path = lambda path: path
        service.quicksave_directory = lambda: self.platform.primary_root
        service.quicksave_filename = lambda name: "quick-" + name
        item = types.SimpleNamespace(filename="image.png", png_bytes=b"unchanged PNG metadata")
        indexer = self.indexer()
        indexer.attach(types.SimpleNamespace(_save_service=lambda: service))
        def record(path):
            path = Path(path)
            self.assertEqual(path.read_bytes(), item.png_bytes)
            notices.append(path)
        with patch.object(indexer, "submit", side_effect=record):
            target = service._save_history_item_to_directory(item, self.platform.primary_root, save_as_webp=False)
            quick = service.quicksave_item(item)
        self.assertEqual(saved, [target])
        self.assertEqual(notices, [target, Path(quick["path"])])

    def test_inflight_reload_serializes_provider_and_skips_retired_journal_write(self):
        path, old = self.image(True), self.indexer()
        entered, resume = threading.Event(), threading.Event()
        publish = self.platform.publish
        calls = []
        def blocked(*args):
            calls.append(1)
            if len(calls) == 1:
                entered.set()
                self.assertTrue(resume.wait(3))
            return publish(*args)
        self.platform.publish = blocked
        old.submit(path)
        self.assertTrue(entered.wait(2))
        old.close()
        fresh = self.indexer()
        fresh.submit(path)
        time.sleep(0.05)
        self.assertEqual(len(calls), 1)
        resume.set()
        old._queue.join()
        fresh._queue.join()
        self.assertEqual(len(self.platform.exports), 1)
        self.assertEqual(old.status()["state"], "closed")
        self.assertEqual(fresh.status()["state"], "ready")
        self.assertIn(str(path), json.loads((self.root / "state/media-index.json").read_text()))

    def test_provider_failure_is_visible_and_original_survives(self):
        indexer, path = self.indexer(), self.image()
        self.platform.scan = lambda *_: (_ for _ in ()).throw(RuntimeError("private Android details"))
        indexer.submit(path)
        indexer._queue.join()
        self.assertEqual(indexer.status()["state"], "error")
        self.assertNotIn("private Android", indexer.status()["detail"])
        self.assertTrue(path.is_file())


class NativePlatformTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary.name)
        self.rows, self.writes, self.deleted = {}, {}, []
        self.queries, self.scan_calls, self.closed = [], [], []
        self.fail_write = False
        outer = self
        class Values(dict):
            def put(self, key, value): self[key] = value
        class Cursor:
            def __init__(self, ids): self.ids = ids
            def moveToFirst(self): return bool(self.ids)
            def getLong(self, index): return self.ids[0]
            def getInt(self, index): return outer.rows[self.ids[0]]["is_pending"]
            def close(self): outer.closed.append(True)
        class Stream:
            def __init__(self, key): self.key = key; outer.writes[key] = bytearray()
            def write(self, chunk):
                if outer.fail_write: raise OSError("provider write failed")
                outer.writes[self.key].extend(chunk)
            def close(self): pass
        class Resolver:
            def query(self, collection, projection, where, args, order):
                outer.queries.append((where, args))
                return Cursor([key for key, row in outer.rows.items() if row["relative_path"] == args[0] and row["_display_name"] == args[1]])
            def insert(self, collection, values):
                key = max(outer.rows, default=0) + 1
                outer.rows[key] = dict(values)
                return collection + "/" + str(key)
            def openOutputStream(self, uri, mode):
                assert mode == "wt"
                return Stream(int(uri.rsplit("/", 1)[1]))
            def update(self, uri, values, *args):
                outer.rows[int(uri.rsplit("/", 1)[1])].update(values)
                return 1
            def delete(self, uri, *args):
                key = int(uri.rsplit("/", 1)[1]); outer.deleted.append(key)
                outer.rows.pop(key, None)
                return 1
        def scan(app, paths, mimes, callback):
            self.scan_calls.append((paths, mimes))
            callback.onScanCompleted(paths[0], "content://media/external_primary/images/media/30")
        resolver = Resolver()
        app = types.SimpleNamespace(getContentResolver=lambda: resolver, getPackageName=lambda: "test.naia",
            getApplicationInfo=lambda: types.SimpleNamespace(dataDir=str(self.root / "private")), getExternalFilesDirs=lambda _: [])
        classes = {
            "com.chaquo.python.Python": types.SimpleNamespace(getPlatform=lambda: types.SimpleNamespace(getApplication=lambda: app)),
            "android.os.Environment": types.SimpleNamespace(getExternalStorageDirectory=lambda: types.SimpleNamespace(getCanonicalPath=lambda: str(self.root / "shared"))),
            "android.os.Build$VERSION": types.SimpleNamespace(SDK_INT=36),
            "android.provider.MediaStore$Images$Media": types.SimpleNamespace(getContentUri=lambda volume: "content://media/" + volume + "/images/media"),
            "android.content.ContentValues": Values,
            "android.content.ContentUris": types.SimpleNamespace(withAppendedId=lambda uri, value: uri + "/" + str(value)),
            "java.lang.Integer": int,
            "android.media.MediaScannerConnection$OnScanCompletedListener": object,
            "android.media.MediaScannerConnection": types.SimpleNamespace(scanFile=scan),
        }
        java = types.SimpleNamespace(jclass=lambda key: classes[key], dynamic_proxy=lambda _: object)
        with patch.dict(sys.modules, {"java": java}):
            self.platform = module._AndroidMediaPlatform()
        self.source = self.root / "source.png"
        self.source.write_bytes(b"PNG bytes with unmodified metadata" * 20000)

    def tearDown(self):
        self.temporary.cleanup()

    def test_native_media_store_stream_pending_commit_and_dedupe(self):
        fingerprint = module._source(self.source)[1]
        uri, path = self.platform.publish(self.source, "one.png", "image/png", fingerprint)
        self.assertEqual(uri, "content://media/external_primary/images/media/1")
        self.assertEqual(path, self.root / "shared/Pictures/NAIA/one.png")
        self.assertEqual(bytes(self.writes[1]), self.source.read_bytes())
        self.assertEqual(self.rows[1]["is_pending"], 0)
        self.assertEqual(self.rows[1]["mime_type"], "image/png")
        self.assertIn("owner_package_name", self.queries[0][0])
        self.assertEqual(self.queries[0][1][-1], "test.naia")
        self.assertEqual(self.platform.publish(self.source, "one.png", "image/png", fingerprint)[0], uri)
        self.assertEqual(len(self.rows), 1)
        self.assertEqual(len(self.closed), 2)

    def test_native_media_store_failure_removes_only_pending_copy(self):
        self.fail_write = True
        original = self.source.read_bytes()
        with self.assertRaises(OSError):
            self.platform.publish(self.source, "one.png", "image/png", module._source(self.source)[1])
        self.assertEqual(self.rows, {})
        self.assertEqual(self.deleted, [1])
        self.assertEqual(self.source.read_bytes(), original)

    def test_native_scan_reports_actual_callback_uri(self):
        self.assertEqual(self.platform.scan(self.source, "image/png"), "content://media/external_primary/images/media/30")
        self.assertEqual(self.scan_calls, [([str(self.source)], ["image/png"])])


if __name__ == "__main__":
    unittest.main()
