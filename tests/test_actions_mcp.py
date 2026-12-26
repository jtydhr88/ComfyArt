from __future__ import annotations

import asyncio
import json
from pathlib import Path

import pytest
from conftest import SENT
from server import PromptServer

from ComfyArt.api import chat_store
from ComfyArt.api.bot_turns import ACTIVE_TURNS, unverified_write_notice
from ComfyArt.api.mcp_tools import canvas
from ComfyArt.bot.guide import AGENT_GUIDE, CORE_MCP_TOOLS
from ComfyArt.bot.providers import TurnHandle
from ComfyArt.bot.turns import TurnState

FIXTURES = Path(__file__).parent / "fixtures" / "actions"
NAMES = ("list_actions", "run_action", "custom_action")


def _rpc(name, arguments, rid=1):
    return {"jsonrpc": "2.0", "id": rid, "method": "tools/call", "params": {"name": name, "arguments": arguments}}


async def _open(client, project="p", tab="tab-1"):
    PromptServer.instance.sockets[tab] = object()
    await client.post("/comfyart/mcp_page", json={"client_id": tab, "project": project})


async def _answer(client, result):
    for _ in range(200):
        commands = [d for e, d in SENT if e == "comfyart-mcp-command"]
        if commands:
            SENT.clear()
            for c in commands:
                await client.post("/comfyart/mcp_command_result", json={"command_id": c["id"], "ok": True, "result": result})
            return commands
        await asyncio.sleep(0.01)
    raise AssertionError("no command was sent")


def test_action_tools_are_core_tools_and_named_in_the_guide():
    for name in NAMES:
        assert name in canvas.SPECS
        assert name in CORE_MCP_TOOLS
        assert name in AGENT_GUIDE


def test_run_action_schema_needs_an_action_and_asks_for_approval():
    spec = canvas.SPECS["run_action"]
    schema = spec["inputSchema"]
    assert schema["required"] == ["action"]
    assert set(schema["properties"]) == {"action", "inputs", "params", "prompt"}
    assert schema["properties"]["inputs"]["type"] == "object"
    assert schema["additionalProperties"] is False
    assert spec["relay"]["approval"]


def test_custom_action_schema_uses_op_and_action():
    schema = canvas.SPECS["custom_action"]["inputSchema"]
    assert schema["properties"]["op"]["enum"] == ["rules", "inspect", "save", "delete"]
    assert schema["properties"]["action"] == {"type": "string"}
    assert "id" not in schema["properties"]
    assert schema["required"] == ["op"]
    assert schema["properties"]["workflow"]["type"] == "object"
    assert canvas.SPECS["custom_action"]["relay"]["timeout"] == canvas.SLOW_S
    assert not canvas.SPECS["custom_action"]["relay"].get("approval")
    assert canvas.SPECS["list_actions"]["inputSchema"]["properties"] == {}


def test_run_action_counts_as_a_write_tool():
    notice = unverified_write_notice([{"type": "text", "text": "I called run_action on your photo."}])
    assert notice and notice["level"] == "warn"


@pytest.mark.parametrize("path", sorted(FIXTURES.glob("*.api.json")), ids=lambda p: p.stem)
def test_fixtures_are_api_format(path):
    graph = json.loads(path.read_text(encoding="utf-8"))
    assert graph and all(set(node) >= {"class_type", "inputs"} for node in graph.values())
    assert "nodes" not in graph


async def test_custom_action_save_relays_the_workflow_to_the_page(bot_client):
    await _open(bot_client)
    workflow = json.loads((FIXTURES / "scale.api.json").read_text(encoding="utf-8"))
    io = {"inputs": [{"node": "1", "input": "image", "label": "Image"},
                     {"node": "2", "input": "scale_by", "label": "Scale"}],
          "outputs": [{"node": "3", "label": "Result"}]}
    call = asyncio.create_task(bot_client.post("/comfyart/mcp", json=_rpc(
        "custom_action", {"op": "save", "name": "Half size", "workflow": workflow, "io": io})))
    commands = await _answer(bot_client, {"saved": True, "action": {"id": "abc", "name": "Half size"}, "warnings": []})
    assert commands[0]["action"] == "custom_action"
    assert commands[0]["args"] == {"op": "save", "name": "Half size", "workflow": workflow, "io": io, "given": []}
    result = (await (await call).json())["result"]
    assert result["isError"] is False and '"saved": true' in result["content"][0]["text"]


async def test_run_action_asks_first_in_ask_mode_and_names_the_action(bot_client):
    chat = chat_store.create_chat(user="default", project="p", provider="codex", run_mode="ask")
    msg = chat_store.create_message(chat_id=chat["id"], role="assistant", blocks=[], status="streaming")
    ACTIVE_TURNS[chat["id"]] = TurnState(TurnHandle(), chat["id"], msg["id"])
    call = asyncio.create_task(bot_client.post(f"/comfyart/mcp?bot_chat={chat['id']}", json=_rpc(
        "run_action", {"action": "Half size", "inputs": {"Image": "shape:a"}})))
    for _ in range(200):
        asks = [d for e, d in SENT if e == "comfyart-bot" and d["event"] == "turn_ask"]
        if asks:
            break
        await asyncio.sleep(0.01)
    assert asks[0]["kind"] == "run_approval" and "Half size" in asks[0]["prompt"]
    await bot_client.post(f"/comfyart/bot/chats/{chat['id']}/asks/{asks[0]['ask_id']}/answer", json={"selected": ["cancel"]})
    result = (await (await call).json())["result"]
    assert '"declined"' in result["content"][0]["text"]
    assert not [d for e, d in SENT if e == "comfyart-mcp-command"]
    ACTIVE_TURNS.clear()


async def test_run_action_is_relayed_with_its_arguments(bot_client):
    await _open(bot_client)
    args = {"action": "Half size", "inputs": {"Image": "shape:a"}, "params": {"Scale": 0.25}, "prompt": ""}
    call = asyncio.create_task(bot_client.post("/comfyart/mcp", json=_rpc("run_action", args)))
    commands = await _answer(bot_client, {"ids": ["shape:h"], "note": "call wait_generation with these ids"})
    assert commands[0]["action"] == "run_action" and commands[0]["args"] == {**args, "given": []}
    result = (await (await call).json())["result"]
    assert '"shape:h"' in result["content"][0]["text"]
