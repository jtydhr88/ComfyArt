import asyncio

from ...bot import bot_asks
from ...bot.subagents import subagent_tool
from .. import chat_store
from ..bot_turns import ACTIVE_TURNS, RUNNER, broadcast
from ._context import BOT_CHAT_ID

SUBAGENT_GUIDE = (
    "You are a sub-agent of the ComfyArt Agent, working on the same canvas with the same comfyart tools. "
    "Do only the task below, then reply with a short report of what you did or found, "
    "with the ids of the shapes you created or changed. "
    "Do not call ask_user, update_plan or run_subagents.\n\nTask: ")


def bot_turn_state():
    chat_id = BOT_CHAT_ID.get()
    if not chat_id:
        return "", None
    return chat_id, ACTIVE_TURNS.get(chat_id)


async def _await_ask(chat_id: str, state, spec: dict, *,
                     timeout: float | None = None,
                     keep_pending_on_timeout: bool = False) -> dict:
    ask = bot_asks.create_ask(chat_id, state.message_id, spec)
    block = {"type": "ask", "ask_id": ask.id, "status": "pending", **spec}
    state.blocks.append(block)
    chat_store.update_message(chat_id, state.message_id, blocks=state.blocks)
    broadcast("turn_ask", {
        "chat_id": chat_id, "message_id": state.message_id,
        "ask_id": ask.id, **spec,
    })
    try:
        outcome = await asyncio.wait_for(
            asyncio.shield(ask.future),
            timeout=bot_asks.ASK_TIMEOUT_S if timeout is None else timeout)
    except asyncio.TimeoutError:
        if keep_pending_on_timeout:
            bot_asks.abandon_ask(ask.id)
            ask.future.add_done_callback(lambda f: _settle_late(chat_id, state, block, ask.id, f.result()))
            return {"status": "pending", "ask_id": ask.id}
        bot_asks.resolve_ask(ask.id, "expired")
        outcome = {"status": "expired"}
    except asyncio.CancelledError:
        bot_asks.resolve_ask(ask.id, "cancelled")
        _settle(chat_id, state, block, ask.id, {"status": "cancelled"})
        raise

    _settle(chat_id, state, block, ask.id, outcome)
    return outcome


def _settle_late(chat_id: str, state, block: dict, ask_id: str, outcome: dict) -> None:
    if bot_asks.is_run_approval(block) and outcome["status"] == "answered" and "always" in (outcome.get("selected") or []):
        broadcast("chat_updated", {"chat": chat_store.update_chat(chat_id, run_mode="auto")})
    _settle(chat_id, state, block, ask_id, outcome)


def _settle(chat_id: str, state, block: dict, ask_id: str, outcome: dict) -> None:
    block["status"] = outcome["status"]
    if outcome.get("selected") is not None:
        block["selected"] = outcome["selected"]
    if outcome.get("other_text"):
        block["other_text"] = outcome["other_text"]
    chat_store.update_message(chat_id, state.message_id, blocks=state.blocks)
    broadcast("turn_ask_resolved", {
        "chat_id": chat_id, "message_id": state.message_id,
        "ask_id": ask_id, "status": outcome["status"],
        "selected": outcome.get("selected"),
        "other_text": outcome.get("other_text"),
    })


async def ask_user(args: dict) -> dict:
    chat_id, state = bot_turn_state()
    if not chat_id:
        raise ValueError("ask_user is only available inside ComfyArt Agent chats")
    if state is None:
        raise ValueError("no active Agent turn for this chat")
    spec = bot_asks.validate_spec(args)
    outcome = await _await_ask(chat_id, state, spec)
    if outcome["status"] != "answered":
        return {"status": outcome["status"],
                "note": "the user did not answer; proceed conservatively or "
                        "end the turn"}
    return {"status": "answered",
            "selected": outcome.get("selected") or [],
            "other_text": outcome.get("other_text") or ""}


async def show_approval(spec: dict) -> dict:
    chat_id, state = bot_turn_state()
    if state is None:
        return {"status": "cancelled"}
    return await _await_ask(chat_id, state, spec, timeout=bot_asks.run_approval_wait_s(), keep_pending_on_timeout=True)


