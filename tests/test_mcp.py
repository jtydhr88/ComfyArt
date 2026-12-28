from __future__ import annotations

import asyncio

import pytest
from conftest import SENT, write_settings
from server import PromptServer

from ComfyArt.api import chat_store, mcp_commands
from ComfyArt.api.mcp_tools import bot_tools
from ComfyArt.api.bot_turns import ACTIVE_TURNS, QUEUED
from ComfyArt.bot.turns import TurnState
from ComfyArt.bot import shared_tools
from ComfyArt.bot.guide import CORE_MCP_TOOLS, HOST
from ComfyArt.bot.providers import BotEvent, TurnHandle
from ComfyArt.bot.subagents import SUBAGENTS_OFF


async def _open(client, project="p", tab="tab-1"):
    PromptServer.instance.sockets[tab] = object()
    await client.post("/comfyart/mcp_page", json={"client_id": tab, "project": project})


def _rpc(method, params=None, rid=1):
    return {"jsonrpc": "2.0", "id": rid, "method": method, "params": params or {}}


async def _answer_commands(client, reply):
    for _ in range(200):
        commands = [d for e, d in SENT if e == "comfyart-mcp-command"]
        if commands:
            SENT.clear()
            for c in commands:
                await client.post("/comfyart/mcp_command_result", json={"command_id": c["id"], **reply(c)})
            return commands
        await asyncio.sleep(0.01)
    raise AssertionError("no command was sent")


async def test_mcp_is_off_by_default(bot_client):
    write_settings(**{"enable-mcp": False})
    resp = await bot_client.post("/comfyart/mcp", json=_rpc("tools/list"))
    assert resp.status == 403


async def test_tools_list_matches_the_core_list(bot_client):
    tools = (await (await bot_client.post("/comfyart/mcp", json=_rpc("tools/list"))).json())["result"]["tools"]
    names = {t["name"] for t in tools}
    assert names == set(CORE_MCP_TOOLS) - set(bot_tools.TOOLS)
    chat = chat_store.create_chat(user="default", project="p", provider="codex")
    with_chat = await (await bot_client.post(f"/comfyart/mcp?bot_chat={chat['id']}", json=_rpc("tools/list"))).json()
    assert set(bot_tools.TOOLS) - {"run_subagents"} <= {t["name"] for t in with_chat["result"]["tools"]}


async def test_make_film_is_offered_only_while_no_film_tools_are(bot_client):
    async def names():
        return {t["name"] for t in (await (await bot_client.post("/comfyart/mcp", json=_rpc("tools/list"))).json())["result"]["tools"]}
    assert "make_film" in await names()
    shared_tools.register("films", lambda: {"c2v_deliver": {"description": "d", "inputSchema": {"type": "object"}, "handler": None}})
    try:
        assert "make_film" not in await names()
    finally:
        shared_tools.unregister("films")


async def test_canvas_tool_is_relayed_to_the_project_page(bot_client):
    await _open(bot_client, "other", "tab-0")
    await _open(bot_client, "proj-7")
    chat = chat_store.create_chat(user="default", project="proj-7", provider="codex")
    call = asyncio.create_task(bot_client.post(f"/comfyart/mcp?bot_chat={chat['id']}",
                                               json=_rpc("tools/call", {"name": "get_canvas", "arguments": {}})))
    commands = await _answer_commands(bot_client, lambda c: {"ok": True, "result": {"shapes": [], "page": "page:1"}})
    data = await (await call).json()
    assert commands[0]["action"] == "get_canvas" and commands[0]["project"] == "proj-7" and commands[0]["_sid"] == "tab-1"
    assert data["result"]["isError"] is False
    assert '"page": "page:1"' in data["result"]["content"][0]["text"]


async def test_view_canvas_png_becomes_an_image_block(bot_client):
    await _open(bot_client)
    call = asyncio.create_task(bot_client.post("/comfyart/mcp", json=_rpc("tools/call", {"name": "view_canvas", "arguments": {}})))
    await _answer_commands(bot_client, lambda c: {"ok": True, "result": {"width": 4, "png": "QUJD"}})
    content = (await (await call).json())["result"]["content"]
    assert content[1] == {"type": "image", "data": "QUJD", "mimeType": "image/png"}
    assert "png" not in content[0]["text"]


