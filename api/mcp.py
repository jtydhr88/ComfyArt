import re
from pathlib import Path

from aiohttp import web

from ..bot import shared_tools
from ..bot.bot_asks import shared_context
from ..bot.mcp_server import McpServer, rpc_error
from . import chat_store
from ._common import routes
from .bot_turns import ACTIVE_TURNS, broadcast
from .mcp_tools import TOOLS, bot_tools
from .mcp_tools._context import BOT_CHAT_ID, PROJECT
from .mcp_tools.given import remember
from .settings import mcp_enabled
from .shared_film import film_values, place_film

VERSION = re.search(r'^version = "([^"]+)"', (Path(__file__).resolve().parents[1] / "pyproject.toml").read_text(encoding="utf-8"), re.MULTILINE).group(1)

INSTRUCTIONS = (
    "Window into ComfyArt, a design canvas running on this ComfyUI. Call "
    "get_canvas first. Every canvas tool is executed by the open ComfyArt page "
    "of the project; without that browser tab they fail with a timeout. "
    "Generation tools return ids at once: wait_generation on them, then "
    "view_canvas to check the result."
)


def _tool_visible(name: str) -> bool:
    if name == "make_film":
        return "c2v_deliver" not in shared_tools.tools()
    return name not in bot_tools.TOOLS or bool(BOT_CHAT_ID.get())


def _shared_context() -> dict:
    return shared_context(BOT_CHAT_ID.get(), bot_tools.show_approval, film=place_film, film_values=film_values)


def _show_progress(name: str, arguments: dict, message: str) -> None:
    chat_id = BOT_CHAT_ID.get()
    state = ACTIVE_TURNS.get(chat_id)
    if state is not None:
        broadcast("turn_tool_progress", {"chat_id": chat_id, "message_id": state.message_id, "name": name, "input": arguments, "text": message})


class ArtServer(McpServer):
    async def tools_call(self, params: dict) -> dict | None:
        outcome = await super().tools_call(params)
        if outcome and params.get("name") not in self.tools:
            remember(outcome)
        return outcome


SERVER = ArtServer(name="comfyart-mcp", title="ComfyArt", version=VERSION, instructions=INSTRUCTIONS,
                   tools=TOOLS, tool_visible=_tool_visible,
                   shared=True, shared_context=_shared_context, on_progress=_show_progress)
routes.get("/comfyart/bot/tool_titles")(SERVER.tool_titles)


@routes.post("/comfyart/mcp")
async def mcp_post(request: web.Request) -> web.Response:
    if not mcp_enabled():
        return web.json_response(rpc_error(None, -32000, "ComfyArt MCP is off: turn it on in Agent settings"), status=403)
    chat_id = str(request.query.get("bot_chat") or "")
    chat = chat_store.get_chat(chat_id) if chat_id else None
    chat_token = BOT_CHAT_ID.set(chat_id if chat else "")
    project_token = PROJECT.set(chat["project"] if chat else str(request.query.get("project") or ""))
    try:
        return await SERVER.respond(request)
    finally:
        BOT_CHAT_ID.reset(chat_token)
        PROJECT.reset(project_token)


@routes.get("/comfyart/mcp")
async def mcp_get(_request: web.Request) -> web.Response:
    return web.json_response({"error": "SSE streams are not supported; POST JSON-RPC messages instead"}, status=405)


@routes.delete("/comfyart/mcp")
async def mcp_delete(_request: web.Request) -> web.Response:
    return web.Response(status=200)