async def maybe_ask_run_approval(action: str, target: str = "") -> dict | None:
    chat_id, state = bot_turn_state()
    if not chat_id or state is None:
        return None
    chat = chat_store.get_chat(chat_id)
    if not chat or chat.get("run_mode") != "ask":
        return None
    prompt = f"{action}: {target}" if target else action
    spec = {
        "prompt": prompt,
        "action": action,
        "target": target,
        "options": [{"id": "run"}, {"id": "always"}, {"id": "cancel"}],
        "min_selections": 1,
        "max_selections": 1,
        "allow_other": False,
        "kind": bot_asks.RUN_APPROVAL_KIND,
    }
    outcome = bot_asks.take_approval_answer(chat_id, spec)
    if outcome is None:
        outcome = await _await_ask(chat_id, state, spec, timeout=bot_asks.run_approval_wait_s(), keep_pending_on_timeout=True)
    selected = outcome.get("selected") or []
    if outcome["status"] == "answered" and "always" in selected:
        broadcast("chat_updated", {"chat": chat_store.update_chat(chat_id, run_mode="auto")})
        return None
    if outcome["status"] == "answered" and "run" in selected:
        return None
    if outcome["status"] == "pending":
        return {"started": False, "pending_approval": True,
                "ask_id": outcome.get("ask_id"),
                "note": f"the user has not answered '{prompt}' yet — the "
                        "question stays open in the chat panel. Nothing ran. "
                        "Tell the user it is waiting for their approval; once "
                        "they answer, call this tool again with the same "
                        "arguments and it will proceed without asking twice."}
    if outcome["status"] == "answered":
        return {"cancelled": True, "status": "declined",
                "note": "the user declined this run; do not retry it without "
                        "new instructions"}
    return {"cancelled": True, "status": outcome["status"],
            "note": f"the run approval was {outcome['status']} before the user "
                    "answered — nothing ran; ask the user whether to run it"}


async def update_plan(args: dict) -> dict:
    steps = args.get("steps")
    if not isinstance(steps, list) or not steps:
        raise ValueError("steps must be a non-empty array")
    return {"ok": True}


PLAN_SCHEMA = {
    "type": "object",
    "properties": {
        "steps": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "text": {"type": "string"},
                    "status": {"type": "string", "enum": ["pending", "active", "done"]},
                },
                "required": ["text", "status"],
                "additionalProperties": False,
            },
        },
    },
    "required": ["steps"],
    "additionalProperties": False,
}

ASK_USER_SCHEMA = {
    "type": "object",
    "properties": {
        "prompt": {"type": "string"},
        "options": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "id": {"type": "string"},
                    "label": {"type": "string"},
                    "description": {"type": "string"},
                },
                "required": ["id", "label"],
                "additionalProperties": False,
            },
        },
        "min_selections": {"type": "integer"},
        "max_selections": {"type": "integer"},
        "allow_other": {"type": "boolean"},
    },
    "required": ["prompt", "options"],
    "additionalProperties": False,
}

TOOLS: dict[str, dict] = {
    "ask_user": {
        "description": (
            "Pause and ask the user a question in the chat panel; blocks "
            "until they answer (or a few minutes pass). Use when a decision "
            "genuinely belongs to the user: creative direction, destructive "
            "actions, long generations. options are the choices; set "
            "min/max_selections for multi-select and allow_other to accept "
            "free text. Returns {status, selected, other_text} — status "
            "cancelled/expired means no answer, don't retry immediately."
        ),
        "inputSchema": ASK_USER_SCHEMA,
        "handler": ask_user,
    },
    "update_plan": {
        "description": (
            "Show the user your plan for a task with several steps as a "
            "checklist in the chat. Call it before starting with every step "
            "pending (or the first active), then again with the full list "
            "whenever a step becomes active or done. Skip it for one-step "
            "requests."
        ),
        "inputSchema": PLAN_SCHEMA,
        "handler": update_plan,
    },
    "run_subagents": subagent_tool(RUNNER, BOT_CHAT_ID.get, guide=SUBAGENT_GUIDE, label="ComfyArt"),
}
