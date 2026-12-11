"""Transform the pinned upstream module, then exercise its real controller in Node."""
import hashlib
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from naia_autocomplete import patch_asset

FIXTURE = ROOT / "tests/fixtures/NAIA2.0-v2.0.48-tagAssist.mjs"


class AutocompleteTests(unittest.TestCase):
    def test_pinned_fixture_and_fail_closed_transform(self):
        raw = FIXTURE.read_bytes()
        self.assertEqual(hashlib.sha1(b"blob " + str(len(raw)).encode() + b"\0" + raw).hexdigest(),
                         "0a0bbbc0691c19280a87c9820fc1ff1176f5832f")
        source = raw.decode()
        patched = patch_asset("features/tagAssist.mjs", source)
        self.assertEqual(patch_asset("features/tagAssist.mjs", patched), patched)
        self.assertEqual(patch_asset("features/interactiveAutocomplete.mjs", source), source)
        for broken in (source.replace("function selectAutocomplete(idx, options = {})", "function selectAutocomplete(idx)"),
                       source + "\n  function renderAutocomplete() {", source.replace("scheduleCompositionSettle();", ""),
                       source + "\n// naia-android-autocomplete-v1", patched.replace("function naiaAcCommit()", "function brokenCommit()")):
            with self.subTest():
                with self.assertRaises(RuntimeError):
                    patch_asset("features/tagAssist.mjs", broken)

    def test_transformed_original_controller_events(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "tagAssist.mjs"
            path.write_text(patch_asset("features/tagAssist.mjs", FIXTURE.read_text()))
            subprocess.run(["node", "--check", str(path)], check=True, capture_output=True)
            subprocess.run(["node", str(ROOT / "tests/test_autocomplete.mjs"), str(path), str(FIXTURE)],
                           check=True)


if __name__ == "__main__":
    unittest.main()
