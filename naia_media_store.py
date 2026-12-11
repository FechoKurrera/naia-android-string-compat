"""Publish completed NAIA saves to Android's media index without re-encoding.

Public saves are scanned in place. App-private saves get one MediaStore copy in
Pictures/NAIA, indexed by a deterministic source fingerprint. No directory walk
or migration happens at startup. Generation never waits for the media provider.
"""
from __future__ import annotations

from collections import OrderedDict
from contextlib import contextmanager
from functools import wraps
import hashlib
import json
import os
from pathlib import Path
import queue
import threading

_MIMES = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp"}
_MAX_FILE = 64 * 1024 * 1024
_MAX_RECORDS = 4096
_RELATIVE = "Pictures/NAIA/"


def _source(path):
    path = Path(path).resolve(strict=True)
    stat = path.stat()
    if not path.is_file() or path.suffix.lower() not in _MIMES or not 0 < stat.st_size <= _MAX_FILE:
        raise ValueError("갤러리에 등록할 수 없는 이미지 파일입니다.")
    fingerprint = hashlib.sha256((str(path) + "\0" + str(stat.st_size) + "\0" + str(stat.st_mtime_ns)).encode()).hexdigest()
    return path, fingerprint


def public_file(path, root):
    """Only visible shared files can be scanned; do not undo .nomedia choices."""
    try:
        path, root = Path(path).resolve(), Path(root).resolve()
        relative = path.relative_to(root)
        if relative.parts[:2] in (("Android", "data"), ("Android", "obb")):
            return False
        if any(part.startswith(".") for part in relative.parts):
            return False
        return not any((parent / ".nomedia").exists() for parent in (path.parent, *path.parent.parents)
                       if parent == root or root in parent.parents)
    except (OSError, ValueError):
        return False


def _within(path, root):
    return path == root or root in path.parents


def storage_kind(path, platform):
    """Distinguish private app data from public locations excluded by .nomedia."""
    path = Path(path).resolve()
    private = [Path(root).resolve() for root in platform.private_roots]
    if any(_within(path, root) for root in private):
        return "private"
    for root in platform.shared_roots:
        root = Path(root).resolve()
        if _within(path, root):
            return "shared" if public_file(path, root) else "excluded"
    return "unknown"


def export_name(path, fingerprint):
    stem = "".join("_" if c in '<>:"/\\|?*' or ord(c) < 32 else c for c in Path(path).stem).strip(" .")[:100] or "image"
    return f"{stem}-naia-{fingerprint[:20]}{Path(path).suffix.lower()}"


