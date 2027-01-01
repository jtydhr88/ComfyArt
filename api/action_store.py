from pathlib import Path
from typing import Optional

from aiohttp import web

from ._common import read_json, user_file, write_json

FOLDER = "comfyart/actions"


def _file(request: web.Request, action_id: str) -> str:
    return user_file(request, f"{FOLDER}/{action_id}.json")


def action_files(request: web.Request) -> dict[str, dict]:
    files = {str(p): read_json(str(p), None) for p in Path(user_file(request, FOLDER)).glob("*.json")}
    return {path: data for path, data in files.items() if isinstance(data, dict)}


def source_path(action: dict) -> Optional[str]:
    source = action.get("source")
    return source.get("path") if isinstance(source, dict) else None


def save_action(request: web.Request, action: dict) -> None:
    write_json(_file(request, action["id"]), action, indent=2)


def delete_action(request: web.Request, action_id: str) -> None:
    Path(_file(request, action_id)).unlink(missing_ok=True)


def move_source(request: web.Request, old: str, new: str) -> None:
    for path, action in action_files(request).items():
        if source_path(action) == old:
            action["source"]["path"] = new
            write_json(path, action, indent=2)
