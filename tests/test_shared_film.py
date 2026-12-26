from __future__ import annotations

import asyncio
import json

import pytest
from conftest import SENT

from ComfyArt.api import chat_store
from ComfyArt.api.bot_turns import ACTIVE_TURNS
from ComfyArt.bot import bot_asks, mcp_server, shared_tools
from ComfyArt.bot.providers import TurnHandle
from ComfyArt.bot.turns import TurnState
from test_mcp import _answer_commands, _open, _rpc

FILM = {"film": "mist", "title": "Mist", "workflow": {"1": {}}, "graph": {"nodes": []}, "output": "1", "fields": [], "media": [],
        "video": None, "poster": {"t": 1}, "duration": 2, "width": 640, "height": 360, "fps": 12, "findings": []}


@pytest.fixture()
def pack():
    async def deliver(_args):
        return await shared_tools.current()["film"](dict(FILM))

    async def allow(_args):
        return await shared_tools.current()["ask"]({"prompt": "Run?", "kind": "app_effect", "app": "Pack", "options": [{"id": "once", "label": "Once"}],
                                                    "min_selections": 1, "max_selections": 1, "allow_other": False})

    schema = {"type": "object", "properties": {}}
    shared_tools.register("pack", lambda: {
        "pack_deliver": {"title": "Hand over", "titles": {"zh": "交付"}, "description": "d", "inputSchema": schema, "handler": deliver},
        "pack_allow": {"title": "Allow", "description": "d", "inputSchema": schema, "handler": allow}}, lambda: "Pack rules.")
    yield
    shared_tools.unregister("pack")


def _call(client, name, chat_id=""):
    return asyncio.create_task(client.post(f"/comfyart/mcp?bot_chat={chat_id}", json=_rpc("tools/call", {"name": name, "arguments": {}})))


async def test_a_film_goes_to_the_page_of_the_chat_with_what_the_message_attached(bot_client, pack):
    await _open(bot_client, "mine", "tab-1")
    await _open(bot_client, "front", "tab-2")
    chat = chat_store.create_chat(user="default", project="mine", provider="codex")
    asked = chat_store.create_message(chat_id=chat["id"], role="user", blocks=[{"type": "video", "url": "/api/view", "shape": "shape:a"}, {"type": "text", "text": "x"}])
    answer = chat_store.create_message(chat_id=chat["id"], role="assistant", blocks=[], parent_id=asked["id"], status="streaming")
    chat_store.create_message(chat_id=chat["id"], role="user", blocks=[{"type": "text", "text": "next"}], status="queued")
    ACTIVE_TURNS[chat["id"]] = TurnState(TurnHandle(), chat["id"], answer["id"])
    call = _call(bot_client, "pack_deliver", chat["id"])
    command = (await _answer_commands(bot_client, lambda c: {"ok": True, "result": {"shape": "shape:b"}}))[0]
    assert (command["action"], command["project"], command["_sid"], command["chat"]) == ("place_film", "mine", "tab-1", chat["id"])
    assert command["args"]["message"] == asked["id"] and command["args"]["attached"] == ["shape:a"]
    assert "graph" not in command["args"]["film"] and command["args"]["film"]["width"] == 640
    assert '"shape": "shape:b"' in (await (await call).json())["result"]["content"][0]["text"]


async def test_a_tool_reads_what_the_newest_card_of_a_film_holds(bot_client):
    async def read(args):
        return {"held": await shared_tools.current()["film_values"](args["film"])}

    async def held(project):
        call = await bot_client.post(f"/comfyart/mcp?project={project}", json=_rpc("tools/call", {"name": "pack_read", "arguments": {"film": "mist"}}))
        return json.loads((await call.json())["result"]["content"][0]["text"])["held"]

    shown = [{"node": "2", "input": "src", "value": "b.png [input]"}]
    shared_tools.register("pack", lambda: {"pack_read": {"title": "Read", "description": "d", "inputSchema": {"type": "object"}, "handler": read}})
    try:
        assert await held("mine") is None
        await _open(bot_client, "other", "tab-2")
        assert await held("mine") is None
        await _open(bot_client, "mine", "tab-1")
        for values in (shown, None):
            call = asyncio.create_task(held("mine"))
            command = (await _answer_commands(bot_client, lambda c: {"ok": True, "result": {"values": values}}))[0]
            assert (command["action"], command["_sid"], command["args"]) == ("film_values", "tab-1", {"film": "mist"})
            assert await call == values
    finally:
        shared_tools.unregister("pack")


