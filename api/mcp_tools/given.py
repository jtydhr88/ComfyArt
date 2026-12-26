import json
from pathlib import PurePosixPath
from urllib.parse import parse_qs, urlencode, urlparse

from ._context import BOT_CHAT_ID

FOLDERS = ("input", "output", "temp")
File = tuple[str, str, str]
_GIVEN: dict[str, set[File]] = {}


def _file(folder: str, subfolder: str, name: str) -> File | None:
    return (folder, subfolder.replace("\\", "/").strip("/"), name) if folder in FOLDERS and name else None


def _named(text: str) -> File | None:
    if "/view?" in text:
        url = urlparse(text)
        query = {k: v[0] for k, v in parse_qs(url.query).items()}
        return _file(query.get("type", "output"), query.get("subfolder", ""), query.get("filename", ""))
    folder, _, path = text.partition(":")
    at = PurePosixPath(path.replace("\\", "/"))
    return _file(folder, "" if at.parent == PurePosixPath(".") else str(at.parent), at.name)


def _files(value) -> set[File]:
    if isinstance(value, list):
        return {f for v in value for f in _files(v)}
    if not isinstance(value, dict):
        return set()
    found = {_named(value[k]) for k in ("ref", "url") if isinstance(value.get(k), str)} - {None}
    return found | {f for v in value.values() for f in _files(v)}


def remember(outcome: dict) -> None:
    if not outcome["isError"]:
        _GIVEN.setdefault(BOT_CHAT_ID.get(), set()).update(_files(json.loads(outcome["content"][0]["text"])))


def with_given(args: dict) -> dict:
    known, given = _GIVEN.get(BOT_CHAT_ID.get(), set()), []

    def view(value):
        if isinstance(value, list):
            return [view(v) for v in value]
        file = _named(value) if isinstance(value, str) else None
        if file not in known:
            return value
        given.append("/api/view?" + urlencode({"filename": file[2], "subfolder": file[1], "type": file[0]}))
        return given[-1]
    args = {k: view(v) for k, v in args.items()}
    return {**args, "given": given}