async def test_list_models_keeps_its_image_field(bot_client):
    await _open(bot_client)
    call = asyncio.create_task(bot_client.post("/comfyart/mcp", json=_rpc("tools/call", {"name": "list_models", "arguments": {}})))
    await _answer_commands(bot_client, lambda c: {"ok": True, "result": {"image": [{"id": "m"}], "video": []}})
    content = (await (await call).json())["result"]["content"]
    assert len(content) == 1 and '"image": [{"id": "m"}]' in content[0]["text"]


async def test_page_errors_come_back_as_tool_errors(bot_client):
    await _open(bot_client)
    call = asyncio.create_task(bot_client.post("/comfyart/mcp", json=_rpc("tools/call", {"name": "focus", "arguments": {"ids": ["x"]}})))
    await _answer_commands(bot_client, lambda c: {"ok": False, "error": "no shape x"})
    result = (await (await call).json())["result"]
    assert result["isError"] is True and "no shape x" in result["content"][0]["text"]


async def test_no_open_page_fails_at_once():
    try:
        await mcp_commands.submit_command("get_canvas", {}, "p", timeout=5)
    except ValueError as e:
        assert "not open in any browser tab" in str(e)
    else:
        raise AssertionError("expected an error")


async def test_without_a_project_several_open_projects_are_ambiguous(bot_client):
    await _open(bot_client, "a", "tab-a")
    await _open(bot_client, "b", "tab-b")
    try:
        await mcp_commands.submit_command("get_canvas", {}, "", timeout=5)
    except ValueError as e:
        assert "several ComfyArt projects" in str(e)
    else:
        raise AssertionError("expected an error")


async def test_slow_page_times_out_without_claiming_it_is_closed(bot_client):
    await _open(bot_client)
    try:
        await mcp_commands.submit_command("get_canvas", {}, "p", timeout=0.05)
    except ValueError as e:
        assert "may still complete" in str(e)
    else:
        raise AssertionError("expected a timeout")


async def test_generation_asks_first_when_the_chat_runs_in_ask_mode(bot_client):
    chat = chat_store.create_chat(user="default", project="p", provider="codex", run_mode="ask")
    msg = chat_store.create_message(chat_id=chat["id"], role="assistant", blocks=[], status="streaming")
    ACTIVE_TURNS[chat["id"]] = TurnState(TurnHandle(), chat["id"], msg["id"])
    call = asyncio.create_task(bot_client.post(f"/comfyart/mcp?bot_chat={chat['id']}", json=_rpc(
        "tools/call", {"name": "generate_image", "arguments": {"prompt": "a cat"}})))
    for _ in range(200):
        asks = [d for e, d in SENT if e == "comfyart-bot" and d["event"] == "turn_ask"]
        if asks:
            break
        await asyncio.sleep(0.01)
    assert asks[0]["kind"] == "run_approval" and asks[0]["action"] == "generate_image" and asks[0]["target"] == "a cat"
    await bot_client.post(f"/comfyart/bot/chats/{chat['id']}/asks/{asks[0]['ask_id']}/answer", json={"selected": ["cancel"]})
    result = (await (await call).json())["result"]
    assert '"declined"' in result["content"][0]["text"]
    assert not [d for e, d in SENT if e == "comfyart-mcp-command"]
    ACTIVE_TURNS.clear()


def test_a_run_approval_keeps_the_turn_open_as_long_as_a_question():
    from ComfyArt.bot import bot_asks
    assert bot_asks.run_approval_wait_s() == bot_asks.ASK_TIMEOUT_S
    assert bot_asks.tool_call_timeout_s("generate_image", 60.0) == bot_asks.ANSWER_TOOL_TIMEOUT_S


async def test_a_late_always_answer_closes_the_card_and_switches_the_chat_to_auto(bot_client, monkeypatch):
    from ComfyArt.api.mcp_tools._context import BOT_CHAT_ID
    from ComfyArt.bot import bot_asks
    monkeypatch.setattr(bot_asks, "run_approval_wait_s", lambda: 0.05)
    chat = chat_store.create_chat(user="default", project="p", provider="codex", run_mode="ask")
    msg = chat_store.create_message(chat_id=chat["id"], role="assistant", blocks=[], status="streaming")
    ACTIVE_TURNS[chat["id"]] = TurnState(TurnHandle(), chat["id"], msg["id"])
    BOT_CHAT_ID.set(chat["id"])
    outcome = await bot_tools.maybe_ask_run_approval("expand_image")
    assert outcome["pending_approval"] is True
    await bot_client.post(f"/comfyart/bot/chats/{chat['id']}/asks/{outcome['ask_id']}/answer", json={"selected": ["always"]})
    resolved = [d for e, d in SENT if e == "comfyart-bot" and d["event"] == "turn_ask_resolved"]
    assert resolved[-1]["ask_id"] == outcome["ask_id"] and resolved[-1]["status"] == "answered"
    assert chat_store.list_messages(chat["id"])[0]["blocks"][0]["status"] == "answered"
    assert chat_store.get_chat(chat["id"])["run_mode"] == "auto"
    ACTIVE_TURNS.clear()