class MediaIndexer:
    def __init__(self, state_root, enabled=lambda: True, platform=None):
        self.enabled = enabled
        self._state_file = Path(state_root) / "media-index.json"
        self._lock, self._work_lock = threading.RLock(), threading.Lock()
        self._queue, self._pending = queue.Queue(maxsize=64), set()
        self._closed, self._records, self._cleanup = False, OrderedDict(), []
        self._state, self._detail = "ready", ""
        self._last_name, self._scanned, self._published = "", 0, 0
        self.platform = platform
        try:
            self.platform = platform or _AndroidMediaPlatform()
        except Exception:
            self._state = "unavailable"
            self._detail = "Android 미디어 저장소를 사용할 수 없습니다. 원본 저장은 유지됩니다."
        self._restore()
        self._thread = threading.Thread(target=self._worker, name="naia-media-index", daemon=True)
        self._thread.start()

    def _restore(self):
        try:
            if self._state_file.is_symlink() or self._state_file.stat().st_size > 4 * 1024 * 1024:
                return
            records = json.loads(self._state_file.read_text("utf-8"))
            if not isinstance(records, dict):
                return
            self._records = OrderedDict()
            for key, value in list(records.items())[-_MAX_RECORDS:]:
                if (isinstance(key, str) and isinstance(value, dict)
                        and set(value) == {"fingerprint", "uri", "path"}
                        and all(isinstance(v, str) for v in value.values())
                        and len(value["fingerprint"]) == 64
                        and value["uri"].startswith("content://media/")):
                    self._records[key] = value
        except (OSError, ValueError, TypeError):
            pass

    def _persist(self):
        self._state_file.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        temporary = self._state_file.with_suffix(".tmp")
        if self._state_file.is_symlink() or temporary.is_symlink():
            raise ValueError("미디어 등록 기록을 저장할 수 없습니다.")
        with temporary.open("w", encoding="utf-8") as stream:
            json.dump(self._records, stream, ensure_ascii=False)
            stream.flush()
            os.fsync(stream.fileno())
        temporary.chmod(0o600)
        os.replace(temporary, self._state_file)

    @contextmanager
    def _transaction(self):
        # Extension reload changes the Python module namespace. A filesystem
        # lock also covers the retiring owner finishing a provider operation.
        import fcntl
        self._state_file.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        lock_path = self._state_file.with_suffix(".lock")
        fd = os.open(lock_path, os.O_CREAT | os.O_RDWR | getattr(os, "O_NOFOLLOW", 0), 0o600)
        try:
            fcntl.flock(fd, fcntl.LOCK_EX)
            self._restore()
            yield
        finally:
            fcntl.flock(fd, fcntl.LOCK_UN)
            os.close(fd)

    def status(self):
        with self._lock:
            return {"state": self._state, "detail": self._detail, "pending": len(self._pending),
                    "last_filename": self._last_name, "scanned": self._scanned,
                    "published": self._published, "private_export_folder": _RELATIVE.rstrip("/")}

    def _error(self, path, message):
        with self._lock:
            if self._closed:
                return
            self._state, self._detail = "error", message
            self._last_name = Path(str(path)).name[:200]

    def submit(self, path):
        if self._closed or not self.enabled() or self.platform is None:
            return False
        try:
            path, fingerprint = _source(path)
            key = (str(path), fingerprint)
            with self._lock:
                if key in self._pending:
                    return True
                self._pending.add(key)
                try:
                    self._queue.put_nowait(key)
                except queue.Full:
                    self._pending.discard(key)
                    raise ValueError("미디어 등록 대기열이 가득 찼습니다. 원본은 저장됐습니다.")
            return True
        except Exception:
            self._error(path, "갤러리 등록을 예약하지 못했습니다. 원본 파일은 저장됐습니다.")
            return False

    def _worker(self):
        while not self._closed:
            try:
                key = self._queue.get(timeout=0.25)
            except queue.Empty:
                continue
            try:
                if not self._closed and self.enabled():
                    self.ensure_visible(key[0], expected=key[1])
            except Exception:
                # ensure_visible records a concise provider-independent error.
                pass
            finally:
                with self._lock:
                    self._pending.discard(key)
                self._queue.task_done()

    def ensure_visible(self, path, expected=None):
        try:
            return self._ensure_visible(path, expected)
        except ValueError as error:
            self._error(path, str(error))
            raise
        except Exception:
            message = "갤러리 등록에 실패했습니다. 원본은 저장됐으며 파일 위치 열기로 다시 시도할 수 있습니다."
            self._error(path, message)
            raise ValueError(message) from None

    def _ensure_visible(self, path, expected=None):
        if self._closed or not self.enabled() or self.platform is None:
            raise ValueError("Android 미디어 등록 기능이 준비되지 않았습니다.")
        path, fingerprint = _source(path)
        if expected is not None and expected != fingerprint:
            raise ValueError("저장 후 이미지 파일이 바뀌었습니다.")
        with self._work_lock, self._transaction():
            if self._closed or not self.enabled():
                raise ValueError("Android 미디어 등록 기능이 종료됐습니다.")
            kind = storage_kind(path, self.platform)
            if kind == "shared":
                uri = self.platform.scan(path, _MIMES[path.suffix.lower()])
                destination = path
            elif kind == "private":
                name = export_name(path, fingerprint)
                # Re-query the deterministic destination even after process death
                # between provider completion and writing our local journal.
                uri, destination = self.platform.publish(path, name, _MIMES[path.suffix.lower()], fingerprint)
            elif kind == "excluded":
                raise ValueError("저장 폴더가 숨김 또는 .nomedia 설정으로 갤러리에서 제외되어 있습니다. 원본은 해당 위치에 유지됩니다.")
            else:
                raise ValueError("이 저장 위치는 Android 공개 저장소 또는 앱 전용 폴더로 확인되지 않았습니다.")
            if not isinstance(uri, str) or not uri.startswith("content://media/"):
                raise ValueError("Android가 미디어 등록 완료를 확인하지 못했습니다.")
            record = {"fingerprint": fingerprint, "uri": uri, "path": str(destination)}
            with self._lock:
                if self._closed:
                    return Path(destination)
                self._scanned += int(kind == "shared")
                self._published += int(kind == "private")
                self._records[str(path)] = record
                self._records.move_to_end(str(path))
                while len(self._records) > _MAX_RECORDS:
                    self._records.popitem(last=False)
                self._persist()
                self._state, self._detail, self._last_name = "ready", "", path.name
            return Path(destination)

    def folder_for(self, path):
        """Resolve one explicit saved image or its configured output directory."""
        path = Path(path).resolve(strict=True)
        if path.is_file():
            # A public file can be opened even if indexing failed or is pending.
            if self.platform is not None and storage_kind(path, self.platform) in {"shared", "excluded"}:
                self.submit(path)
                return path.parent
            return self.ensure_visible(path).parent
        if self.platform is not None and storage_kind(path, self.platform) in {"shared", "excluded"}:
            return path
        if self.platform is not None and storage_kind(path, self.platform) == "private":
            destination = Path(self.platform.primary_root) / _RELATIVE
            if destination.is_dir():
                return destination
        raise ValueError("이 폴더는 앱 전용 저장공간입니다. 이미지 저장 후 갤러리 등록 상태를 확인하세요.")

    def attach(self, context):
        service = context._save_service()
        for name in ("_save_history_item_to_directory", "quicksave_item"):
            previous = getattr(service, name)
            had_instance = name in getattr(service, "__dict__", {})
            @wraps(previous)
            def wrapped(*args, _previous=previous, _name=name, **kwargs):
                result = _previous(*args, **kwargs)
                path = result if _name == "_save_history_item_to_directory" else result.get("path")
                if path:
                    self.submit(path)
                return result
            setattr(service, name, wrapped)
            def restore(_name=name, _wrapper=wrapped, _previous=previous, _had=had_instance):
                if getattr(service, _name, None) is _wrapper:
                    if _had:
                        setattr(service, _name, _previous)
                    else:
                        delattr(service, _name)
            self._cleanup.append(restore)

    def close(self):
        self._closed = True
        with self._lock:
            self._state = "closed"
        for cleanup in reversed(self._cleanup):
            cleanup()
        self._cleanup.clear()
        # An in-flight provider call may finish; do not block shutdown/UI on it.
        while True:
            try:
                key = self._queue.get_nowait()
            except queue.Empty:
                break
            with self._lock:
                self._pending.discard(key)
            self._queue.task_done()


