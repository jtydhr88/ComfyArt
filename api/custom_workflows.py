import re
from pathlib import Path

from aiohttp import web

from . import source_store
from ._common import bad_request, json_body, request_user, routes, write_json
from .sources import drop_unused, source_of, sources_changed, workflow_file

_NAME = re.compile(r"^[\w-]+$")
_FILE = re.compile(r'^[^\\/:*?"<>|]+\.json$')


def _target(request: web.Request) -> tuple[str, str]:
    action, file = request.match_info["action"], request.match_info["file"]
    if not _NAME.match(action):
        raise bad_request("invalid feature")
    if not _FILE.match(file):
        raise bad_request("invalid workflow file name")
    return action, file


@routes.put("/comfyart/custom-workflows/{action}/{file}")
async def save_workflow(request: web.Request) -> web.Response:
    user = request_user(request)
    action, file = _target(request)
    source = source_of(dict(request.query)) if "path" in request.query else None
    write_json(workflow_file(request, action, file), await json_body(request), indent=2)
    source_store.set_link(user, action, file, source)
    drop_unused(request)
    sources_changed()
    return web.json_response({"file": file})


@routes.delete("/comfyart/custom-workflows/{action}/{file}")
async def delete_workflow(request: web.Request) -> web.Response:
    user = request_user(request)
    action, file = _target(request)
    Path(workflow_file(request, action, file)).unlink(missing_ok=True)
    source_store.set_link(user, action, file, None)
    drop_unused(request)
    sources_changed()
    return web.json_response({"ok": True})
