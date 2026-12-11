"""Android scoped-storage flow: an app-held grant serves metadata-free photos."""
import hashlib
import importlib.util
import io
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, ROOT / path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


history = load("existing_grants_history", "naia_history_library.py")
trees = load("existing_grants_tree", "naia_android_tree.py")
URI = "content://com.android.externalstorage.documents/tree/primary%3AAlbum"


def photo(format, color):
    out = io.BytesIO()
    with Image.new("RGB", (24, 18), color) as image:
        image.save(out, format=format)
    return out.getvalue()


class Provider:
    def __init__(self, primary):
        self.primary = primary
        self.grants = {URI}
        self.photos = {"no-metadata.png": photo("PNG", "red"), "no-metadata.webp": photo("WEBP", "blue")}
        self.launches = 0

    def setup(self, result, state):
        # A wrapper without ActivityResultRegistry still supports existing grants.
        state("unavailable", "no native picker")

    def choose(self):
        self.launches += 1
        raise AssertionError("A held read grant must not reopen a system picker")

    def granted_trees(self):
        return list(self.grants)

    def has_grant(self, uri):
        return uri in self.grants

    def primary_root(self):
        return str(self.primary)

    def descriptor(self, uri):
        if uri not in self.grants:
            raise PermissionError()
        return "primary:Album", "Album"

    def children(self, uri, parent):
        if uri not in self.grants:
            raise PermissionError()
        return [{"id": name, "name": name, "directory": False, "size": len(raw)}
                for name, raw in self.photos.items()]

    def open(self, uri, ident):
        if uri not in self.grants:
            raise PermissionError()
        return io.BytesIO(self.photos[ident])

    def close(self):
        pass


class ExistingGrantFlow(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.base = Path(temporary.name)
        self.primary = self.base / "primary"
        self.output = self.primary / "Album"
        self.output.mkdir(parents=True)
        self.platform = Provider(self.primary)
        self.library = history.HistoryLibrary(
            SimpleNamespace(_output_root=lambda: self.output), self.base / "state",
            tree_factory=lambda state: trees.AndroidTree(state, platform=self.platform))
        self.addCleanup(self.library.close)

    def test_raw_empty_folder_redirects_to_held_grant_for_preview_and_metadata_free_import(self):
        self.assertEqual(list(self.output.iterdir()), [])  # raw listing hides files
        state = self.library.request("state")
        self.assertFalse(state["picker"]["selected"])
        self.assertEqual(state["picker"]["state"], "unavailable")
        root = state["roots"][0]
        self.assertEqual(root["source"], "android_grant")
        listing = self.library.request("browse", {"root_id": "output"})
        self.assertEqual(listing["root_id"], root["id"])
        self.assertEqual(listing["relative"], "")
        self.assertEqual({x["name"] for x in listing["files"]}, set(self.platform.photos))
        for name in self.platform.photos:
            preview, mime = self.library.source_asset(root["id"], name)
            self.assertEqual(mime, "image/webp")
            with Image.open(io.BytesIO(preview)) as image:
                self.assertEqual(image.size, (24, 18))
        self.library.request("import", {"root_id": root["id"], "whole_folder": True})
        self.library._worker.join(5)
        job = self.library.request("job")["job"]
        self.assertEqual((job["imported"], job["failed"]), (2, 0))
        for name, raw in self.platform.photos.items():
            image_id = hashlib.sha256(raw).hexdigest()
            self.assertEqual(self.library.asset(image_id, "image")[0], raw)
            self.assertEqual(self.library.request("metadata", {"id": image_id})["metadata"]["prompt"], "")
        self.assertEqual(self.platform.launches, 0)
        self.assertFalse((self.base / "state" / "android-tree-selection.json").exists())

    def test_revoked_grant_blocks_import_and_preview_before_any_copy(self):
        root = self.library.request("state")["roots"][0]["id"]
        self.library.request("browse", {"root_id": root})
        self.platform.grants.clear()
        with self.assertRaises(ValueError):
            self.library.request("import", {"root_id": root, "files": ["no-metadata.png"]})
        with self.assertRaises(ValueError):
            self.library.source_asset(root, "no-metadata.png")
        self.assertEqual(self.library.request("list")["total"], 0)


if __name__ == "__main__":
    unittest.main()
