import re

from aiohttp import web

from . import action_store
from ._common import bad_request, json_body, routes
from .sources import drop_unused, source_of, sources_changed

_ID = re.compile(r"^[\w-]+$")


def _id(request: web.Request) -> str:
    action_id = request.match_info["id"]
    if not _ID.match(action_id):
        raise bad_request("invalid action id")
    return action_id


def _action(body: dict, action_id: str) -> dict:
    if body.get("id") != action_id:
        raise bad_request("id must match the action in the URL")
    if not isinstance(body.get("workflow"), dict) or not body["workflow"]:
        raise bad_request("workflow must be an API-format workflow object")
    if "source" in body:
        source_of(body["source"])
    return body


@routes.get("/comfyart/custom-actions")
async def list_actions(request: web.Request) -> web.Response:
    return web.json_response({"actions": list(action_store.action_files(request).values())})


@routes.put("/comfyart/custom-actions/{id}")
async def save_action(request: web.Request) -> web.Response:
    action_id = _id(request)
    action_store.save_action(request, _action(await json_body(request), action_id))
    drop_unused(request)
    sources_changed()
    return web.json_response({"id": action_id})


@routes.delete("/comfyart/custom-actions/{id}")
async def delete_action(request: web.Request) -> web.Response:
    action_store.delete_action(request, _id(request))
    drop_unused(request)
    sources_changed()
    return web.json_response({"ok": True})