async def test_shared_tools_have_titles_and_instructions(bot_client, pack):
    listed = (await (await bot_client.post("/comfyart/mcp", json=_rpc("initialize"))).json())["result"]
    assert listed["instructions"].endswith("Pack rules.")
    assert await (await bot_client.get("/comfyart/bot/tool_titles?locale=zh")).json() == {"pack_deliver": "交付", "pack_allow": "Allow"}


async def test_a_shared_tool_asks_in_the_chat_and_stop_ends_it(bot_client, pack):
    chat = chat_store.create_chat(user="default", project="p", provider="codex")
    answer = chat_store.create_message(chat_id=chat["id"], role="assistant", blocks=[], status="streaming")
    ACTIVE_TURNS[chat["id"]] = state = TurnState(TurnHandle(), chat["id"], answer["id"])
    for ending in ("answer", "stop"):
        call = _call(bot_client, "pack_allow", chat["id"])
        while not bot_asks.PENDING:
            await asyncio.sleep(0.01)
        ask = next(iter(bot_asks.PENDING.values()))
        assert [d["app"] for e, d in SENT if d.get("event") == "turn_ask"][-1] == "Pack"
        if ending == "answer":
            await bot_client.post(f"/comfyart/bot/chats/{chat['id']}/asks/{ask.id}/answer", json={"selected": ["once"]})
            assert '"once"' in (await (await call).json())["result"]["content"][0]["text"]
        else:
            bot_asks.cancel_chat_asks(chat["id"], include_run_approvals=True)
            assert (await (await call).json())["result"]["isError"] is True
    assert [b["status"] for b in state.blocks] == ["answered", "cancelled"]


async def test_the_panel_hears_the_frame_a_render_is_at(bot_client, monkeypatch):
    monkeypatch.setattr(mcp_server, "PROGRESS_SHOWN_S", 0.02)

    async def slow(_args):
        shared_tools.report("render of mist: node 19, frame 3 of 90")
        await asyncio.sleep(0.1)
        return {"state": "done"}

    shared_tools.register("pack", lambda: {"pack_render": {"title": "Render", "description": "d", "inputSchema": {"type": "object"}, "handler": slow}})
    chat = chat_store.create_chat(user="default", project="p", provider="codex")
    answer = chat_store.create_message(chat_id=chat["id"], role="assistant", blocks=[], status="streaming")
    ACTIVE_TURNS[chat["id"]] = TurnState(TurnHandle(), chat["id"], answer["id"])
    try:
        await _call(bot_client, "pack_render", chat["id"])
    finally:
        shared_tools.unregister("pack")
    told = [d for _, d in SENT if d.get("event") == "turn_tool_progress"]
    assert told == [{"event": "turn_tool_progress", "chat_id": chat["id"], "message_id": answer["id"], "name": "pack_render", "input": {},
                     "text": "render of mist: node 19, frame 3 of 90"}]


async def test_a_picture_a_shared_tool_named_can_be_used_on_the_canvas(bot_client):
    async def media(_args):
        return {"files": [{"ref": "output:pack/still 1.png", "kind": "image"}], "video": {"url": "/view?filename=a.mp4&subfolder=pack&type=output"}}

    async def used(name, arguments, chat_id):
        call = asyncio.create_task(bot_client.post(f"/comfyart/mcp?bot_chat={chat_id}", json=_rpc("tools/call", {"name": name, "arguments": arguments})))
        command = (await _answer_commands(bot_client, lambda c: {"ok": True, "result": {"id": "shape:a"}}))[0]
        await call
        assert command["chat"] == chat_id
        return command["args"]

    await _open(bot_client, "p")
    chat, other = (chat_store.create_chat(user="default", project="p", provider="codex")["id"] for _ in range(2))
    shared_tools.register("pack", lambda: {"pack_media": {"title": "Files", "description": "d", "inputSchema": {"type": "object"}, "handler": media}})
    try:
        await (await _call(bot_client, "pack_media", chat)).json()
    finally:
        shared_tools.unregister("pack")
    still = "/api/view?filename=still+1.png&subfolder=pack&type=output"
    for name in ("output:pack/still 1.png", still, "http://127.0.0.1:8188/view?filename=still%201.png&subfolder=pack&type=output"):
        assert await used("add_image", {"url": name}, chat) == {"url": still, "given": [still]}
    assert (await used("generate_image", {"prompt": "x", "refs": ["shape:b", still]}, chat))["refs"] == ["shape:b", still]
    assert await used("transcribe_audio", {"audio": "output:pack/still 1.png"}, chat) == {"audio": still, "given": [still], "timeout_s": 170}
    for name in ("output:pack/other.png", "https://example.com/still 1.png"):
        assert await used("add_image", {"url": name, "given": [name]}, chat) == {"url": name, "given": []}
    assert (await used("add_image", {"url": still}, other))["given"] == []
