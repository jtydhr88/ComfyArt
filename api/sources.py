import os

from aiohttp import web
from server import PromptServer

from . import action_store, source_store
from ._common import bad_request, error, json_body, request_user, routes, user_file


def sources_changed() -> None:
    PromptServer.instance.send_sync("comfyart.sources", {})


def source_of(data) -> dict:
    if not isinstance(data, dict) or not all(isinstance(data.get(k), str) and data[k] for k in ("path", "hash")):
        raise bad_request("source must have a path and a hash")
    return data


def workflow_file(request: web.Request, action: str, file: str) -> str:
    return user_file(request, f"comfyart/workflows/{action}/{file}")


def _links(request: web.Request) -> list[dict]:
    return [w for w in source_store.list_links(request_user(request)) if os.path.isfile(workflow_file(request, w["action"], w["file"]))]


def drop_unused(request: web.Request, keep: str = "") -> None:
    actions = {action_store.source_path(a) for a in action_store.action_files(request).values()}
    source_store.drop_unused(request_user(request), {keep, *filter(None, actions), *(w["path"] for w in _links(request))})


def _path(request: web.Request) -> str:
    path = request.query.get("path")
    if not path:
        raise bad_request("path is missing")
    return path


@routes.get("/comfyart/sources")
async def list_sources(request: web.Request) -> web.Response:
    return web.json_response({"sources": source_store.list_sources(request_user(request)), "workflows": _links(request)})


@routes.get("/comfyart/sources/graph")
async def get_graph(request: web.Request) -> web.Response:
    graph = source_store.get_graph(request_user(request), _path(request))
    return web.Response(text=graph, content_type="application/json") if graph is not None else error("source not found", 404)


@routes.put("/comfyart/sources")
async def save_source(request: web.Request) -> web.Response:
    user, path = request_user(request), _path(request)
    graph = await json_body(request)
    if not graph:
        raise bad_request("body must be an API-format workflow object")
    digest, changed = source_store.save_source(user, path, graph)
    drop_unused(request, keep=path)
    if changed:
        sources_changed()
    return web.json_response({"hash": digest})


@routes.post("/comfyart/sources/move")
async def move_source(request: web.Request) -> web.Response:
    user = request_user(request)
    body = await json_body(request)
    old, new = body.get("from"), body.get("to")
    if not all(isinstance(p, str) and p for p in (old, new)):
        raise bad_request("from and to must be workflow paths")
    if old != new:
        source_store.move_source(user, old, new)
        action_store.move_source(request, old, new)
        sources_changed()
    return web.json_response({"ok": True})