def _turn(subagents=True):
    chat = chat_store.create_chat(user="default", project="p", provider="fake-test")
    msg = chat_store.create_message(chat_id=chat["id"], role="assistant", blocks=[], status="streaming")
    ACTIVE_TURNS[chat["id"]] = state = TurnState(TurnHandle(), chat["id"], msg["id"], subagents=subagents)
    return chat, state


async def _subagents(client, chat, tasks):
    call = _rpc("tools/call", {"name": "run_subagents", "arguments": {"agents": tasks}})
    return (await (await client.post(f"/comfyart/mcp?bot_chat={chat['id']}", json=call)).json())["result"]


async def test_the_agent_hands_work_to_subagents_on_the_same_canvas(bot_client, fake_provider):
    fake_provider.script = [BotEvent(t="tool_use", name="mcp__comfyart__add_text", input={}), BotEvent(t="delta", text="made s-1")]
    chat, state = _turn()
    result = await _subagents(bot_client, chat, [{"name": "first", "task": "do one"}, {"task": "do two"}, {"task": " "}])
    text = result["content"][0]["text"]
    assert result["isError"] is False
    assert text.count('"status": "done"') == 2 and '"name": "first"' in text and '"tools": ["add_text"]' in text
    turn = fake_provider.last_turn
    assert turn.chat_id.startswith(chat["id"] + "-sub") and turn.resume_token is None
    assert turn.mcp_endpoint.endswith(f"bot_chat={chat['id']}") and "Task: do " in turn.user_text
    assert state.children == []
    ACTIVE_TURNS.clear()


@pytest.mark.parametrize("ends", ["stop", "delete"])
async def test_ending_the_turn_ends_its_subagents(bot_client, fake_provider, ends):
    fake_provider.gate = asyncio.Event()
    chat, state = _turn()
    call = asyncio.create_task(_subagents(bot_client, chat, [{"task": "a"}]))
    for _ in range(200):
        if state.children:
            break
        await asyncio.sleep(0.01)
    assert (await _subagents(bot_client, chat, [{"task": "b"}]))["isError"] is True
    url = f"/comfyart/bot/chats/{chat['id']}"
    await (bot_client.post(url + "/stop") if ends == "stop" else bot_client.delete(url))
    assert "cancelled" in (await asyncio.wait_for(call, 5))["content"][0]["text"] and state.children == []
    ACTIVE_TURNS.clear()


async def _tool_names(client, query=""):
    listed = await (await client.post(f"/comfyart/mcp{query}", json=_rpc("tools/list"))).json()
    return {t["name"] for t in listed["result"]["tools"]}


@pytest.mark.parametrize("on", [False, True])
async def test_the_switch_sent_with_a_message_decides_whether_its_turn_has_subagents(bot_client, fake_provider, on):
    fake_provider.gate = asyncio.Event()
    chat = chat_store.create_chat(user="default", project="p", provider="fake-test")
    url, query = f"/comfyart/bot/chats/{chat['id']}", f"?bot_chat={chat['id']}"
    for text in ("draw", "queued"):
        assert (await bot_client.post(url + "/send", json={"text": text, **({"subagents": True} if on else {})})).status == 200
    assert QUEUED[chat["id"]][0]["subagents"] is on
    assert ("run_subagents" in await _tool_names(bot_client, query)) is on
    assert "run_subagents" not in await _tool_names(bot_client)
    if not on:
        refusal = await _subagents(bot_client, chat, [{"task": "a"}])
        assert refusal["isError"] is True and SUBAGENTS_OFF in refusal["content"][0]["text"]
    QUEUED.clear()
    await bot_client.post(url + "/stop")


def test_the_guide_does_not_mention_subagents():
    assert not [text for text in (HOST.claude_prompt, HOST.local_llm_prompt, HOST.codex_instructions, HOST.qwen_guide) if "agents" in text]