class _AndroidMediaPlatform:
    def __init__(self):
        from java import jclass, dynamic_proxy
        self.jclass, self.dynamic_proxy = jclass, dynamic_proxy
        self.app = jclass("com.chaquo.python.Python").getPlatform().getApplication()
        self.resolver = self.app.getContentResolver()
        self.primary_root = Path(str(jclass("android.os.Environment").getExternalStorageDirectory().getCanonicalPath()))
        self.api = int(jclass("android.os.Build$VERSION").SDK_INT)
        self.shared_roots = [self.primary_root]
        self.private_roots = [Path(str(self.app.getApplicationInfo().dataDir))]
        for value in self.app.getExternalFilesDirs(None):
            if value is not None:
                directory = Path(str(value.getCanonicalPath()))
                self.private_roots.append(directory.parent)
                if len(directory.parents) > 3:
                    self.shared_roots.append(directory.parents[3])

    def scan(self, path, mime):
        completed, found = threading.Event(), []
        class Callback(self.dynamic_proxy(self.jclass("android.media.MediaScannerConnection$OnScanCompletedListener"))):
            def onScanCompleted(self, _path, uri):
                found.append(str(uri) if uri is not None else "")
                completed.set()
        callback = Callback()
        self.jclass("android.media.MediaScannerConnection").scanFile(self.app, [str(path)], [mime], callback)
        if not completed.wait(20) or not found or not found[0]:
            raise ValueError("미디어 검색 서비스가 저장 파일을 등록하지 못했습니다.")
        return found[0]

    def publish(self, path, name, mime, fingerprint):
        if self.api < 29:
            raise ValueError("앱 전용 이미지를 공개 갤러리로 저장하려면 Android 10 이상이 필요합니다.")
        media = self.jclass("android.provider.MediaStore$Images$Media")
        collection = media.getContentUri("external_primary")
        cursor = self.resolver.query(collection, ["_id", "is_pending"],
            "relative_path = ? AND _display_name = ? AND owner_package_name = ?",
            [_RELATIVE, name, str(self.app.getPackageName())], None)
        uri, pending = None, False
        try:
            if cursor is not None and cursor.moveToFirst():
                uri = self.jclass("android.content.ContentUris").withAppendedId(collection, cursor.getLong(0))
                pending = bool(cursor.getInt(1))
        finally:
            if cursor is not None:
                cursor.close()
        if uri is not None and not pending:
            return str(uri), self.primary_root / _RELATIVE / name
        values_type = self.jclass("android.content.ContentValues")
        if uri is None:
            values = values_type()
            values.put("_display_name", name)
            values.put("mime_type", mime)
            values.put("relative_path", _RELATIVE)
            values.put("is_pending", self.jclass("java.lang.Integer")(1))
            uri = self.resolver.insert(collection, values)
        if uri is None:
            raise ValueError("갤러리에 이미지를 저장할 위치를 만들지 못했습니다.")
        output = None
        try:
            output = self.resolver.openOutputStream(uri, "wt")
            if output is None:
                raise ValueError("갤러리 저장 파일을 열지 못했습니다.")
            with Path(path).open("rb") as source:
                while True:
                    chunk = source.read(256 * 1024)
                    if not chunk:
                        break
                    output.write(chunk)
            output.close()
            output = None
            if _source(path)[1] != fingerprint:
                raise ValueError("갤러리에 복사하는 동안 원본 이미지가 바뀌었습니다.")
            values = values_type()
            values.put("is_pending", self.jclass("java.lang.Integer")(0))
            if self.resolver.update(uri, values, None, None) != 1:
                raise ValueError("갤러리 저장 완료를 확인하지 못했습니다.")
            return str(uri), self.primary_root / _RELATIVE / name
        except Exception:
            if output is not None:
                try:
                    output.close()
                except Exception:
                    pass
            try:
                self.resolver.delete(uri, None, None)
            except Exception:
                pass
            raise


def install(context, state_root, enabled=lambda: True, platform=None):
    indexer = MediaIndexer(state_root, enabled=enabled, platform=platform)
    try:
        indexer.attach(context)
    except Exception:
        indexer.close()
        raise
    return indexer
