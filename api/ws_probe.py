from aiohttp import web
from server import PromptServer

from ._common import error, json_body, routes


@routes.post("/comfyart/ws_probe")
async def probe_socket(request: web.Request) -> web.Response:
    client = str((await json_body(request)).get("client_id") or "")
    if not client:
        return error("client_id is required", 400)
    PromptServer.instance.send_sync("comfyart-ws-probe", {}, client)
    return web.json_response({"ok": True})
