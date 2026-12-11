# Host verification

Requires Python 3.12 with Pillow, FastAPI and httpx, plus Node.js. These tests do not establish Android device behavior.

From the extension source directory, fetch the pinned diagnostic inputs:

```sh
python tests/fetch_naia_test_fixtures.py
python tests/fetch_comic_test_fixtures.py
```

Use a temporary directory outside the checkout, especially on hosts without `/tmp`: module reload tests copy the extension tree into a temporary installation.

```sh
mkdir -p ../test-tmp
TMPDIR="$(cd ../test-tmp && pwd)" python -m unittest discover -s tests -p 'test_*.py'
node --test tests/test_history_library.mjs tests/test_screen_agent.mjs
```

The Python autocomplete tests transform the exact upstream fixture and execute `test_autocomplete.mjs` automatically. Two optional, unchanged PromptServer integration tests require a separately selected upstream fixture and otherwise skip. All other tests are offline after fixture downloads; no real NovelAI generation is used.
