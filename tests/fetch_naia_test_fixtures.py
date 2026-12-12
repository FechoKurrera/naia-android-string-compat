"""Fetch pinned, LF-normalized test inputs only; do not execute them."""
from concurrent.futures import ThreadPoolExecutor
import hashlib
from pathlib import Path
import urllib.request

COMMIT = "6e97c7f4f37e495ad21657ed29d28dd9993a808e"
ROOT = Path(__file__).resolve().parents[2] / "source/NAIA2.0"
FILES = {'app/backend/server/result_display_routes.py': '72ffd5fbedc2b918f0340e06f9496fc435067faaaf26e3aa0ff3665673e1823f',
 'app/backend/server/session_commands.py': '3fb04e720dfd2d6f1f4bf81f8dbb22787c16d12e8ac4f50d38e27887fc5c10d8',
 'app/web/__init__.py': 'c320e5d916df0e3d5e64c987ce0dd17cc0e47c0e5ce2cee1ebde2421531ecd4f',
 'app/web/remote/app.js': '6598d1f88d549bdf5661f1cf698c0d6fa979d62a763de76630b0f0b95126cbd0',
 'app/web/remote/index.html': '382a5b007cff3ba8f7abc62cb657525b006b6c3cc11c51e0fd607a0fe788cbe9',
 'app/web/remote/js/features/artistThumbTab.mjs': 'fc7570e445530b28d69991d4fbc56561593676c69ad11bdda409efba105faf9d',
 'app/web/remote/js/features/customSelects.mjs': '8e4ecda931780c73655fc99110980607434b3ea1fbcea39906fb71ad82acbb59',
 'app/web/remote/js/features/imageActionPopup.mjs': '746fcf3b51275421912286c7e6be5c0a05fa4f61aba50325d71b07ab7c5cb8c2',
 'app/web/remote/js/features/inpaintCanvasPanel.mjs': 'eeb89ef7a71f4b9926aa5db0d2bc17da3fbdcbcd51c51531a8ca109398540c1b',
 'app/web/remote/js/features/posStage.mjs': '8a9069985170449483b890289ccb8cb09e3f017f1e0c12d5dc111a7d07863487',
 'app/web/remote/js/features/resultContextMenu.mjs': 'def28df6bb486490f82297346a6aa5058855a8b76f0a60f6f0cbd6316858413d',
 'app/web/remote/js/features/resultHistory.mjs': '4e518f97c439f2a3d2bc2114cfcca35daee990cc499c4a58b4f3555a5a48575b',
 'app/web/remote/js/features/resultImageActions.mjs': '1bcc2c2821d12badf35794f7bbfbf853480f9cbe8dfa7ea830e092d513fe8dbd',
 'app/web/remote/js/features/viewerBindings.mjs': '82f78c1a15c63eb6a9f816e81050c53eadfb0beeff239cd36b87958d3014bc67',
 'app/web/remote/js/features/tagAssist.mjs': 'a27dd966a35e8ba73000ccb815fe7de82dfccd87eb1386472d46c3b6b7a148bb',
 'app/web/remote/js/features/tagSearchPopup.mjs': '7140a6a3a2ae65e8b0d71c84dc87dedb20332da68fa2877b9bc38925698f617e',
 'core/artist_thumbnail_service.py': 'df04a0876d3e385ad362397227b98069d086f96a729f4c16f988211bd0e1c38e',
 'core/extension_runtime.py': '0d5797d7677bf6f2170319ea22206c4a5e7ea0e864f866ec37ac8b58c5f120c0',
 'core/headless_save_service.py': 'b6038bf47aa6945a7377296cacacdce2bdcd8366c34b71a466584f4cee9a6d0e',
 'core/resolution_utils.py': 'd06bf797ecd5c3e38929aa82d21d0df78e6843dc31948cf8d5a6ab3c30acdf1d'}

def fetch(item):
    name, expected = item
    path = ROOT / name
    if path.is_file() and hashlib.sha256(path.read_text().encode()).hexdigest() == expected:
        return name
    request = urllib.request.Request("https://raw.githubusercontent.com/DNT-LAB/NAIA2.0/" + COMMIT + "/" + name)
    raw = urllib.request.urlopen(request, timeout=25).read(2 * 1024 * 1024).decode("utf-8").replace("\r\n", "\n").encode()
    if hashlib.sha256(raw).hexdigest() != expected:
        raise ValueError("Pinned source mismatch: " + name)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(raw)
    return name

if __name__ == "__main__":
    with ThreadPoolExecutor(max_workers=4) as workers:
        print("Verified", len(list(workers.map(fetch, FILES.items()))), "pinned NAIA test inputs")
