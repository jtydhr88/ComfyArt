from . import chat_store
from .bot_turns import ACTIVE_TURNS
from .mcp_commands import is_open, submit_command
from .mcp_tools._context import BOT_CHAT_ID, PROJECT

PAGE_KEYS = ("film", "title", "workflow", "output", "fields", "media", "video", "poster", "duration", "width", "height")
PLACE_TIMEOUT_S = 60.0


def _asked(chat_id: str) -> dict:
    messages = {m["id"]: m for m in chat_store.list_messages(chat_id)} if chat_id else {}
    state = ACTIVE_TURNS.get(chat_id)
    answer = messages.get(state.message_id) if state else None
    asked = messages.get(answer["parent_id"]) if answer else None
    if asked is None:
        asked = next((m for m in reversed(messages.values()) if m["role"] == "user" and m["status"] != "queued"), None)
    if asked is None:
        return {}
    return {"message": asked["id"], "attached": [b["shape"] for b in asked["blocks"] if b.get("shape")]}


async def film_values(film: str) -> list[dict] | None:
    if not is_open(PROJECT.get()):
        return None
    return (await submit_command("film_values", {"film": film}, PROJECT.get(), chat=BOT_CHAT_ID.get()))["values"]


async def place_film(film: dict) -> dict:
    chat_id = BOT_CHAT_ID.get()
    return await submit_command("place_film", {"film": {k: film.get(k) for k in PAGE_KEYS}, **_asked(chat_id)},
                                PROJECT.get(), PLACE_TIMEOUT_S, chat=chat_id)
